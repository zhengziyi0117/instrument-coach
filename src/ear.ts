import FFT from 'fft.js'
import { PitchDetector } from 'pitchy'
import { range } from './chords'
import { t } from './i18n'
import type { Instrument, Mark } from './instruments'

// 耳朵：听出什么时候拨了弦、每根弦是不是该有的音。喂声音用 feed()，拨弦后约 0.2 秒回调 onHit。
const DEC = 4 // 先降到约 12 kHz，这些乐器的基音都够用
const SKIP = 0.045 // 秒，跳过拨弦瞬间的噪声
const LATENCY = 0.05 // 秒，声卡延迟。跟节奏时总说你「晚了」就调大
const OVER = [0, 12, 19, 24, 28, 31] // 一根弦除了基音还会响这些泛音，高几个半音
const PURE = 0.8 // 0..1，声音要多像弦才算数。说话被当成琴声就调大，拨了弦没反应就调小

type Line = [number, number] // [强度, 频率]
/** at：MIDI 半音 → 强度，最强的为 1。pure：能量有多集中，弦的音高稳，人声是糊的 */
export type Peaks = { at: Map<number, number>; top: number; pure: number; lines: Line[] }
export type Hit = { peaks: Peaks; before: Peaks | null; ago: number }
/** strings 每位的结论 state："good" 对 / "open" 没按实，响的是空弦 / "wrong" 按错格 / "weak" 没怎么响 / "off" 不用弹 / "more" 不用弹却响了。
 *  heard 听着像什么；also 该响的都响了，还多碰了第几个键，没有就是 -1 */
export type Verdict = { ok: boolean; strings: Mark[]; heard: string; also: number }

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)
const midi = (f: number) => 69 + 12 * Math.log2(f / 440)
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)
/** 是不是 by 里哪个音本身，或者它的泛音 */
const over = (p: number, by: number[]) => OVER.some(h => by.includes(p - h))
/** 两点并一点。频谱每格还是那么宽，只是高的那一半没了（低音用不着） */
const half = (x: Float32Array) => Float32Array.from({ length: x.length >> 1 }, (_, i) => (x[i * 2] + x[i * 2 + 1]) / 2)

const plans = new Map<number, { fft: FFT; win: Float32Array; out: number[] }>()
/** 加窗 FFT，返回幅度谱。x 的长度是 2 的幂 */
function spectrum(x: Float32Array): Float32Array {
  const n = x.length
  let p = plans.get(n)
  if (!p) {
    const fft = new FFT(n)
    p = { fft, win: Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)), out: fft.createComplexArray() }
    plans.set(n, p)
  }
  const { fft, win, out } = p
  fft.realTransform(out, Array.from(x, (v, i) => v * win[i]))
  return Float32Array.from({ length: n >> 1 }, (_, i) => (Math.hypot(out[i * 2], out[i * 2 + 1]) * 4) / n)
}

export class Ear {
  onHit: (hit: Hit) => void = () => {}
  level = 0 // 当前音量 0..1，给界面画音量条
  wantTuner = false
  tuner: number | null = null // 单音音高（MIDI，带小数），调音用；没有声音时为空

  private N: number // 分析窗。2048 约 170 毫秒，分辨率约 6 Hz，够分开尤克里里的相邻半音
  private ring = new Float32Array(0) // 降采样后的声音
  private carry = new Float32Array(0)
  private clock = 0 // 已处理的降采样样本数
  private hits: [number, number][] = [] // 等待分析的拨弦 [第一根弦响的时刻, 最后一根弦响的时刻]
  private env: number[] = [] // 最近几个 10 毫秒块的响度
  private highs: number[] = [] // 同样这几块的高频响度
  private loud = 0 // 这一下最响时有多响（钢琴看响度，别的看高频）
  private quiet = 0.001 // 自适应底噪
  private last = -99999
  private string = -99999 // 最近一次确实是拨弦的时刻
  private told: Peaks | null = null // 那一下的声音
  private track: Line[] = [] // 调音时最近 0.2 秒的 [时刻, 音高]
  private bars: Float32Array[] = [] // 低音乐器用：最近 80 毫秒的小频谱
  private done = 0
  private hp = 0; private prev = 0; private mid = 0; private prevHp = 0; private topF = 0; private prevMid = 0
  private detector = PitchDetector.forFloat32Array(2048)

  constructor(readonly inst: Instrument) { this.N = inst.window }

  /** 吃进一段原始声音 */
  feed(x: Float32Array, rate = 48000) {
    const { inst, N } = this
    const all = join(this.carry, x)
    const m = Math.floor(all.length / DEC)
    const y = Float32Array.from({ length: m }, (_, i) => (all[i * 4] + all[i * 4 + 1] + all[i * 4 + 2] + all[i * 4 + 3]) / 4)
    this.carry = all.slice(m * DEC)
    const r = rate / DEC
    const block = Math.floor(r * 0.01)
    const keep = inst.legato ? 0.7 : 0.91 // 滤掉低频留下多少。旧音没停又弹新的，只有高频里的敲击声跳得明显
    const back = inst.legato ? 3 : 8 // 和前几块比。敲击声 30 毫秒内就跳上来，几根弦打架的忽大忽小要慢得多
    const gap = r * (inst.deep ? 0.2 : (0.13 * N) / 2048) // 两下最少隔多久
    this.ring = join(this.ring, y)
    this.clock += m
    // 每 10 毫秒看一次响度有没有突然跳起来
    while (this.clock - this.done >= block) {
      const from = this.ring.length - (this.clock - this.done)
      this.done += block
      if (from < 0) continue
      let e = 0
      let h = 0
      for (let i = from; i < from + block; i++) { // 滤掉 180 Hz 以下，空调声、碰桌子不算拨弦
        this.hp = keep * (this.hp + this.ring[i] - this.prev)
        this.prev = this.ring[i]
        e += this.hp * this.hp
        this.mid = 0.6 * (this.mid + this.hp - this.prevHp) // 再滤两道，只剩拨弦那一下的脆响
        this.prevHp = this.hp
        this.topF = 0.35 * (this.topF + this.mid - this.prevMid)
        this.prevMid = this.mid
        h += this.topF * this.topF
      }
      e = Math.sqrt(e / block)
      h = Math.sqrt(h / block)
      const rise = inst.deep && this.leap(from + block)
      const { env, highs, done } = this
      const since = done - this.last
      if (env.length < back) {
        // 还没攒够
      } else if (since <= gap && inst.legato) {
        if (since <= r * 0.03) this.loud = Math.max(this.loud, e)
        else if (e > this.loud * 1.5) { // 刚才那下是余音自己起伏，这下才是真弹的
          this.last = done
          this.loud = e
          const at: [number, number] = [done - block, done - block]
          if (this.hits.length) this.hits[this.hits.length - 1] = at
          else this.hits.push(at)
        }
      } else if (since <= gap && N === 2048 && !inst.deep && since > block * 2 && e > Math.min(...env.slice(1 - Math.round(since / block))) * 4 + this.quiet * 1.5) {
        this.last = done // 刚才那下静了又响起来：那是手指碰到弦，这下才是真弹的。不挪过来，一下会听成两下
        this.loud = h
        this.hits[this.hits.length - 1] = [done - block, done - block]
      } else if (since <= gap) {
        this.loud = Math.max(this.loud, h)
        const up = h / Math.max(highs.at(-1)!, highs.at(-2)!)
        if (N > 2048 && up > 1.15 && h > this.loud * 0.3) { // 六根弦扫得慢，后面的还在接着响：算同一下
          this.last = Math.max(this.last, done - Math.floor(gap - r * 0.13))
          if (up > 1.3 && this.hits.length) this.hits.at(-1)![1] = done - block // 等最后一根也响了再分析
        }
      } else if (e > this.quiet * 3) {
        let hit = e > Math.min(...env) * (inst.legato ? 1.4 : 2) + this.quiet * 1.5
        let at = done - block
        if (inst.deep) hit = rise
        else if (inst.sustain) hit = e > Math.max(...env) * 1.3 + this.quiet * 1.5 // 一直响着的几个音会互相打架、忽大忽小，得超过刚才最响的时候
        else if (N > 2048) { // 低音弦余音长，响度和高频都会一跳一跳的；真拨了弦，高频会连着两块都高
          hit = Math.min(h, highs.at(-1)!) > Math.min(...highs) * (hit ? 1.4 : 1.6)
          at -= block
        }
        if (hit) {
          this.last = done
          this.loud = inst.legato ? e : h
          if (inst.deep) this.hits = [] // 前一下还没判完又响了：前一下是手指碰到弦
          this.hits.push([at, at])
        }
      }
      env.push(e)
      highs.push(h)
      if (env.length > back) {
        env.shift()
        highs.shift()
      }
      this.quiet = Math.min(this.quiet * 1.0005, Math.min(0.002, Math.max(0.0003, e))) // 变安静时立刻跟下去；涨得慢且有上限，否则一直弹会把琴声当成底噪
      this.level = Math.max(this.level * 0.93, Math.min(1, Math.max(0, (20 * Math.log10(e + 0.00001) + 60) / 52)))
    }
    if (this.ring.length > N * 5) this.ring = this.ring.slice(-N * 5)
    while (this.hits.length && this.clock - this.hits[0][1] >= Math.floor(r * SKIP) + N) {
      const [at, from] = this.hits.shift()!
      const s = this.ring.length - (this.clock - at)
      const before = s - N - 60 >= 0 ? this.peaks(this.ring.slice(s - N - 60, s - 60), r) : null
      const a = s + from - at + Math.floor(r * SKIP)
      if (a < 0) continue
      const peaks = this.peaks(this.ring.slice(a, a + N), r)
      const hit = { peaks, before, ago: (this.clock - at) / r + LATENCY }
      if (peaks.pure < PURE + (inst.deep || inst.legato ? 0.05 : 0)) continue // 说话、咳嗽、敲桌子不算
      const least = inst.legato ? 0.4 : N === 2048 && !inst.deep && !inst.sustain ? 0.2 : 0
      const fresh = this.news(hit)
      if (fresh.top < peaks.top * least) continue // 没有新的音，是余音自己忽大忽小，不算又弹了一下
      const key = [...fresh.at].find(e => e[1] === 1)?.[0] ?? 0
      const old = (this.told?.at.get(key) ?? 0) * (this.told?.top ?? 0)
      if (inst.legato && at - this.string < r * 2 && peaks.at.get(key)! * peaks.top < old * 0.3) continue // 钢琴高音一个键三根弦，会自己弱下去再涨回来，但远没有刚弹时响
      this.told = peaks
      this.string = at
      this.onHit(hit)
    }
    if (this.wantTuner) this.tuner = this.steady(r)
  }

  /** 低音响得久，新弹的盖不过旧的，看总响度看不出来：分开看每个频率，和刚才 80 毫秒里的最低点比，跳起来多少 */
  private leap(to: number): boolean {
    if (to < 1024) return false
    const now = spectrum(half(this.ring.slice(to - 1024, to)))
    let fresh = 0
    let old = 0
    for (let k = 12; k < 172; k++) { // 140 到 2000 Hz
      let low = now[k]
      for (const b of this.bars) low = Math.min(low, b[k])
      fresh += now[k] - low
      old += low
    }
    this.bars.push(now)
    if (this.bars.length > 8) this.bars.shift()
    return fresh > old * 1.3
  }

  /** 频谱里的尖峰。不在半音附近的不要 */
  private peaks(x: Float32Array, r: number): Peaks {
    const { inst, N } = this
    const mag = spectrum(inst.deep ? half(x) : x)
    const at = new Map<number, number>()
    let top = 0
    const low = Math.min(...inst.open) - 5
    const high = inst.high || Math.max(...inst.open) + 27
    const bin = (f: number) => Math.floor((f / r) * N)
    const peak = (k: number) => mag[k] > mag[k - 1] && mag[k] >= mag[k + 1]
    for (let k = Math.max(1, bin(hz(low - 0.5))); k < Math.min(bin(hz(high + 0.5)), N / 2 - 2); k++) {
      if (!peak(k)) continue
      const [a, b, c] = [mag[k - 1], mag[k], mag[k + 1]]
      const m = midi(((k + (0.5 * (a - c)) / (a - 2 * b + c)) * r) / N)
      const p = Math.round(m)
      if (Math.abs(m - p) >= 0.45) continue
      at.set(p, Math.max(at.get(p) ?? 0, b))
      top = Math.max(top, b)
    }
    for (const [p, v] of at) at.set(p, v / Math.max(top, 1e-9))
    const tops: number[] = []
    const lines: Line[] = []
    let all = 0
    for (let k = Math.max(1, bin(inst.deep ? 110 : hz(low) * 0.765)); k < bin(2500); k++) {
      all += mag[k] ** 2
      if (!peak(k)) continue
      tops.push(mag[k - 1] ** 2 + mag[k] ** 2 + mag[k + 1] ** 2)
      const side = Math.max(mag[k - 1], mag[k + 1]) / mag[k]
      if (inst.deep) lines.push([mag[k], ((k + ((2 * side - 1) / (side + 1)) * (mag[k + 1] > mag[k - 1] ? 1 : -1)) * r) / N]) // 汉宁窗下的精确公式，上面的抛物线会差几个音分
    }
    // 一根弦算两个尖峰，至少 8 个；低音泛音密、钢琴一个和弦音多，再多算几个
    const most = inst.deep ? 16 : inst.legato ? 12 : inst.keyed ? 8 : Math.max(8, inst.open.length * 2)
    const strong = sum(tops.sort((a, b) => b - a).slice(0, most))
    return { at, top: inst.deep ? Math.sqrt(strong) : top, pure: strong / Math.max(all, 1e-12), lines } // 低音的力气分散在一串泛音上，只看最响的一条会嫌它太轻
  }

  // ---------- 判定 ----------

  /** 对照应该按的品格，逐根弦给结论 */
  judge(hit: Hit, frets: number[]): Verdict {
    const { inst } = this
    if (inst.isSingle(frets)) return this.judgeNote(hit, frets)
    if (inst.keyed) return this.judgeKeys(hit, frets)
    const pk = hit.peaks.at
    const v = (p: number) => pk.get(p) ?? 0
    const { open } = inst
    const each = range(open.length)
    const want = inst.pitches(frets)
    const st: Mark[] = frets.map(fret => ({ state: fret < 0 ? 'off' : 'good', fret }))
    const all = each.map(i => (frets[i] >= 0 ? want[i] : open[i])) // 连不用弹的空弦也算上
    let extra: number[] = []
    for (const [p, a] of pk) {
      if (a < 0.16 || p > Math.max(...open) + 15 || want.includes(p)) continue
      if (over(p, want) && !each.some(i => frets[i] > 0 && Math.abs(p - want[i]) === 1 && v(want[i]) > 0.045 && a > v(want[i]) * 2.5)) continue // 泛音不会比旁边该响的音大这么多，那是按偏了
      if (p < 48 && Math.min(v(p + 12), v(p + 19)) < 0.04) continue // 100 赫兹上下没有泛音的，是琴箱自己在嗡，不是弦
      if (p >= 48 && p < 60 && a < 0.25 && (over(p + 12, all) || v(p + 12) < a * 0.2)) continue // 200 赫兹上下：不响，又看不出有自己的八度，是琴箱和旁边的弦跟着嗡
      extra.push(p)
    }
    extra.sort((a, b) => a - b) // 从低到高看，先认出基音，再把它的泛音划掉
    const two = (p: number) => v(p) + v(p + 12) // 连八度一起比，不容易被别的弦的泛音骗
    for (const i of each) { // 不用弹的弦也扫到了：按得没错，提醒一声就行。除非那个音更像是某根该按的弦在响空弦，或者按偏了一格
      if (frets[i] >= 0) continue
      const rest = extra.filter(p => !OVER.includes(p - open[i]) || each.some(k => frets[k] > 0 && two(p) > two(want[k]) * (p === open[k] ? 1 : Math.abs(p - want[k]) === 1 ? 2.5 : 99)))
      if (rest.length < extra.length) {
        st[i] = { state: 'more', fret: 0 }
        extra = rest
      }
    }
    // 多出来的音归到最可能的那根弦。从低音弦认起：它响空弦或偏一格时，听到的多半是八度和十二度，别赖到细弦头上
    const from: number[] = [] // 已经找到的，响错的音
    const known = (p: number) => from.some(q => OVER.includes(p - q))
    for (const i of each)
      for (const q of [open[i], want[i] - 1, want[i] + 1]) {
        if (frets[i] <= 0 || st[i].state !== 'good') continue
        const up = [q + 12, q + 19].filter(p => extra.includes(p)).length
        const more = v(q) - v(want[i]) // 它比该响的那个音还响
        if (q === open[i] ? (extra.includes(q) && !known(q)) || (up > 0 && more > 0) : up === 2 && more >= 0) {
          st[i] = { state: q === open[i] ? 'open' : 'wrong', fret: q - open[i] }
          from.push(q)
        }
      }
    for (const p of extra) { // 剩下的算到离得最近的那根头上
      if (known(p)) continue
      let best = -1
      let far = 4
      for (const i of each) {
        const f = p - open[i]
        if (frets[i] >= 0 && f >= 0 && Math.abs(f - frets[i]) < far && st[i].state === 'good') [best, far] = [i, Math.abs(f - frets[i])]
      }
      if (best < 0) continue
      st[best] = { state: 'wrong', fret: p - open[best] }
      from.push(p)
    }
    for (const i of each) // 110 赫兹以下麦克风基本听不到，看它的泛音有没有响
      if (st[i].state === 'good' && (want[i] < 45 ? OVER.slice(0, 3) : [0]).every(h => v(want[i] + h) < 0.045)) st[i].state = 'weak'
    const bad = st.filter(s => s.state === 'open' || s.state === 'wrong').length
    const weak = st.filter(s => s.state === 'weak').length
    return {
      ok: !bad && !extra.length && weak <= 1, strings: st, also: -1,
      heard: bad >= 2 || (!bad && extra.length) ? this.guess(pk) : '', // 只是有几根没响，不算弹成了别的和弦
    }
  }

  /** 键乐器的和弦：每个键要么响了要么没响。没响的键，旁边又多出一个音，就是按偏了；都响了还多出来的，是多碰的 */
  private judgeKeys(hit: Hit, frets: number[]): Verdict {
    const { inst } = this
    const pk = inst.sustain ? this.news(hit).at : hit.peaks.at
    const want = inst.pitches(frets)
    const dull = inst.sustain ? 0.045 : 0.12
    const st: Mark[] = frets.map((fret, i) => ({ state: fret < 0 ? 'off' : (pk.get(want[i]) ?? 0) > dull ? 'good' : 'weak', fret }))
    const extra = [...pk].filter(([p, a]) => a >= 0.16 && p <= Math.max(...inst.open) && !over(p, want)).sort((a, b) => b[1] - a[1]).map(e => e[0]) // 比最高的键还高，只会是泛音
    let also = -1
    for (const p of extra) {
      const at = inst.open.indexOf(p)
      const near = range(frets.length).filter(i => at >= 0 && st[i].state === 'weak' && Math.abs(i - at) <= 3).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))
      if (near.length) st[near[0]] = { state: 'wrong', fret: p - inst.open[near[0]] }
      else if (also < 0) also = at
    }
    const bad = st.filter(s => s.state === 'wrong').length
    const weak = st.filter(s => s.state === 'weak').length
    if (bad + weak) also = -1
    return { ok: !(bad + weak) && !extra.length, strings: st, also, heard: bad >= 2 || (!bad && extra.length && also < 0) ? this.guess(pk) : '' }
  }

  /** 这一下新冒出来的音 → 强度，最强的为 1。之前就在响的会衰减，扣掉它剩下的部分 */
  private news(hit: Hit): { at: Map<number, number>; top: number } {
    const at = new Map<number, number>()
    let top = 0
    for (const [p, a] of hit.peaks.at) {
      const v = a * hit.peaks.top - (hit.before?.at.get(p) ?? 0) * (hit.before?.top ?? 0) * (this.inst.sustain ? 0.8 : 0.75)
      if (v <= 0) continue
      at.set(p, v)
      top = Math.max(top, v)
    }
    for (const [p, v] of at) at.set(p, v / top)
    return { at, top }
  }

  private judgeNote(hit: Hit, frets: number[]): Verdict {
    const { inst } = this
    const i = frets.findIndex(f => f >= 0)
    const want = inst.open[i] + frets[i]
    const got = inst.deep ? this.heardLow(hit, want) : this.heardNote(hit, want)
    const ok = got === want
    const f = got - inst.open[i]
    const strings: Mark[] = frets.map(() => ({ state: 'off', fret: -1 }))
    strings[i] = { state: ok ? 'good' : f === 0 && !inst.keyed ? 'open' : 'wrong', fret: f }
    let also = -1 // 音对了，可是把别的键也碰响了
    if (ok && inst.keyed) for (const [p, v] of this.news(hit).at) if (v > 0.5 && !over(p, [want])) also = inst.open.indexOf(p)
    return { ok, strings, heard: ok ? '' : inst.where(got), also }
  }

  /** 拨弦前后新冒出来的最强的音。want 够响就算它 */
  private heardNote(hit: Hit, want: number): number {
    const { inst } = this
    const { at, top } = this.news(hit)
    const v = (p: number) => at.get(p) ?? 0
    if (!inst.sustain) // 弹低了：真正的音在下面，要弹的那个只是它的泛音。钢琴低音区基音弱，门槛低一点
      for (const d of [24, 19, 12]) if (v(want - d) > (inst.keyed ? 0.12 : 0.25)) return want - d
    if (v(want) > 0.35) return want
    if (inst.sustain && hit.peaks.at.get(want) === 1 && top < hit.peaks.top * 0.1) return want // 同一个音还响着，又轻轻弹了一下
    const got = [...at].find(e => e[1] === 1)?.[0] ?? want
    // 泛音有时比基音还响，往下找基音
    if (inst.sustain) return v(got - 12) > 0.12 ? got - 12 : got
    if (inst.keyed) { // 同一个音轻一点再弹一次，基音会被扣光，只剩泛音是新的
      for (const d of [43, 40, 38, 36, 34, 31, 28, 24, 19, 12]) if (v(got - d) > 0.12 || (hit.peaks.at.get(got - d) ?? 0) > 0.35) return got - d
      return got
    }
    for (const d of [12, 19]) // 麦克风听不到低音弦的基音，就靠它别的泛音认
      if (got - d >= Math.min(...inst.open) && OVER.some(h => v(got - d + h) > 0.12 && !OVER.includes(h - d))) return got - d
    return got
  }

  /** 低音乐器：基音麦克风收不到，把拨弦前就在响的扣掉，剩下的尖峰一起猜 */
  private heardLow(hit: Hit, want: number): number {
    const lines = hit.peaks.lines.map(([a, f]): Line => {
      let v = a
      for (const o of hit.before?.lines ?? []) if (Math.abs(o[1] - f) < 7) v = Math.max(a * 0.1, v - o[0] * 0.75)
      return [v, f]
    })
    return Math.round(this.comb(lines, want).midi)
  }

  /** 只看泛音猜音高：哪个音的整数倍最对得上这些尖峰。返回有多像 0..1 和音高 */
  private comb(lines: Line[], want = -1): { like: number; midi: number } {
    const { inst } = this
    lines = lines.filter(l => l[1] < 900).sort((a, b) => b[0] - a[0]).slice(0, 12)
    lines = lines.filter(l => l[0] > lines[0][0] * 0.05)
    let best = { like: 0, midi: 0 }
    for (const l of lines.slice(0, 6))
      for (let h = 1; h < 13; h++) { // 假设它是第 h 个泛音
        const m = midi(l[1] / h)
        if (m <= Math.min(...inst.open) - 7 || m >= Math.max(...inst.open) + inst.topFret + 1) continue
        const c = fit(lines, l[1] / h)
        if (c.like > best.like) best = c
      }
    if (want >= 0) { // 要弹的那个也差不多像，就信它（会拿不准的只有高低八度）
      const c = fit(lines, hz(want + best.midi - Math.round(best.midi)))
      if (c.like > best.like - 0.1) return c
    }
    return best
  }

  /** 听起来最像哪个和弦 */
  private guess(pk: Map<number, number>): string {
    const { inst } = this
    let best = ''
    let top = 0
    for (const name of inst.chords()) {
      const on = inst.pitches(inst.find(name)!.frets).filter(p => p >= 0)
      for (const up of inst.keyed ? [0, -12, 12] : [0]) { // 键乐器常常形状对、放错了八度
        const want = on.map(p => p + up)
        let s = 0
        for (const [p, a] of pk) if (p <= Math.max(...inst.open) + (inst.keyed ? 0 : 7)) s += want.includes(p) ? Math.min(a, 0.6) : over(p, want) ? 0 : -Math.min(a, 0.6)
        for (const p of want) if ((pk.get(p) ?? 0) < (inst.legato ? 0.12 : 0.05)) s -= 0.3
        if (s > top) [top, best] = [s, up ? t(up < 0 ? '低八度的 {0}' : '高八度的 {0}', name) : name]
      }
    }
    return best
  }

  // ---------- 调音 ----------

  /** 只认拨弦之后、已经稳住 0.2 秒的音高；说话的音高一直在滑，稳不住 */
  private steady(r: number): number | null {
    const now = this.clock - this.last < r * 2.5 ? this.pitch(r) : null // 一响就开始量，等确认了是琴声再报：有的键半秒就没声了
    if (now === null) {
      this.track = []
      return null
    }
    this.track.push([this.clock, now])
    while (this.clock - this.track[0][0] > r * 0.2) this.track.shift()
    const m = this.track.map(t => t[1]).sort((a, b) => a - b)
    if (this.clock - this.string > r * 2.5 || this.clock - this.track[0][0] < r * 0.15 || m.at(-1)! - m[0] > 0.12) return null
    return m[m.length >> 1]
  }

  /** 最近一段声音的单音音高 */
  private pitch(r: number): number | null {
    const { inst, N } = this
    if (inst.deep) {
      if (this.ring.length < N || this.level < 0.05) return null // 不插电的贝斯轻得多，门槛放低
      const c = this.comb(this.peaks(this.ring.slice(-N), r).lines)
      if (this.track.length && Math.abs(c.midi - this.track.at(-1)![1] - 12) < 0.5) c.midi -= 12 // 余音里单数泛音先没了，会听成高八度
      return c.like > 0.6 ? c.midi : null
    }
    if (this.ring.length < 2048 || this.level < 0.12) return null
    const [f, clear] = this.detector.findPitch(this.ring.slice(-2048), r)
    const m = midi(f)
    return clear > 0.9 && m > Math.min(...inst.open) - 9 && m < Math.max(...inst.open) + 9 ? m : null
  }
}

/** 基音是 f0 的话，这些尖峰有多少对得上；该有却没有的泛音要扣分，不然低八度的音什么都对得上 */
function fit(lines: Line[], f0: number): { like: number; midi: number } {
  const has = new Set<number>()
  let [good, all, num, den] = [0, 0, 0, 0]
  for (const [a, f] of lines) {
    const w = Math.sqrt(a)
    const h = Math.round(f / f0)
    all += w
    if (h > 0 && Math.abs(f - h * f0) < 1.2 + f * 0.008) {
      has.add(h)
      good += w
      num += (w * f) / h / h
      den += w / h
    }
  }
  if (!has.size) return { like: 0, midi: 0 }
  const due = range(Math.ceil(130 / f0), Math.max(...has) + 1) // 130 Hz 以下收不到不算缺
  return { like: good / all - (0.5 * due.filter(h => !has.has(h)).length) / Math.max(1, due.length), midi: midi(num / den) }
}

function join(a: Float32Array, b: Float32Array) {
  const out = new Float32Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}
