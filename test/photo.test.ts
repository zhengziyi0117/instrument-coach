import { decode } from 'fast-png'
import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { beforeAll, expect, test } from 'vitest'
import { BAND } from '../src/instruments'
import { Reader, readSheet, type Found, type Gray } from '../src/photo'
import { fromText } from '../src/sheet'

// 看图认谱：四张自己排的谱，清楚的认一遍，再弄成“手机拍的”认一遍（歪、近大远小、一边暗、有噪点）
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmBinary = readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm') as never

let read: Reader
beforeAll(async () => {
  read = await Reader.open(['det.onnx', 'rec.onnx', 'chars.txt'].map(n => new Uint8Array(readFileSync(`public/models/${n}`)).buffer))
})

function open(name: string): Gray {
  const p = decode(readFileSync(`test/sheets/${name}.png`))
  const c = p.data.length / p.width / p.height
  return { w: p.width, h: p.height, d: Uint8Array.from({ length: p.width * p.height }, (_, i) => p.data[i * c]) }
}

function snap(g: Gray): Gray {
  const [w, h] = [Math.round(g.w * 1.5), Math.round(g.h * 1.5)]
  let seed = 7
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 16
  const d = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [u, v] = [x / w - 0.5, y / h - 0.5]
    const k = 1.16 - 0.08 * v // 上面离得远，小一点
    const i = Math.floor((u * k + 0.5) * g.w)
    const j = Math.floor((v * k + 0.045 * u + 0.5) * g.h)
    const page = i >= 0 && j >= 0 && i < g.w && j < g.h
    d[y * w + x] = Math.max(0, Math.min(255, (page ? 30 + g.d[j * g.w + i] * 0.8 : 90) * (0.85 - 0.45 * u) + noise()))
  }
  return { w, h, d }
}

const uke = BAND.ukulele
const song = (f: Found) => fromText(uke, `${f.head}\n\n${f.text}`)
const cases: [string, (f: Found[]) => void][] = [
  ['和弦谱', ([f]) => {
    expect([f.kind, song(f).title, song(f).bpm]).toEqual(['和弦', '送别', 76])
    expect(f.text.replace(/[，。,. ]/g, '')).toBe('[C]长亭外[C]古道边\n[F]芳草碧连[C]天\n[C]晚风拂柳[Am]笛声残\n[Dm]夕阳山[G7]外[C]山\n[F]天之涯[C]地之角\n[Am]知交半[Dm]零[G]落\n[C]一壶浊酒[Am]尽余欢\n[Dm]今宵别[G7]梦[C]寒')
  }],
  ['简谱', ([f]) => {
    expect(f.kind).toBe('简谱')
    const s = song(f)
    expect(s.events.map(e => Math.max(...uke.pitches(e.frets)) % 12)).toEqual([9, 6, 9, 2, 11, 2, 9, 9, 2, 4, 6, 4, 2, 4, 9, 6, 9, 2, 1, 11, 2, 9, 9, 4, 6, 7, 1, 2]) // D 调：5 3 5 1' 6 1' 5 …
    expect(s.words.map(w => w.text).join('')).toBe('长亭外古道边芳草碧连天晚风拂柳笛声残夕阳山外山')
    expect(s.end).toBe(32) // 八小节，每小节四拍：下划线、附点、延长线都没漏
  }],
  ['四线谱', ([f]) => {
    expect(f.kind).toBe('线谱')
    const s = song(f)
    expect(s.events.map(e => e.frets.map(n => (n < 0 ? '' : n)).join('.'))).toEqual(['.0..', '.0..', '..3.', '..3.', '...0', '...0', '..3.', '..1.', '..1.', '..0.', '..0.', '.2..', '.2..', '.0..', '0.0.0.0', '0.0.0.3', '...3', '...2', '...0', '..3.', '...5', '...7', '...10', '...12', '...7', '...5'])
    expect(s.events.slice(14, 20).map(e => e.b - 16)).toEqual([0, 1, 2, 2.5, 3, 3.5]) // 半拍是从符干上的横杠看出来的
  }],
  ['弹唱谱', ([f]) => {
    expect([f.kind, song(f).meter]).toEqual(['和弦', 3])
    expect(f.text.match(/\[.*?\]/g)!.join('')).toBe('[C][G7][G7][C][C][F][C][C]')
    expect(f.text.replace(/\[.*?\]|\s/g, '')).toBe('祝你生日快乐'.repeat(4))
  }],
]
for (const [name, check] of cases) {
  test(name, async () => check(await readSheet(read, open(name))))
  test(`${name}，手机拍的`, async () => check(await readSheet(read, snap(open(name)))))
}
test('不是谱子的图会说清楚', async () => {
  await expect(readSheet(read, { w: 400, h: 300, d: new Uint8Array(120000).fill(230) })).rejects.toThrow('没看清')
})
