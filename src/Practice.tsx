import { Button, Glass, Navbar, NavbarBackLink, Page, Range, Segmented, SegmentedButton, Sheet, Stepper } from 'konsta/react'
import { Maximize, Mic, Minimize, Play, RotateCcw, Square, Volume2 } from 'lucide-react'
import { memo, useEffect, useReducer, useRef, useState } from 'react'
import { listen, playSong, strum, tick, type Tape } from './audio'
import { range } from './chords'
import { Diagram, HUE } from './Diagram'
import { Ear } from './ear'
import { t } from './i18n'
import type { Instrument } from './instruments'
import { Session, type Result } from './session'
import type { Song } from './sheet'
import { useSaved } from './store'

/** 每拍多宽：平时 62，有十六分音符的拉宽，圆点才不会叠在一起 */
const width = (s: Song) => Math.min(104, Math.max(62, 26 / Math.min(1, ...s.events.map((e, i) => e.b - (s.events[i - 1]?.b ?? -1)).filter(d => d > 0.01))))
const HIT = 84 // 判定线 x
const TONE = { plain: '', good: 'text-green-700 dark:text-green-400', soso: 'text-amber-700 dark:text-amber-400', bad: 'text-red-600 dark:text-red-400' }
const MARK: Record<string, string> = { good: '#2fae55', fixed: '#2fae55', early: '#f08c00', late: '#f08c00', wrong: '#ff3b30', miss: '#8e8e93' }

type Props = { full: boolean; setFull: (on: boolean) => void; title: string; song: Song; inst: Instrument; onBack: () => void; onDrill: (d: [string, string]) => void; onDone: (score: number, follow: boolean) => void }

export function Practice({ full, setFull, title, song, inst, onBack, onDrill, onDone }: Props) {
  const [follow, setFollow] = useSaved('follow', false)
  const [speed, setSpeed] = useSaved('speed', 80)
  const [round, again] = useReducer((n: number) => n + 1, 0)
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [oops, setOops] = useState('')
  const [deaf, setDeaf] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const ear = useRef<Ear>(null!)
  ear.current ??= new Ear(inst)
  const [playing, setPlaying] = useState(false) // 正在试听
  const [look, setLook] = useState(-1) // 试听、拖谱子的时候看的是第几个音；-1 是正常练
  const [lost, setLost] = useState('') // 试听放不出来的原因
  const tape = useRef<Tape | null>(null)
  const hold = useRef<number | null>(null) // 正拖到第几拍
  const shown = useRef(0) // 谱子现在画在第几拍
  const pull = useRef<{ x: number; b: number; px: number } | null>(null)
  const settle = useRef(0)
  const game = useRef<Session>(null!)
  const made = useRef('')
  const run = `${round} ${follow}`
  if (made.current !== run) {
    const k = made.current.startsWith(`${round} `) ? (look >= 0 ? look : game.current.idx) : 0 // 换模式停在原处，点重来才回到头
    made.current = run
    game.current = new Session(song, inst, ear.current, follow, speed / 100, tick)
    if (k && k < song.events.length) game.current.seek(k)
  }
  const s = game.current
  const px = width(song)
  s.speed = speed / 100
  const lane = useRef<SVGGElement>(null)
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => { // 麦克风：进来就开，离开就关
    let stop: (() => void) | undefined
    let left = false
    let last = performance.now()
    ear.current.onHit = h => { if (!tape.current && hold.current === null) game.current.heard(h) } // 试听时听到的是自己
    listen((x, rate) => {
      if (x.some(v => v !== 0)) last = performance.now()
      ear.current.feed(x, rate)
    }).then(f => {
      if (left) f()
      else stop = f
    }, e => setOops(e.message))
    const watch = setInterval(() => setDeaf(!!stop && !document.hidden && performance.now() - last > 2500), 1000)
    return () => {
      left = true
      clearInterval(watch)
      stop?.()
    }
  }, [])

  useEffect(() => { // 每帧往前走。谱子的位置直接改，画面有变化才重画
    let id = 0
    let was = performance.now()
    let rev = -1
    let over = false
    let timer = 0
    const frame = (now: number) => {
      const g = game.current
      if (!tape.current && hold.current === null) g.step(Math.min(0.1, (now - was) / 1000))
      was = now
      const b = shown.current = hold.current ?? tape.current?.at() ?? g.b
      if (tape.current) setLook(Math.max(0, song.events.findLastIndex(e => e.b < b + 0.02)))
      lane.current?.setAttribute('transform', `translate(${HIT - b * px} 0)`)
      if (bar.current) bar.current.style.transform = `scaleX(${ear.current.level})`
      if (g.rev !== rev) {
        rev = g.rev
        redraw()
      }
      if (g.over && !over) {
        over = true
        timer = window.setTimeout(() => {
          const r = g.result()
          setResult(r)
          if (!r.part) onDone(r.score, g.follow)
        }, 900)
      }
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(id)
      clearTimeout(timer)
    }
  }, [run])

  const n = song.events.length
  const near = (b: number) => song.events.reduce((a, e, i) => (Math.abs(e.b - b) < Math.abs(song.events[a].b - b) ? i : a), 0)
  const halt = () => {
    tape.current?.stop()
    tape.current = null
  }
  const roll = (k: number, sp = speed) => {
    halt()
    tape.current = playSong(inst, song, song.events[k].b, sp / 100, why => { // 放完了，轮到你从头弹
      tape.current = null
      setPlaying(false)
      setLook(-1)
      setLost(why ?? '')
      game.current.seek(0)
    })
  }
  const toggle = () => {
    setLost('')
    setPlaying(!playing)
    if (!playing) return roll(s.idx < n ? s.idx : 0)
    halt()
    if (look >= 0) s.seek(look)
    s.mute(0.5) // 喇叭里的尾音别听进去
    setLook(-1)
  }
  /** 拖谱子：停下来跟着手走。松手后，在试听就从这里接着放，不然就从这里开始弹 */
  const grab = (b: number) => {
    if (s.over) return
    halt()
    hold.current = Math.min(song.events[n - 1].b, Math.max(song.events[0].b, b))
    setLook(near(hold.current))
  }
  const drop = () => {
    pull.current = null
    if (hold.current === null) return
    const b = hold.current
    hold.current = null
    if (playing) return roll(near(b))
    s.seek(near(b))
    if (!follow) s.b = b // 从手松开的地方滑过去
    setLook(-1)
  }
  const does = useRef({ drop, toggle, playing })
  does.current = { drop, toggle, playing }
  useEffect(() => {
    const up = () => does.current.drop()
    const hide = () => { if (document.hidden && does.current.playing) does.current.toggle() }
    const ends = ['pointerup', 'pointercancel', 'touchend', 'keyup']
    ends.forEach(t => addEventListener(t, up))
    document.addEventListener('visibilitychange', hide)
    return () => {
      ends.forEach(t => removeEventListener(t, up))
      document.removeEventListener('visibilitychange', hide)
      clearTimeout(settle.current)
      halt()
    }
  }, [])
  /** 手指沿着谱子的方向在哪。苹果手机的浏览器不让网页横屏，全屏时是用 CSS 转过来的，左右划就成了上下划 */
  const along = (x: React.PointerEvent<HTMLElement>) => (getComputedStyle(x.currentTarget.closest('.k-page')!).rotate === '90deg' ? x.clientY : x.clientX)
  /** 谱子上一拍在屏幕上有多宽（谱子在平板上是放大的） */
  const beat = (el: HTMLElement) => px * (+getComputedStyle(el.firstElementChild!).zoom || 1)

  const seen = look >= 0
  const e = seen ? song.events[look] : s.now
  const next = seen ? song.events.slice(look).find(x => String(x.frets) !== String(e.frets)) : s.next
  const spot = Math.min(n - 1, seen ? look : s.idx)
  const rest = n - spot
  const note = playing ? { text: t('正在放给你听'), tip: t('拖谱子可以换地方。点停，就从那里开始弹'), tone: 'plain' as const }
    : seen ? { text: t('从这里开始'), tip: inst.how(e), tone: 'plain' as const }
    : lost ? { text: t('放不出来'), tip: lost, tone: 'bad' as const } : oops ? { text: t('听不到你弹'), tip: oops, tone: 'bad' as const } : deaf ? { text: t('没收到麦克风的声音'), tip: t('看看是不是别的应用在用麦克风，或者手机关了麦克风开关'), tone: 'bad' as const } : s.note
  const restart = () => {
    halt()
    setPlaying(false)
    setLook(-1)
    setLost('')
    setResult(null)
    again()
  }
  const faster = (d: number) => {
    const v = Math.min(150, Math.max(40, speed + d))
    setSpeed(v)
    if (tape.current) roll(look, v)
  }
  const hear = () => {
    s.mute(2.4)
    strum(inst, e.frets)
  }
  const hands = [...new Set(song.events.flatMap(x => x.fingers))].filter(Boolean).sort()
  return (
    <Page colors={{ bgIos: 'bg-transparent' }} className={`flex flex-col overflow-hidden pb-safe-3 ${full ? 'full pt-safe-2' : ''}`}>
      <Navbar className="tight:!pt-1 full:!hidden" title={<span className="block max-w-[calc(100vw-14rem)] truncate">{title}</span>} left={<NavbarBackLink onClick={onBack} />}
        right={<><button aria-label={t('全屏')} onClick={() => setFull(true)} className="grid size-11 place-items-center"><Maximize className="size-5" /></button>
          <button aria-label={t('重来')} onClick={restart} className="grid size-11 place-items-center"><RotateCcw className="size-5" /></button></>} />
      <div className="play @container mx-auto min-h-0 w-full max-w-[100rem] flex-1 pr-safe pl-safe full:max-w-none">
      <div className="cursor-grab touch-none [grid-area:lane] active:cursor-grabbing"
        onPointerDown={x => {
          if (!x.isPrimary) return
          x.currentTarget.setPointerCapture(x.pointerId)
          pull.current = { x: along(x), b: shown.current, px: beat(x.currentTarget) }
        }}
        onPointerMove={x => {
          const p = pull.current
          if (p && x.isPrimary && (hold.current !== null || Math.abs(along(x) - p.x) > 5)) grab(p.b - (along(x) - p.x) / p.px)
        }}
        onWheel={x => { // 触控板左右划
          if (Math.abs(x.deltaX) <= Math.abs(x.deltaY)) return
          grab((hold.current ?? shown.current) + x.deltaX / beat(x.currentTarget))
          clearTimeout(settle.current)
          settle.current = window.setTimeout(() => does.current.drop(), 250)
        }}>
        <Lane inner={lane} song={song} inst={inst} marks={s.marks.join()} idx={seen ? look : follow ? -1 : s.idx} count={!seen && s.ready} />
      </div>
      <div className="flex items-center gap-3 px-4 pt-3 [grid-area:bar] tight:pt-2 tall:px-6 tall:pt-5 full:!pt-0 full:pe-0">
        {full && <><button aria-label={t('退出全屏')} onClick={() => setFull(false)} className="-mx-1.5 grid size-9 shrink-0 place-items-center"><Minimize className="size-5" /></button>
          <button aria-label={t('重来')} onClick={restart} className="-mx-1.5 grid size-9 shrink-0 place-items-center"><RotateCcw className="size-5" /></button></>}
        <Button tonal rounded inline disabled={s.over} className="shrink-0 !px-4" onClick={toggle}>{playing ? <Square className="me-1.5 size-4 fill-current" /> : <Play className="me-1.5 size-4 fill-current" />}{t(playing ? '停' : '试听')}</Button>
        <Range aria-label={t('从哪里开始')} className="flex-1" min={0} max={Math.max(1, n - 1)} step={1} value={spot} onChange={(x: React.ChangeEvent<HTMLInputElement>) => grab(song.events[Math.min(n - 1, +x.target.value)].b)} />
        <span className="shrink-0 text-[13px] tabular-nums opacity-60 full:@max-2xl:hidden">{t('{0}/{1} 小节', Math.floor(song.events[spot].b / song.meter) + 1, Math.ceil(song.end / song.meter))}</span>
      </div>
      <div className="flex items-baseline justify-between gap-3 self-end full:flex-col full:justify-center full:gap-0 full:self-center full:!py-0 px-5 pt-3 [grid-area:head] tight:pt-0 tall:px-6 tall:pb-3">
        <p className="text-4xl font-bold first-letter:uppercase tight:text-2xl tall:text-5xl">{inst.label(e)}</p>
        <p className="shrink-0 opacity-60">{next ? t('接下来 {0}', inst.label(next)) : rest > 1 ? t('还有 {0} 下', rest) : t('最后一下')}</p>
      </div>
      <div className="flex min-h-0 flex-col [grid-area:fret] tall:py-4">
      <div className="min-h-0 flex-1 px-5 py-2 full:px-4 full:py-0"><Diagram inst={inst} e={e} song={song} lamps={seen ? [] : s.lamps} wide={full} /></div>
      {hands.length > 1 && <p className="flex justify-center gap-4 pb-2 text-[13px] tight:hidden tall:text-[15px] full:hidden">{hands.map(f => (
        <span key={f} className="flex items-center gap-1.5"><i className="grid size-4.5 place-items-center rounded-full text-[11px] font-bold text-white not-italic" style={{ background: HUE[f] }}>{f}</i>{t(inst.fingers[f]).replace(' finger', '')}</span>
      ))}</p>}
      </div>
      <Glass highlight={false} className="mx-4 min-h-24 rounded-3xl px-5 py-3 [grid-area:note] tight:!touch-pan-y tight:min-h-0 tight:overflow-y-auto tight:py-1.5 tall:min-h-32 tall:py-5 full:my-1.5 full:!min-h-14 full:!py-1.5">
        <div aria-live="polite" className="first-letter:uppercase">
          <p className={`text-lg leading-snug first-letter:uppercase font-semibold short:full:inline tight:text-base tall:text-2xl ${TONE[note.tone]}`}>{note.text}</p>
          {note.tip && <p className="pt-0.5 text-[15px] first-letter:uppercase leading-snug opacity-75 short:full:ms-3 short:full:inline tight:pt-0 tight:text-[13px] tall:pt-1.5 tall:text-lg">{note.tip}</p>}
        </div>
      </Glass>
      <div className="[grid-area:foot] tight:flex tight:items-center tight:pt-2 full:!flex full:items-center full:!pt-0">
      <div className="flex items-center gap-2 px-6 pt-3 text-[13px] opacity-70 tight:w-22 tight:py-0 tight:ps-5 tight:pe-0 full:!w-16 full:!p-0 full:!ps-3 full:@max-xl:!hidden">
        <Mic className="size-4 shrink-0" />
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-current/15"><div ref={bar} className="size-full origin-left rounded-full bg-green-600" style={{ transform: 'scaleX(0)' }} /></div>
      </div>
      <div className="flex items-center gap-3 px-4 pt-3 tight:flex-1 tight:pt-0 full:!pt-0 full:ps-3">
        <Segmented strong rounded className="flex-1 full:min-w-43">
          <SegmentedButton active={!follow} className="!px-1 whitespace-nowrap" onClick={() => setFollow(false)}>{t('等我弹对')}</SegmentedButton>
          <SegmentedButton active={follow} className="!px-1 whitespace-nowrap" onClick={() => setFollow(true)}>{t('跟节奏')}</SegmentedButton>
        </Segmented>
        {follow || playing ? <Stepper rounded value={`${speed}%` as never} onMinus={() => faster(-10)} onPlus={() => faster(10)} />
          : <Button tonal rounded inline onClick={hear}><Volume2 className="me-1.5 size-5" />{t('听一下')}</Button>}
      </div>
      </div>
      </div>
      <Sheet opened={!!result} className="mx-auto w-full max-w-lg pb-safe-4 short:max-w-3xl" onBackdropClick={restart}>
        {result && <Score r={result} title={title} onAgain={restart} onBack={onBack} onDrill={onDrill} />}
      </Sheet>
    </Page>
  )
}

function Score({ r, title, onAgain, onBack, onDrill }: { r: Result; title: string; onAgain: () => void; onBack: () => void; onDrill: (d: [string, string]) => void }) {
  const rows = Object.entries(r.chords).sort(([, a], [, b]) => a[0] / a[1] - b[0] / b[1]).slice(0, 5)
  return (
    <div className="max-h-[92dvh] overflow-y-auto short:max-h-[92dvmin] px-6 pt-6 short:grid short:grid-cols-2 short:gap-8 short:pt-4">
      <div>
      <p className="opacity-65">{title}</p>
      <p className="text-7xl font-bold">{r.score}<span className="ms-1 text-2xl">{t('分')}</span></p>
      <div className="space-y-2.5 py-4">
        {rows.map(([name, [good, all]]) => (
          <div key={name} className="flex items-center gap-3">
            <span className="w-20 truncate font-semibold">{name}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-current/10"><div className="h-full rounded-full" style={{ width: `${(good / all) * 100}%`, background: good / all > 0.8 ? MARK.good : MARK.wrong }} /></div>
            <span className="text-sm opacity-65">{t('{0} 下对 {1} 下', all, good)}</span>
          </div>
        ))}
      </div>
      </div>
      <div>
      <p className="pb-5 leading-relaxed">{r.advice}{r.part && <span className="block pt-1 opacity-65">{t('这次是从中间开始的，不记进练习记录。')}</span>}</p>
      <Button large rounded onClick={onAgain}>{t('再来一遍')}</Button>
      <div className="flex gap-3 pt-3">
        {r.drill && <Button large rounded tonal onClick={() => onDrill(r.drill!)}>{t('只练 {0}', r.drill.join(' ⇄ '))}</Button>}
        <Button large rounded tonal onClick={onBack}>{t('选别的')}</Button>
      </div>
      </div>
    </div>
  )
}

/** 往左走的谱子。有单音就画线谱：弦一行一根，最细的在上；琴键按音高从下往上 */
const Lane = memo(function Lane({ inner, song, inst, marks, idx, count }: { inner: React.Ref<SVGGElement>; song: Song; inst: Instrument; marks: string; idx: number; count: boolean }) {
  const mark = marks.split(',')
  const tab = inst.keyed || song.events.some(e => inst.isSingle(e.frets))
  const n = inst.open.length
  const order = range(n)
  if (inst.keyed) order.sort((a, b) => inst.open[a] - inst.open[b])
  const used = order.map((_, k) => k).filter(k => !inst.keyed || song.events.some(e => e.frets[order[k]] >= 0))
  const [low, high] = [used[0], used.at(-1)!]
  const px = width(song)
  const gap = Math.min(inst.keyed ? 20 : 24, 80 / Math.max(1, high - low))
  const y = (k: number) => 112 - (k - low) * gap
  const r = inst.keyed ? 12 : gap / 2 // 弦上的圆点刚好不碰，同时按的上下对齐
  return (
    <div className="relative mx-4 mt-2 h-40 overflow-hidden tight:[zoom:0.8] short:[zoom:0.7] tall:[zoom:1.35] rounded-3xl bg-white/55 dark:bg-white/8">
      <svg className="absolute inset-0 size-full" aria-hidden>
        {tab && !inst.keyed && order.map(k => <line key={k} x1={0} x2="100%" y1={y(k)} y2={y(k)} stroke="currentColor" opacity={0.2} />)}
        <line x1={HIT} x2={HIT} y1={tab ? 24 : 44} y2={128} stroke={HUE[0]} strokeWidth={3} strokeLinecap="round" opacity={0.6} />
        <g ref={inner} transform={`translate(${HIT} 0)`}>
          {range(0, song.end + 1, song.meter).map(b => <line key={b} x1={(b - 0.5) * px} x2={(b - 0.5) * px} y1={28} y2={122} stroke="currentColor" opacity={0.15} />)}
          {song.events.map((e, i) => {
            const now = i === idx
            const fill = now ? HUE[0] : MARK[mark[i]]
            const text = fill ? '#fff' : 'currentColor'
            const x = e.b * px
            const named = e.name && song.events[i - 1]?.name !== e.name
            let last = 999
            let push = 0
            return (
              <g key={i} opacity={mark[i] === 'skip' && !now ? 0.3 : undefined}>
                {named && <text x={x} y={tab ? 18 : 34} textAnchor="middle" fontSize={tab ? 14 : 22} fontWeight={700} fill="currentColor">{e.name}</text>}
                {tab ? range(low, high + 1).filter(k => e.frets[order[k]] >= 0).map(k => {
                  push = inst.keyed && last - y(k) < r * 1.7 ? r * 1.8 - push : 0 // 两个键挨得近，上面那个往右错开，不然盖住字
                  last = y(k)
                  return (
                    <g key={k} transform={`translate(${x + push} ${y(k)})`}>
                      <circle r={now && inst.keyed ? r + 2 : r} fill={fill ?? 'currentColor'} />
                      <text y={r * 0.38} textAnchor="middle" fontSize={r * 1.15} fontWeight={700} className={fill ? 'fill-white' : 'fill-white dark:fill-black'}>{inst.keyed ? inst.tones[order[k]] : e.frets[order[k]]}</text>
                    </g>
                  )
                }) : (
                  <g transform={`translate(${x} 78)`}>
                    <circle r={now ? 19 : 16} fill={fill ?? 'currentColor'} opacity={fill ? 1 : 0.14} />
                    <path d="M0-7V6M-5 1.5 0 7 5 1.5" fill="none" stroke={text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                )}
              </g>
            )
          })}
          {song.words.map((w, i) => <text key={i} x={w.b * px} y={148} textAnchor="middle" fontSize={17} fill="currentColor">{w.text}</text>)}
        </g>
      </svg>
      {count && <p className="absolute top-1/3 -translate-x-1/2 rounded-full bg-white/85 px-4 py-0.5 text-xl font-semibold text-black/60 dark:bg-black/70 dark:text-white/70" style={{ left: HIT + px * 1.6 }}>{t('预备…')}</p>}
    </div>
  )
})
