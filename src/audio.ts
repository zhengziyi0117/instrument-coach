import { t } from './i18n'
import type { Instrument } from './instruments'
import type { Song } from './sheet'
import { tooOld, WEB } from './store'

let ctx: AudioContext | undefined
let ready: Promise<void> | undefined
const audio = () => (ctx ??= new AudioContext())

/** 打开麦克风，声音一段一段交给 onData。返回关掉它的函数；打不开就抛出能直接给人看的话 */
export async function listen(onData: (x: Float32Array, rate: number) => void): Promise<() => void> {
  if (!navigator.mediaDevices) throw new Error(t('用不了麦克风。{0}，再试一次', tooOld()))
  let stream: MediaStream
  try {
    // 手机默认会做通话降噪，会把琴声当噪声削掉，三样都要关
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })
  } catch (e) {
    const name = (e as Error).name
    throw new Error(name === 'NotAllowedError' ? t(WEB ? '没有麦克风权限。点地址栏旁边的图标，允许麦克风，再刷新页面' : '没有麦克风权限。到手机的 设置 › 应用 › 乐器陪练 › 权限，允许麦克风，再重新点开') : t(name === 'NotFoundError' ? '没有找到麦克风' : '麦克风打不开，可能正被别的应用占着'))
  }
  const ctx = audio()
  await (ready ??= ctx.audioWorklet.addModule(import.meta.env.BASE_URL + 'tap.js'))
  await ctx.resume()
  const src = ctx.createMediaStreamSource(stream)
  const tap = new AudioWorkletNode(ctx, 'tap')
  tap.port.onmessage = e => onData(e.data, ctx.sampleRate)
  src.connect(tap).connect(ctx.destination) // tap 不输出声音，接上它浏览器才会一直喂数据
  const back = () => { if (!document.hidden) ctx.resume() } // 切出去再回来，接着听
  document.addEventListener('visibilitychange', back)
  return () => {
    document.removeEventListener('visibilitychange', back)
    tap.port.onmessage = null
    src.disconnect()
    tap.disconnect()
    stream.getTracks().forEach(t => t.stop())
  }
}

const sounds = new Map<string, Promise<AudioBuffer>>()
const load = (file: string) => {
  if (!sounds.has(file)) {
    const p = fetch(import.meta.env.BASE_URL + file).then(r => r.arrayBuffer()).then(d => audio().decodeAudioData(d))
    p.catch(() => sounds.delete(file)) // 网断了没下到，下次再试
    sounds.set(file, p)
  }
  return sounds.get(file)!
}

/** 用录音放一遍正确的声音 */
export async function strum(inst: Instrument, frets: number[]) {
  const ctx = audio()
  ctx.resume()
  const all = await Promise.all(inst.on(frets).map(async i => {
    const [file, ratio] = inst.sample(i, frets[i])
    return [await load(file), ratio] as const
  }))
  all.forEach(([buffer, ratio], k) => pluck(buffer, ratio, ctx.currentTime + 0.02 + k * 0.016, ctx.destination))
}

/** 在 at 这一刻拨响一个音，声音送到 out */
function pluck(buffer: AudioBuffer, ratio: number, at: number, out: AudioNode) {
  const src = new AudioBufferSourceNode(audio(), { buffer, playbackRate: ratio })
  const vol = new GainNode(audio(), { gain: 0.5 })
  vol.gain.setTargetAtTime(0, at + 1.4, 0.15)
  src.connect(vol).connect(out)
  src.start(at)
  src.stop(at + 2.2)
  return vol
}

export type Tape = { at: () => number; stop: () => void }

/** 从第 from 拍一直放到完。at 是放到第几拍了；自己放完或者放不了会叫 done，放不了时带上原因 */
export function playSong(inst: Instrument, song: Song, from: number, speed: number, done: (why?: string) => void): Tape {
  const ctx = audio()
  ctx.resume()
  const out = new GainNode(ctx)
  out.connect(new DynamicsCompressorNode(ctx, { threshold: -12, ratio: 8 })).connect(ctx.destination) // 几根弦叠在一起不爆音
  const pace = (speed * song.bpm) / 60
  const notes = song.events.filter(e => e.b > from - 0.01).map(e => ({ b: e.b, keys: inst.on(e.frets).map(i => [i, ...inst.sample(i, e.frets[i])] as const) }))
  const ringing: GainNode[] = []
  let zero = Infinity // from 这一拍对应的时刻，录音都读好才定
  let k = 0
  let timer = 0
  let dead = false
  const at = () => (zero === Infinity ? from : Math.max(from, from + (ctx.currentTime - zero) * pace))
  const stop = () => {
    dead = true
    clearInterval(timer)
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
    setTimeout(() => out.disconnect(), 200)
  }
  Promise.all([...new Set(notes.flatMap(n => n.keys.map(([, file]) => file)))].map(async f => [f, await load(f)] as const)).then(all => {
    if (dead) return
    const files = new Map(all)
    zero = ctx.currentTime + 0.1
    const fill = () => { // 提前排好后面一秒半，时间由声卡掌握，界面卡一下也不会乱
      for (; k < notes.length && notes[k].b < at() + 1.5 * pace; k++) {
        const when = zero + (notes[k].b - from) / pace
        notes[k].keys.forEach(([i, file, ratio], n) => {
          ringing[i]?.gain.setTargetAtTime(0, when, 0.02) // 同一根弦再拨，前一声就断了
          ringing[i] = pluck(files.get(file)!, ratio, when + n * 0.016, out)
        })
      }
      if (at() > notes.at(-1)!.b + 2) {
        stop()
        done()
      }
    }
    fill()
    timer = window.setInterval(fill, 200)
  }, () => {
    if (dead) return
    stop()
    done(t(WEB ? '琴声没下载下来，看看网络再试' : '琴声读不出来，重新打开应用再试'))
  })
  return { at, stop }
}

/** 预备拍「嗒」一声 */
export function tick() {
  const ctx = audio()
  const osc = new OscillatorNode(ctx, { frequency: 1100 })
  const vol = new GainNode(ctx, { gain: 0.25 })
  vol.gain.setTargetAtTime(0, ctx.currentTime + 0.02, 0.015)
  osc.connect(vol).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + 0.12)
}
