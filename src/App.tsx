import { App as Phone } from '@capacitor/app'
import { App as Konsta, Glass, Icon, Page, Tabbar, TabbarLink, ToolbarPane } from 'konsta/react'
import { AudioLines, History, Library, Music2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Find } from './Find'
import { HistoryTab, Import, Lessons, Songs } from './Home'
import { guess, lang, setLang, t, type Lang } from './i18n'
import { BAND, type Instrument, type Kind } from './instruments'
import { Practice } from './Practice'
import { fromText, fromTune, lesson, type Song, type Tune } from './sheet'
import { fill, titled, useSaved, type Log, type Saved, type Src } from './store'
import { Tuner } from './Tuner'

type View = { page: 'home' } | { page: 'find' } | { page: 'import'; tune?: Tune } | { page: 'play'; src: Src }
const TABS = [['练习', Music2], ['琴谱', Library], ['调音', AudioLines], ['记录', History]] as const

export function App() {
  const [chosen, choose] = useSaved<Lang | ''>('lang', '')
  setLang(chosen || guess())
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang
    document.title = t('乐器陪练')
  }, [lang])
  const [kind, setKind] = useSaved<Kind>('kind', 'ukulele')
  const [songs, setSongs] = useSaved<Saved[]>('songs', [])
  const [logs, setLogs] = useSaved<Log[]>('logs', [])
  const [tab, setTab] = useState(0)
  const [view, setView] = useState<View>({ page: 'home' })
  const inst = BAND[kind] ?? BAND.ukulele
  const [full, setFull] = useState(false) // 练习页全屏
  const wide = useRef(false)
  wide.current = full
  useEffect(() => {
    if (!full) return
    fill(true)
    const out = () => { if (!document.fullscreenElement) setFull(false) } // 按了 Esc 或者系统的返回
    document.addEventListener('fullscreenchange', out)
    return () => {
      document.removeEventListener('fullscreenchange', out)
      fill(false)
    }
  }, [full])

  // 手机的返回键先退出全屏，再退回上一页，已经在首页就退出
  useEffect(() => {
    history.replaceState(null, '')
    const back = (e: PopStateEvent) => {
      setFull(false)
      setView(e.state ?? { page: 'home' })
    }
    addEventListener('popstate', back)
    const key = Phone.addListener('backButton', () => (wide.current ? setFull(false) : history.state ? history.back() : Phone.exitApp()))
    return () => {
      removeEventListener('popstate', back)
      key.then(k => k.remove())
    }
  }, [])
  const open = (v: View) => {
    if (view.page === 'home' || view.page === 'find') history.pushState(v, '')
    else history.replaceState(v, '')
    setView(v)
  }
  const play = (src: Src) => open({ page: 'play', src })

  const load = (src: Src, inst: Instrument): Song | null => {
    if ('lesson' in src) return inst.lessons[src.lesson] ? lesson(inst, src.lesson) : null
    if ('drill' in src) return { ...fromText(inst, `歌名：${src.drill.join(' ⇄ ')}\n${Array(3).fill(src.drill.join(' ')).join(' ')}`), bpm: 60 }
    const s = songs.find(x => x.id === src.song)
    const song = s && (s.tune ? fromTune(inst, s.tune, s.easy, s.solo) : fromText(inst, s.text, s.per, s.easy))
    return song?.events.length ? { ...song, title: s!.title } : null
  }
  const song = view.page === 'play' ? load(view.src, inst) : null

  return (
    <Konsta theme="ios" safeAreas>
      {view.page === 'play' && song ? (
        <Practice
          key={JSON.stringify(view.src)} full={full} setFull={setFull} title={titled(song.title, view.src)} song={song} inst={inst} onBack={() => history.back()} onDrill={drill => play({ drill })}
          onDone={(score, follow) => setLogs([{ at: Date.now(), kind, title: song.title, score, follow, src: view.src }, ...logs].slice(0, 500))}
        />
      ) : view.page === 'find' ? (
        <Find kind={kind} setKind={setKind} onBack={() => history.back()} onPick={tune => open({ page: 'import', tune })} onImport={() => open({ page: 'import' })} />
      ) : view.page === 'import' ? (
        <Import tune={view.tune} kind={kind} setKind={setKind} onBack={() => history.back()} onSave={s => {
          setSongs([{ ...s, kind }, ...songs])
          play({ song: s.id })
        }} />
      ) : (
        <Page colors={{ bgIos: 'bg-transparent' }} className="pr-safe pl-safe pb-28 lg:pb-10 lg:pl-64 short:pb-6 short:pl-[calc(var(--k-safe-area-left)+6.5rem)]">
          <div className="no-safe-areas-left no-safe-areas-right mx-auto max-w-6xl lg:pt-4">
          {tab === 0 && <Lessons kind={kind} setKind={setKind} logs={logs} onPlay={play} setLang={choose} />}
          {tab === 1 && <Songs kind={kind} setKind={setKind} songs={songs} logs={logs.filter(l => l.kind === kind)} setSongs={setSongs} onFind={() => open({ page: 'find' })} onImport={() => open({ page: 'import' })} onPlay={play} />}
          {tab === 2 && <Tuner key={kind} inst={inst} />}
          {tab === 3 && <HistoryTab logs={logs} setLogs={setLogs} can={l => !!load(l.src, BAND[l.kind])} onPlay={l => {
            setKind(l.kind)
            play(l.src)
          }} />}
          </div>
          <Glass highlight={false} className="fixed inset-y-4 left-4 hidden w-56 flex-col gap-1 rounded-4xl p-3 lg:flex short:inset-y-3 short:left-[calc(var(--k-safe-area-left)+0.75rem)] short:flex short:w-19 short:rounded-3xl short:p-1.5">
            <p className="flex items-center gap-3 px-2 pt-2 pb-5 text-lg font-bold short:hidden"><img src="icon.svg" alt="" className="size-9 rounded-xl" />{t('乐器陪练')}</p>
            <nav className="contents">{TABS.map(([label, I], i) => (
              <button key={label} aria-current={tab === i ? 'page' : undefined} onClick={() => setTab(i)} className={`flex min-h-12 items-center gap-3 rounded-2xl px-4 text-[17px] short:flex-1 short:flex-col short:justify-center short:gap-1 short:px-0 short:text-xs ${tab === i ? 'bg-primary/14 font-semibold text-primary' : 'hover:bg-current/6'}`}><I className="size-5.5" />{t(label)}</button>
            ))}</nav>
          </Glass>
          <Tabbar labels icons className="fixed bottom-0 left-0 lg:!hidden short:!hidden">
            <ToolbarPane>
              {TABS.map(([label, I], i) => (
                <TabbarLink key={label} active={tab === i} onClick={() => setTab(i)} label={t(label)} icon={<Icon ios={<I className="size-6" />} />} />
              ))}
            </ToolbarPane>
          </Tabbar>
        </Page>
      )}
    </Konsta>
  )
}
