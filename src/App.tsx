import { App as Phone } from '@capacitor/app'
import { App as Konsta, Icon, Page, Tabbar, TabbarLink, ToolbarPane } from 'konsta/react'
import { AudioLines, History, Library, Music2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { HistoryTab, Import, Lessons, Songs } from './Home'
import { BAND, type Instrument, type Kind } from './instruments'
import { Practice } from './Practice'
import { fromText, fromTune, lesson, type Song } from './sheet'
import { useSaved, type Log, type Saved, type Src } from './store'
import { Tuner } from './Tuner'

type View = { page: 'home' } | { page: 'import' } | { page: 'play'; src: Src }
const TABS = [['练习', Music2], ['琴谱', Library], ['调音', AudioLines], ['记录', History]] as const

export function App() {
  const [kind, setKind] = useSaved<Kind>('kind', 'ukulele')
  const [songs, setSongs] = useSaved<Saved[]>('songs', [])
  const [logs, setLogs] = useSaved<Log[]>('logs', [])
  const [tab, setTab] = useState(0)
  const [view, setView] = useState<View>({ page: 'home' })
  const inst = BAND[kind] ?? BAND.ukulele

  // 手机的返回键退回上一页，已经在首页就退出
  useEffect(() => {
    history.replaceState(null, '')
    const back = (e: PopStateEvent) => setView(e.state ?? { page: 'home' })
    addEventListener('popstate', back)
    const key = Phone.addListener('backButton', () => (history.state ? history.back() : Phone.exitApp()))
    return () => {
      removeEventListener('popstate', back)
      key.then(k => k.remove())
    }
  }, [])
  const open = (v: View) => {
    if (view.page === 'home') history.pushState(v, '')
    else history.replaceState(v, '')
    setView(v)
  }
  const play = (src: Src) => open({ page: 'play', src })

  const load = (src: Src, inst: Instrument): Song | null => {
    if ('lesson' in src) return inst.lessons[src.lesson] ? lesson(inst, src.lesson) : null
    if ('drill' in src) return { ...fromText(inst, `歌名：${src.drill.join(' ⇄ ')}\n${Array(3).fill(src.drill.join(' ')).join(' ')}`), bpm: 60 }
    const s = songs.find(x => x.id === src.song)
    const song = s && (s.tune ? fromTune(inst, s.tune, s.easy) : fromText(inst, s.text, s.per, s.easy))
    return song?.events.length ? { ...song, title: s!.title } : null
  }
  const song = view.page === 'play' ? load(view.src, inst) : null

  return (
    <Konsta theme="ios" safeAreas className="scene">
      {view.page === 'play' && song ? (
        <Practice
          key={JSON.stringify(view.src)} song={song} inst={inst} onBack={() => history.back()} onDrill={drill => play({ drill })}
          onDone={(score, follow) => setLogs([{ at: Date.now(), kind, title: song.title, score, follow, src: view.src }, ...logs].slice(0, 500))}
        />
      ) : view.page === 'import' ? (
        <Import kind={kind} setKind={setKind} onBack={() => history.back()} onSave={s => {
          setSongs([{ ...s, kind }, ...songs])
          play({ song: s.id })
        }} />
      ) : (
        <Page colors={{ bgIos: 'bg-transparent' }} className="pb-28">
          {tab === 0 && <Lessons kind={kind} setKind={setKind} logs={logs} onPlay={play} />}
          {tab === 1 && <Songs kind={kind} setKind={setKind} songs={songs} logs={logs.filter(l => l.kind === kind)} setSongs={setSongs} onImport={() => open({ page: 'import' })} onPlay={play} />}
          {tab === 2 && <Tuner key={kind} inst={inst} />}
          {tab === 3 && <HistoryTab logs={logs} setLogs={setLogs} can={l => !!load(l.src, BAND[l.kind])} onPlay={l => {
            setKind(l.kind)
            play(l.src)
          }} />}
          <Tabbar labels icons className="fixed bottom-0 left-0">
            <ToolbarPane>
              {TABS.map(([label, I], i) => (
                <TabbarLink key={label} active={tab === i} onClick={() => setTab(i)} label={label} icon={<Icon ios={<I className="size-6" />} />} />
              ))}
            </ToolbarPane>
          </Tabbar>
        </Page>
      )}
    </Konsta>
  )
}
