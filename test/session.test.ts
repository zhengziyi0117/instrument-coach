import { expect, test } from 'vitest'
import { range } from '../src/chords'
import { Ear } from '../src/ear'
import { BAND } from '../src/instruments'
import { Session } from '../src/session'
import { fromText, lesson, type Song } from '../src/sheet'
import { dice, render } from './render'

// 整套走一遍：拼出来的琴声 → 耳朵 → 练习判定
function play(kind: keyof typeof BAND, song: Song, follow = false, speed = 1) {
  const inst = BAND[kind]
  const ear = new Ear(inst)
  const s = new Session(song, inst, ear, follow, speed)
  ear.onHit = h => s.heard(h)
  const rng = dice(1)
  let queue = new Float32Array(0)
  const wait = (sec: number) => {
    for (let t = 0; t < sec; t += 1 / 60) {
      const x = queue.slice(0, 800)
      queue = queue.slice(800)
      ear.feed(Float32Array.from({ length: 800 }, (_, i) => (x[i] ?? 0) + rng.between(-0.0006, 0.0006)))
      s.step(1 / 60)
    }
  }
  const hit = (frets: number[], gain = 1, sec = 9) => { // 重新拨弦会盖掉前一次的余音。sec：响多久就被闷住
    const add = render(inst, frets, gain).map((v, i) => v * Math.min(1, Math.exp((sec * 48000 - i) / 300)))
    queue.forEach((v, i) => (add[i] += v * 0.25 * Math.exp(-i / 4000)))
    queue = add
  }
  return { s, wait, hit }
}

for (const kind of Object.keys(BAND) as (keyof typeof BAND)[])
  test.concurrent(`${BAND[kind].title}：每课都能弹对，不出声不往下走`, async () => {
    const inst = BAND[kind]
    inst.lessons.forEach((l, i) => {
      const song = lesson(inst, i)
      const { s, wait, hit } = play(kind, song)
      wait(1)
      expect(s.idx, '不出声').toBe(0)
      for (const e of song.events) {
        hit(e.frets)
        wait(0.7)
      }
      expect(s.marks.filter(m => m === 'good').length, l.title).toBe(song.events.length)
      expect(s.over && s.result().score, l.title).toBe(100)
    })
  })

test('说得出哪里不对', () => {
  const { s, wait, hit } = play('ukulele', lesson(BAND.ukulele, 0))
  wait(0.5)
  const said = (fr: number[]) => {
    hit(fr)
    wait(1.5)
    return s.note.text
  }
  expect(said([0, 0, 0, 0])).toMatch(/^1 弦没按实/)
  expect(said([0, 0, 0, 2])).toMatch(/^1 弦按到第 2 格/)
  expect(said([2, 0, 1, 0])).toContain('F')
  expect(s.idx).toBe(0)
  said([0, 0, 0, 3])
  expect([s.idx, s.marks[0]]).toEqual([1, 'fixed'])
})

test('跟节奏：准时、晚了、没弹', () => {
  const song = lesson(BAND.ukulele, 2)
  const run = (late: number, silent = false) => {
    const { s, wait, hit } = play('ukulele', song, true)
    const beat = 60 / song.bpm
    wait(song.meter * beat + late)
    for (const _ of song.events) {
      if (!silent) hit(s.song.events[Math.min(s.idx - (late >= 0 ? 1 : 0), song.events.length - 1)].frets)
      wait(beat)
    }
    wait(3)
    return s
  }
  expect(run(0).result().score).toBeGreaterThanOrEqual(95)
  expect(run(0.25).marks.filter(m => m === 'late').length).toBeGreaterThanOrEqual(song.events.length - 2)
  expect(run(0, true).marks.every(m => m === 'miss')).toBe(true)
})

test('导入的谱能弹对', () => {
  for (const kind of Object.keys(BAND) as (keyof typeof BAND)[])
    for (const text of ['C   Am\n你好 世界\nF   G7\n一二 三四', '1=C 4/4\n1 2 3 5 | 6 5 3 1 -']) {
      const song = fromText(BAND[kind], text)
      const { s, wait, hit } = play(kind, song)
      wait(0.5)
      for (const e of song.events) {
        hit(e.frets)
        wait(0.7)
      }
      expect(s.marks.filter(m => m === 'good').length, `${kind} ${text}`).toBe(song.events.length)
    }
})

test('从中间开始弹', () => {
  const song = lesson(BAND.ukulele, 2)
  const n = song.events.length
  const { s, wait, hit } = play('ukulele', song)
  const go = (from: number, to = n) => song.events.slice(from, to).forEach(e => {
    hit(e.frets)
    wait(0.7)
  })
  s.seek(n - 3)
  expect([s.idx, s.b, s.now]).toEqual([n - 3, song.events[n - 3].b, song.events[n - 3]])
  go(n - 3)
  expect([s.over, s.result().score, s.result().part]).toEqual([true, 100, true]) // 只算弹了的，但标明不完整

  s.seek(0)
  expect([s.over, s.marks.join(''), s.result().chords]).toEqual([false, '', {}])
  go(0, 4)
  s.seek(2) // 往回退两下重弹，前面的成绩还在
  expect(s.marks.slice(0, 5)).toEqual(['good', 'good', '', '', ''])
  go(2)
  expect([s.over, s.result().score, s.result().part]).toEqual([true, 100, false])
})

test('跟节奏从中间开始，先数一小节', () => {
  const song = lesson(BAND.ukulele, 2)
  const beat = 60 / song.bpm
  const { s, wait, hit } = play('ukulele', song, true)
  s.seek(5)
  expect([s.ready, s.b, s.now]).toEqual([true, song.events[5].b - song.meter, song.events[5]])
  wait(song.meter * beat)
  expect(s.ready).toBe(false)
  for (const e of song.events.slice(5)) {
    hit(e.frets)
    wait(beat)
  }
  wait(2)
  expect(s.marks.slice(0, 5)).toEqual(Array(5).fill('skip'))
  expect(s.marks.slice(5).every(m => m === 'good')).toBe(true)
})

test('手指先碰到弦再弹，也只算一下', () => { // 连着几个一样的音，多算一下就会被直接跳过
  for (const kind of Object.keys(BAND) as (keyof typeof BAND)[]) {
    const inst = BAND[kind]
    const top = inst.none().map((_, i, a) => (i === a.length - 1 ? 0 : -1)) // 最细的弦、最高的键
    for (const ms of [0, 60, 80, 100, 115]) {
      const song = { ...lesson(inst, 0), events: range(4).map(b => ({ b, frets: top, name: '', fingers: [] })) }
      const { s, wait, hit } = play(kind, song)
      wait(0.5)
      for (const n of [1, 2, 3]) {
        if (ms) hit(top, 0.03, 0.03)
        wait(ms / 1000)
        hit(top)
        wait(1.2)
        expect(s.idx, `${kind} 提前 ${ms} 毫秒碰到，第 ${n} 下`).toBe(n)
      }
    }
  }
})
