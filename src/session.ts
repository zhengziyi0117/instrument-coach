import { t } from './i18n'
import type { Ear, Hit, Verdict } from './ear'
import type { Ev, Instrument } from './instruments'
import type { Song } from './sheet'

// 一次练习：听到你弹的声音后逐根弦给反馈。等我弹：弹对才往下走；跟节奏：谱子自己走，还看早晚。
export type Tone = 'plain' | 'good' | 'soso' | 'bad'
export type Note = { text: string; tip: string; tone: Tone }
export type Result = { score: number; chords: Record<string, [number, number]>; advice: string; drill: [string, string] | null; part: boolean } // part：没从头弹到尾

export class Session {
  b = 0 // 现在在第几拍
  idx = 0
  marks: string[] // 每个音的结果："" 未弹 / good / fixed 改对的 / early / late / wrong / miss / skip 跳过的
  lamps!: string[] // 刚才这一下，每根弦的结论
  note!: Note
  rev = 0 // 变了就要重画
  over = false
  private start = 0 // 从第几个音开始的
  private base = 0 // 预备拍数完，是第几拍
  private tries = 0
  private since = 0 // 从上一个音弹对到现在的秒数
  private hush = 0 // 自己放声音时，不听
  private clock = 0
  private count = 0
  private chords: Record<string, [number, number]> = {}
  private slips: Record<string, number> = {}
  private swaps: Record<string, number> = {}

  constructor(readonly song: Song, readonly inst: Instrument, readonly ear: Ear, readonly follow: boolean, public speed: number, readonly tick: () => void = () => {}) {
    this.marks = song.events.map(() => '')
    this.seek(0)
  }

  /** 从第 k 个音开始弹。前面弹过的成绩留着，没弹过的算跳过；回到开头就全部重来 */
  seek(k: number) {
    const e = this.song.events[k]
    if (!k) [this.chords, this.slips, this.swaps] = [{}, {}, {}]
    this.marks = this.marks.map((m, i) => (i >= k ? '' : m || 'skip'))
    this.idx = this.start = k
    this.base = k ? e.b : 0
    this.b = this.follow ? this.base - this.song.meter : e.b
    this.tries = this.since = 0
    this.over = false
    this.lamps = this.inst.none().map(() => '')
    this.say(this.inst.how(e), t(this.follow ? '等圆圈碰到竖线再弹' : '弹对了会自动往下走，不用着急'))
  }

  /** 正在数预备拍 */
  get ready() { return this.follow && this.b < this.base }

  /** 眼前该弹的。跟节奏时，过了的那个要留到下一个来 */
  get now(): Ev { return this.song.events[Math.min(Math.max(0, this.idx - (this.follow && this.idx > this.start ? 1 : 0)), this.song.events.length - 1)] }
  get next(): Ev | undefined { return this.song.events.slice(this.idx).find(e => String(e.frets) !== String(this.now.frets)) }

  private say(text: string, tip = '', tone: Tone = 'plain') {
    this.note = { text, tip, tone }
    this.rev++
  }

  /** 放标准音时先别听 */
  mute(sec: number) { this.hush = this.clock + sec }

  heard(hit: Hit) {
    const { song, inst } = this
    if (this.over || this.clock < this.hush || hit.peaks.top < 0.0012) return
    let k = this.idx
    let off = 0
    if (this.follow) { // 找离这一下最近、还没判过的音
      const at = this.b - (hit.ago * this.speed * song.bpm) / 60
      k = -1
      song.events.forEach((e, i) => { if (!this.marks[i] && Math.abs(e.b - at) < (k >= 0 ? Math.abs(song.events[k].b - at) : 0.45)) k = i })
      if (k < 0) return
      off = ((at - song.events[k].b) * 60) / (song.bpm * this.speed)
    } else if (k >= song.events.length) return
    const e = song.events[k]
    const j = this.ear.judge(hit, e.frets)
    if (!inst.isSingle(e.frets)) this.hush = Math.max(this.hush, this.clock + 0.25) // 慢慢扫过去会听成两三下，后面的不算
    const name = inst.label(e)
    const tally = (this.chords[name] ??= [0, 0])
    tally[1]++
    this.count++
    this.lamps = j.strings.map(s => s.state)
    j.strings.forEach((s, i) => {
      if (((s.state === 'open' || s.state === 'wrong') && e.frets[i] > 0) || (inst.keyed && (s.state === 'wrong' || s.state === 'weak'))) {
        const key = e.name ? t('{0} 和弦的 {1}', name, inst.names[i]) : name
        this.slips[key] = (this.slips[key] ?? 0) + 1
      }
    })
    if (j.ok) tally[0]++
    if (this.follow) {
      this.marks[k] = !j.ok ? 'wrong' : off < -0.13 ? 'early' : off > 0.13 ? 'late' : 'good'
      return this.reply(j, e, this.marks[k])
    }
    if (!j.ok) {
      this.tries++
      return this.reply(j, e, 'wrong')
    }
    this.marks[k] = this.tries ? 'fixed' : 'good'
    if (k > 0 && inst.label(song.events[k - 1]) !== name) {
      const pair = `${inst.label(song.events[k - 1])} → ${name}`
      this.swaps[pair] = Math.max(this.swaps[pair] ?? 0, this.since)
    }
    this.reply(j, e, this.marks[k])
    this.tries = 0
    this.since = 0
    this.idx++
    this.lamps = this.lamps.map(() => '') // 图已经换成下一个了
  }

  /** 把判定说成人话：先说最要紧的一条，再给怎么改 */
  private reply(j: Verdict, e: Ev, mark: string) {
    const { inst, song } = this
    if (j.ok) {
      let [text, tip, tone]: [string, string, Tone] = [t(['对了', '漂亮', '就是这个声音', '很好'][this.count % 4]), '', 'good']
      if (mark === 'early') [text, tip, tone] = [t('弹对了，早了一点'), t('等圆圈碰到竖线再弹'), 'soso']
      if (mark === 'late') [text, tip, tone] = [t('弹对了，晚了一点'), t('手提前抬起来准备'), 'soso']
      j.strings.forEach((s, i) => {
        if (s.state === 'weak') tip = t('{0}有点闷，看看是不是被旁边的手指碰到了', inst.names[i])
        if (s.state === 'more') tip = t('{0}不用弹，扫弦时让过它', inst.names[i])
      })
      if (j.also >= 0) tip = t('不过 {0} 也响了，这里只弹一个键', inst.names[j.also])
      const next = song.events[this.idx + 1]
      if (!tip && next && !this.follow) {
        const [name, way] = [inst.label(next), inst.how(next)]
        const same = String(next.frets) === String(e.frets)
        tip = way.includes(name) ? t(same ? '继续弹：{0}' : '下一个：{0}', way) : t(same ? '继续弹 {0}：{1}' : '下一个 {0}：{1}', name, way)
      }
      return this.say(text, tip, tone)
    }
    let text = ''
    let tip = inst.how(e)
    if (j.also >= 0) text = t('多碰到 {0} 了', inst.names[j.also])
    else if (j.heard && j.heard !== e.name) text = t('听起来像 {0}，这里要弹 {1}', j.heard, inst.label(e))
    else {
      const slip = j.strings.map((s, i) => inst.slip(e, i, s)).findLast(Boolean)
      if (slip) [text, tip] = slip
    }
    if (!text) {
      const dull = inst.names.filter((_, i) => j.strings[i].state === 'weak')
      text = dull.length ? t('{0}没响出来', dull.map(n => t(n)).join(t('和 '))) : t('再试一次')
      tip = t('慢一点，一个一个弹着听，哪个闷就调整哪根手指')
    }
    if (this.tries >= 3) tip = t('点「听一下」对照正确的声音，或者一个音一个音慢慢弹')
    this.say(text, tip, 'bad')
  }

  step(dt: number) {
    const { song, follow } = this
    const n = song.events.length
    this.clock += dt
    this.since += dt
    const pace = (this.speed * song.bpm) / 60
    if (follow && !this.over) {
      const was = this.b
      this.b += dt * pace
      if (Math.floor(this.b - this.base) !== Math.floor(was - this.base) && this.b < this.base - 0.5) this.tick() // 只在预备拍出声，正式开始后不响，免得被麦克风听进去
      while (this.idx < n && song.events[this.idx].b <= this.b) {
        this.idx++
        this.lamps = this.lamps.map(() => '')
        this.rev++
      }
      for (let i = 0; i < this.idx; i++) // 声音要弹完 0.3 秒左右（低音乐器 0.5 秒）才判得出来，过了这段还没有就算漏掉
        if (!this.marks[i] && this.b - song.events[i].b > 0.45 + (0.18 + this.inst.window / 12000) * pace) {
          this.marks[i] = 'miss'
          this.say(t('漏了一下，没关系，接着来'), t('跟不上就把速度调慢'), 'soso')
        }
    } else if (this.idx < n) this.b += (song.events[this.idx].b - this.b) * (1 - Math.exp(-dt * 9))
    if (!this.over && (follow ? this.b > song.events[n - 1].b + 1.8 : this.idx >= n)) {
      this.over = true
      this.rev++
    }
  }

  /** 汇总成绩和最值得练的地方 */
  result(): Result {
    const has = (m: string) => this.marks.filter(x => x === m).length
    const score = Math.round((100 * (has('good') + 0.6 * (has('fixed') + has('early') + has('late')))) / Math.max(1, this.marks.length - has('skip')))
    const most = (o: Record<string, number>) => Object.entries(o).reduce((a, e) => (e[1] > a[1] ? e : a), ['', 0] as [string, number])
    const [slip, times] = most(this.slips)
    const [swap, sec] = most(this.swaps)
    const pair = swap.split(' → ') as [string, string]
    return {
      score, chords: this.chords, part: has('skip') > 0,
      advice: times >= 2 ? t('{0} 有 {1} 次没按好。单独弹它，听清楚了再连起来。', slip, times)
        : sec > 2.5 ? t(this.inst.keyed ? '{0} 换得最慢，用了 {1} 秒。先不出声，只练眼睛和手找到下一个键。' : '{0} 换得最慢，用了 {1} 秒。先不出声，只练手指来回放。', swap, sec.toFixed(1))
        : score >= 90 ? t(this.follow ? '很稳，把速度再调快一点试试。' : '很稳。试试「跟节奏」，或者把速度调快一点。')
        : t('再来一遍，这次只求每个音都响清楚，慢没关系。'),
      drill: swap && pair.every(c => this.inst.find(c)) ? pair : null, // 单音没法单独练来回换
    }
  }
}
