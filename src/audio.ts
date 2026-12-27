import type { Instrument } from './instruments'
import { TOO_OLD, WEB } from './store'

let ctx: AudioContext | undefined
let ready: Promise<void> | undefined
const audio = () => (ctx ??= new AudioContext())

/** 打开麦克风，声音一段一段交给 onData。返回关掉它的函数；打不开就抛出能直接给人看的话 */
export async function listen(onData: (x: Float32Array, rate: number) => void): Promise<() => void> {
  if (!navigator.mediaDevices) throw new Error(`用不了麦克风。${TOO_OLD}再试`)
  let stream: MediaStream
  try {
    // 手机默认会做通话降噪，会把琴声当噪声削掉，三样都要关
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })
  } catch (e) {
    const name = (e as Error).name
    throw new Error(name === 'NotAllowedError' ? `没有麦克风权限。${WEB ? '点地址栏旁边的图标，允许麦克风，再刷新页面' : '到手机的 设置 › 应用 › 乐器陪练 › 权限，允许麦克风，再重新点开'}` : name === 'NotFoundError' ? '没有找到麦克风' : '麦克风打不开，可能正被别的应用占着')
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
  if (!sounds.has(file)) sounds.set(file, fetch(import.meta.env.BASE_URL + file).then(r => r.arrayBuffer()).then(d => audio().decodeAudioData(d)))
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
  all.forEach(([buffer, ratio], k) => {
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: ratio })
    const vol = new GainNode(ctx, { gain: 0.5 })
    const at = ctx.currentTime + 0.02 + k * 0.016
    vol.gain.setTargetAtTime(0, at + 1.4, 0.15)
    src.connect(vol).connect(ctx.destination)
    src.start(at)
    src.stop(at + 2.2)
  })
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
