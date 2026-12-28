import { Block, BlockTitle, Button, List, ListItem, Navbar, NavbarBackLink, Page, Searchbar } from 'konsta/react'
import { ExternalLink, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Band } from './Home'
import { lang, t } from './i18n'
import { BAND, type Kind } from './instruments'
import songs from './library.json'
import { fromTune, read, solos, type Tune } from './sheet'

// 自带的老歌都过了版权期，点开就能练。新歌有版权，不能搬过来，只带着歌名去别的网站搜，找到了再导入

/** 去哪些网站搜。kinds 不写就是哪种琴都有；only 是只给这种语言看 */
type Site = { name: string; about: string; url: (q: string, inst: string) => string; kinds?: Kind[]; only?: string }
const SITES: Site[] = [
  { name: '必应图片', about: '谱子图片最全，长按存下来就能导入', url: (q, inst) => `https://${lang === 'zh' ? 'cn' : 'www'}.bing.com/images/search?q=${q}%20${encodeURIComponent(t('{0}谱', inst))}` },
  { name: '有谱么', about: '和弦谱、四线谱、六线谱', url: q => `https://yopu.co/search?q=${q}`, kinds: ['ukulele', 'guitar', 'piano'], only: 'zh' },
  { name: '虫虫吉他', about: '弹唱谱、六线谱', url: q => `https://www.ccguitar.cn/search/${q}.htm`, kinds: ['ukulele', 'guitar'], only: 'zh' },
  { name: '吉他社', about: '六线谱图片', url: q => `https://www.jitashe.org/search/tab/${q}/`, kinds: ['guitar', 'bass'], only: 'zh' },
  { name: 'Ultimate Guitar', about: '英文歌最全，文字谱可以直接复制', url: q => `https://www.ultimate-guitar.com/search.php?search_type=title&value=${q}`, kinds: ['ukulele', 'guitar', 'bass'] },
  { name: 'Chordie', about: '英文歌的歌词和弦', url: q => `https://www.chordie.com/results.php?q=${q}`, kinds: ['ukulele', 'guitar', 'piano'], only: 'en' },
  { name: 'KalimbaTabs', about: '拇指琴数字谱', url: q => `https://www.kalimbatabs.net/?s=${q}`, kinds: ['kalimba'] },
  { name: 'BitMidi', about: '下载 MIDI 文件再导入，旋律最准', url: q => `https://bitmidi.com/search?q=${q}` },
]

const TUNES = songs.map(s => ({ ...s, tune: read(s) }))
/** 比较时不管大小写、标点和字母上的小帽子 */
const plain = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
export const search = (q: string) => TUNES.filter(s => plain(q).split(/\s+/).every(w => plain(`${s.title} ${s.zh} ${s.by}`).includes(w)))

let last = '' // 上次搜的，练完一首再回来还在

export function Find({ kind, setKind, onBack, onPick, onImport }: { kind: Kind; setKind: (k: Kind) => void; onBack: () => void; onPick: (tune: Tune) => void; onImport: () => void }) {
  const inst = BAND[kind]
  const [q, setQ] = useState(last)
  const type = (s: string) => setQ(last = s)
  const word = q.trim()
  /** 每首在这件乐器上要用哪些和弦，简单的排前面 */
  const all = useMemo(() => {
    const rank = new Map(TUNES.map(s => [s.title, [...new Set((solos(inst, s.tune) ? [] : fromTune(inst, s.tune, true).events).map(e => e.name))]]))
    return [...rank].sort((a, b) => a[1].length - b[1].length).map(([title, chords]) => ({ title, chords }))
  }, [inst])
  const found = new Map(search(word).map(s => [s.title, s]))
  const list = all.flatMap(a => (found.has(a.title) ? [{ ...found.get(a.title)!, chords: a.chords }] : []))
  const sites = SITES.filter(s => (!s.kinds || s.kinds.includes(kind)) && (!s.only || s.only === lang))
  return (
    <Page colors={{ bgIos: 'bg-transparent' }} className="pb-10">
      <Navbar title={t('找谱子')} left={<NavbarBackLink onClick={onBack} />} />
      <div className="pr-safe pl-safe"><div className="no-safe-areas-left no-safe-areas-right mx-auto max-w-6xl">
        <Block className="!mt-4 !mb-0"><Searchbar value={q} placeholder={t('歌名')} clearButtonLabel={t('清空')} onInput={e => type(e.target.value)} onClear={() => type('')} /></Block>
        <Band kind={kind} setKind={setKind} />
        {!word && <p className="px-6 text-[15px] opacity-65">{t('下面的老歌点开就能练。想弹别的，输入歌名，去别的网站找。')}</p>}
        {list.length > 0 && <>
          <BlockTitle>{t('点开就能练')}<span className="text-[15px] font-normal opacity-60">{t('{0} 首', list.length)}</span></BlockTitle>
          <List strong inset className="two">
            {list.map(s => <ListItem key={s.title} link title={lang === 'zh' ? s.zh : s.title} onClick={() => onPick({ ...s.tune, title: lang === 'zh' ? s.zh : s.title })}
              subtitle={<span className="block truncate opacity-60">{[s.chords.length ? s.chords.join(' ') : t('单音旋律'), lang === 'zh' ? s.title : s.by].join(' · ')}</span>} />)}
          </List>
        </>}
        {word && <>
          <BlockTitle>{t('去别的网站找「{0}」', word)}</BlockTitle>
          <List strong inset className="two">
            {sites.map(s => <ListItem key={s.name} link chevron={false} href={s.url(encodeURIComponent(word), t(inst.title))} target="_blank" linkProps={{ rel: 'noreferrer' }} title={t(s.name)}
              subtitle={<span className="opacity-60">{t(s.about)}</span>} after={<ExternalLink className="size-5" />} />)}
          </List>
          <Block className="!my-4">
            <p className="pb-3 text-[15px] opacity-65">{t('找到以后截图，或者把谱子复制下来，再回来导入。谱子是别人的作品，自己练着用就好。')}</p>
            <Button large rounded tonal onClick={onImport}><Plus className="me-1 size-5" />{t('导入{0}琴谱', inst.title)}</Button>
          </Block>
        </>}
        {!word && <p className="px-6 pt-1 text-[13px] opacity-50">{t('这些歌都过了版权期，大部分整理自公开的 OpenEWLD 曲谱集。')}</p>}
      </div></div>
    </Page>
  )
}
