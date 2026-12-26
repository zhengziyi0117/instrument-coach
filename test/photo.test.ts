import { decode } from 'fast-png'
import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { beforeAll, expect, test } from 'vitest'
import { BAND } from '../src/instruments'
import { Reader, readSheet, rhythm, seat, type Found, type Gray } from '../src/photo'
import { fromText } from '../src/sheet'

// 看图认谱：五张自己排的谱，清楚的认一遍，再弄成“手机拍的”认一遍（歪、近大远小、一边暗、有噪点）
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
  ['弹唱四线谱', ([f]) => { // 扫弦箭头、挨着的两个 3、十六分音符、上下两段歌词
    expect([f.kind, song(f).title, song(f).bpm]).toEqual(['线谱', '小星星', 80])
    const s = song(f)
    expect(s.events.map(e => `${e.b} ` + [...e.frets].reverse().map(n => (n < 0 ? '-' : n)).join(''))).toEqual(['0 3000', '1 --0-', '2 3---', '2.5 3---', '3 3---', '4 0102', '5 0---', '5.5 0---', '6 3000', '8 0102', '9 -1--', '10 -0--', '10.5 -0--', '11 --2-', '12 2320', '13 --0-', '14 --0-', '16 3---', '16.25 3---', '16.5 0---', '16.75 0---', '17 -1--', '17.25 -1--', '17.5 -0--', '17.75 -0--', '18 --2-', '19 --0-'])
    expect(s.words.map(w => w.text).join('')).toBe('一闪一闪亮晶晶满天都是小星星')
    expect(s.words.map(w => w.b)).toEqual([0, 1, 2, 2.5, 3, 4, 5, 5.5, 6, 8, 9, 10, 10.5, 11])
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
test('一小节凑满几拍', () => {
  expect(rhythm([10, 85, 110, 160], [1, 0.5, 1, 1], 0, 200, 4, false)).toEqual([0, 1.5, 2, 3]) // 差半拍，第一个音是附点
  expect(rhythm([150], [1], 0, 200, 4)).toEqual([3]) // 弱起
  expect(rhythm([10, 40, 60, 90, 110, 140, 160, 190], [1, 0.5, 1, 0.5, 1, 0.5, 1, 0.5], 0, 210, 4, false).map(b => +(b % 1).toFixed(2))).toEqual([0, 0.67, 0, 0.67, 0, 0.67, 0, 0.67]) // 多出来，是三连音
})
test('歌词按位置坐到音上', () => {
  const at = (s: string, ...xs: number[]) => [...s].map((c, i) => ({ c, x: xs[i] }))
  expect(seat(at('长亭外', 10, 52, 98), [10, 30, 50, 100])).toBe('长 _ 亭 外')
  expect(seat(at('长亭外', 10, 20, 98), [15, 100])).toBe('长亭 外 _') // 音不够，两个字挤一个，不能丢字
})
test('不是谱子的图会说清楚', async () => {
  await expect(readSheet(read, { w: 400, h: 300, d: new Uint8Array(120000).fill(230) })).rejects.toThrow('没看清')
})
