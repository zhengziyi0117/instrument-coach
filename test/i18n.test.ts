import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, expect, test } from 'vitest'
import { range } from '../src/chords'
import { EN } from '../src/en'
import { setLang, t } from '../src/i18n'
import { BAND } from '../src/instruments'
import library from '../src/library.json'
import { fromText, fromTune, lesson, read, show } from '../src/sheet'

const CN = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/
afterEach(() => setLang('zh'))

test('代码里要翻译的字，英文都有，占位也对得上', () => {
  const miss: string[] = []
  for (const f of readdirSync('src').filter(f => /\.tsx?$/.test(f)))
    for (const m of readFileSync(`src/${f}`, 'utf8').matchAll(/(?<![\w.])t\(((?:[^()'"]|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")*)/g))
      for (const q of m[1].matchAll(/(?<!=== )'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) {
        const key = (q[1] ?? q[2]).replaceAll('\\n', '\n')
        if (CN.test(key) && !(key in EN)) miss.push(`${f}: ${key}`)
      }
  expect(miss).toEqual([])
  const slots = (s: string) => [...new Set(s.match(/\{\d(?=[}|])/g))].sort().join()
  expect(Object.entries(EN).filter(([zh, en]) => slots(zh) !== slots(en) || CN.test(en)).map(e => e[0])).toEqual([])
})

test('切到英文，弹琴的提示里没有漏掉的中文', () => {
  setLang('en')
  for (const inst of Object.values(BAND)) {
    const said = [inst.title, inst.about, ...inst.fingers, ...inst.names, ...inst.tuneWords].map(s => t(s))
    inst.lessons.forEach((l, i) => {
      const song = lesson(inst, i)
      said.push(t(l.title), t(l.about), ...song.words.map(w => w.text))
      for (const e of song.events) said.push(inst.label(e), inst.how(e), ...range(e.frets.length).flatMap(k => ['open', 'wrong', 'weak'].flatMap(state => inst.slip(e, k, { state, fret: 1 }) ?? [])))
    })
    said.push(...fromText(inst, 'Title: x\n[C]a b [Q9]c [F#m]d\nA|--0--|\nE|--1--|', 4, true).notes, inst.where(20), inst.where(61))
    expect(said.filter(s => CN.test(s)), inst.title).toEqual([])
  }
  expect(BAND.ukulele.how(lesson(BAND.ukulele, 0).events[0])).toBe('ring finger on string 1 fret 3, strum down')
  expect(lesson(BAND.ukulele, 3).words.slice(0, 7).map(w => w.text).join(' ')).toBe('Twin- kle twin- kle lit- tle star')
  expect(t('练了 {0} 天，一共 {1} 遍', 1, 3)).toBe('1 day, 3 sessions')
})

test('自带的老歌：每件乐器都能弹，拍子对得上小节，和弦、旋律可以换', () => {
  expect(new Set(library.map(s => s.title)).size).toBe(library.length)
  for (const s of library) {
    const tune = read(s)
    expect(tune.notes.length, s.title).toBeGreaterThan(15)
    expect(tune.notes.every(([b], i) => !i || b > tune.notes[i - 1][0]), s.title).toBe(true)
    for (const x of Object.values(BAND))
      for (const solo of [false, true]) {
        const song = fromTune(x, tune, true, solo)
        expect(song.events.length, `${s.title} ${x.title}`).toBeGreaterThan(5)
        expect(song.events.every(e => e.b < song.end && x.on(e.frets).length > 0), `${s.title} ${x.title}`).toBe(true)
        if (!solo && !x.keyed) expect(song.notes.join(), `${s.title} ${x.title}`).not.toContain('弹不了')
      }
  }
  setLang('en') // 中文歌词没有译文就照原样，别把「一壶浊酒」的一换成 1
  const bye = read(library.find(s => s.zh === '送别')!)
  expect(show(bye)).toContain('一壶浊酒')
  expect(show(bye).split('\n').length).toBe(4)
})
