import { useEffect, useRef } from 'react'
import { Orientation, SVGuitarChord, type Barre, type Finger } from 'svguitar'
import { range } from './chords'
import { black, type Ev, type Instrument } from './instruments'
import type { Song } from './sheet'

/** 按手指编号上色 */
export const HUE = ['#0a7d75', '#f2649b', '#2f8fe8', '#f2a516', '#a15ae0', '#1fa38f']
const LAMP: Record<string, string> = { wrong: '#ff3b30', open: '#ff3b30', weak: '#ff9500', more: '#ff9500' }

type Props = { inst: Instrument; e: Ev; song: Song; lamps: string[]; wide: boolean }
/** 手指放哪：弦乐器用和弦图，琴键画琴键。lamps 是刚才弹错的地方。wide 是全屏：横着画，整条琴颈都在 */
export function Diagram(p: Props) {
  return p.inst.keyed ? p.inst.legato ? <PianoKeys {...p} /> : <Tines {...p} /> : <Neck {...p} />
}

const INLAY = [3, 5, 7, 10, 12] // 琴颈上的圆点一般在这几格
function Neck({ inst, e, lamps, wide }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const shape = JSON.stringify([e.frets, e.fingers, lamps])
  useEffect(() => {
    const n = inst.open.length
    const down = e.frets.filter(f => f > 0)
    const from = !wide && Math.max(...down, 0) > 5 ? Math.min(...down) : 1
    const one = inst.isSingle(e.frets)
    const fingers: Finger[] = []
    const barres: Barre[] = []
    e.frets.forEach((f, i) => {
      const color = LAMP[lamps[i]] ?? HUE[e.fingers[i]]
      const mates = range(n).filter(k => f > 0 && e.fingers[k] === e.fingers[i] && e.frets[k] === f)
      if (f < 0) {
        if (!one) fingers.push([n - i, 'x'])
      } else if (f === 0) fingers.push([n - i, 0, LAMP[lamps[i]] || one ? { strokeColor: color, strokeWidth: 5 } : undefined])
      else if (mates.length > 1) { // 一根手指横着压几根弦
        if (mates[0] === i) barres.push({ fromString: n - i, toString: n - mates.at(-1)!, fret: f - from + 1, text: String(e.fingers[i]), color })
      } else fingers.push([n - i, f - from + 1, { text: String(e.fingers[i] || ''), color }])
    })
    const frets = wide ? inst.topFret : Math.max(4, Math.max(0, ...down) - from + 1)
    el.current!.innerHTML = ''
    new SVGuitarChord(el.current!).configure({
      strings: n, frets, position: from, fretLabelFormat: () => '', nutWidth: 9, tuning: inst.tones, color: 'currentColor', fingerTextColor: '#fff', barreChordRadius: 0.5,
      fingerSize: 0.72, fingerTextSize: 26, tuningsFontSize: 26, fretSize: 1.15, strokeWidth: 2, sidePadding: 0.16, emptyStringIndicatorSize: 0.5, fontFamily: 'system-ui, sans-serif',
      fretMarkers: INLAY.map(f => f - from).filter(f => f >= 0 && f < frets), fretMarkerSize: 0.3, fretMarkerColor: '#8885',
      ...(wide && { orientation: Orientation.horizontal, fretSize: n / 2, fingerSize: 0.9, fingerTextSize: 36, tuningsFontSize: 36 }),
    }).chord({ fingers, barres }).draw()
    // 组件只会在第一格旁边写个「6fr」，看不出在哪儿。自己给每一格标上数字，挨着最粗的那根弦
    const svg = el.current!.querySelector('svg')!
    const line = (i: number) => ['x1', 'y1', 'x2', 'y2'].map(k => +svg.querySelector(`.string-${i}`)!.getAttribute(k)!)
    const [x1, y1, x2, y2] = line(0)
    const { width, height } = svg.viewBox.baseVal
    const off = wide ? 72 : 62
    const top = line(n - 1)[1] - 50 // 横着的时候裁掉上下空白，能画大一点
    svg.setAttribute('viewBox', wide ? `0 ${top} ${width + 30} ${y1 + off + 26 - top}` : `-36 0 ${width + 72} ${height}`)
    range(frets).forEach(k => {
      const at = (k + 0.5) / frets
      const on = down.includes(from + k)
      const text = document.createElementNS(svg.namespaceURI, 'text')
      Object.entries({ x: wide ? x1 + (x2 - x1) * at : x1 - off, y: wide ? y1 + off : y1 + (y2 - y1) * at, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': wide ? 38 : 30, 'font-weight': on ? 700 : 400, fill: 'currentColor', opacity: on ? 1 : 0.5 }).forEach(([k, v]) => text.setAttribute(k, String(v)))
      text.textContent = String(from + k)
      svg.append(text)
    })
  }, [inst, shape, wide])
  return <div ref={el} role="img" aria-label={inst.how(e)} className="grid size-full place-items-center [&>svg]:size-full" />
}

/** 只画这首用到的那一段，至少一个八度，不然手机上每个键太窄。全屏时至少两个八度 */
function PianoKeys({ inst, e, song, lamps, wide }: Props) {
  const { open } = inst
  const used = song.events.flatMap(x => inst.on(x.frets))
  let [from, to] = [Math.min(...used), Math.max(...used)]
  while (from > 0 && open[from] % 12) from--
  while (to < open.length - 1 && (black(open[to]) || to - from < (wide ? 24 : 12))) to++
  const white = range(from, to + 1).filter(i => !black(open[i]))
  const all = wide ? 800 : 320
  const W = all / white.length
  const x = (i: number) => (black(open[i]) ? (white.indexOf(i - 1) + 1) * W - W * 0.3 : white.indexOf(i) * W)
  return (
    <svg viewBox={`-1 -1 ${all + 2} 172`} role="img" aria-label={inst.how(e)} className="size-full">
      {[...white, ...range(from, to + 1).filter(i => black(open[i]))].map(i => {
        const b = black(open[i])
        const [w, h] = b ? [W * 0.6, 104] : [W - 1.5, 170]
        const on = e.frets[i] >= 0
        const r = Math.min(13, b ? W * 0.27 : W * 0.4)
        return (
          <g key={i} transform={`translate(${x(i)} 0)`}>
            <rect width={w} height={h} rx={5} fill={b ? '#22282a' : '#fff'} stroke="#0003" />
            {!b && W > 20 && <text x={w / 2} y={162} textAnchor="middle" fontSize={Math.min(12, W * 0.38)} fill="#0008">{inst.names[i] === '中央 C' ? 'C4' : inst.tones[i]}</text>}
            {on && <circle cx={w / 2} cy={b ? 84 : 132} r={r} fill={LAMP[lamps[i]] ?? HUE[e.fingers[i]]} />}
            {on && <text x={w / 2} y={(b ? 84 : 132) + r * 0.36} textAnchor="middle" fontSize={r * 1.05} fontWeight={700} fill="#fff">{e.fingers[i] || ''}</text>}
          </g>
        )
      })}
    </svg>
  )
}

/** 拇指琴：中间最长最低，往两边轮流升高 */
function Tines({ inst, e, lamps, wide }: Props) {
  const w = wide ? 40 : 20
  return (
    <svg viewBox={`0 0 ${w * 17} 190`} role="img" aria-label={inst.how(e)} className="size-full">
      <rect x={2} y={14} width={w * 17 - 4} height={9} rx={4.5} fill="currentColor" opacity={0.3} />
      {inst.open.map((p, i) => {
        const on = e.frets[i] >= 0
        const h = 172 * 2 ** ((60 - p) / 36)
        return (
          <g key={i} transform={`translate(${i * w + 1.5} 4)`}>
            <rect width={w - 3} height={h} rx={8.5} fill={on ? (LAMP[lamps[i]] ?? HUE[e.fingers[i]]) : '#fff'} stroke="#0003" />
            <text x={(w - 3) / 2} y={h - 7} textAnchor="middle" fontSize={wide ? 17 : 11} fontWeight={on ? 700 : 500} fill={on ? '#fff' : '#000a'}>{inst.tones[i]}</text>
          </g>
        )
      })}
    </svg>
  )
}
