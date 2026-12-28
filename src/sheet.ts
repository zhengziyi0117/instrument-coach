import { Midi } from '@tonejs/midi'
import { ROOT, assign, named, simple, spell, up } from './chords'
import { t } from './i18n'
import type { Ev, Instrument, Lesson } from './instruments'
import { range } from './chords'

// 谱子：内置课程，以及把别人给的谱子读进来，变成手上这件乐器的弹法。时间单位是拍。
export type Word = { b: number; text: string }
export type Song = { title: string; bpm: number; meter: number; end: number; events: Ev[]; words: Word[]; notes: string[] }
type Hit = [number, string] // [第几拍, 和弦名]
/** 和乐器无关的一首歌：MIDI 里取出来的只有旋律，老歌库里的还有和弦、歌词 */
export type Tune = { title: string; bpm: number; meter: number; notes: Hit2[]; say: string[]; chords?: Hit[]; words?: Word[]; end?: number }
type Hit2 = [number, number] // [第几拍, 音高]

const GUITAR = [64, 59, 55, 50, 45, 40] // 六根空弦的音高，从六线谱最上面一行往下
/** 认得的文字线谱：从上到下的弦名 → 空弦音高 */
const TABS: Record<string, number[]> = { AECG: [69, 64, 60, 67], EBGDAE: GUITAR, GDAE: [43, 38, 33, 28] }
const HIGH: Record<string, number> = { AECG: 18, EBGDAE: 24, GDAE: 24 } // 琴颈最多几品

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const snap = (x: number) => Math.round(x * 4) / 4
const blank = (title: string, bpm: number, meter: number): Song => ({ title, bpm, meter, end: 0, events: [], words: [], notes: [] })
/** 逐项比大小：a 排在 b 后面返回正数 */
const cmp = (a: number[], b: number[]) => a.map((x, i) => x - b[i]).find(d => d !== 0) ?? 0
const cannot = (x: Instrument, name: string) => t('{0}弹不了 {1}，已跳过', x.title, name)
const add = (list: string[], s: string) => { if (!list.includes(s)) list.push(s) }

// ---------- 内置课程 ----------
// 记法："[C]" 换和弦；"C4=一/2" 音=字/拍数，升降号写 "F#4"；"_" 没有旋律音

const midi = (s: string) => ROOT[s[0]] + (s.split('#').length - 1) - (s.split('b').length - 1) + 12 * (+s.at(-1)! + 1)

/** 把上面的记法读出来 */
export function read(src: Pick<Lesson, 'title' | 'bpm' | 'meter' | 'text'>): Tune & { chords: Hit[]; words: Word[]; end: number } {
  const out = { title: src.title, bpm: src.bpm, meter: src.meter, notes: [] as Hit2[], say: [], chords: [] as Hit[], words: [] as Word[], end: 0 }
  let b = 0
  for (const tok of src.text.split(' ').filter(Boolean)) {
    if (tok[0] === '[') {
      out.chords.push([b, tok.slice(1, -1)])
      continue
    }
    const [head, d] = tok.split('/')
    const [note, word] = head.split('=')
    if (word) out.words.push({ b, text: word })
    if (note !== '_') out.notes.push([b, midi(note)])
    b = Math.round((b + (d ? +d : 1)) * 1000) / 1000 // 三连音加起来别差一丝，不然小节会数错
  }
  out.end = Math.ceil(b - 0.01)
  const sung = t(out.words.map(w => w.text).join('')).split(' ') // 别的语言的词，一个音节对一个字
  const each = out.words.map(w => t(w.text)) // 没有整首的译词，就一个一个换，比如数拍子的一二三四
  const other = sung.length === each.length ? sung : each.every((s, i) => s !== out.words[i].text) ? each : null
  if (other) out.words.forEach((w, i) => { w.text = other[i] })
  return out
}

export function lesson(x: Instrument, i: number): Song {
  const src = x.lessons[i]
  const { chords, notes, words, end } = read(src)
  const out = { ...blank(src.title, src.bpm, src.meter), words, end }
  if (src.melody) out.events = notes.map(([b, p]) => x.single(b, p))
  else strums(x, out, chords)
  return out
}

/** 每个和弦持续期间，每拍弹一下 */
function strums(x: Instrument, song: Song, spans: Hit[]) {
  spans.forEach(([from, name], k) => {
    const c = x.find(name)
    if (!c) return add(song.notes, cannot(x, name))
    for (let b = from; b < (spans[k + 1]?.[0] ?? song.end) - 0.01; b++) song.events.push({ ...c, b, name })
  })
}

// ---------- 导入文字谱 ----------

/** per：每个和弦弹几拍；0 表示按歌词字数算。easy：允许换到好按的调 */
export function fromText(x: Instrument, text: string, per = 4, easy = false): Song {
  const out = blank('我的谱子', 72, 4)
  let spans: Hit[] = []
  const tune = new Map<number, number>() // 吉他谱、简谱里的旋律 拍 → 音高
  const hits: Hit[] = [] // 吉他谱里一起响的和弦
  let b = 0
  let pending = '' // 上一行是纯和弦行，等着和下面的歌词对齐
  let tab: [string, string][] = []
  let starts: number[] = [] // 刚读完的线谱每个音在第几拍，等着配下面一行歌词
  const lines = text.replaceAll('\r', '').replaceAll('\t', '    ').replaceAll('　', '  ').split('\n')
  ;[...lines, ''].forEach((line, k) => {
    const no = k + 1
    if (meta(line, out)) return
    const row = tabRow(line)
    if (row) {
      tab.push(row)
      if (tab.length === (tab[0][0] === 'E' ? 6 : 4)) { // 吉他谱最上面是 E 弦
        let kind = tab.map(r => r[0]).join('')
        if (kind === 'GCEA') { // 有人把四线谱倒着写
          tab.reverse()
          kind = 'AECG'
        }
        if (!TABS[kind]) out.notes.push(t('第 {0} 行附近的线谱，定弦 {1} 不认识，已跳过', no, kind))
        else {
          starts = []
          b = addTab(x, out, tab, b, tune, hits, kind, starts)
          if (kind !== x.tab) add(out.notes, t('{0}：和弦照弹，其余每下只留最高的音', { AECG: '尤克里里谱', EBGDAE: '吉他谱', GDAE: '贝斯谱' }[kind]!))
        }
        tab = []
        pending = '' // 写在谱子上面的和弦名，谱子里已经有了
      }
      return
    }
    if (tab.length) {
      out.notes.push(t('第 {0} 行附近的四线谱或六线谱缺了几行，已跳过', no))
      tab = []
    }
    if (starts.length && line.trim()) {
      const words = tokens(line)
      if (/[_\u4e00-\u9fff]/.test(line) && !line.includes('[')) {
        words.slice(0, starts.length).forEach((text, i) => text !== '_' && out.words.push({ b: starts[i], text }))
        starts = []
        return
      }
      starts = []
    }
    if (isJianpu(line)) return // 和弦谱里夹着的简谱行；整篇都是简谱的在最后处理
    if (chordRow(line)) {
      if (pending) b = addLine(out, spans, over(pending, ''), b, per, no)
      pending = line
      return
    }
    if (pending) {
      if (line.includes('[')) b = addLine(out, spans, over(pending, ''), b, per, no) // 下面这行自己标了和弦，上一行单独算
      else line = over(pending, line)
      pending = ''
    }
    if (!line.trim()) return
    if (out.title === '我的谱子' && b === 0 && line.length < 20 && !/[[=]/.test(line)) out.title = line.trim() // 没写「歌名：」的，开头那行多半就是
    b = addLine(out, spans, line, b, per, no)
  })
  if (!spans.length && !out.events.length && !tune.size && !hits.length) b = addJianpu(out, lines, tune, x.tones.includes('1'))
  out.end = Math.max(b, 1)
  const asked = easy
  easy ||= hits.some(h => !x.find(h[1])) // 有弹不了的，只好换调
  if (spans.length && (out.events.length || tune.size || hits.length)) {
    if (easy) out.notes.unshift(t('和弦和线谱混在一起，没有换调'))
    easy = false
  } else if (spans.length) spans = suit(x, out, spans, asked)
  strums(x, out, spans)
  const moved = tune.size ? place(x, out, tune, easy, hits) : easy ? easiest(x, hits) : 0
  if (moved % 12 && !tune.size) out.notes.push(t('换了调，要跟原曲一起弹就别换'))
  for (const [at, was] of hits) {
    const name = moved % 12 ? up(was, moved) : was
    const c = x.find(name)
    if (c) out.events.push({ ...c, b: at, name })
    else add(out.notes, cannot(x, name))
  }
  out.events.sort((p, q) => p.b - q.b)
  if (!out.events.length) out.notes.unshift(t('没有找到和弦、线谱或简谱'))
  return out
}

/** 一串和弦要不要换个好按的调。没开 easy 时只提一句，除非有弹不了的 */
function suit(x: Instrument, out: Song, spans: Hit[], easy: boolean): Hit[] {
  const n = easiest(x, spans)
  const to = spans.map(([at, c]): Hit => [at, up(c, n)])
  if (n && (easy || spans.some(p => !x.find(p[1])))) {
    out.notes.unshift(t(n > 0 ? '整体升了 {0} 个半音。要跟原唱一起弹，就别换调' : '整体降了 {0} 个半音。要跟原唱一起弹，就别换调', Math.abs(n)))
    return to
  }
  if (n) out.notes.unshift(t('嫌难按？打开「换好按的调」变成 {0}', [...new Set(to.map(p => p[1]))].slice(0, 6).join(' ')))
  else if (easy) out.notes.unshift(t('这个调已经够好按了，没有换'))
  return spans
}

/** 升降几个半音最好按。省不了两成力气就不动 */
function easiest(x: Instrument, spans: Hit[]): number {
  const cost = (n: number) => spans.reduce((sum, p) => sum + x.hard(up(p[1], n)), 0)
  let best = 0
  let low = cost(0) * 0.8
  for (const n of [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6]) {
    const v = cost(n)
    if (v < low) [low, best] = [v, n]
  }
  return best
}

/** 旋律变成单音：整体移八度，让最多的音落在这件乐器顺手的音区，剩下的单独折回来。
 *  easy 时可以移任意个半音，挑升降号最少、最好按的；hits 是跟着一起移的和弦，先保证它们弹得出来。返回移了多少 */
function place(x: Instrument, out: Song, tune: Map<number, number>, easy: boolean, hits: Hit[] = []): number {
  const all = [...tune.values()]
  easy ||= x.keyed && all.some(p => !range(p % 12, 128, 12).some(x.can)) // 琴上根本没有这个音，只好换调
  let shift = 0
  let top: number[] | null = null
  const [lo, hi] = x.home
  for (const s of range(-48, 49, easy ? 1 : 12)) {
    const to = all.map(p => p + s)
    const rank = [
      hits.filter(h => x.find(up(h[1], s))).length,
      to.filter(x.can).length, // 折回来的音会让旋律走样，先求都弹得出来
      to.filter(p => p >= lo && p <= hi && x.can(p)).length,
      to.filter(p => Object.values(ROOT).includes(p % 12)).length,
      easy ? to.filter(p => p >= lo && p <= lo + 12).length : 0, // 低把位
      +(s % 12 === 0), -Math.abs(s),
    ]
    if (!top || cmp(rank, top) > 0) [top, shift] = [rank, s]
  }
  const able = range(128).filter(x.can)
  let folded = 0
  for (const [b, was] of tune) {
    let p = was + shift
    if (!x.can(p)) {
      folded++
      const far = (q: number) => [+((q - p) % 12 !== 0), Math.abs(q - p)] // 先找同名的音，没有就最近的
      p = able.reduce((a, q) => (cmp(far(q), far(a)) < 0 ? q : a))
    }
    out.events.push(x.single(b, p))
  }
  if (shift % 12) out.notes.push(t('换了调，要跟原曲一起弹就别换'))
  else if (easy) out.notes.push(t('这个调已经够好按了，没有换'))
  if (folded) out.notes.push(t('有 {0} 个音{1}弹不出来，换成了最近的', folded, x.title))
  return shift
}

/** 标题、速度、拍号 */
function meta(line: string, out: Song): boolean {
  const s = line.trim().replace(/^\{|\}$/g, '').replaceAll('：', ':')
  if (!s.includes(':') || /[|[]/.test(s)) return false
  const k = s.split(':')[0].trim().toLowerCase()
  const v = s.slice(s.indexOf(':') + 1).trim()
  if (['title', 't', '标题', '歌名', '曲名'].includes(k)) out.title = v || out.title
  else if (['tempo', 'bpm', '速度'].includes(k)) out.bpm = parseFloat(v) > 0 ? clamp(parseFloat(v), 30, 240) : out.bpm
  else if (['time', '拍号', '拍子'].includes(k)) out.meter = parseInt(v) > 0 ? clamp(parseInt(v), 2, 6) : out.meter
  else return ['key', 'artist', 'st', 'subtitle', 'capo', 'composer', 'c', 'comment', '调', '原调', '作词', '作曲', '演唱', '词', '曲', '编配', '变调夹'].includes(k) // 普通歌词里的冒号不算
  return true
}

function chordRow(line: string): boolean {
  const toks = line.replaceAll('|', ' ').split(' ').filter(t => t && !['%', '-', '/', 'x2', 'X2'].includes(t))
  return toks.length > 0 && toks.every(t => simple(t))
}

/** 和弦行叠在歌词行上：按显示宽度对齐（汉字占两格），变成 [C]歌词 的写法 */
function over(chords: string, words: string): string {
  const at = [...chords.matchAll(/[^ |]+/g)].map(m => [m.index, m[0]] as const)
  let out = ''
  let col = 0
  for (const ch of words) {
    while (at.length && at[0][0] <= col) out += `[${at.shift()![1]}]`
    out += ch
    col += ch.codePointAt(0)! > 0x2e80 ? 2 : 1
  }
  return out + at.map(a => `[${a[1]}]`).join('')
}

function addLine(out: Song, spans: Hit[], line: string, b: number, per: number, no: number): number {
  // 拆成 [和弦, 后面的歌词] 段
  const parts: [string, string][] = []
  let chord = ''
  for (const [k, piece] of line.split(/\[([^\]]*)\]/).entries()) {
    if (k % 2 === 0) {
      parts.push([chord, piece])
      continue
    }
    const name = piece.trim()
    chord = simple(name)
    if (!chord) {
      if (name && name.length < 8 && name[0] in ROOT) out.notes.push(t('第 {0} 行的和弦「{1}」不认识，已跳过', no, name))
    } else if (chord !== name) add(out.notes, t('{0} 按 {1} 弹', name, chord))
  }
  for (const [own, words] of parts) {
    const units = syllables(words)
    if (!own && !units.length) continue
    // 第一个和弦之前的字，等于弱起，跟着第一个和弦；整行没有和弦、前面也没有，当作说明文字
    const name = own || (spans.length ? spans.at(-1)![1] : parts.find(p => p[0])?.[0])
    if (!name) continue
    let beats = per > 0 ? per : Math.max(1, units.length)
    if (!own) beats = Math.min(beats, Math.max(1, units.length))
    spans.push([b, name])
    units.forEach((text, u) => out.words.push({ b: b + u * Math.min(1, beats / units.length), text }))
    b += beats
  }
  return b
}

/** 歌词拆字：汉字一个一个，英文按单词，标点丢掉 */
const syllables = (s: string): string[] => s.replace(/[，。！？、；：～…（）「」《》|-]/g, ' ').match(/[\u2E81-\uFFFF]|[^\s\u2E81-\uFFFF]+/g) ?? []

/** 尤克里里和贝斯都是四根线，照片上分不出来：把四线谱的弦名换成 to 那件的，品不动。六线谱下面四行也叫 GDAE，不能碰 */
export function four(text: string, to: string): string {
  const from = to === 'GDAE' ? 'AECG' : 'GDAE'
  const row = '([|:-].*\\n)'
  return text.replace(new RegExp(`(?<!^B[|:-].*\\n)^${[...from].join(row)}(?=[|:-])`, 'gim'), (_, ...r) => [...to].map((n, i) => n + (i < 3 ? r[i] : '')).join(''))
}

/** 一个音对一格的歌词：有 _ 占位的按空格分，没有的一个字一个字分 */
const tokens = (line: string) => (/(^|\s)_(\s|$)/.test(line) ? line.trim().split(/\s+/) : syllables(line))

/** "A|--0--3--|" → [弦名, 内容]；不是四线谱、六线谱返回 null */
function tabRow(line: string): [string, string] | null {
  const s = line.trim()
  if (s.length < 4 || !/^[AECGBD][|:-]/i.test(s)) return null
  const body = s.slice(1).replace(/^:/, '')
  return /^[0-9|hpsbrt/\\~xX()<>*=^ .:-]*$/.test(body) ? [s[0].toUpperCase(), body] : null
}

/** 是这件乐器自己的线谱就照弹；别的乐器的，三个音以上凑得成和弦的放进 hits，其余每下只留最高音放进 tune */
function addTab(x: Instrument, out: Song, rows: [string, string][], b: number, tune: Map<number, number>, hits: Hit[], kind: string, starts: number[]): number {
  const digit = (s: string | undefined) => !!s && /\d/.test(s)
  const wide = Math.max(...rows.map(r => r[1].length))
  const first = rows[0][1]
  // 按小节线切段，每段等于一小节，段内按位置折算成拍（对齐到半拍的一半）
  const bars = [0, ...range(wide).filter(c => first[c] === '|').map(c => c + 1), wide]
  for (const k of range(bars.length - 1)) {
    const c0 = bars[k]
    const c1 = bars[k + 1]
    if (c1 - c0 < 3) continue
    const span = c1 - c0 - (first[c1 - 1] === '|' ? 1 : 0)
    const lead = span % 2 === 1 && !rows.some(r => digit(r[1][c0])) ? 1 : 0 // 有的谱子小节线后面先空一格
    const found: [number, Map<number, number>][] = [] // [第几列, 第几行 → 品]
    for (let c = c0; c < c1; ) {
      const got = new Map<number, number>()
      let step = 1
      // 连着的两个数字一般是一个两位数。但琴上没有 33 品，那是两个 3 挨在一起
      const apart = rows.some(([, s]) => digit(s[c]) && digit(s[c + 1]) && (s[c] === '0' || +s.slice(c, c + 2) > HIGH[kind] || digit(s[c + 2])))
      rows.forEach(([, s], i) => {
        if (!digit(s[c])) return
        const two = !apart && digit(s[c + 1])
        got.set(i, +s.slice(c, c + (two ? 2 : 1)))
        if (two) step = 2
      })
      if (got.size) found.push([c, got])
      c += step
    }
    let beats = out.meter
    if (found.length > beats * 4) beats = Math.ceil(found.length / 2 / beats) * beats // 一小节塞不下，是没画小节线的谱，按每下半拍算
    for (const [c, got] of found) {
      let at = b + Math.max(0, snap(((c - c0 - lead) / Math.max(1, span - lead)) * beats))
      starts.push(at)
      if (kind !== x.tab) {
        const ps = [...got].map(([i, f]) => TABS[kind][i] + f)
        const name = ps.length > 2 ? named(ps) : ''
        if (name) hits.push([at, name])
        else {
          while (tune.has(at)) at += 0.25
          tune.set(at, Math.max(...ps))
        }
        continue
      }
      const frets = x.none()
      got.forEach((f, i) => (frets[rows.length - 1 - i] = f))
      const fingers = x.isSingle(frets) ? frets.map((f, i) => (f > 0 ? x.finger(i, f) : 0)) : assign(frets)
      const ps = x.pitches(frets).filter(p => p >= 0)
      out.events.push({ b: at, name: ps.length > 2 ? named(ps) : '', frets, fingers })
    }
    b += beats
  }
  return b
}

// ---------- 简谱 ----------

/** 整行都是简谱：只有 0–7 和简谱记号，至少三个音 */
const isJianpu = (line: string) => /^[\s0-7i|:_.·,，'’‘˙°\u0307\u0323()（）[\]【】#b♯♭~—－-]+$/.test(line) && (line.match(/[1-7i]/g)?.length ?? 0) > 2

/** 1' 高八度，5, 低八度（一段高低音可以写成【12】、(56)）；5_ 半拍，5. 加一半，5 - 两拍，0 不弹。
 *  fixed：琴键上刻的就是简谱数字，不管 1 等于什么，谱上写几就弹几 */
function addJianpu(out: Song, lines: string[], tune: Map<number, number>, fixed: boolean): number {
  let b = 0
  let d = 0 // 眼前这个音多长
  let one = 60
  let starts: number[] = [] // 上一行每个音在第几拍，等着配歌词
  const bend = (n: number) => { if (tune.has(b)) tune.set(b, tune.get(b)! + n) }
  for (const line of lines) {
    const key = /1\s*[=＝]\s*([A-G][#b♯♭]?|[#b♯♭][A-G])/.exec(line)?.[1]
    if (key) {
      const to = spell(key[0] in ROOT ? key : key[1] + key[0])![0]
      if (!fixed) one = 60 + to
      else if (to) out.notes.push(t('原曲是 {0} 调，琴是 C 调，跟着原曲弹会对不上', key))
      const beat = /\b([2-6])\/[48]/.exec(line)
      const pace = /(?:=|bpm|速度)\s*[:：=]?\s*(\d{2,3})/i.exec(line)
      if (beat) out.meter = +beat[1]
      if (pace) out.bpm = clamp(+pace[1], 30, 240)
    } else if (isJianpu(line)) {
      starts = []
      let octave = 0
      let half = 0 // 升降号
      for (const ch of line.replaceAll('i', "1'")) {
        if (/\d/.test(ch)) {
          b += d
          d = 1
          if (ch !== '0') {
            tune.set(b, one + [0, 2, 4, 5, 7, 9, 11][+ch - 1] + half + octave * 12)
            starts.push(b)
          }
          half = 0
        } else if ('【[）)'.includes(ch)) octave++
        else if ('】]（('.includes(ch)) octave--
        else if ('#♯'.includes(ch)) half = 1
        else if ('b♭'.includes(ch)) half = -1
        else if ('-—－'.includes(ch)) d++
        else if (ch === '_') d *= 0.5
        else if ('.·'.includes(ch)) d *= 1.5
        else if ("'’‘˙°\u0307".includes(ch)) bend(12)
        else if (',，\u0323'.includes(ch)) bend(-12)
      }
    } else if (starts.length) {
      const words = tokens(line)
      words.slice(0, starts.length).forEach((text, i) => text !== '_' && out.words.push({ b: starts[i], text })) // _ 是这个音没有字
      if (words.length) starts = [] // 第二段歌词不管
    }
  }
  return Math.ceil(b + d)
}

// ---------- 导入 MIDI ----------

/** 取最像主旋律的一轨，每个时刻留最高音 */
export function readMidi(data: Uint8Array, title = 'MIDI'): Tune {
  let file: Midi
  try {
    file = new Midi(data)
  } catch {
    throw new Error(t('这个 MIDI 文件读不了，可能是坏的'))
  }
  const tracks = file.tracks.filter(t => t.notes.length && t.channel !== 9) // 9 通道是鼓
  if (!tracks.length) throw new Error(t('这个 MIDI 里没有音符'))
  const score = (t: (typeof tracks)[0]) => { // 音多、偏高、少和弦的，多半是主旋律
    const at = new Set(t.notes.map(n => n.ticks)).size
    return Math.min(at, 200) * 0.2 + (t.notes.reduce((s, n) => s + n.midi, 0) / t.notes.length) * 0.6 + (25 * at) / t.notes.length
  }
  const best = tracks.reduce((a, t) => (score(t) > score(a) ? t : a))
  const meter = clamp(file.header.timeSignatures[0]?.timeSignature[0] ?? 4, 2, 6)
  const at = (ticks: number) => snap(ticks / file.header.ppq)
  const start = Math.floor(at(Math.min(...best.notes.map(n => n.ticks))) / meter) * meter
  const tune = new Map<number, number>()
  for (const n of best.notes) tune.set(at(n.ticks) - start, Math.max(tune.get(at(n.ticks) - start) ?? 0, n.midi))
  return {
    title, meter,
    bpm: clamp(file.header.tempos[0]?.bpm ?? 90, 30, 240),
    notes: [...tune].sort((a, b) => a[0] - b[0]),
    say: tracks.length > 1 ? [t('有 {0} 个声部，选了最像主旋律的一个', tracks.length)] : [],
  }
}

/** 有和弦的歌默认弹和弦，刻着简谱的琴默认弹旋律 */
export const solos = (x: Instrument, tune: Tune) => !tune.chords || x.tones.includes('1')

export function fromTune(x: Instrument, tune: Tune, easy = false, solo = solos(x, tune)): Song {
  const out = blank(tune.title, tune.bpm, tune.meter)
  out.notes.push(...tune.say)
  out.words = tune.words ?? []
  out.end = tune.end ?? Math.ceil(tune.notes.at(-1)![0] + 1)
  if (solo || !tune.chords) place(x, out, new Map(tune.notes), easy)
  else strums(x, out, suit(x, out, tune.chords, easy))
  return out
}

/** 老歌库里的歌写成人看得懂的样子：[C]歌词，四小节一行 */
export function show(tune: Tune): string {
  const parts = [...(tune.chords ?? []).map(([b, c]) => [b, `[${c}]`] as const), ...(tune.words ?? []).map(w => [w.b + 0.001, w.text] as const)].sort((p, q) => p[0] - q[0])
  let row = 0
  return parts.map(([b, s], i) => {
    const now = Math.floor(b / tune.meter / 4)
    const brk = now > row && i ? '\n' : ''
    row = now
    return brk + s + (s[0] === '[' || s.endsWith('-') || /[\u4e00-\u9fff]$/.test(s) ? '' : ' ')
  }).join('')
}
