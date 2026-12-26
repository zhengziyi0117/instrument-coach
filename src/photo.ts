import type { InferenceSession } from 'onnxruntime-web'
import * as ort from 'onnxruntime-web/wasm'
import { PaddleOcrService, normalizeInputToRgb, parseRecognitionDictionary } from 'paddleocr'
import { range, simple } from './chords'

// 看图认谱：拉正 → 识字 → 拼成导入页认得的文字谱。模型在手机里跑，不联网。
// 识字模型只认得字；简谱的点和下划线、线谱上是第几根弦，从像素里找。
export type Gray = { w: number; h: number; d: Uint8Array } // 0 黑 255 白
export type Found = { kind: '和弦' | '线谱' | '简谱'; head: string; text: string }
type Box = { x0: number; y0: number; x1: number; y1: number }
type Char = { c: string; x: number }
type Item = Box & { chars: Char[] }
type Row = Box & { items: Item[] }
type Staff = { ys: number[]; gap: number; x0: number; x1: number; off: (x: number) => number }

const mid = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1] ?? 0
const cx = (b: Box) => (b.x0 + b.x1) / 2
const cy = (b: Box) => (b.y0 + b.y1) / 2
const wide = (b: Box) => b.x1 - b.x0
const tall = (b: Box) => b.y1 - b.y0
const str = (cs: Char[]) => cs.map(c => c.c).join('')

// ---------- 像素 ----------

/** 比周围暗的算墨，光照不匀也不怕。深色模式的截图先反过来 */
export function ink(g: Gray, soft = 0.86): Uint8Array {
  const { w, h, d } = g
  const sum = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w; x++) {
    s += d[y * w + x]
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + s
  }
  const r = Math.max(12, w >> 6)
  const out = new Uint8Array(w * h)
  let dark = 0
  let light = 0
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - r)
    const b = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const l = Math.max(0, x - r)
      const m = Math.min(w, x + r + 1)
      const mean = (sum[b * (w + 1) + m] - sum[a * (w + 1) + m] - sum[b * (w + 1) + l] + sum[a * (w + 1) + l]) / ((b - a) * (m - l))
      const v = d[y * w + x]
      if (v < mean * soft) out[y * w + x] = 1
      if (v < mean - 60) dark++
      if (v > mean + 60) light++
    }
  }
  if (light <= dark * 1.5) return out
  for (let i = 0; i < d.length; i++) d[i] = 255 - d[i]
  return ink(g, soft)
}

/** 小图放大到长边 1800，字太小认不准 */
function enlarge(g: Gray): Gray {
  const z = 1800 / Math.max(g.w, g.h)
  if (z <= 1.05) return g
  const [w, h] = [Math.round(g.w * z), Math.round(g.h * z)]
  const d = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [u, v] = [Math.min(x / z, g.w - 1.001), Math.min(y / z, g.h - 1.001)]
    const [i, j] = [Math.floor(u), Math.floor(v)]
    const at = (q: number) => g.d[q * g.w + i] * (1 - u + i) + g.d[q * g.w + i + 1] * (u - i)
    d[y * w + x] = at(j) * (1 - v + j) + at(j + 1) * (v - j)
  }
  return { w, h, d }
}

/** 拍歪了、近大远小：找一个斜度（越往下可以越斜），让墨最集中在一行一行里 */
export function straighten(g: Gray): Gray {
  const { w, h, d } = g
  const dots: [number, number][] = []
  const b = ink(g)
  const n = b.reduce((s, v) => s + v, 0)
  const every = Math.max(1, Math.round(n / 30000))
  for (let i = 0, k = 0; i < b.length; i++) if (b[i] && k++ % every === 0) dots.push([(i % w) - w / 2, Math.floor(i / w)])
  const score = (a: number, k: number) => {
    const rows = new Uint32Array(h * 2)
    for (const [x, y] of dots) rows[Math.round(y - (a + k * (y / h - 0.5)) * x) + (h >> 1)]++
    return rows.reduce((s, v) => s + v * v, 0)
  }
  let best = [0, 0]
  let top = score(0, 0) * 1.02 // 本来就正的别动
  for (const [ra, sa, rk, sk] of [[0.2, 0.01, 0.12, 0.04], [0.01, 0.0025, 0.04, 0.01], [0.0025, 0.0005, 0.01, 0.0025]]) {
    const [a0, k0] = best
    for (let a = a0 - ra; a <= a0 + ra + 1e-9; a += sa) for (let k = k0 - rk; k <= k0 + rk + 1e-9; k += sk) {
      const s = score(a, k)
      if (s > top) [top, best] = [s, [a, k]]
    }
  }
  const [a, k] = best
  if (!a && !k) return g
  const out = new Uint8Array(w * h).fill(255)
  for (let x = 0; x < w; x++) {
    const dx = x - w / 2
    for (let y = 0; y < h; y++) {
      const from = (y + (a - k / 2) * dx) / (1 - (k * dx) / h)
      const i = Math.floor(from)
      if (i < 0 || i >= h - 1) continue
      out[y * w + x] = d[i * w + x] * (1 - from + i) + d[(i + 1) * w + x] * (from - i)
    }
  }
  return { w, h, d: out }
}

/** 一块范围里连在一起的墨团 */
function blobs(b: Uint8Array, w: number, r: Box): Box[] {
  const [x0, y0, x1, y1] = [r.x0, r.y0, r.x1, r.y1].map(Math.round)
  if (x1 <= x0 || y1 <= y0) return []
  const seen = new Uint8Array((x1 - x0) * (y1 - y0))
  const out: Box[] = []
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (!b[y * w + x] || seen[(y - y0) * (x1 - x0) + x - x0]) continue
    const o = { x0: x, y0: y, x1: x + 1, y1: y + 1 }
    const todo = [[x, y]]
    seen[(y - y0) * (x1 - x0) + x - x0] = 1
    let n = 0
    while (todo.length) {
      const [p, q] = todo.pop()!
      n++
      o.x0 = Math.min(o.x0, p)
      o.x1 = Math.max(o.x1, p + 1)
      o.y0 = Math.min(o.y0, q)
      o.y1 = Math.max(o.y1, q + 1)
      for (let v = Math.max(y0, q - 1); v <= Math.min(y1 - 1, q + 1); v++) for (let u = Math.max(x0, p - 1); u <= Math.min(x1 - 1, p + 1); u++) {
        const i = (v - y0) * (x1 - x0) + u - x0
        if (seen[i] || !b[v * w + u]) continue
        seen[i] = 1
        todo.push([u, v])
      }
    }
    if (n > 4) out.push(o)
  }
  return out
}

// ---------- 识字 ----------

const PAD = 96 // 短的字框补白到这么宽。组件默认 320，慢三倍，认得一样准

export class Reader {
  private last!: ort.Tensor
  private constructor(private ocr: PaddleOcrService, private dict: string[]) {}

  static async open([det, rec, chars]: ArrayBuffer[]) {
    const dict = parseRecognitionDictionary(new TextDecoder().decode(chars))
    const me = new Reader(await PaddleOcrService.createInstance({
      ort: ort as never, modelPreset: 'PP-OCRv6_tiny',
      detection: { modelBuffer: det }, recognition: { modelBuffer: rec, charactersDictionary: dict },
    }), dict[0] === '' || dict[0] === 'blank' ? dict : ['', ...dict])
    // 组件只给出整行文字；每个字在哪，要从模型的原始输出里看
    const s = me.ocr.recognitionSession as unknown as InferenceSession
    const run = s.run.bind(s) as (f: InferenceSession.OnnxValueMapType) => Promise<InferenceSession.OnnxValueMapType>
    s.run = (async (f: InferenceSession.OnnxValueMapType) => {
      const out = await run(f)
      me.last = Object.values(out)[0] as ort.Tensor
      return out
    }) as typeof s.run
    return me
  }

  /** 图上所有的字，每个字带横坐标 */
  async all(g: Gray, tick: (done: number) => void, skip: (b: Box) => boolean = () => false): Promise<Item[]> {
    const img = normalizeInputToRgb({ width: g.w, height: g.h, data: g.d })
    const boxes = await this.ocr.detectionService!.run(img, { limitType: 'max', maxSideLength: 1800 }) // 找字用小一点的图，省内存；认字还是用原图
    const out: Item[] = []
    for (const [i, b] of boxes.entries()) {
      tick(i / boxes.length)
      if (b.width < 4 || b.height < 4 || b.height > b.width * 2.5 || skip({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height })) continue
      const [r] = await this.ocr.recognitionService!.run(img, [b], { recognition: { imageWidth: PAD } })
      if (!r || r.confidence < 0.5) continue
      const [, T, C] = this.last.dims
      const p = this.last.data as Float32Array
      const [p0, p1, , p3] = b.points ?? [{ x: 0, y: 0 }, { x: b.width, y: 0 }, { x: 0, y: 0 }, { x: 0, y: b.height }]
      const high = Math.hypot(p3.x - p0.x, p3.y - p0.y) // 长条框斜一点点，外接矩形就高出很多，要用它自己的高
      const long = (48 * Math.hypot(p1.x - p0.x, p1.y - p0.y)) / high
      const full = Math.max(PAD, Math.ceil(long)) / long // 短的框右边补了白
      const chars: Char[] = []
      for (let t = 0, was = 0; t < T; t++) {
        const row = p.subarray(t * C, t * C + C)
        const k = row.indexOf(Math.max(...row))
        if (k && k !== was) chars.push({ c: this.dict[k] ?? ' ', x: b.x + ((t + 0.5) / T) * full * b.width })
        was = k
      }
      const y = b.y + (b.height - high) / 2
      out.push({ x0: b.x, y0: y, x1: b.x + b.width, y1: y + high, chars })
    }
    return out.filter(i => str(i.chars).trim())
  }

  /** 一堆单个的小图各是 abc 里的哪个字：排成一条，看每一格最像谁 */
  async each(g: Gray, list: (Box & { cut?: boolean })[], abc: string): Promise<string[]> {
    const ids = [...abc].map(c => this.dict.indexOf(c))
    const out: string[] = []
    const [H, S] = [48, 48]
    for (let from = 0; from < list.length; from += 12) {
      const part = list.slice(from, from + 12)
      const W = S * (part.length + 1)
      const d = new Uint8Array(W * H).fill(255)
      part.forEach((o, i) => {
        const z = 30 / tall(o) // 每个字缩放到 30 像素高，用原来的灰度：照片一糊，纯黑白的 3 会糊成 8
        const left = Math.round(S * (i + 1) - (wide(o) * z) / 2)
        const at = (u: number, v: number) => g.d[Math.min(o.y1 - 1, Math.floor(v)) * g.w + Math.min(o.x1 - 1, Math.floor(u))]
        const all = range(o.y0, o.y1).flatMap(y => range(o.x0, o.x1).map(x => g.d[y * g.w + x]))
        const [lo, hi] = [Math.min(...all), Math.max(...all)]
        for (let y = 0; y < 30; y++) for (let x = 0; x < Math.min(S, wide(o) * z); x++) d[(y + 9) * W + left + x] = ((at(o.x0 + x / z, o.y0 + y / z) - lo) / Math.max(1, hi - lo)) * 255
      })
      await this.ocr.recognitionService!.run(normalizeInputToRgb({ width: W, height: H, data: d }), [{ x: 0, y: 0, width: W, height: H }])
      const [, T, C] = this.last.dims
      const p = this.last.data as Float32Array
      const step = (T * S) / Math.max(320, W)
      part.forEach((o, i) => {
        const sums = ids.map(k => range(Math.round(step * (i + 0.5)), Math.round(step * (i + 1.5))).reduce((s, t) => s + (p[t * C + k] ?? 0), 0))
        const top = Math.max(...sums)
        out.push(top > (o.cut ? 0.6 : 0.05) ? abc[sums.indexOf(top)] : '') // 从一团里切出来的，得很有把握才算
      })
    }
    return out
  }
}

// ---------- 线谱 ----------

/** 找间隔一样的 4、5、6 根横线。照片里线很淡，先左右抹匀，再用更灵敏的标准找 */
export function staves(g: Gray): Staff[] {
  const { w, h, d } = g
  const smooth = new Uint8Array(w * h)
  const r = Math.max(2, w >> 8)
  for (let y = 0; y < h; y++) for (let x = 0, s = 0; x < w + r; x++) {
    s += (d[y * w + Math.min(x, w - 1)]) - (x > 2 * r ? d[y * w + x - 2 * r - 1] : d[y * w])
    if (x === 0) s = d[y * w] * (2 * r + 1)
    if (x >= r) smooth[y * w + x - r] = s / (2 * r + 1)
  }
  const b = ink({ w, h, d: smooth }, 0.95)
  const lines: { y: number; x0: number; x1: number; n: number; rows: number[] }[] = []
  const hop = Math.round(w * 0.03) // 数字会把线断开
  for (let y = 1; y < h - 1; y++) {
    let [x0, last, n] = [-1, -1, 0]
    let best = { y, x0: 0, x1: 0, n: 0, rows: [y] }
    for (let x = 0; x <= w; x++) {
      const on = x < w && (b[y * w + x] || b[(y - 1) * w + x] || b[(y + 1) * w + x])
      if (on) {
        if (x0 < 0) [x0, n] = [x, 0]
        n++
        last = x
      } else if (x0 >= 0 && (x - last > hop || x === w)) {
        if (n > best.n && n > (last - x0) * 0.65) best = { y, x0, x1: last, n, rows: [y] }
        x0 = -1
      }
    }
    if (best.n < w * 0.1) continue
    const p = lines.at(-1)
    if (!p || y - p.rows.at(-1)! > 2) lines.push(best)
    else if (best.n > p.n * 1.1) Object.assign(p, best) // 前面几行只是蹭到的字
    else if (best.n > p.n * 0.9) p.rows.push(y)
  }
  for (const l of lines) l.y = Math.round((l.rows[0] + l.rows.at(-1)!) / 2)
  type Line = (typeof lines)[0]
  const even = (p: Line, q: Line) => Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > (Math.max(p.x1, q.x1) - Math.min(p.x0, q.x0)) * 0.75 // 同一组线两头对齐
  const out: Staff[] = []
  for (let i = 0; i < lines.length; ) {
    // 从这根线出发，试接下来几根当第二根，看能等距离接多少根
    let own: Line[] = []
    for (const second of lines.slice(i + 1, i + 5)) {
      const gap = second.y - lines[i].y
      if (gap < 6 || gap > w * 0.045 || !even(lines[i], second)) continue
      const chain = [lines[i], second]
      while (chain.length < 6) {
        const p = chain.at(-1)!
        const next = lines.find(l => Math.abs(l.y - p.y - gap) <= Math.max(3, gap * 0.18) && even(p, l))
        if (!next) break
        chain.push(next)
      }
      // 线和线之间要基本是空的，不然是一行字或者纸边
      const [l, m] = [lines[i].x0, lines[i].x1]
      const between = chain.slice(1).flatMap(c => [0.3, 0.5, 0.7].map(z => range(l, m).filter(x => b[Math.round(c.y - gap * z) * w + x]).length / (m - l)))
      if (chain.length > own.length && Math.max(...between) < 0.45) own = chain
    }
    if (own.length < 4) {
      i++
      continue
    }
    const gap = (own.at(-1)!.y - own[0].y) / (own.length - 1)
    const ys = own.map(l => l.y)
    // 纸不平、没拉正的：一段一段往上下挪一点，对准横线
    const size = Math.max(8, Math.round(gap * 3))
    let was = 0
    const offs = range(Math.ceil(w / size)).map(k => {
      const fit = (o: number) => ys.reduce((s, y) => s + range(k * size, Math.min(w, (k + 1) * size)).reduce((t, x) => t + (b[(y + o) * w + x] ?? 0), 0), 0) - Math.abs(o - was) * 0.5
      const r = Math.ceil(gap * 0.3)
      return (was = range(-r, r + 1).reduce((a, o) => (fit(o) > fit(a) ? o : a), 0))
    })
    out.push({ ys, gap, x0: Math.min(...own.map(l => l.x0)), x1: Math.max(...own.map(l => l.x1)), off: x => offs[Math.min(offs.length - 1, Math.max(0, Math.floor(x / size)))] })
    while (lines[i]?.y <= ys.at(-1)!) i++
  }
  return out
}

/** 一行线谱 → 文字线谱，一行两小节 */
async function readStaff(read: Reader, page: Gray, inked: Uint8Array, s: Staff, meter: number): Promise<string[]> {
  const { gap } = s
  // 裁出这一行，顺便把没拉平的横线拉平
  const w = page.w
  const y0 = Math.max(0, Math.round(s.ys[0] - gap * 1.5))
  const h = Math.min(page.h, Math.round(s.ys.at(-1)! + gap * 7)) - y0
  const g: Gray = { w, h, d: new Uint8Array(w * h).fill(255) }
  const b = new Uint8Array(w * h)
  for (let x = 0; x < w; x++) for (let y = 0, from = (y0 + s.off(x)) * w + x; y < h; y++, from += w) if (from >= 0 && from < inked.length) {
    g.d[y * w + x] = page.d[from]
    b[y * w + x] = inked[from]
  }
  const ys = s.ys.map(y => y - y0)
  const [top, low] = [ys[0], ys.at(-1)!]

  // 擦掉横线
  const run = (x: number, y: number): [number, number] | null => { // 这一列上，压着横线的那段墨
    const at = [0, -1, 1, -2, 2].map(o => y + o).find(v => b[v * w + x])
    if (at === undefined) return null
    let [p, q] = [at, at]
    while (b[(p - 1) * w + x]) p--
    while (b[(q + 1) * w + x]) q++
    return [p, q]
  }
  const T = mid(range(s.x0, s.x1, 3).flatMap(x => ys.map(y => run(x, y)).flatMap(r => (r ? [r[1] - r[0] + 1] : [])))) + 1
  const light = (x: number, y: number) => Math.min(g.d[(y - 1) * w + x], g.d[y * w + x], g.d[(y + 1) * w + x])
  const paper = mid([...g.d.filter((_, i) => i % 37 === 0)])
  const thin: { short: boolean; cells: [number, number, number][] }[] = []
  let [open, shut] = [0, 0] // 横线到数字旁边是断开的，还是穿过去的
  for (const y of ys) {
    let cells: [number, number, number][] = []
    for (let x = s.x0; x <= s.x1 + 1; x++) {
      const r = x <= s.x1 ? run(x, y) : null
      if (r && r[1] - r[0] < T) {
        cells.push([x, ...r])
        continue
      }
      if (cells.length > gap * 0.6 && !(r && r[1] - r[0] > gap * 1.1)) { // 碰到小节线、符干的不算
        const line = mid(cells.map(c => light(c[0], y)))
        Math.max(...[0, 1, 2].map(o => light(x + o, y))) > line + (paper - line) * 0.35 ? open++ : shut++
      }
      if (cells.length) thin.push({ short: cells.length <= gap * 0.6, cells })
      cells = []
    }
  }
  const clean = b.slice()
  // 断开的，数字里面的细笔画不能当横线擦掉
  for (const c of thin) if (!c.short || shut > open * 2) for (const [x, p, q] of c.cells) for (let v = p; v <= q; v++) clean[v * w + x] = 0

  /** 小节线：从第一根线通到最后一根，而且不再往下（往下的是符干） */
  const bar = (x: number) => [0, -0.04, 0.04, -0.08, 0.08, -0.12, 0.12].some(lean => { // 照片里竖线会斜
    const dark = (from: number, to: number) => range(Math.round(from), Math.round(to)).filter(y => {
      const at = y * w + Math.round(x + lean * (y - (top + low) / 2))
      return b[at] || b[at + 1]
    }).length / (to - from)
    return dark(top, low) > 0.93 && dark(low + gap * 0.25, low + gap * 0.75) < 0.5
  })
  const edge = range(s.x0, Math.round(s.x0 + gap * 6)).findLast(bar) ?? s.x0 // 起头的竖线，再往左是乐器名

  // 最左边竖着三个胖字是 TAB，再往右特别大的是拍号，都不是要弹的
  const spots = blobs(clean, w, { x0: edge, y0: top - gap, x1: Math.min(w, s.x1 + 2), y1: low + gap })
  const marks = spots.filter(o => tall(o) > gap * 0.7 && wide(o) > gap * 0.3).sort((p, q) => p.x0 - q.x0)
  const tab = marks.filter(o => tall(o) < gap * 2 && Math.abs(cx(o) - cx(marks[0])) < gap * 0.6)
  const from = tab.length === 3 && tab.reduce((n, o) => n + wide(o) / tall(o), 0) > 2.1 ? Math.max(...tab.map(o => o.x1)) : edge
  const sign = marks.filter(o => wide(o) > gap * 0.75 && tall(o) > gap * 1.2 && o.x0 >= from && o.x0 < from + gap * 4)
  const near = spots.filter(o => o.x0 >= from && !sign.some(m => o.x0 >= m.x0 && o.x1 <= m.x1)).flatMap((o, of) => {
    if (tall(o) < gap * 1.35) return [{ ...o, of, cut: false }]
    // 照片一糊，上下叠着的数字、数字和符干会粘在一起，从两根弦中间切开
    return ys.flatMap(y => blobs(clean, w, { ...o, y0: Math.max(o.y0, Math.round(y - gap / 2)), y1: Math.min(o.y1, Math.round(y + gap / 2)) })).filter(o => wide(o) > gap * 0.3).map(o => ({ ...o, of, cut: true }))
  }).filter(o => tall(o) > gap * 0.4 && wide(o) > gap * 0.08 && wide(o) < gap * 1.2)
    .map(o => ({ ...o, line: ys.findIndex(y => Math.abs(cy(o) - y) < gap * 0.33) })).filter(o => o.line >= 0).sort((p, q) => p.x0 - q.x0)
  const names = await read.each({ ...g, d: g.d.map((v, i) => (b[i] && !clean[i] ? paper : v)) }, near, '0123456789xXhp')
  const notes: { x: number; line: number; fret: string; x0: number; x1: number }[] = []
  const H = mid(near.filter((_, i) => /\d/.test(names[i])).map(tall))
  /** 扫弦的波浪线一截一截都像 2：同一团切出来全是同一个数，右边还紧挨着真的数字 */
  const wave = (o: (typeof near)[0]) => {
    const own = near.flatMap((n, i) => (n.of === o.of && names[i] ? [names[i]] : []))
    return own.length > 1 && own[0] !== '1' && own.every(n => n === own[0]) && near.some(n => n.of !== o.of && n.line === o.line && n.x0 > o.x0 && n.x0 - o.x1 < gap * 0.6)
  }
  near.forEach((o, i) => {
    if (o.cut && wave(o)) return
    if (!/\d/.test(names[i]) || tall(o) > H * 1.2 || tall(o) < H * 0.75) return
    const p = notes.findLast(n => n.line === o.line)
    if (p && p.fret.length < 2 && o.x0 - p.x1 < gap * 0.22 && +(p.fret + names[i]) < 25 && p.fret !== '0') {
      p.fret += names[i]
      p.x = (p.x + cx(o)) / 2
      p.x1 = o.x1
    } else notes.push({ x: cx(o), line: o.line, fret: names[i], x0: o.x0, x1: o.x1 })
  })
  const cols: { x: number; at: number; notes: typeof notes }[] = []
  for (const n of notes.sort((p, q) => p.x - q.x)) {
    const c = cols.at(-1)
    if (c && n.x - c.x < gap * 0.5 && !c.notes.some(m => m.line === n.line)) c.notes.push(n)
    else cols.push({ x: n.x, at: 0, notes: [n] })
  }

  const cuts = [edge]
  for (let x = Math.round(edge + gap); x <= s.x1; x++) if (bar(x) && x - cuts.at(-1)! > gap && !notes.some(n => x > n.x0 - 2 && x < n.x1 + 2)) cuts.push(x) // 照片里竖着叠的数字糊在一起，也像一条竖线
  cuts.push(s.x1 + 1)

  /** 谱子下面的符干上有几道横杠：没有是一拍，一道半拍，两道四分之一拍。看不出来返回 0 */
  const beats = (x: number): number => {
    const from = Math.round(low + gap * 0.4)
    const long = (u: number) => {
      let y = from
      while (y < low + gap * 1.3 && !b[y * w + u]) y++ // 最下面那根弦上有数字，符干从数字下面才开始
      const at = y
      while (y < h - 1 && (b[y * w + u] || b[(y + 1) * w + u])) y++
      return y - at > gap * 0.4 ? y : 0
    }
    const stem = range(Math.round(x - gap * 0.35), Math.round(x + gap * 0.35) + 1).reduce((a, u) => (long(u) > long(a) ? u : a))
    if (long(stem) < low + gap) return 0
    const count = (u: number) => {
      let [n, on] = [0, 0]
      for (let y = from; y < Math.min(h, long(stem) + gap * 0.3); y++) {
        on = b[y * w + u] ? on + 1 : 0
        if (on === Math.max(2, Math.round(gap * 0.12))) n++
      }
      return n
    }
    return 0.5 ** Math.max(count(Math.round(stem - gap * 0.35)), count(Math.round(stem + gap * 0.35)))
  }
  const text: string[][] = []
  for (const k of range(cuts.length - 1)) {
    const own = cols.filter(c => c.x > cuts[k] && c.x < cuts[k + 1])
    if (!own.length) continue
    const long = own.map(c => beats(c.x))
    if (long.every(Boolean) && Math.abs(long.reduce((p, q) => p + q) - meter) < 0.01) own.reduce((at, c, i) => ((c.at = at), at + long[i]), 0)
    else for (const c of own) c.at = ((c.x - own[0].x) / (cuts[k + 1] - own[0].x)) * meter // 符干看不出来，就按间距估
    const size = (c: (typeof cols)[0]) => Math.max(...c.notes.map(n => n.fret.length))
    const fine = own.some((c, i) => i && Math.round(c.at * 4) - Math.round(own[i - 1].at * 4) < size(own[i - 1])) ? 8 : 4
    const rows = ys.map(() => Array<string>(meter * fine).fill('-'))
    let free = 0
    for (const c of own) {
      const at = Math.min(meter * fine - size(c), Math.max(free, Math.round(c.at * fine)))
      for (const n of c.notes) rows[n.line].splice(at, n.fret.length, ...n.fret)
      free = at + size(c)
    }
    text.push(rows.map(r => r.join('')))
  }
  return range(0, text.length, 2).map(i => [...(ys.length === 6 ? 'eBGDAE' : 'AECG')].map((n, r) => `${n}|${text.slice(i, i + 2).map(t => t[r]).join('|')}|`).join('\n'))
}

// ---------- 简谱 ----------


/** 一行简谱：数字、上下的点、下划线、附点、延长线、小节线。floor 是下面一行字的上沿 */
async function readJianpu(read: Reader, g: Gray, b: Uint8Array, row: Row, floor: number): Promise<{ text: string; xs: number[] } | null> {
  const t = tall(row)
  const area = { x0: 0, y0: Math.max(0, row.y0 - t), x1: g.w, y1: Math.min(g.h, Math.max(row.y1, floor)) }
  const whole = blobs(b, g.w, area)
  const first = whole.filter(o => cy(o) > row.y0 && cy(o) < row.y1 && tall(o) > t * 0.2 && tall(o) > wide(o) * 1.1 && wide(o) > tall(o) * 0.2)
  if (first.length < 3) return null
  const H = first.map(tall).sort((p, q) => p - q)[Math.floor(first.length * 0.3)] // 偏小的那些才是单个数字，大的是和下划线粘在一起了
  const Y = mid(first.map(o => o.y0)) + H / 2
  // 从数字的上沿、下沿切开：照片一糊，点和下划线会跟数字粘住
  const [up0, low0] = [Math.round(Y - H * 0.58), Math.round(Y + H * 0.58)]
  const bars = whole.filter(o => wide(o) < H * 0.35 && tall(o) > H * 1.25 && Math.abs(cy(o) - Y) < H * 0.6)
  const figs = blobs(b, g.w, { ...area, y0: up0, y1: low0 }).filter(o => !bars.some(l => l.x0 < o.x1 && l.x1 > o.x0) && tall(o) > H * 0.75 && tall(o) > wide(o) * 1.05 && wide(o) > tall(o) * 0.2).sort((p, q) => p.x0 - q.x0)
  if (figs.length < 3) return null
  const all = [...blobs(b, g.w, { ...area, y1: up0 }), ...whole.filter(o => o.y0 >= up0 && o.y1 <= low0), ...blobs(b, g.w, { ...area, y0: low0 })]
  const names = await read.each(g, figs, '01234567')
  const flat = all.filter(o => wide(o) > H * 0.35 && tall(o) < H * 0.25)
  const dots = all.filter(o => Math.max(wide(o), tall(o)) < H * 0.35 && Math.min(wide(o), tall(o)) > H * 0.08 && wide(o) < tall(o) * 1.8 && tall(o) < wide(o) * 1.8)
  const sharp = all.filter(o => tall(o) > H * 0.35 && tall(o) < H * 0.95 && cy(o) < Y && wide(o) > H * 0.15 && wide(o) < H * 0.7 && !figs.some(f => f.x0 < o.x1 && f.x1 > o.x0) && figs.some(f => f.x0 - o.x1 > -2 && f.x0 - o.x1 < H * 0.3))
  const signs = sharp.length ? await read.each(g, sharp, '#b') : []
  const toks: [number, string][] = []
  const xs: number[] = []
  figs.forEach((f, i) => {
    if (!names[i]) return
    const x = cx(f)
    const own = (o: Box) => Math.abs(cx(o) - x) < H * 0.35
    // 数字下面一列一列看：两侧有几道横杠就是几条下划线，正中间比两侧多出来的是低音点（照片里点和线常粘着）
    const runs = (u: number) => {
      const out: number[] = []
      let on = 0
      for (let y = low0; y <= Math.min(area.y1, low0 + H * 1.1); y++) {
        if (y < area.y1 && b[y * g.w + Math.round(u)]) on++
        else {
          if (on > H * 0.04) out.push(on)
          on = 0
        }
      }
      return out
    }
    const [l, c, m] = [x - H * 0.16, x, x + H * 0.16].map(runs)
    const lines = (l.length <= m.length ? l : m).filter(n => n < H * 0.35)
    const under = flat.filter(o => cy(o) > low0 - 1 && cy(o) < low0 + H && o.x0 < x && o.x1 > x)
    const total = (a: number[]) => a.reduce((s, n) => s + n, 0)
    const low = c.length > lines.length || total(c) > total(lines) + H * 0.12
    const side = dots.filter(o => o.x0 > f.x1 - 1 && o.x0 < f.x1 + H * 0.6 && cy(o) > f.y0 && cy(o) < f.y1 + H * 0.1)
    const up = dots.filter(o => own(o) && cy(o) < up0 + 1 && cy(o) > up0 - H * 0.8).length
    const down = low ? 1 : 0
    const sign = sharp.findIndex(o => f.x0 - o.x1 > -2 && f.x0 - o.x1 < H * 0.3)
    toks.push([x, (signs[sign] ?? '') + names[i] + "'".repeat(up) + ','.repeat(down) + '_'.repeat(Math.min(2, Math.max(lines.length, under.length))) + (side.length === 1 ? '.' : '')])
    if (names[i] !== '0') xs.push(x)
  })
  for (const o of flat) if (Math.abs(cy(o) - Y) < H * 0.3 && wide(o) < H * 2) toks.push([cx(o), '-'])
  for (const o of bars) toks.push([cx(o), '|'])
  return { text: toks.sort((p, q) => p[0] - q[0]).map(p => p[1]).join(' '), xs }
}

// ---------- 和弦、歌词 ----------

export function rowsOf(items: Item[]): Row[] {
  const rows: Row[] = []
  for (const it of [...items].sort((p, q) => cy(p) - cy(q))) {
    const r = rows.find(r => Math.abs(mid(r.items.map(cy)) - cy(it)) < Math.min(mid(r.items.map(tall)), tall(it)) * 0.45)
    if (!r) {
      rows.push({ x0: it.x0, y0: it.y0, x1: it.x1, y1: it.y1, items: [it] })
      continue
    }
    r.items.push(it)
    r.x0 = Math.min(r.x0, it.x0)
    r.x1 = Math.max(r.x1, it.x1)
    r.y0 = Math.min(r.y0, it.y0)
    r.y1 = Math.max(r.y1, it.y1)
  }
  for (const r of rows) r.items.sort((p, q) => p.x0 - q.x0)
  return rows.sort((p, q) => p.y0 - q.y0)
}

/** 一块字能不能整个拆成和弦，连在一起的 DmG7C 也拆开。拆不了返回 null */
function chordsIn(it: Item): Char[] | null {
  const cs = it.chars.filter(c => !' |｜,.，。、-—'.includes(c.c)).map(c => ({ ...c, c: ({ c: 'C', '♯': '#', '♭': 'b', '＃': '#', '（': '(', '）': ')' } as Record<string, string>)[c.c] ?? c.c }))
  let s = str(cs)
  const out: Char[] = []
  for (let at = 0; s; ) {
    if (/^[mn1l|]/i.test(s)) [s, at] = [s.slice(1), at + 1] // 两个和弦挨太近，中间多认出半个字
    const m = /^[A-G][#b]?(?:rn|n(?!o)|maj|min|m|M|sus|add|dim|aug|[2-79]|1[13]|\+|°|\/[A-G][#b]?)*/.exec(s)?.[0]
    if (!m) return null
    const name = m.replace(/rn|n(?!$|\w*j)/, 'm').replace(/^([A-G][#b]?)n$/, '$1m')
    if (!simple(name)) return null
    out.push({ c: name, x: cs[at].x })
    at += m.length
    s = s.slice(m.length)
  }
  return out.length ? out : null
}

/** 和弦按位置插进歌词："[C]一闪一闪[F]亮晶晶" */
function weave(chords: Char[], words: Char[]): string {
  words = words.filter(c => !'[]'.includes(c.c))
  const step = mid(words.slice(1).map((c, i) => c.x - words[i].x)) || 20
  const slots = chords.map(({ x }) => {
    if (!words.length || x > words.at(-1)!.x + step * 1.2) return words.length
    let i = words.reduce((a, c, k) => (Math.abs(c.x - x) < Math.abs(words[a].x - x) ? k : a), 0)
    if (/[\w']/.test(words[i].c)) { // 英文别把单词劈开：落在前半截算这个词，后半截算下一个
      let [a, b] = [i, i]
      while (/[\w']/.test(words[a - 1]?.c ?? '')) a--
      while (/[\w',.!?]/.test(words[b]?.c ?? '')) b++
      i = i - a > (b - a) * 0.65 ? Math.min(words.length, b + 1) : a
    }
    return i
  })
  return range(words.length + 1).map(i => chords.filter((_, k) => slots[k] === i).map(c => `[${c.c}]`).join('') + (words[i]?.c ?? '')).join('')
}

/** 一行字连起来，断开的英文之间补上空格 */
const sentence = (r: Row): Char[] => r.items.flatMap(it => [{ c: ' ', x: it.x0 }, ...it.chars]).filter((c, i, a) => c.c !== ' ' || (/[\w,.!?']/.test(a[i - 1]?.c ?? '') && /\w/.test(a[i + 1]?.c ?? '')))

// ---------- 合起来 ----------

/** 认一张图。可能同时有几种谱，最像主角的排在前面；一种都没有就抛出说明 */
export async function readSheet(read: Reader, photo: Gray, tick: (done: number) => void = () => {}): Promise<Found[]> {
  const g = straighten(enlarge(photo))
  const b = ink(g)
  tick(0.1)
  const lines = staves(g)
  const items = await read.all(g, n => tick(0.2 + n * 0.6), i => lines.some(s => cy(i) > s.ys[0] - s.gap * 0.6 && cy(i) < s.ys.at(-1)! + s.gap * 0.6 && cx(i) > s.x0 - s.gap * 2 && cx(i) < s.x1 + s.gap))
  // 单个字母的和弦，找字那步常漏掉：有和弦的那些行，从像素里再补一遍
  const lost = rowsOf(items).filter(r => r.items.filter(chordsIn).length > r.items.length * 0.6).flatMap(r => {
    const t = tall(r)
    return blobs(b, g.w, { x0: 0, y0: r.y0, x1: g.w, y1: Math.min(g.h, r.y1) }).filter(o => tall(o) > t * 0.45 && wide(o) > t * 0.25 && wide(o) < t && !r.items.some(i => i.x0 < o.x1 + 2 && i.x1 > o.x0 - 2)).map(o => ({ ...o, cut: true, row: r }))
  })
  const letters = lost.length ? await read.each(g, lost, 'ABCDEFG') : []
  lost.forEach((o, i) => letters[i] && items.push({ x0: o.x0, x1: o.x1, y0: o.row.y0, y1: o.row.y1, chars: [{ c: letters[i], x: cx(o) }] }))
  const rows = rowsOf(items)
  const text = (r: Row) => str(r.items.flatMap(i => i.chars)).replaceAll(' ', '')
  const chords = rows.map(r => {
    const got = r.items.map(chordsIn)
    return got.filter(Boolean).length > r.items.length * 0.6 ? got.flatMap(c => c ?? []) : null
  })
  const nums = rows.map((r, i) => !chords[i] && text(r).replace(/[0-9iIl|｜—一\-–_三二上土士⊥丄工±.·:：]/g, '').length <= text(r).length * 0.2 && (text(r).match(/[0-7il|]/gi)?.length ?? 0) > 1 && !/[=/]/.test(text(r)))
  // 歌词是中文就只要中文行，线谱上的 X、横杠（认成「一」「口」）不会混进来
  const han = rows.filter(r => /[\u4e00-\u9fff]{3}/.test(text(r))).length
  const words = han > rows.filter((r, i) => !chords[i] && /[a-z]{4}/i.test(text(r))).length ? /[\u4e00-\u9fff]/ : /[\u4e00-\u9fff]|[a-z]{2}/i
  const lyric = rows.map((r, i) => !chords[i] && !nums[i] && words.test(text(r).replace(/[x×oq]{2,}|[一二三口日工土□丨]/gi, '')) && !/[:：=@©]|www|http|\.com|公众号|微信|微博|淘宝|优酷|youku|qq群|扫码|^[x\d]+$|^[(（【[]?(前奏|间奏|尾奏|主歌|副歌|verse|chorus|intro|bridge|outro)/i.test(text(r)))

  // 开头：歌名是最上面字最大的一行，再找速度、拍号、调
  const start = Math.min(...rows.filter((_, i) => chords[i] || nums[i]).map(r => r.y0), ...lines.map(s => s.ys[0]))
  const above = rows.filter(r => r.y0 < start)
  const all = above.map(text).join(' ')
  const big = above.flatMap(r => r.items).filter(i => /[\u4e00-\u9fff]|[a-z]{2}/i.test(str(i.chars)) && !/[:：=@/]|\.com|tuning|moderate/i.test(str(i.chars)))
  const size = Math.max(0, ...big.map(tall))
  const title = above.find(r => r.items.some(i => big.includes(i) && tall(i) === size))
  const name = title && str(sentence({ ...title, items: title.items.filter(i => tall(i) > size * 0.75) })).replace(/[[\]【】《》]/g, '').trim().slice(0, 24)
  const pace = /(?:=|tempo[:：]?|bpm[:：]?|速度[:：]?)\s*(\d{2,3})(?!\d)/i.exec(all.replace(/1=\S/g, ' ').replace(/(\d{2,3})(?=[2-6]\/[48])/g, '$1 '))?.[1]
  const timing = /([2-6])\/([48])/.exec(all)
  let meter = timing ? +timing[1] / (timing[2] === '8' ? 2 : 1) : 4
  const key = /1=([#b♯♭]?[A-G][#b♯♭]?)/.exec(all)?.[1]
  const heading = () => [name && `歌名：${name}`, pace && `速度：${pace}`, `拍号：${Math.ceil(meter)}/4`].filter(Boolean).join('\n')

  const found: Found[] = []
  const five = lines.filter(s => s.ys.length === 5).length
  const tabs: string[] = []
  for (const s of lines) if (s.ys.length !== 5) tabs.push(...await readStaff(read, g, b, s, Math.ceil(meter)))
  tick(0.9)

  const tune: string[] = []
  for (const [i, r] of rows.entries()) {
    if (!nums[i]) continue
    const next = rows.find(q => cy(q) > r.y1)
    const got = await readJianpu(read, g, b, r, next ? next.y0 : r.y1 + tall(r))
    if (!got) continue
    tune.push(got.text)
    const under = rows.find((q, k) => k > i && lyric[k])
    if (!under || under.y0 - r.y1 > tall(r) * 2 || rows.some((q, k) => nums[k] && q.y0 > r.y1 && q.y0 < under.y0)) continue
    // 每个字放到正上方的音下面，没有字的音写 _
    const words = Array<string>(got.xs.length).fill('_')
    for (const c of under.items.flatMap(i => i.chars)) if (/[\u4e00-\u9fff—–-]/.test(c.c)) words[got.xs.reduce((a, x, k) => (Math.abs(x - c.x) < Math.abs(got.xs[a] - c.x) ? k : a), 0)] = c.c.replace(/[—–-]/, '一')
    // 单独一个「一」太扁，识字模型常漏掉
    const t = tall(under)
    for (const o of blobs(b, g.w, { x0: 0, y0: Math.max(0, under.y0), x1: g.w, y1: Math.min(g.h, under.y1) })) if (wide(o) > t * 0.4 && tall(o) < t * 0.25 && Math.abs(cy(o) - cy(under)) < t * 0.25) {
      const k = got.xs.findIndex(x => Math.abs(x - cx(o)) < t * 0.4)
      if (words[k] === '_') words[k] = '一'
    }
    if (words.some(c => c !== '_')) tune.push(words.join(' '))
  }

  if (!timing) { // 没认出拍号，就数一数简谱每小节几拍，取最常见的
    const bars = tune.filter(l => /\d/.test(l)).flatMap(l => l.split('|').slice(0, -1)).map(bar => bar.trim().split(/\s+/).reduce((n, t) => n + (/\d/.test(t) ? 0.5 ** (t.split('_').length - 1) * (t.endsWith('.') ? 1.5 : 1) : t === '-' ? 1 : 0), 0))
    const beats = mid(bars)
    if (bars.length > 3 && beats >= 2 && beats <= 6) meter = Math.round(beats)
  }
  const head = heading()
  const song: string[] = []
  const busy = tune.length > 0 || lines.length > 0 // 和弦谱里夹着简谱、线谱
  rows.forEach((r, i) => {
    if (r.y0 < start) return
    if (chords[i]) {
      const next = rows.findIndex((_, k) => k > i && (chords[k] || lyric[k]))
      if (!lyric[next]) song.push(chords[i]!.map(c => c.c).join(' '))
      else song.push(weave(chords[i]!, sentence(rows[next])))
    } else if (lyric[i] && !busy && !chords[rows.findLastIndex((_, k) => k < i && (!!chords[k] || lyric[k]))]) song.push(str(sentence(r)))
  })
  const sung = song.filter(l => /\][^[]*[^\s[\]]/.test(l)).length // 和弦底下真有歌词的行
  const marks = (list: string[], re: RegExp) => list.join('').match(re)?.length ?? 0
  const all3 = { 和弦: chords.flat().filter(Boolean).length, 线谱: marks(tabs, /\d/g), 简谱: marks(tune, /[1-7]/g) }
  if (all3.和弦 > 3 || (all3.和弦 > 1 && !busy)) found.push({ kind: '和弦', head, text: song.join('\n') })
  if (all3.线谱 > 5) found.push({ kind: '线谱', head, text: tabs.join('\n\n') })
  if (all3.简谱 > 5 && all3.简谱 > all3.线谱 * 0.3) found.push({ kind: '简谱', head, text: (key ? `1=${key}\n` : '') + tune.join('\n') }) // 太少的是线谱上的小节号
  if (found[0]?.kind === '和弦' && (sung < (busy ? 2 : 1) || sung < song.length * 0.4)) found.push(found.shift()!) // 没有歌词的和弦名，多半是线谱上面顺带标的
  tick(1)
  if (found.length) return found
  throw new Error(five ? '这是五线谱，暂时认不了。有和弦、六线谱或简谱的版本可以试试。' : items.length ? '认出了字，但没找到和弦、线谱或简谱。' : '没看清。把谱子摆平，光线亮一点，拍满画面再试一次。')
}
