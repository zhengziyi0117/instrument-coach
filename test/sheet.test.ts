import { Midi } from '@tonejs/midi'
import { expect, test } from 'vitest'
import { simple, spell } from '../src/chords'
import { BAND } from '../src/instruments'
import { four, fromText, fromTune, lesson, readMidi, type Song } from '../src/sheet'

const uke = BAND.ukulele
const from = (text: string, per = 4, easy = false) => fromText(uke, text, per, easy)
const names = (s: Song) => s.events.map(e => e.name).filter((n, i, a) => n !== a[i - 1]).join(' ')
const got = (s: Song) => s.events.map(e => [e.b, e.name || Math.max(...uke.pitches(e.frets))])
const frets = (s: Song) => s.events.map(e => [e.b, e.frets])

for (const x of Object.values(BAND))
  test(`${x.title}：课程、和弦、转谱`, () => {
    const n = x.open.length
    expect([x.names.length, x.tones.length]).toEqual([n, n])
    x.lessons.forEach((l, i) => {
      const s = lesson(x, i)
      expect(s.events.length, l.title).toBeGreaterThan(8)
      expect(s.events.at(-1)!.b).toBeLessThan(s.end)
      expect(s.events.every((e, i) => !i || e.b > s.events[i - 1].b), `${l.title}：一下一下往后排`).toBe(true)
      expect(s.notes).toEqual([])
      expect(s.events.every(e => e.frets.some(f => f >= 0) && e.frets.length === n && e.fingers.length === n), l.title).toBe(true)
    })
    // 按法真的由和弦内音组成（9 和弦的根音可弹可不弹），手指没标错
    for (const c of [...x.chords(), ...'C F G7 C#m Ab F# Bbm7 Gsus4 Dadd9 Edim Csus2 G#m D/F# Caug Am7 Ebmaj7'.split(' ')]) {
      const d = x.find(c)
      if (!d && x.keyed) continue // 有的键乐器没有升降音，弹不了的和弦会换调或跳过
      const [root, kind] = spell(c)!
      const want = [0, ...kind].map(i => (root + i) % 12)
      expect(d && x.pitches(d.frets).every(p => p < 0 || want.includes(p % 12)), c).toBe(true)
      d!.frets.forEach((f, i) => {
        const g = d!.fingers[i]
        expect(g < x.fingers.length && f <= (x.keyed ? 0 : x.topFret), c).toBe(true)
        if (f > (x.keyed ? 99 : 0)) expect(g, c).toBeGreaterThan(0)
        if (f < (x.keyed ? 0 : 1)) expect(g, c).toBe(0)
      })
    }
    for (const src of ['[C]一闪[F]亮晶[G7]晶[C]呀', '[E]a[B]b[C#m]c[A]d', "1=D 4/4\n1 1 5 5 6 6 5 - #4 b7 1' 5,", 'e|-0-----0-|\nB|-1---1---|\nG|-0-0-----|\nD|-2-------|\nA|-3-------|\nE|---------|', 'A|--0-3-|\nE|-0----|\nC|------|\nG|------|', 'G|--2-|\nD|----|\nA|----|\nE|-0--|']) {
      const s = fromText(x, src)
      expect(s.events.length > 1 && s.events.every(e => e.frets.some(f => f >= 0)), src).toBe(true)
    }
    expect(fromText(x, 'e|-0-----0-|\nB|-0-0---0-|\nG|-1-------|\nD|-2-------|\nA|-2-------|\nE|-0-------|').events.length, '弹不了的和弦会换调，不会悄悄丢掉').toBe(3)
  })

test('文字谱', () => {
  const a = from('歌名：小星星\n速度：80\n[C]一闪一闪[F]亮晶[C]晶\n[Verse]\n[F]满天[C]都是[G7]小星[C]星')
  expect([a.title, a.bpm, a.end, a.notes]).toEqual(['小星星', 80, 28, []])
  expect(names(a)).toBe('C F C F C G7 C')
  expect(a.words.map(w => w.text).join('')).toBe('一闪一闪亮晶晶满天都是小星星')
  expect(from('[C]一闪一闪[F]亮晶[C]晶', 0).end).toBe(7)
  const c = from('C       F   C\n一闪一闪亮晶晶\n\nAm  G7\nhello my friend')
  expect(names(c)).toBe('C F C Am G7')
  expect(c.words.filter(w => w.b >= 4 && w.b < 8).map(w => w.text)).toEqual(['亮', '晶'])
  expect(names(from('C | Am | F | G7'))).toBe('C Am F G7')
  expect(from('[C]a[Cxyz]b').notes.length).toBe(1)
  expect(from('今天天气不错').events).toEqual([])
  expect(from('').events).toEqual([])
})

test('线谱', () => {
  expect(frets(from('A|--------|0---0---|\nE|----3-3-|--------|\nC|0-0-----|--------|\nG|--------|--------|'))).toEqual([[0, [-1, 0, -1, -1]], [1, [-1, 0, -1, -1]], [2, [-1, -1, 3, -1]], [3, [-1, -1, 3, -1]], [4, [-1, -1, -1, 0]], [6, [-1, -1, -1, 0]]])
  expect(frets(from('A|-0-2-3-5-|-3-------|\nE|---------|---------|\nC|---------|-0-------|\nG|---------|---------|'))).toEqual([[0, [-1, -1, -1, 0]], [1, [-1, -1, -1, 2]], [2, [-1, -1, -1, 3]], [3, [-1, -1, -1, 5]], [4, [-1, 0, -1, 3]]])
  const six = from('小小的城\nC\ne|-0-----0-|\nB|-1---1---|\nG|-0-0-----|\nD|-2-------|\nA|-3-------|\nE|---------|')
  expect(got(six)).toEqual([[0, 'C'], [1, 67], [2, 72], [3, 76]])
  expect(six.title).toBe('小小的城')
  expect(from('e|-0-|\nB|-1-|\nG|-0-|').events).toEqual([])
  expect(got(from('G|---0-|\nD|-----|\nA|-3---|\nE|-----|'))).toEqual([[0, 60], [2, 67]])
  expect(from('A|-0-|\nD|-1-|\nG|-0-|\nC|-0-|').events).toEqual([])
})

test('线谱里挨着的数字和歌词', () => {
  const at = (row: string) => from(`A|${row}|\nE|--------|\nC|--------|\nG|--------|`).events.map(e => e.frets[3])
  expect(at('33--5353')).toEqual([3, 3, 5, 3, 5, 3]) // 琴上没有 33 品
  expect(at('12--10--')).toEqual([12, 10])
  expect(at('00--155-')).toEqual([0, 0, 1, 5, 5])
  const s = from('A|0-0-0-0-|\nE|--------|\nC|--------|\nG|--------|\n长 _ 亭 外\n\nA|3---3---|\nE|--------|\nC|--------|\nG|--------|\n古道')
  expect(s.words.map(w => `${w.b}${w.text}`)).toEqual(['0长', '2亭', '3外', '4古', '6道'])
})

test('四线谱分尤克里里和贝斯', () => {
  const uk = '歌名：x\n\nA|--0-|\nE|1---|\nC|----|\nG|---3|\n\nA|--0-|\nE|1---|\nC|----|\nG|---3|'
  const bs = uk.replace(/^A\|/gm, 'g|').replace(/^E\|/gm, 'D|').replace(/^C\|/gm, 'A|').replace(/^G\|/gm, 'E|').replaceAll('g|', 'G|')
  expect([four(uk, 'GDAE'), four(bs, 'AECG'), four(uk, 'AECG'), four(bs, 'GDAE')]).toEqual([bs, uk, uk, bs])
  expect(fromText(BAND.bass, bs).events.map(e => e.frets)).toEqual(from(uk).events.map(e => e.frets)) // 自己的谱照弹，品一样
  const six = 'e|-0-|\nB|-1-|\nG|-0-|\nD|-2-|\nA|-3-|\nE|---|'
  expect([four(six, 'AECG'), four(six, 'GDAE')]).toEqual([six, six])
})

test('换调', () => {
  expect(['Cadd11', 'Am9', 'Cmaj9', 'Cmaj', 'G/B', 'E5', 'Hello', 'Add', 'C4', 'Bad'].map(simple)).toEqual(['C', 'Am7', 'Cmaj7', 'C', 'G/B', 'E', '', '', '', ''])
  expect(names(from('[E]a[B]b[C#m]c[A]d'))).toBe('E B C#m A')
  expect(names(from('[E]a[B]b[C#m]c[A]d', 4, true))).toBe('C G Am F')
  expect(names(from('[C]a[Am]b[F]c[G7]d', 4, true))).toBe('C Am F G7')
})

test('简谱', () => {
  const s = from("1=D 3/4 ♩=96\n1 5_ 5_ 6 - | 1' 0 5. #4\n一闪一闪")
  expect(got(s)).toEqual([[0, 62], [1, 69], [1.5, 69], [2, 71], [4, 74], [6, 69], [7.5, 68]])
  expect([s.meter, s.bpm, s.end, s.words.map(w => w.b)]).toEqual([3, 96, 9, [0, 1, 1.5, 2]])
  expect(got(from('1=G\n(5) 1 【1】 5, 3')).map(n => n[1])).toEqual([62, 67, 79, 62, 71])
  expect(got(from('1=E\n1 2 3 4 5', 4, true)).map(n => n[1])).toEqual([60, 62, 64, 65, 67])
  expect(from('C       F   C\n1 1 5 5 6 6 5 -\n一闪一闪亮晶晶').end).toBe(12)
  const k = BAND.kalimba // 琴键上刻的就是简谱数字，不管 1 等于什么，谱上写几就弹几
  expect(fromText(k, "1=bB\n1 1 5 5 6 6 5 1'").events.map(e => k.tones[e.frets.indexOf(0)])).toEqual(['1', '1', '5', '5', '6', '6', '5', "1'"])
})

test('MIDI', () => {
  const m = new Midi() // 伴奏轨 + 旋律轨（高两个八度，要能移下来）
  m.header.setTempo(100)
  const back = m.addTrack()
  ;[48, 48, 53, 48].forEach((p, i) => [0, 4, 7].forEach(d => back.addNote({ midi: p + d, ticks: i * 480, durationTicks: 480 })))
  const lead = m.addTrack()
  lead.channel = 1
  ;[84, 86, 88, 89, 91, 93].forEach((p, i) => lead.addNote({ midi: p, ticks: i * 480, durationTicks: 480 }))
  const t = readMidi(m.toArray(), '测试')
  expect([t.title, Math.round(t.bpm), t.meter]).toEqual(['测试', 100, 4])
  expect(got(fromTune(uke, t))).toEqual([[0, 60], [1, 62], [2, 64], [3, 65], [4, 67], [5, 69]])
  expect(() => readMidi(new Uint8Array([1, 2, 3]))).toThrow('读不了')
  expect(() => readMidi(m.toArray().slice(0, 60))).toThrow()
})
