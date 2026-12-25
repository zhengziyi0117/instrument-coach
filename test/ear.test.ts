import { expect, test } from 'vitest'
import { range, same } from '../src/chords'
import { Ear, type Hit } from '../src/ear'
import { BAND, type Kind } from '../src/instruments'
import { dice, render } from './render'

// 识别自检：用真实录音拼出弹对和弹错的声音，看判得准不准。
// SEED=3 CUT=200 npx vitest run ear   CUT 模拟听不到低音的麦克风，200 就是 200 Hz 以下越低越弱
const SEED = +(process.env.SEED ?? 1)
const CUT = +(process.env.CUT ?? 0)

for (const kind of Object.keys(BAND) as Kind[])
  test.concurrent(`${BAND[kind].title}听得准`, async () => {
    const inst = BAND[kind]
    const rng = dice(SEED)
    let ear = new Ear(inst)
    let cut = CUT
    let soft = 1 // 再调轻多少，不插电的贝斯很轻
    const thin = (x: Float32Array) => { // 二阶高通，再调轻
      if (!cut) return x
      const w = (2 * Math.PI * cut) / 48000
      const q = Math.sin(w) / Math.SQRT2
      let [x1, x2, y1, y2] = [0, 0, 0, 0]
      return x.map(v => {
        const y = (((1 + Math.cos(w)) / 2) * (v - 2 * x1 + x2) + 2 * Math.cos(w) * y1 - (1 - q) * y2) / (1 + q)
        ;[x2, x1, y2, y1] = [x1, v, y1, y]
        return y * soft
      })
    }
    const feed = (x: Float32Array, each: () => void = () => {}) => {
      for (let i = 0; i < x.length; i += 800) {
        ear.feed(x.slice(i, i + 800))
        each()
      }
    }
    /** 随机力度、扫弦快慢、每根弦 ±12 音分的走音、环境噪声，前面还留着上一个和弦的余音 */
    const one = (frets: number[], before: number[]): Hit | null => {
      const got: Hit[] = []
      ear.onHit = h => got.push(h)
      const x = new Float32Array(Math.floor(48000 * (1.05 + (inst.window - 2048) / 12000))) // 窗越长，越晚才判得出来
      const add = (fr: number[], at: number, g: number, till: number) => {
        const s = render(inst, fr, g, rng.between(0.006, 0.02), fr.map(() => rng.between(-12, 12)), fr.map(() => rng.between(0.55, 1.25)))
        const o = Math.floor(at * 48000)
        for (let i = 0; i < Math.min(s.length, x.length - o); i++) x[o + i] += s[i] * (i / 48000 < till ? 1 : 0.15 * Math.exp((till - i / 48000) * 6))
      }
      if (inst.sustain) { // 只有再弹到的键会停，别的一直响着
        add(before.map((f, i) => (frets[i] < 0 ? f : -1)), 0.12, 0.8, 9)
        before = before.map((f, i) => (frets[i] >= 0 ? f : -1))
      }
      add(before, 0.12, 0.8, 0.5)
      add(frets, 0.62, 1, 9)
      const noise = rng.between(0.0008, 0.004)
      feed(thin(x.map(v => v + rng.between(-noise, noise))))
      return got.length === 2 ? got[1] : null
    }
    const n: Record<string, [number, number]> = {}
    const tally = (k: string, ok: boolean) => {
      const t = (n[k] ??= [0, 0])
      t[0] += +ok
      t[1]++
    }
    const misses: string[] = []
    const names = 'C F G7 Am G Em Dm D A A7 D7 E7 Bb C7 Cmaj7 Bm'.split(' ').filter(c => inst.find(c) && !inst.isSingle(inst.find(c)!.frets))
    const pick = () => inst.find(names[rng.below(names.length)])!.frets
    for (const name of names) {
      const fr = inst.find(name)!.frets
      const prev = pick()
      const put = (i: number, f: number) => fr.map((v, k) => (k === i ? f : v))
      for (let rep = 0; rep < 2; rep++) {
        const h = one(fr, prev)
        tally('听到拨弦', !!h)
        if (!h) continue
        const j = ear.judge(h, fr)
        tally('弹对了判对', j.ok)
        if (!j.ok) misses.push(`弹对却判错 ${name} ${JSON.stringify(j)}`)
      }
      fr.forEach((f, i) => { // 有一根弦没按实；键乐器是漏按一个键
        if (f < 0 || (!inst.keyed && f === 0)) return
        let h = one(put(i, inst.keyed ? -1 : 0), prev)
        if (h) {
          const j = ear.judge(h, fr)
          tally('有弦没按实能发现', !j.ok)
          tally('并且指对是哪根弦', j.strings[i].state === (inst.keyed ? 'weak' : 'open'))
          if (j.ok) misses.push(`没按实却放过 ${name} ${inst.names[i]}`)
        }
        if (inst.keyed && !(fr[i + 1] < 0)) return
        h = one(inst.keyed ? put(i, -1).map((v, k) => (k === i + 1 ? 0 : v)) : put(i, f + 1), prev) // 按到旁边
        if (h) tally('按偏一格能发现', !ear.judge(h, fr).ok)
      })
      if (fr[0] < 0 && !inst.keyed) { // 最粗那根不用弹的弦也扫到了：不算弹错，更不能赖别的弦
        const h = one(put(0, 0), prev)
        if (h) {
          const j = ear.judge(h, fr)
          tally('多扫一根弦不算错', j.ok)
          if (!j.ok) misses.push(`多扫了却判错 ${name} ${JSON.stringify(j)}`)
        }
      }
      const next = fr.lastIndexOf(0) + 1
      if (inst.keyed && next < fr.length) {
        const h = one(put(next, 0), prev)
        if (h) tally('多碰一个键说得出是哪个', ear.judge(h, fr).also === next)
      }
      const o = pick()
      if (!same(o, fr)) {
        const h = one(o, prev)
        if (h) tally('弹成别的和弦能发现', !ear.judge(h, fr).ok)
      }
    }
    for (let rep = 0; rep < (inst.deep ? 48 : 24); rep++) { // 单音。低音乐器后一半当成小麦克风听到的
      if (inst.deep) [cut, soft] = [rep >= 24 ? 180 : 0, 0.15]
      const s = rng.below(inst.open.length)
      const f = inst.keyed ? 0 : rng.below(6)
      const s0 = rng.below(inst.open.length)
      const note = (i: number, v: number) => inst.none().map((_, k) => (k === i ? v : -1))
      const h = one(note(s, f), note(s0, inst.keyed ? 0 : rng.below(5)))
      tally('听到拨弦', !!h)
      if (!h) continue
      const j = ear.judge(h, note(s, f))
      tally('单音弹对判对', j.ok)
      if (!j.ok) misses.push(`单音弹对却判错 ${inst.names[s]} ${f} → ${j.heard}`)
      const up = rng.next() < 0.5
      const want = inst.keyed ? note(s === 0 || (up && s + 1 < inst.open.length) ? s + 1 : s - 1, 0) : note(s, up || f === 0 ? f + 1 : f - 1)
      tally('单音弹错能发现', !ear.judge(h, want).ok)
    }
    // 没人弹的时候不能乱报：10 秒环境噪声加 40 Hz 震动
    let ghost = 0
    const listen = () => { // 换一只新耳朵，数它报几次
      ear = new Ear(inst)
      ear.onHit = () => ghost++
      ghost = 0
    }
    listen()
    feed(Float32Array.from({ length: 480000 }, (_, i) => rng.between(-0.012, 0.012) + 0.02 * Math.sin((i * 2 * Math.PI * 40) / 48000) * (0.5 + 0.5 * Math.sin(Math.floor(i / 800) * 0.05))))
    expect(ghost, '10 秒噪声误报').toBeLessThanOrEqual(1)
    // 调音：准的琴要说准，偏 40 音分要说得出来。真弦刚拨响的 0.1 秒会偏高 12 音分左右再滑下来，所以放到 13
    const tune = (x: Float32Array) => {
      listen()
      ear.wantTuner = true
      const got: number[] = []
      feed(x, () => { if (ear.tuner !== null) got.push(ear.tuner) })
      return got
    }
    const quiet = (len: number, x: Float32Array, noise: number) => Float32Array.from({ length: len + x.length }, (_, i) => (x[i - len] ?? 0) + rng.between(-noise, noise))
    const off: string[] = []
    if (inst.tunable)
      for (const i of range(inst.open.length))
        for (const d of [0, -40]) {
          const fr = inst.none().map((_, k) => (k === i ? 0 : -1))
          const got = tune(thin(quiet(9600, render(inst, fr, 1, 0, fr.map(() => d)), 0.002))).map(m => (m - inst.open[i]) * 100 - d)
          if (!got.length || got.some(c => Math.abs(c) > (cut && !inst.deep ? 15 : 13))) off.push(`${inst.names[i]} 偏 ${d}：差 ${got.length ? Math.min(...got).toFixed(1) + '~' + Math.max(...got).toFixed(1) : '没听到'}`)
        }
    listen()
    for (const name of inst.window > 2048 ? names : []) { // 新手扫得慢，六根弦要小半秒，不能当成弹了两下
      ghost = 0
      feed(quiet(9600, thin(render(inst, inst.find(name)!.frets, 1, 0.045)), 0))
      tally('慢慢扫只算一下', ghost === 1)
      if (ghost !== 1) misses.push(`慢慢扫一下 ${name}，听成 ${ghost} 下`)
    }
    let once = 0 // G7 几个音挨得近，余音起伏最大。弹一下、一直响完，只能算一下
    for (const rep of range(48)) {
      ghost = 0
      feed(quiet(9600 + rep * 20, render(inst, inst.find('G7')!.frets), 0.0006))
      once += +(ghost === 1)
    }
    // 说话：音高一直滑的一串谐波，每秒 4 个字，共 10 秒。调音器不该有反应
    const talk = new Float32Array(480000)
    let ph = 0
    for (const w of range(40)) {
      const f0 = rng.between(110, 260)
      const f1 = f0 * 2 ** ((rng.between(2, 6) * (rng.next() < 0.5 ? 1 : -1)) / 12)
      for (let i = 0; i < 12000; i++) {
        ph += (2 * Math.PI * (f0 + ((f1 - f0) * i) / 12000)) / 48000
        for (let h = 1; h < 9; h++) talk[w * 12000 + i] += (Math.sin(ph * h) / h) * 0.06 * Math.sin((Math.PI * i) / 12000) ** 2
      }
    }
    const said = tune(talk).length
    console.log([`${inst.title}  余音不重复算 ${once}/48  说话误当拨弦 ${ghost}/40  说话时调音器误读 ${said} 帧  调音测偏 ${off.length}`, ...Object.entries(n).map(([k, v]) => `  ${k} ${v[0]}/${v[1]}`), ...off, ...misses.slice(0, 8)].join('\n'))
    expect(misses.length + n['听到拨弦'][1] - n['听到拨弦'][0], '判错次数').toBeLessThanOrEqual(4)
    expect(off, '调音').toEqual([])
    expect(once).toBeGreaterThanOrEqual(47)
    expect(said).toBeLessThanOrEqual(6)
    expect(ghost, '说话误当拨弦').toBeLessThanOrEqual(24) // 不过滤时 40 个字全会误触发
  })
