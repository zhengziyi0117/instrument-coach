import { Button, Glass } from 'konsta/react'
import { useEffect, useRef, useState } from 'react'
import { listen, strum } from './audio'
import { Ear } from './ear'
import { t } from './i18n'
import type { Instrument } from './instruments'

const NEAR = 10 // 音分，差这么多以内算准。弦刚拨响时偏高、随后滑低，太严会一直说低

export function Tuner({ inst }: { inst: Instrument }) {
  const [aim, setAim] = useState(-1) // 只调这一根，-1 自动认
  const [heard, setHeard] = useState<{ i: number; fret: number; off: number } | null>(null)
  const [oops, setOops] = useState('')
  const target = useRef(-1)
  target.current = aim
  const hush = useRef(0) // 正在放标准音，麦克风听到的是它，不是你的琴

  useEffect(() => {
    if (!inst.tunable) return
    const ear = new Ear(inst)
    ear.wantTuner = true
    let stop: (() => void) | undefined
    let left = false
    let last = 0
    listen((x, rate) => {
      ear.feed(x, rate)
      const now = performance.now()
      if (now < hush.current) return
      if (ear.tuner === null) {
        if (last && now - last > 1500) {
          last = 0
          setHeard(null)
        }
        return
      }
      const m = ear.tuner
      const i = target.current >= 0 ? target.current : inst.open.reduce((a, o, k) => (Math.abs(o - m) < Math.abs(inst.open[a] - m) ? k : a), 0)
      let off = (m - inst.open[i]) * 100
      if (Math.abs(Math.abs(off) - 1200) < 60) off -= Math.sign(off) * 1200 // 偶尔会听成高低一个八度
      const fret = inst.keyed ? 0 : Math.max(0, Math.round(off / 100)) // 比空弦高出半音以上，多半是按着弦在测
      last = now
      setHeard({ i, fret, off: off - fret * 100 })
    }).then(f => {
      if (left) f()
      else stop = f
    }, e => setOops(e.message))
    return () => {
      left = true
      stop?.()
    }
  }, [inst])

  const title = <h1 className="px-5 pt-safe-6 text-3xl font-bold">{t('{0}调音', inst.title)}</h1>
  if (!inst.tunable) return <>{title}<p className="px-8 pt-16 text-center opacity-55">{t('{0}不用自己调音。', inst.title)}<br />{t('换琴去「练习」。')}</p></>
  const gap = Math.abs(heard?.off ?? 0)
  const ok = heard && gap < NEAR
  const far = gap < 100 ? t('{0} 音分', Math.round(gap)) : t('{0} 个半音', (gap / 100).toFixed(1))
  const say = !heard ? t('一次只弹一个音') : heard.fret ? (ok ? t('准') : t(heard.off < 0 ? '低 {0}' : '高 {0}', far)) : ok ? t('准了') : t(inst.tuneWords[+(heard.off > 0)], far)
  return (
    <>
      {title}
      <p className="px-5 pt-1 opacity-65">{oops || t(inst.sustain ? '还在响的键先用手捂住' : '拨一根弦，让它响着')}</p>
      <div className="md:max-lg:mx-auto md:max-lg:max-w-3xl lg:grid lg:grid-cols-2 lg:items-center short:grid short:grid-cols-2 short:items-start">
      <Glass highlight={false} className="mx-4 mt-6 rounded-4xl px-5 pt-8 pb-7 text-center short:mt-3 short:py-3 tall:py-14">
        <p className="text-6xl font-bold short:text-4xl tall:text-8xl">{heard ? inst.tones[heard.i] : '–'}</p>
        <p className="h-6 pt-1 opacity-65 first-letter:uppercase">{heard && (heard.fret ? t('{0}，按着第 {1} 格', inst.names[heard.i], heard.fret) : t(inst.names[heard.i]))}</p>
        <div className="relative my-6 h-10 short:my-2" aria-hidden>
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-current/12" />
          <div className="absolute inset-y-0 left-1/2 w-[17%] -translate-x-1/2 rounded-full bg-green-600/25" />
          <div className="absolute top-1/2 size-8 -translate-1/2 rounded-full shadow-md transition-all duration-150" style={{ left: `${50 + Math.max(-60, Math.min(60, heard?.off ?? 0)) * 0.76}%`, background: !heard ? '#8e8e93' : ok ? '#2fae55' : '#f08c00' }} />
        </div>
        <p className="text-xl font-semibold first-letter:uppercase" aria-live="polite">{say}</p>
      </Glass>
      <div>
      <p className="px-5 pt-8 pb-3 opacity-65 short:pt-3">{t(inst.keyed ? '点一下听标准音，并且只调这一个键：' : '点一下听标准音，并且只调这一根弦：')}</p>
      <div className="grid gap-2.5 px-4 tall:gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(6, inst.open.length)}, 1fr)` }}>
        {inst.tones.map((tone, i) => (
          <Button key={i} tonal={aim !== i} rounded large className="!px-0 tall:!h-16 tall:!text-2xl" aria-label={`${t(inst.names[i])} ${tone}`} onClick={() => {
            setAim(aim === i ? -1 : i)
            setHeard(null)
            hush.current = performance.now() + 2400
            strum(inst, inst.none().map((_, k) => (k === i ? 0 : -1)))
          }}>{tone}</Button>
        ))}
      </div>
      </div>
      </div>
    </>
  )
}
