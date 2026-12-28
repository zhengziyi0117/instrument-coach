import { Clipboard } from '@capacitor/clipboard'
import { Block, BlockTitle, Button, Dialog, DialogButton, Glass, List, ListInput, ListItem, Navbar, NavbarBackLink, Page, Progressbar, Segmented, SegmentedButton, Toggle } from 'konsta/react'
import { Camera, ClipboardPaste, FileUp, Image, Play, Plus, Search, Square, Trash2 } from 'lucide-react'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { useEffect, useMemo, useRef, useState } from 'react'
import { playSong, type Tape } from './audio'
import { BAND, type Instrument, type Kind } from './instruments'
import { lang, t, type Lang } from './i18n'
import type { Found } from './photo'
import type { Answer, Ask } from './photo.worker'
import { Settings } from './Settings'
import { four, fromText, fromTune, readMidi, show, solos, type Tune } from './sheet'
import { titled, tooOld, WEB, type Log, type Saved, type Src } from './store'
import { Updater } from './Updater'

const KINDS = Object.keys(BAND) as Kind[]
const best = (logs: Log[], title: string) => {
  const all = logs.filter(l => l.title === title).map(l => l.score)
  return all.length ? <span className="font-semibold text-primary">{t('{0} 分', Math.max(...all))}</span> : undefined
}

/** 选乐器的一排按钮，琴谱、找谱、导入几页都用 */
export function Band({ kind, setKind, className = '' }: { kind: Kind; setKind: (k: Kind) => void; className?: string }) {
  return (
    <Block className={`!my-4 ${className}`}>
      <Segmented strong rounded>{KINDS.map(k => <SegmentedButton key={k} active={k === kind} onClick={() => setKind(k)} className="!px-0 whitespace-nowrap max-[350px]:!text-xs">{t(BAND[k].title)}</SegmentedButton>)}</Segmented>
    </Block>
  )
}

/** 选乐器，下面是这件乐器的课程。手机上左右滑，宽屏五件一排全看得到 */
export function Lessons({ kind, setKind, logs, onPlay, setLang }: { setLang: (l: Lang) => void; kind: Kind; setKind: (k: Kind) => void; logs: Log[]; onPlay: (s: Src) => void }) {
  const row = useRef<HTMLDivElement>(null)
  const inst = BAND[kind]
  const show = (k: Kind, behavior: ScrollBehavior) => { row.current!.children[KINDS.indexOf(k)].scrollIntoView({ behavior, inline: 'center', block: 'nearest' }) } // 新版 Chrome 会返回 Promise，不能当成 useEffect 的返回值
  useEffect(() => show(kind, 'instant'), [])
  const settle = () => {
    const el = row.current!
    const mid = el.scrollLeft + el.clientWidth / 2
    const near = [...el.children].map(c => Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2 - mid))
    const k = KINDS[near.indexOf(Math.min(...near))]
    if (k !== kind) setKind(k)
  }
  const mine = logs.filter(l => l.kind === kind)
  return (
    <>
      <div className="flex items-center justify-between pt-safe-5 pr-3 pb-2 pl-5"><h1 className="text-3xl font-bold">{t('今天练什么')}</h1><Settings setLang={setLang} /></div>
      <div ref={row} onScroll={settle} className="no-scrollbar relative flex snap-x snap-mandatory gap-3 overflow-x-auto px-[9%] pb-3 sm:grid sm:grid-cols-5 sm:overflow-visible sm:px-4">
        {KINDS.map(k => (
          <button key={k} onClick={() => (row.current!.scrollWidth > row.current!.clientWidth + 1 ? show(k, 'smooth') : setKind(k))} aria-pressed={k === kind} className={`relative aspect-[72/46] w-[82%] max-w-md shrink-0 snap-center overflow-hidden rounded-4xl shadow-lg transition duration-300 sm:w-full sm:rounded-3xl ${k === kind ? 'sm:ring-4 sm:ring-primary' : 'scale-95 opacity-60 sm:scale-100 sm:opacity-75 sm:hover:opacity-100'}`}>
            <img src={`img/${k}.webp`} alt="" className="size-full object-cover" />
            <Glass className="absolute bottom-3 left-3 rounded-full px-4 py-1.5 text-left whitespace-nowrap sm:bottom-2 sm:left-2 sm:px-3 sm:py-0.5">
              <span className="text-[17px] font-semibold sm:text-[15px]">{t(BAND[k].title)}</span>
              <span className="ms-2 text-sm opacity-75 sm:hidden">{t(BAND[k].about)}</span>
            </Glass>
          </button>
        ))}
      </div>
      <BlockTitle><span>{t('{0}课程', inst.title)}<span className="ms-3 hidden text-[15px] font-normal opacity-60 sm:inline">{t(inst.about)}</span></span></BlockTitle>
      <List strong inset className="two">
        {inst.lessons.map((l, i) => (
          <ListItem key={l.title} link title={t(l.title)} subtitle={<span className="opacity-60">{t(l.about)}</span>} after={best(mine, l.title)} onClick={() => onPlay({ lesson: i })}
            media={<span className="grid size-9 place-items-center rounded-full bg-primary/12 font-semibold text-primary">{i + 1}</span>} />
        ))}
      </List>
      <Updater />
    </>
  )
}

export function Songs({ kind, setKind, songs, logs, setSongs, onFind, onImport, onPlay }: { onFind: () => void; kind: Kind; setKind: (k: Kind) => void; songs: Saved[]; logs: Log[]; setSongs: (s: Saved[]) => void; onImport: () => void; onPlay: (s: Src) => void }) {
  const [gone, setGone] = useState<Saved | null>(null)
  const inst = BAND[kind]
  const own = (s: Saved) => s.kind ?? 'ukulele'
  const [mine, rest] = [songs.filter(s => own(s) === kind), songs.filter(s => own(s) !== kind)]
  return (
    <>
      <h1 className="px-5 pt-safe-6 text-3xl font-bold">{t('我的琴谱')}</h1>
      <div className="sm:flex sm:items-center">
        <Band kind={kind} setKind={setKind} className="sm:flex-1" />
        <Block className="!my-5 grid grid-cols-2 gap-3 sm:w-80 sm:ps-0">
          <Button large rounded onClick={onFind}><Search className="me-1.5 size-5" />{t('找谱子')}</Button>
          <Button large rounded tonal onClick={onImport}><Plus className="me-1 size-5" />{t('导入')}</Button>
        </Block>
      </div>
      {!mine.length && <p className="px-8 py-6 text-center opacity-55">{t('还没有{0}的谱。', inst.title)}<br />{t('找一首老歌直接练，或者导入照片、图片、文字谱、MIDI。')}</p>}
      {[mine, rest].map((some, i) => some.length > 0 && <div key={i}>
        {i > 0 && <BlockTitle>{t('别的琴的谱，点开换成{0}的弹法', inst.title)}</BlockTitle>}
        <List strong inset className="two">
          {some.map(s => (
            <ListItem key={s.id} link chevron={false} title={titled(s.title, { song: s.id })} subtitle={<span className="opacity-60">{i > 0 && `${t(BAND[own(s)].title)} · `}{s.tune ? (s.tune.words?.length ? s.tune.words.slice(0, 7).map(w => w.text + (/[\u4e00-\u9fff-]$/.test(w.text) ? '' : ' ')).join('').replaceAll('-', '') : t(s.tune.chords ? '老歌' : 'MIDI 旋律')) : s.text.replace(/^.*[:：].*$/gm, '').trim().slice(0, 18)}</span>} onClick={() => onPlay({ song: s.id })}
              after={<>{best(logs, s.title)}<button aria-label={t('删除{0}', s.title)} className="-my-2 -me-2 grid size-11 place-items-center opacity-50" onClick={e => {
                e.stopPropagation()
                setGone(s)
              }}><Trash2 className="size-5" /></button></>} />
          ))}
        </List>
      </div>)}
      <Dialog opened={!!gone} onBackdropClick={() => setGone(null)} title={t('删除「{0}」？', gone?.title ?? '')} content={t('练习记录会留着。')}
        buttons={<><DialogButton onClick={() => setGone(null)}>{t('取消')}</DialogButton><DialogButton strong onClick={() => {
          setSongs(songs.filter(s => s !== gone))
          setGone(null)
        }}>{t('删除')}</DialogButton></>} />
    </>
  )
}

function Pick({ icon: I, label, onPick, className, ...rest }: { icon: typeof Camera; label: string; onPick: (f: File[]) => void } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Button tonal rounded large component="label" className={className}><I className="me-1.5 size-5" />{t(label)}<input type="file" hidden {...rest} onChange={e => {
      onPick([...e.target.files ?? []])
      e.target.value = ''
    }} /></Button>
  )
}

const whole = (f: Found) => `${f.head.replace(/^(歌名|速度|拍号)：/gm, (_, k) => t(`${k}：`))}\n\n${f.text}`
/** 图里有几种谱时先用哪种：拇指琴琴键上刻的就是简谱，贝斯弹自己的线谱 */
const first = (found: Found[], x: Instrument) => found.find(f => f.kind === (x.tones.includes('1') ? '简谱' : x.tab === 'GDAE' ? '线谱' : '')) ?? found[0]
const USUAL: Record<Kind, string> = { ukulele: '和弦谱、四线谱、简谱', guitar: '和弦谱、六线谱、简谱', bass: '四线谱、和弦谱（弹根音）', kalimba: '简谱', piano: '和弦谱、简谱，五线谱还不行' }
const EXAMPLE = '歌名：小星星\n速度：72\n\nC       F   C\n一闪一闪亮晶晶\nF   C   G7  C\n满天都是小星星'

/** 带着 tune 进来的，是从老歌库里点开的 */
export function Import({ tune: ready, kind: play, setKind: setPlay, onBack, onSave }: { tune?: Tune; kind: Kind; setKind: (k: Kind) => void; onBack: () => void; onSave: (s: Saved) => void }) {
  const inst = BAND[play]
  const now = useRef(inst) // 认图要好几秒，中间可能换了乐器
  now.current = inst
  const [text, setText] = useState('')
  const [tune, setTune] = useState(ready)
  const [solo, setSolo] = useState<boolean>() // 弹旋律还是弹和弦，没点过就看是什么乐器
  const [per, setPer] = useState(4)
  const [easy, setEasy] = useState(!!ready) // 老歌不用跟着原唱，直接换成好按的
  const [oops, setOops] = useState('')
  const [pics, setPics] = useState<string[]>([])
  const [done, setDone] = useState(-1) // 认图进度，-1 是没在认
  const [found, setFound] = useState<Found[]>([])
  const [kind, setKind] = useState('')
  const worker = useRef<Worker>(undefined)
  useEffect(() => () => worker.current?.terminate(), [])
  const song = useMemo(() => (tune ? fromTune(inst, tune, easy, solo) : fromText(inst, text, per, easy)), [inst, tune, text, per, easy, solo, lang])
  const [tape, setTape] = useState<Tape | null>(null) // 正在试听
  const [lost, setLost] = useState('')
  useEffect(() => () => tape?.stop(), [tape])
  useEffect(() => { // 谱子改了，别接着放旧的
    setTape(null)
    setLost('')
  }, [song])
  const hear = () => {
    setLost('')
    setTape(tape ? null : playSong(inst, song, song.events[0].b, 1, why => {
      setTape(null)
      setLost(why ?? '')
    }))
  }
  const chords = [...new Set(song.events.map(e => e.name).filter(Boolean))]
  const write = (t: string) => {
    setTune(undefined)
    setOops('')
    setText(t)
  }
  /** 换一份谱，之前的照片不要了 */
  const clear = () => {
    worker.current?.terminate()
    pics.forEach(p => URL.revokeObjectURL(p))
    setPics([])
    setFound([])
    setDone(-1)
    write('')
  }
  const use = (f: Found) => {
    setKind(f.kind)
    write(now.current.tab === 'GDAE' ? four(whole(f), 'GDAE') : whole(f))
  }
  const swap = (k: Kind) => {
    setPlay(k)
    now.current = BAND[k]
    if (found.some(f => whole(f) === four(text, 'AECG'))) use(first(found, BAND[k])) // 手改过的字不动
  }
  const scan = (files: File[]) => {
    if (!files.length) return
    clear()
    setPics(files.map(f => URL.createObjectURL(f)))
    setDone(0)
    const w = worker.current = new Worker(new URL('./photo.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('done' in data) return setDone(data.done)
      w.terminate() // 模型占内存，用完就放
      setDone(-1)
      if ('oops' in data) return data.oops ? setOops(t(data.oops)) : fail()
      setFound(data.found)
      use(first(data.found, now.current))
    }
    const fail = (why = t('识别没能启动。{0}，再试一次', tooOld())) => {
      setDone(-1)
      setOops(why)
    }
    w.onerror = () => fail()
    // 安装包里的文件由这边读好再递过去，后台线程自己读，有的手机读不到
    Promise.all([wasm, 'models/det.onnx', 'models/rec.onnx', 'models/chars.txt'].map(u => fetch(u).then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))))
      .then(parts => w.postMessage({ files, parts } satisfies Ask, parts), () => w === worker.current && fail(WEB ? t('识字用的文件没下载下来。看看网络，再选一次图片。') : undefined))
  }
  const read = async (all: File[]) => {
    const pics = all.filter(f => f.type.startsWith('image/'))
    if (pics.length) return scan(pics)
    const [f] = all
    if (!f) return
    clear()
    const d = new Uint8Array(await f.arrayBuffer())
    const name = f.name.replace(/\.[^.]*$/, '')
    if (d[0] === 0x4d && d[1] === 0x54) { // MThd
      try {
        setTune(readMidi(d, name))
      } catch (e) {
        setOops((e as Error).message)
      }
      return
    }
    if (d.length > 400000 || d.slice(0, 200).includes(0)) return setOops(t('这不是文字谱，也不是 MIDI。'))
    let s = new TextDecoder().decode(d)
    if (s.includes('\uFFFD')) s = new TextDecoder('gb18030').decode(d) // 老的中文 txt 常是 GBK 编码
    write(/歌名|title/i.test(s) ? s : `${t('歌名：')}${name}\n${s}`)
  }
  // 电脑上：复制了图片或谱子，在这一页哪里粘贴都行（正在改字的时候，贴的字还是进输入框）
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...e.clipboardData?.files ?? []]
      const s = e.clipboardData?.getData('text') ?? ''
      if (!files.length && (!s.trim() || e.target instanceof HTMLTextAreaElement)) return
      e.preventDefault()
      if (files.length) return read(files)
      clear()
      write(s)
    }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  })
  const ok = song.events.length > 0
  const [uke, bass] = [four(text, 'GDAE') !== text, four(text, 'AECG') !== text]
  return (
    <Page colors={{ bgIos: 'bg-transparent' }} className="pb-10" onDragOver={(e: React.DragEvent) => e.preventDefault()} onDrop={(e: React.DragEvent) => {
      e.preventDefault()
      read([...e.dataTransfer.files])
    }}>
      <Navbar title={ready ? ready.title : t('导入琴谱')} left={<NavbarBackLink onClick={onBack} />}
        right={<Button rounded inline className="!px-5" disabled={!ok} onClick={() => onSave({ id: Date.now(), title: song.title, text, tune, per, easy, solo })}>{t('开始练')}</Button>} />
      <div className="pr-safe pl-safe"><div className="no-safe-areas-left no-safe-areas-right mx-auto max-w-6xl">
      <Band kind={play} setKind={swap} />
      <div className={ready ? 'mx-auto max-w-2xl' : 'half:grid half:grid-cols-2 half:items-start'}>
      <div className="half:sticky half:top-20">
      {!ready && <Block className="!my-4 grid grid-cols-2 gap-3 half:!mt-0">
        <Pick icon={Camera} label="拍照" accept="image/*" capture="environment" onPick={scan} className="not-any-pointer-coarse:!hidden" />
        <Pick icon={Image} label="图片" accept="image/*" multiple onPick={scan} className="not-any-pointer-coarse:col-span-2" />
        <Pick icon={FileUp} label="文件" onPick={read} />
        <Button tonal rounded large onClick={() => Clipboard.read().then(c => {
          if (c.type.startsWith('image/')) return fetch(c.value).then(r => r.blob()).then(b => scan([new File([b], '粘贴')]))
          clear()
          write(c.value)
        }).catch(() => setOops(t('剪贴板里没有文字。先去复制谱子，再回来点粘贴。')))}><ClipboardPaste className="me-1.5 size-5" />{t('粘贴')}</Button>
      </Block>}
      {pics.length > 0 ? (
        <div className="relative mx-4 mb-4 overflow-hidden rounded-3xl bg-white">
          <div className={`max-h-[38vh] half:max-h-[66vh] overflow-y-auto ${done >= 0 ? 'opacity-40' : ''}`}>{pics.map(p => <img key={p} src={p} alt={t('原图')} className="w-full" onError={() => setPics([])} />)}</div>
          {done >= 0 && (
            <Glass className="absolute inset-x-5 top-1/2 -translate-y-1/2 rounded-3xl px-5 py-4 text-center" role="status">
              <p className="pb-3 font-semibold">{t('正在看谱')}</p>
              <Progressbar progress={Math.max(0.03, done)} />
              {WEB && !done && <p className="pt-3 text-sm opacity-75">{t('第一次要下载识字用的文件，约 20 MB')}</p>}
            </Glass>
          )}
        </div>
      ) : !ready && <p className="mx-4 hidden place-content-center rounded-3xl border-2 border-dashed border-current/15 px-6 text-center leading-relaxed half:h-72 not-any-pointer-coarse:half:grid"><span className="opacity-55">{t('把琴谱图片拖到这里')}<br />{t('复制的图片、文字也能直接粘贴')}</span></p>}
      </div>
      <div>
      {found.length > 1 && (
        <Block className="!my-4 half:!mt-0">
          <Segmented strong rounded>{found.map(f => <SegmentedButton key={f.kind} active={kind === f.kind} onClick={() => use(f)}>{t(f.kind === '和弦' ? '弹和弦' : f.kind === '线谱' ? '按线谱弹' : '按简谱弹')}</SegmentedButton>)}</Segmented>
        </Block>
      )}
      {tune?.chords && (
        <Block className="!my-4">
          <Segmented strong rounded>{[false, true].map(v => <SegmentedButton key={+v} active={v === (solo ?? solos(inst, tune))} onClick={() => setSolo(v)}>{t(v ? '弹旋律' : '弹和弦')}</SegmentedButton>)}</Segmented>
        </Block>
      )}
      {done < 0 && <List strong inset className="!my-0">
        <ListInput type="textarea" value={tune ? (tune.chords && show(tune)) || `♪ ${t(tune.title)}\n${t('{0} 个音', tune.notes.length)}` : text} readOnly={!!tune} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => write(e.target.value)} inputClassName={`!h-64 tall:!h-[44vh] resize-none leading-relaxed ${/^[A-G]\|/im.test(text) ? 'whitespace-pre font-mono !text-sm' : ''}`}
          placeholder={t("把谱子贴到这里，比如：\nC       F   C\n一闪一闪亮晶晶\n\n或者  [C]一闪一闪[F]亮晶[C]晶\n\n或者简谱（高音 1'，低音 5, ，半拍 5_）\n1=C 4/4\n1 1 5 5 | 6 6 5 -")} />
      </List>}
      <div className="px-6 pt-3 text-[15px]" aria-live="polite">
        {oops ? <p className="text-red-600 dark:text-red-400">{oops}</p>
          : done >= 0 ? null
          : ok ? <>
            {found.length > 0 && <p className="pb-2 opacity-65">{t('对照原图看一眼，认错的直接在上面改。')}</p>}
            <Button tonal rounded inline className="float-right ms-3 !px-4" onClick={hear}>{tape ? <Square className="me-1.5 size-4 fill-current" /> : <Play className="me-1.5 size-4 fill-current" />}{t(tape ? '停' : '试听')}</Button>
            <p className="font-semibold">{t('《{0}》{1}，共 {2} 拍', song.title, chords.length ? chords.join(' ') : t('单音旋律，{0} 个音', song.events.length), song.end)}</p>
            {lost && <p className="pt-1 text-red-600 dark:text-red-400">{lost}</p>}
            {song.notes.slice(0, 3).map(n => <p key={n} className="pt-1 opacity-65">{n}</p>)}
          </>
          : text.trim() ? <p className="opacity-65">{t('还没认出内容。和弦要写成 C、Am、G7 这样，放在歌词上面一行，或者写成 [C] 夹在歌词里。')}</p>
          : <p className="opacity-65">{t('{0}能用{1}，也能用 MIDI。别的琴的谱会换成{0}的弹法。没有谱？', inst.title, USUAL[play])}<button className="font-semibold text-primary" onClick={() => write(t(EXAMPLE))}>{t('放个例子')}</button></p>}
      </div>
      <List strong inset>
        {!tune && (uke || bass) && <ListItem title={<span className="whitespace-nowrap">{t('四线谱是')}</span>} after={
          <Segmented strong rounded className="w-52 short:w-48">
            <SegmentedButton active={uke} onClick={() => write(four(text, 'AECG'))}>{t('尤克里里')}</SegmentedButton>
            <SegmentedButton active={bass} onClick={() => write(four(text, 'GDAE'))}>{t('贝斯')}</SegmentedButton>
          </Segmented>} />}
        {!tune && <ListItem title={<span className="whitespace-nowrap">{t('每个和弦弹')}</span>} after={
          <Segmented strong rounded className="w-52 short:w-48">
            {([[4, '4 拍'], [2, '2 拍'], [0, '按字数']] as const).map(([v, s]) => <SegmentedButton key={v} active={per === v} className="!px-1 whitespace-nowrap" onClick={() => setPer(v)}>{t(s)}</SegmentedButton>)}
          </Segmented>} />}
        <ListItem label title={t('换好按的调')} after={<Toggle checked={easy} onChange={() => setEasy(!easy)} />} />
      </List>
      </div>
      </div>
      </div></div>
    </Page>
  )
}

const day = (at: number) => {
  const ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5)
  return ago === 0 ? t('今天') : ago === 1 ? t('昨天') : new Date(at).toLocaleDateString(lang === 'zh' ? 'zh-CN' : lang, { month: 'long', day: 'numeric' })
}

export function HistoryTab({ logs, setLogs, can, onPlay }: { logs: Log[]; setLogs: (l: Log[]) => void; can: (l: Log) => boolean; onPlay: (l: Log) => void }) {
  const [ask, setAsk] = useState(false)
  const days = [...new Set(logs.map(l => day(l.at)))]
  return (
    <>
      <div className="flex items-end justify-between px-5 pt-safe-6">
        <h1 className="text-3xl font-bold">{t('练习记录')}</h1>
        {logs.length > 0 && <button className="min-h-11 px-2 text-primary" onClick={() => setAsk(true)}>{t('清空')}</button>}
      </div>
      {logs.length ? <p className="px-5 opacity-65">{t('练了 {0} 天，一共 {1} 遍', new Set(logs.map(l => new Date(l.at).toDateString())).size, logs.length)}</p>
        : <p className="px-8 pt-16 text-center opacity-55">{t('练完一首，成绩就会记在这里。')}</p>}
      {days.map(d => (
        <div key={d}>
          <BlockTitle>{d}</BlockTitle>
          <List strong inset className="two">
            {logs.filter(l => day(l.at) === d).map(l => (
              <ListItem key={l.at} link={can(l)} title={titled(l.title, l.src)} onClick={() => can(l) && onPlay(l)} after={<span className="font-semibold text-primary">{t('{0} 分', l.score)}</span>}
                subtitle={<span className="opacity-60">{t(BAND[l.kind].title)} · {new Date(l.at).toLocaleTimeString(lang === 'zh' ? 'zh-CN' : lang, { hour: '2-digit', minute: '2-digit' })}{l.follow && ` · ${t('跟节奏')}`}</span>} />
            ))}
          </List>
        </div>
      ))}
      <Dialog opened={ask} onBackdropClick={() => setAsk(false)} title={t('清空练习记录？')} content={t('清空后找不回来。')}
        buttons={<><DialogButton onClick={() => setAsk(false)}>{t('取消')}</DialogButton><DialogButton strong onClick={() => {
          setLogs([])
          setAsk(false)
        }}>{t('清空')}</DialogButton></>} />
    </>
  )
}
