import { readFileSync } from 'node:fs'
import type { Instrument } from '../src/instruments'

// 用真实录音拼出一次扫弦（或单音），当作麦克风听到的
const cache = new Map<string, { rate: number; data: Float32Array }>()
function wav(file: string) {
  let w = cache.get(file)
  if (!w) {
    const d = readFileSync(`public/${file}`)
    let o = 12
    let rate = 0
    let data = new Float32Array()
    while (o + 8 <= d.length) {
      const id = d.toString('ascii', o, o + 4)
      const n = d.readUInt32LE(o + 4)
      if (id === 'fmt ') rate = d.readUInt32LE(o + 12)
      if (id === 'data') data = Float32Array.from({ length: Math.min(n >> 1, Math.floor(rate * 1.5)) }, (_, i) => d.readInt16LE(o + 8 + i * 2) / 32768)
      o += 8 + n + (n & 1)
    }
    w = { rate, data }
    cache.set(file, w)
  }
  return w
}

export function render(inst: Instrument, frets: number[], gain = 1, gap = 0.016, detune: number[] = [], gains: number[] = []) {
  const out = new Float32Array(60000)
  let order = 0
  frets.forEach((f, i) => {
    if (f < 0) return
    const [file, ratio] = inst.sample(i, f + (detune[i] ?? 0) / 100)
    const { rate, data } = wav(file)
    const step = (ratio * rate) / 48000
    const o = Math.floor(order++ * gap * 48000)
    const g = gain * (gains[i] ?? 1) * 0.22
    const long = Math.min(out.length - o, Math.floor((data.length - 2) / step))
    for (let j = 0; j < long; j++) {
      const q = j * step
      const n = Math.floor(q)
      out[o + j] += (data[n] + (data[n + 1] - data[n]) * (q - n)) * g * Math.min(1, (long - j) / 7200) // 结尾渐弱，一刀切断会「啪」一声
    }
  })
  return out
}

/** 固定种子的随机数，每次跑结果一样 */
export function dice(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, between: (a: number, b: number) => a + (b - a) * next(), below: (n: number) => Math.floor(next() * n) }
}
