import { assign, digits, mod, range, same, spell } from './chords'
import { t } from './i18n'

// 「位」：一根弦，或者拇指琴、钢琴的一个键，编号 0、1、2…，弦从最粗的那根数起，键从左到右。
// frets：每位一个数，-1 不弹，0 弹空弦（键就是按下它），n 按第 n 格。整个程序都用它表示「弹什么」。
export type Shape = { frets: number[]; fingers: number[] }
export type Ev = Shape & { b: number; name: string }
export type Lesson = { title: string; about: string; bpm: number; meter: number; text: string; melody?: boolean }
export type Mark = { state: string; fret: number }
const list = (a: string[], by = '和 ') => a.map(s => t(s)).join(t(by))

// 几首公共的歌，记法见 sheet.ts 的 lesson()
const COUNT = '_=一 _=二 _=三 _=四 '
const TIGER = '[C] C4=两 D4=只 E4=老 C4=虎 C4=两 D4=只 E4=老 C4=虎 E4=跑 F4=得 G4=快/2 E4=跑 F4=得 G4=快/2 G4=一/.5 A4=只/.5 G4=没/.5 F4=有/.5 E4=眼 C4=睛 G4=一/.5 A4=只/.5 G4=没/.5 F4=有/.5 E4=尾 C4=巴 C4=真 G3=奇 C4=怪/2 C4=真 G3=奇 C4=怪/2'
const STAR_A = '[C] C4=一 C4=闪 G4=一 G4=闪 [F] A4=亮 A4=晶 [C] G4=晶/2 [F] F4=满 F4=天 [C] E4=都 E4=是 [G7] D4=小 D4=星 [C] C4=星/2 '
const STAR_B = '[C] G4=挂 G4=在 [F] F4=天 F4=上 [C] E4=放 E4=光 [G7] D4=明/2 [C] G4=好 G4=像 [F] F4=许 F4=多 [C] E4=小 E4=眼 [G7] D4=睛/2 '
const STAR = STAR_A + STAR_B + STAR_A
const HAPPY = '[C] _/2 _=祝/.75 _=你/.25 _=生 _=日 _=快 [G7] _=乐/2 _=祝/.75 _=你/.25 _=生 _=日 _=快 [C] _=乐/2 _=祝/.75 _=你/.25 _=生 _=日 _=快 [F] _=乐/2 _=祝/.75 _=你/.25 [C] _=生 _=日 _=快 _=乐/3'

export class Instrument {
  title = ''
  about = ''
  keyed = false // true 一键一音（拇指琴、钢琴）；false 按品的弦乐器
  tunable = true
  tuneWords = ['低了 {0}，拧紧一点', '高了 {0}，拧松一点']
  open: number[] = [] // 每位的 MIDI 音高，弦乐器填空弦
  names: string[] = [] // 每位怎么叫：「4 弦」
  tones: string[] = [] // 每位的音名：「G」「1'」
  fingers = ['', '食指', '中指', '无名指', '小指']
  topFret = 12
  lead: number[] = [] // 弹单音旋律用哪几位，按喜好排；空着就是全部
  home = [60, 79] // 旋律最好落在哪个音域
  tab = '' // 文字线谱从上到下的弦名
  dir = ''
  sounds: [number, number][] = [] // 录音 [文件编号, 实测音高]
  table: Record<string, [string, string]> = {} // 和弦名 → [品格, 手指]
  lessons: Lesson[] = []
  window = 2048 // 听音的分析窗，12 kHz 下的点数。低音乐器要更长才分得清，但判得更慢
  deep = false // 基音低到麦克风收不到（贝斯）：改听泛音来判音高
  sustain = false // 弹下一下时，前面的音还接着响（拇指琴）。只看新冒出来的
  legato = false // 上一个音还响着就弹下一个（钢琴）。听起音会更灵
  high = 0 // 要听的最高音，0 就按 open 算
  private found = new Map<string, Shape | null>()

  chords() { return Object.keys(this.table) }

  /** 和弦名 → 按法；弹不了或不认识返回 null */
  find(name: string): Shape | null {
    name = name.replaceAll('♯', '#').replaceAll('♭', 'b').trim()
    if (!this.found.has(name)) this.found.set(name, this.lookUp(name))
    return this.found.get(name)!
  }

  lookUp(name: string): Shape | null {
    const own = this.table[name]
    if (own) return { frets: digits(own[0]), fingers: digits(own[1]) }
    const sp = spell(name)
    if (!sp) return null
    const twin = this.chords().find(c => same(spell(c), sp)) // C# = Db 这类同音异名，直接用表里的
    return twin ? this.find(twin) : this.shape(sp[0], sp[1])
  }

  /** 表里没有的和弦，自己找个按法 */
  shape(_root: number, _kind: number[]): Shape | null { return null }

  /** 有多难按：手指越多越难，一根手指压几根弦、按到高处更难。表里没有的都算难 */
  hard(name: string): number {
    const c = this.find(name)
    if (!this.table[name]) return c ? 8 : 50
    const down = c!.fingers.filter(f => f > 0)
    return down.length + (new Set(down).size < down.length ? 3 : 0) + Math.max(0, Math.max(...c!.frets) - 3)
  }

  /** 每位实际响的音高，不弹的是 -1 */
  pitches(frets: number[]) { return this.open.map((o, i) => (frets[i] >= 0 ? o + frets[i] : -1)) }
  none() { return this.open.map(() => -1) }
  isSingle(frets: number[]) { return frets.filter(f => f >= 0).length === 1 }
  strings() { return this.lead.length ? this.lead : range(this.open.length) }

  /** 弹得出这个音吗 */
  can = (p: number) => (this.keyed ? this.open.includes(p) : this.strings().some(i => p >= this.open[i] && p <= this.open[i] + this.topFret))

  /** 一个单音放到最顺手的位置：优先低把位 */
  single(b: number, p: number): Ev {
    const frets = this.none()
    const fingers = frets.map(() => 0)
    let best = -1
    for (const i of this.strings()) {
      const f = p - this.open[i]
      if (f >= 0 && (this.keyed ? f === 0 : f <= this.topFret) && (best < 0 || f < p - this.open[best])) best = i
    }
    if (best >= 0) {
      frets[best] = p - this.open[best]
      fingers[best] = this.finger(best, frets[best])
    }
    return { b, name: '', frets, fingers }
  }

  /** 弹单音时，第 i 位第 f 格用哪根手指 */
  finger(_i: number, f: number) { return f <= 4 ? Math.max(0, f) : ((f - 1) % 4) + 1 }

  // ---------- 说给人听 ----------

  on(frets: number[]) { return range(frets.length).filter(i => frets[i] >= 0) }

  /** 这个音叫什么 */
  label(e: Ev): string {
    if (e.name) return e.name
    const on = this.on(e.frets)
    if (this.keyed || on.length > 1) return list(on.map(i => this.names[i]))
    return e.frets[on[0]] ? t('{0} {1} 格', this.names[on[0]], e.frets[on[0]]) : t('{0} 空弦', this.names[on[0]])
  }

  /** 手怎么放 */
  how(e: Ev): string {
    const on = this.on(e.frets)
    const { names, fingers } = this
    if (this.keyed) return t(on.length > 1 ? '同时按 {0}' : '按 {0}', list(on.map(i => (e.fingers[i] ? t('{0}（{1}）', names[i], fingers[e.fingers[i]]) : names[i])), '，'))
    if (on.length === 1) {
      const i = on[0]
      return e.frets[i] ? t('只拨 {0}，{1}按第 {2} 格', names[i], fingers[e.fingers[i]], e.frets[i]) : t('只拨 {0}，不用按', names[i])
    }
    const said: string[] = []
    const done: number[] = []
    for (const i of range(this.open.length).reverse()) {
      const g = e.fingers[i]
      if (e.frets[i] <= 0 || done.includes(g)) continue
      const all = on.filter(k => e.fingers[k] === g && e.frets[k] === e.frets[i])
      if (all.length > 1) {
        done.push(g)
        said.push(t('{0}横着压住 {1}到 {2}的第 {3} 格', fingers[g], names[i], names[all[0]], e.frets[i]))
      } else said.push(t('{0}按 {1}第 {2} 格', fingers[g], names[i], e.frets[i]))
    }
    let from = on[0] === 0 ? t('往下扫') : t('从 {0}往下扫', names[on[0]])
    const mute = range(on[0], this.open.length).filter(i => e.frets[i] < 0).map(i => names[i])
    if (!e.name) from = t('只拨 {0}', list(on.map(i => names[i]))) // 线谱里零散的几根
    else if (mute.length) from = t('{0}，别让 {1}响', from, list(mute))
    return list([...(said.length ? said : ['什么都不按']), from], '，')
  }

  /** 弹错了怎么说：[哪里不对, 怎么改]；说不出具体的返回 null */
  slip(e: Ev, i: number, s: Mark): [string, string] | null {
    const n = this.names[i]
    if (this.keyed && s.state === 'weak') return [t('{0} 没响', n), t('几个键要一起响，漏了的那个再用点力')]
    if (s.state !== 'open' && s.state !== 'wrong') return null
    if (this.keyed) return [t('{0} 按成 {1} 了', n, this.where(this.open[i] + s.fret)), t('先看准图上标的键，再下手')]
    const f = this.fingers[e.fingers[i]]
    if (s.state === 'open') {
      const barre = e.fingers.filter(x => x === e.fingers[i]).length > 1 // 横按靠压，不是靠指尖
      return barre
        ? [t('{0}没压实，响的是空弦', n), t('{0}放平，整根贴紧第 {1} 格，靠近琴身那边的品丝', f, e.frets[i])]
        : [t('{0}没按实，响的是空弦', n), t('{0}立起来，用指尖压紧第 {1} 格，靠近琴身那边的品丝', f, e.frets[i])]
    }
    if (e.frets[i] === 0) return [t('{0}应该空着，现在按到了第 {1} 格', n, s.fret), '']
    return [t('{0}按到第 {1} 格了，应该是第 {2} 格', n, s.fret, e.frets[i]), t(s.fret > e.frets[i] ? '看图上的圆点，往琴头那边挪一格' : '看图上的圆点，往琴身那边挪一格')]
  }

  /** 音高 → 最靠近琴头的弹法 */
  where(p: number): string {
    if (this.keyed) return t(this.names[this.open.indexOf(p)] ?? '别的音')
    let best = -1
    this.open.forEach((o, i) => { if (p >= o && (best < 0 || o > this.open[best])) best = i })
    return best < 0 ? t('比{0}空弦还低的音', this.names[0]) : p === this.open[best] ? t('{0}空弦', this.names[best]) : t('{0}第 {1} 格', this.names[best], p - this.open[best])
  }

  // ---------- 录音 ----------

  /** 第 i 位第 f 格：[哪个录音文件, 放快多少倍] */
  sample(i: number, f: number): [string, number] {
    const p = this.open[i]
    const s = this.sounds.length === this.open.length ? this.sounds[i] : this.sounds.reduce((a, b) => (Math.abs(b[1] - p) < Math.abs(a[1] - p) ? b : a))
    return [`sounds/${this.dir}/${String(s[0]).padStart(3, '0')}.wav`, 2 ** ((p + f - s[1]) / 12)]
  }
}

class Ukulele extends Instrument {
  title = '尤克里里'
  about = '四根弦，最好入门'
  dir = 'uke'
  open = [67, 60, 64, 69] // 高音 G 定弦
  names = ['4 弦', '3 弦', '2 弦', '1 弦']
  tones = ['G', 'C', 'E', 'A']
  lead = [3, 2, 1] // 4 弦是高音 G，弹旋律容易乱
  tab = 'AECG'
  sounds: [number, number][] = [[67, 66.95], [60, 59.7], [64, 63.7], [69, 68.86]]
  table: Record<string, [string, string]> = {
    C: ['0003', '0003'], C7: ['0001', '0001'], Cmaj7: ['0002', '0002'], Cm: ['0333', '0111'],
    D: ['2220', '1230'], Dm: ['2210', '2310'], D7: ['2223', '1112'], Dm7: ['2213', '2314'],
    Eb: ['0331', '0341'], E: ['4442', '2341'], Em: ['0432', '0321'], E7: ['1202', '1203'], Em7: ['0202', '0102'],
    F: ['2010', '2010'], Fm: ['1013', '1024'], F7: ['2310', '2310'], Fmaj7: ['2413', '2413'], 'F#m': ['2120', '2130'],
    G: ['0232', '0132'], Gm: ['0231', '0231'], G7: ['0212', '0213'], Gmaj7: ['0222', '0111'],
    A: ['2100', '2100'], Am: ['2000', '2000'], A7: ['0100', '0100'], Am7: ['0000', '0000'],
    Bb: ['3211', '3211'], B: ['4322', '3211'], Bm: ['4222', '3111'], B7: ['2322', '1211'],
  }
  lessons = [
    { title: 'C 和弦', about: '只按一根手指', bpm: 66, meter: 4, text: '[C] ' + COUNT.repeat(4) },
    { title: '两只老虎', about: '从头到尾一个 C 和弦', bpm: 88, meter: 4, text: TIGER },
    { title: '换和弦', about: 'C、F、G7 来回换', bpm: 60, meter: 4, text: `[C] ${COUNT}[F] ${COUNT}[C] ${COUNT}[G7] ${COUNT}[C] ${COUNT}` },
    { title: '小星星 · 旋律', about: '一根一根弹单音', bpm: 72, meter: 4, melody: true, text: STAR },
    { title: '小星星 · 弹唱', about: '三个和弦的完整歌曲', bpm: 72, meter: 4, text: STAR },
    { title: '生日快乐', about: '三拍子，数 一二三', bpm: 84, meter: 3, text: HAPPY },
  ]

  /** 在前 7 品里找跨度不超过 4 格、最好按的一个 */
  shape(root: number, kind: number[]): Shape | null {
    const want = kind.map(i => mod(root + i, 12))
    let best: number[] | null = null
    let cost = 1e9
    for (let n = 0; n < 4096; n++) {
      const fr = [n >> 9, (n >> 6) & 7, (n >> 3) & 7, n & 7]
      const got = fr.map((f, i) => (this.open[i] + f) % 12)
      if (!got.every(p => want.includes(p)) || new Set(got).size < Math.min(want.length, 4)) continue
      const down = fr.filter(f => f > 0)
      const top = Math.max(0, ...down)
      const span = down.length ? top - Math.min(...down) : 0
      const v = span * 1.5 + top + down.length * 0.6
      if (span <= 3 && v < cost) [cost, best] = [v, fr]
    }
    return best && { frets: best, fingers: assign(best) }
  }
}

const STAR_G = '[G] G3=一 G3=闪 D4=一 D4=闪 [C] E4=亮 E4=晶 [G] D4=晶/2 [C] C4=满 C4=天 [G] B3=都 B3=是 [D] A3=小 A3=星 [G] G3=星/2 '
const STAR_D = '[G] D4=挂 D4=在 [C] C4=天 C4=上 [G] B3=放 B3=光 [D] A3=明/2 [G] D4=好 D4=像 [C] C4=许 C4=多 [G] B3=小 B3=眼 [D] A3=睛/2 '
/** 能整个往上挪的按法，食指横按。写的是挪之前的样子和那时的名字 */
const MOVE: Record<string, [string, string]> = {
  E: ['022100', '134211'], A: ['x02220', '012341'], Em: ['022000', '134111'], Am: ['x02210', '013421'],
  E7: ['020100', '131211'], A7: ['x02020', '013141'], Em7: ['020000', '131111'], Am7: ['x02010', '013121'],
  Emaj7: ['021100', '142311'], Amaj7: ['x02120', '013241'], F6: ['1x021x', '201430'], Bb6: ['x13333', '013333'],
  Fm6: ['1x011x', '201330'], Bm6: ['x20102', '031214'], Esus4: ['022200', '123411'], Asus4: ['x02230', '012341'],
  Asus2: ['x02200', '013411'], Dsus2: ['xx0230', '001341'], E7sus4: ['020200', '131411'], A7sus4: ['x02030', '013141'],
  Cadd9: ['x32030', '032141'], Eadd9: ['xx2102', '003214'], E9: ['020102', '131214'], B9: ['x21222', '021333'],
  Adim: ['x0121x', '012430'], Ddim: ['xx0131', '001243'], Am7b5: ['x0101x', '013240'], Fm7b5: ['1x110x', '203410'],
  Bdim7: ['xx0101', '001324'], Ddim7: ['xx0101', '001324'], Fdim7: ['xx0101', '001324'], Abdim7: ['xx0101', '001324'],
  Eaug: ['xx2110', '004231'], Abaug: ['xx2110', '004231'], Caug: ['xx2110', '004231'],
}

class Guitar extends Instrument {
  title = '吉他'
  about = '六根弦，弹唱最常用'
  dir = 'guitar'
  open = [40, 45, 50, 55, 59, 64]
  names = ['6 弦', '5 弦', '4 弦', '3 弦', '2 弦', '1 弦']
  tones = ['E', 'A', 'D', 'G', 'B', 'E']
  home = [50, 69] // 4 弦空弦到 1 弦第 5 格：手不用往上挪，也避开麦克风听不清的低音
  tab = 'EBGDAE'
  window = 4096 // 低音弦相邻半音只差 5 Hz
  sounds: [number, number][] = [[40, 39.84], [46, 45.92], [49, 48.87], [55, 54.96], [58, 57.89], [64, 63.85]]
  table: Record<string, [string, string]> = {
    C: ['x32010', '032010'], C7: ['x32310', '032410'], Cmaj7: ['x32000', '032000'], Cadd9: ['x32030', '021030'], C9: ['x32333', '021333'],
    Csus2: ['x30013', '030014'], Csus4: ['x33011', '034011'], C6: ['x32210', '042310'], Caug: ['x32110', '032110'], Cm: ['x35543', '013421'], 'C#m': ['x46654', '013421'],
    D: ['xx0232', '000132'], Dm: ['xx0231', '000231'], D7: ['xx0212', '000213'], Dmaj7: ['xx0222', '000111'], Dm7: ['xx0211', '000211'],
    Dsus2: ['xx0230', '000130'], Dsus4: ['xx0233', '000134'], Dadd9: ['x54230', '043120'],
    D6: ['xx0202', '000102'], Dm6: ['xx0201', '000201'], D7sus4: ['xx0213', '000213'], Dm7b5: ['xx0111', '000111'], Eb: ['x68886', '012341'],
    E: ['022100', '023100'], Em: ['022000', '023000'], E7: ['020100', '020100'], Em7: ['020000', '020000'], Emaj7: ['021100', '031200'],
    Esus4: ['022200', '023400'], Esus2: ['024400', '013400'], Eadd9: ['022102', '023104'], E6: ['022120', '023140'], Em6: ['022020', '012030'],
    F: ['133211', '134211'], Fm: ['133111', '134111'], F7: ['131211', '131211'], Fmaj7: ['xx3210', '003210'], 'F#m': ['244222', '134111'],
    G: ['320003', '210003'], G7: ['320001', '320001'], Gmaj7: ['320002', '320001'], G6: ['320000', '210000'], Gsus4: ['330013', '230014'],
    Gsus2: ['300033', '200034'], Gadd9: ['320203', '310204'], Gm: ['355333', '134111'], 'G#m': ['466444', '134111'],
    A: ['x02220', '001230'], Am: ['x02210', '002310'], A7: ['x02020', '002030'], Am7: ['x02010', '002010'], Amaj7: ['x02120', '002130'],
    Asus2: ['x02200', '001200'], Asus4: ['x02230', '001240'], Aadd9: ['x02420', '001420'], A6: ['x02222', '001111'], Am6: ['x02212', '002314'],
    Bb: ['x13331', '012341'], B: ['x24442', '012341'], Bm: ['x24432', '013421'], B7: ['x21202', '021304'], Bm7: ['x20202', '010203'],
  }
  lessons = [
    { title: 'Em 和弦', about: '只按两根手指', bpm: 60, meter: 4, text: '[Em] ' + COUNT.repeat(4) },
    { title: 'Em 换 Am', about: '两根手指一起挪，再加一根', bpm: 54, meter: 4, text: `[Em] ${COUNT}[Am] ${COUNT}`.repeat(3) },
    { title: '两只老虎', about: '从头到尾一个 C 和弦', bpm: 80, meter: 4, text: TIGER },
    { title: '换和弦', about: 'G、C、D 来回换', bpm: 54, meter: 4, text: `[G] ${COUNT}[C] ${COUNT}[G] ${COUNT}[D] ${COUNT}[G] ${COUNT}` },
    { title: '小星星 · 旋律', about: '只用 1、2、3 弦弹单音', bpm: 72, meter: 4, melody: true, text: STAR_G + STAR_D + STAR_G },
    { title: '小星星 · 弹唱', about: 'G、C、D 的完整歌曲', bpm: 66, meter: 4, text: STAR_G + STAR_D + STAR_G },
    { title: '生日快乐', about: '三拍子，多学一个 D7', bpm: 80, meter: 3, text: HAPPY.replaceAll('[C]', '[G]').replaceAll('[F]', '[C]').replaceAll('[G7]', '[D7]') },
    { title: '横按 F', about: '食指压六根弦，最后再练', bpm: 50, meter: 4, text: `[C] ${COUNT}[Am] ${COUNT}[F] ${COUNT}[G] ${COUNT}`.repeat(2) },
  ]

  /** 从 MOVE 里挑挪得最低的一个 */
  shape(root: number, kind: number[]): Shape | null {
    let out: Shape | null = null
    for (const k in MOVE) {
      const sp = spell(k)!
      if (!same(sp[1], kind)) continue
      const up = mod(root - sp[0], 12)
      const frets = digits(MOVE[k][0]).map(f => (f >= 0 ? f + up : -1))
      if (out && Math.max(...frets) >= Math.max(...out.frets)) continue
      const fg = digits(MOVE[k][1]).map((f, i) => (frets[i] > 0 ? f : 0))
      const idle = Math.min(...fg.filter(f => f > 0)) - 1 // 没往上挪的，空弦不用按，省下来的手指往前顺
      out = { frets, fingers: fg.map(f => Math.max(0, f - idle)) }
    }
    return out
  }
}

class Bass extends Instrument {
  title = '贝斯'
  about = '低音根音，给歌打底'
  dir = 'bass'
  open = [28, 33, 38, 43]
  names = ['4 弦', '3 弦', '2 弦', '1 弦']
  tones = ['E', 'A', 'D', 'G']
  tab = 'GDAE'
  deep = true // 最低 41 Hz
  home = [28, 48] // 五品以内
  sounds: [number, number][] = [[28, 28.02], [33, 32.97], [38, 37.97], [43, 42.92]]
  lessons = [
    { title: '四根空弦', about: '左手不按，右手拨响', bpm: 60, meter: 4, melody: true, text: 'E1=四 E1=弦 E1/2 A1=三 A1=弦 A1/2 D2=二 D2=弦 D2/2 G2=一 G2=弦 G2/2 E1 A1 D2 G2 G2 D2 A1 E1' },
    { title: '根音', about: '和弦叫什么，就弹什么音', bpm: 60, meter: 4, text: `[C] ${COUNT}[F] ${COUNT}[G] ${COUNT}[C] ${COUNT}` },
    { title: '小星星 · 伴奏', about: '别人唱，你弹根音', bpm: 72, meter: 4, text: STAR },
    { title: '生日快乐 · 伴奏', about: '三拍子，数 一二三', bpm: 84, meter: 3, text: HAPPY },
    { title: '走路低音', about: '一拍一个音，像走路一样稳', bpm: 72, meter: 4, melody: true, text: 'C2=一 E2=二 G2=三 E2=四 F1=一 A1=二 C2=三 A1=四 G1=一 B1=二 D2=三 B1=四 C2=一 G1=二 E1=三 G1=四 C2=停/4' },
    { title: '两只老虎 · 旋律', about: '在贝斯上弹一首歌', bpm: 80, meter: 4, melody: true, text: TIGER.replaceAll('4=', '2=').replaceAll('3=', '1=') },
  ]

  /** 贝斯不扫和弦，弹根音：从最低的 E 往上找，都在前四品以内 */
  lookUp(name: string) {
    const sp = spell(name)
    return sp && this.single(0, this.open[0] + mod(sp[0] - this.open[0], 12))
  }

  how(e: Ev): string {
    if (this.isSingle(e.frets)) return e.name ? t('弹根音，{0}', super.how(e)) : super.how(e)
    return t('一起拨 {0}', list(this.on(e.frets).map(i => (e.frets[i] ? t('{0}第 {1} 格', this.names[i], e.frets[i]) : t('{0}空弦', this.names[i]))), ' 和 '))
  }
}

/** 和弦 → 弹哪几个键。最多三个音：一个拇指扫过相邻的键，或者左右手各管一边。琴上没有升降音，别的和弦弹不了 */
const GRIP: Record<string, string> = {
  C: '1 3 5', Dm: '2 4 6', Em: '3 5 7', F: "4 6 1'", G: "5 7 2'", Am: "6 1' 3'", Bdim: "7 2' 4'",
  G7: '4 5 7', Cmaj7: "7 1' 3'", Fmaj7: '3 4 6', Am7: "5 6 1'", Dm7: '1 2 4', Em7: '2 3 5', Csus2: '1 2 5',
}
const JOY = 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 '

class Kalimba extends Instrument {
  title = '拇指琴'
  about = '17 个键，两个拇指就能弹'
  dir = 'kalimba'
  keyed = true
  tuneWords = ['低了 {0}，把琴键往里推短一点', '高了 {0}，把琴键往外拨长一点']
  open = [86, 83, 79, 76, 72, 69, 65, 62, 60, 64, 67, 71, 74, 77, 81, 84, 88]
  tones = ["2''", "7'", "5'", "3'", "1'", '6', '4', '2', '1', '3', '5', '7', "2'", "4'", "6'", "1''", "3''"]
  names = this.tones.map((k, i) => (i === 8 ? '中间' : i < 8 ? '左边' : '右边') + `「${k}」`)
  fingers = ['', '左手拇指', '右手拇指']
  home = [60, 88]
  sustain = true
  high = 89 // 再往上全是铁片的杂音，不是琴键
  sounds = [85.92, 82.9, 79.02, 75.99, 71.99, 68.93, 64.95, 62, 59.95, 63.98, 67.02, 71, 73.95, 76.97, 80.96, 83.89, 87.77].map((hz, i): [number, number] => [this.open[i], hz])
  table = Object.fromEntries(Object.entries(GRIP).map(([c, keys]): [string, [string, string]] => {
    const on = this.tones.map(t => keys.split(' ').includes(t))
    return [c, [on.map(v => (v ? '0' : 'x')).join(''), on.map((v, i) => (!v ? '0' : i < 8 || (i === 8 && !on[9]) ? '1' : '2')).join('')]] // 中间那个键跟着旁边的键走
  }))
  lessons = [
    { title: '左一下，右一下', about: '中间是 1，往两边找', bpm: 60, meter: 4, melody: true, text: 'C4 D4 E4 F4 G4/2 G4/2 G4 F4 E4 D4 C4/2 C4/2 C4 E4 G4 E4 C4/4' },
    { title: '小星星', about: '只用中间六个键', bpm: 72, meter: 4, melody: true, text: STAR },
    { title: '欢乐颂', about: '一步一步走，不跳', bpm: 80, meter: 4, melody: true, text: `${JOY}E4/1.5 D4/.5 D4/2 ${JOY}D4/1.5 C4/.5 C4/2` },
    { title: '两只老虎', about: "高音：带点的 1 写成 1'", bpm: 80, meter: 4, melody: true, text: TIGER.replaceAll('4=', '5=').replaceAll('G3', 'G4') },
    { title: '生日快乐', about: '三拍子，左右手换着来', bpm: 72, meter: 3, melody: true, text: '_/2 G4=祝/.75 G4=你/.25 A4=生 G4=日 C5=快 B4=乐/2 G4=祝/.75 G4=你/.25 A4=生 G4=日 D5=快 C5=乐/2 G4=祝/.75 G4=你/.25 G5=生 E5=日 C5=快 B4=乐 A4 F5=祝/.75 F5=你/.25 E5=生 C5=日 D5=快 C5=乐/3' },
    { title: '卡农', about: '慢慢弹，让声音叠在一起', bpm: 72, meter: 4, melody: true, text: 'E5/2 D5/2 C5/2 B4/2 A4/2 G4/2 A4/2 B4/2 C5 E5 G5 F5 E5 C5 E5 D5 C5 A4 C5 G4 F4 A4 G4 B4 C5/4' },
    { title: '三个键一扫', about: '一个拇指扫出和弦', bpm: 60, meter: 4, text: '[C] _/4 [F] _/4 [C] _/4 [G] _/4 [Am] _/4 [F] _/4 [G] _/4 [C] _/4' },
  ]

  /** 表里没有的，弹里面最像的：根音要对，音都得是这个和弦里的。C7、Cadd9 就弹 C */
  shape(root: number, kind: number[]): Shape | null {
    for (const own of [true, false]) // 先找同一个根音的
      for (const c in this.table) {
        const on = this.pitches(this.find(c)!.frets).filter(p => p >= 0).map(p => mod(p - root, 12))
        if ((spell(c)![0] === root) === own && on.includes(0) && on.every(p => kind.includes(p))) return this.find(c)
      }
    return null
  }

  /** 左半边左手，右半边右手，正中间哪只手都行 */
  finger(i: number) { return i === 8 ? 0 : i < 8 ? 1 : 2 }

  how(e: Ev): string {
    if (this.isSingle(e.frets)) return e.frets[8] >= 0 ? t('{0}，哪只手都行', super.how(e)) : super.how(e)
    const said: string[] = []
    for (const hand of [1, 2]) {
      const on = this.on(e.frets).filter(i => e.fingers[i] === hand)
      if (hand === 1) on.reverse() // 两只手都从中间往外扫
      if (on.length) said.push(t(on.length === 1 ? '{0}弹 {1}' : '{0}一下扫过 {1}', this.fingers[hand], on.map(i => this.tones[i]).join(t('、'))))
    }
    return said.join(t('，同时'))
  }
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

class Piano extends Instrument {
  title = '钢琴'
  about = '一个键一个音，最直观'
  dir = 'piano'
  keyed = true
  tunable = false
  legato = true
  open = range(48, 85)
  tones = this.open.map(p => NOTES[p % 12])
  names = this.open.map(p => this.where(p))
  fingers = ['', '拇指', '食指', '中指', '无名指', '小指'] // 钢琴的指法从拇指数起
  sounds: [number, number][] = [[48, 48.01], [52, 51.95], [56, 55.98], [60, 59.97], [62, 61.95], [64, 63.99], [66, 65.97], [68, 67.97], [70, 69.99], [72, 71.94], [76, 75.98], [80, 80], [84, 83.98]]
  lessons = [
    { title: '认识五个键', about: '右手五指，一指管一键', bpm: 66, meter: 4, melody: true, text: 'C4=1 D4=2 E4=3 F4=4 G4=5/2 _/2 G4=5 F4=4 E4=3 D4=2 C4=1/2 _/2 C4=1 E4=3 G4=5 E4=3 C4=1/2' },
    { title: '欢乐颂', about: '手不用挪，只用这五个键', bpm: 84, meter: 4, melody: true, text: 'E4=3 E4=3 F4=4 G4=5 G4=5 F4=4 E4=3 D4=2 C4=1 C4=1 D4=2 E4=3 E4=3/1.5 D4=2/.5 D4=2/2 E4=3 E4=3 F4=4 G4=5 G4=5 F4=4 E4=3 D4=2 C4=1 C4=1 D4=2 E4=3 D4=2/1.5 C4=1/.5 C4=1/2' },
    { title: '两只老虎 · 旋律', about: '小指伸到 A，拇指伸到 G', bpm: 80, meter: 4, melody: true, text: TIGER },
    { title: '小星星 · 旋律', about: '六个键的完整歌曲', bpm: 72, meter: 4, melody: true, text: STAR },
    { title: 'C 和弦', about: '拇指、中指、小指一起按', bpm: 60, meter: 4, text: '[C] ' + COUNT.repeat(3) },
    { title: '换和弦', about: 'C、F、G7，手几乎不用挪', bpm: 60, meter: 4, text: `[C] ${COUNT}[F] ${COUNT}[C] ${COUNT}[G7] ${COUNT}[C] ${COUNT}` },
    { title: '小星星 · 弹唱', about: '三个和弦，边弹边唱', bpm: 66, meter: 4, text: STAR },
    { title: '生日快乐', about: '三拍子，数 一二三', bpm: 80, meter: 3, text: HAPPY },
  ]

  chords() { return 'C Cm C7 Cmaj7 D Dm D7 Dm7 Eb E Em E7 Em7 F Fm F7 Fmaj7 F#m G Gm G7 Gmaj7 A Am A7 Am7 Bb B Bm B7'.split(' ') }
  lookUp(name: string) {
    const sp = spell(name)
    return sp && this.shape(sp[0], sp[1])
  }

  /** 真钢琴有 88 个键，弹到这 37 个外面也叫得出名字 */
  where(p: number) { return p === 60 ? '中央 C' : NOTES[p % 12] + (Math.floor(p / 12) - 1) }

  /** 右手在中央 C 附近弹：原位、转位里挑离 C–G 这个手位最近的，差不多就用原位，好记 */
  shape(root: number, kind: number[]): Shape {
    const n = kind.length
    let best: number[] = []
    let cost = 1e9
    for (const k of range(n)) // 从第几个音往上叠
      for (const low of [48, 60]) {
        const ps = range(k, k + n).map(j => low + root + kind[j % n] + Math.floor(j / n) * 12)
        const v = Math.abs(ps[0] - 60) + Math.abs(ps[n - 1] - 67) + Math.max(0, 57 - ps[0]) - (k ? 0 : 5)
        if (v < cost) [cost, best] = [v, ps]
      }
    const gap = best[n - 1] - best[n - 2] // 最上面两个音隔得近就用无名指，隔得远用食指
    const hand = n === 3 ? [1, gap < 3 ? 4 : gap < 5 ? 3 : 2, 5] : [1, 2, gap < 3 ? 4 : 3, 5]
    const frets = this.none()
    const fingers = frets.map(() => 0)
    best.forEach((p, j) => {
      frets[p - this.open[0]] = 0
      fingers[p - this.open[0]] = hand[j]
    })
    return { frets, fingers }
  }

  /** 黑键越多越难 */
  hard(name: string) {
    const c = this.find(name)
    return c ? this.on(c.frets).reduce((sum, i) => sum + (black(this.open[i]) ? 3 : 1), 0) : 50
  }

  /** 拇指放中央 C，往右一指一键，再高的都归小指；往左是中指跨过拇指，接着往下数 */
  finger(i: number) {
    const p = this.open[i]
    return (p >= 60 ? [1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5] : [1, 2, 2, 3, 3, 4, 4, 1, 2, 2, 3, 3])[p % 12]
  }
}

export const black = (p: number) => NOTES[p % 12].length > 1

export const BAND = { ukulele: new Ukulele(), guitar: new Guitar(), bass: new Bass(), kalimba: new Kalimba(), piano: new Piano() }
export type Kind = keyof typeof BAND
