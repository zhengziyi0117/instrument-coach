import { App } from '@capacitor/app'
import { Dialog, DialogButton, Progressbar } from 'konsta/react'
import { useEffect, useState } from 'react'
import { lang, t } from './i18n'
import { useSaved, WEB } from './store'
import { check, install, type Update } from './update'

let asked = false // 每次打开应用只自动查一次
let last: Update | null = null // 查到的新版，切到别的页再回来还在

/** 首页最下面的版本号，加上有新版时的提示 */
export function Updater() {
  const [now, setNow] = useState('')
  const [say, setSay] = useState('检查更新') // 有新版时不用它
  const [found, setFound] = useState(last)
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(-1) // 下载进度，-1 是没在下
  const [oops, setOops] = useState(false)
  const [skip, setSkip] = useSaved('skip', '') // 点过「以后再说」的版本，不再自己弹出来

  const look = (auto: boolean) => {
    if (!auto) setSay('正在查…')
    check().then(u => {
      setFound(last = u)
      setSay(auto ? '检查更新' : '已经是最新版')
      if (u && !(auto && u.version === skip)) setOpen(true)
    }, () => auto || setSay('连不上 GitHub，点这里再试'))
  }
  useEffect(() => {
    App.getInfo().then(i => {
      setNow(i.version)
      if (!asked) look(true)
      asked = true
    }, () => {}) // 网页版没有版本号，打开就是最新的
  }, [])

  const go = () => {
    setOops(false)
    setDone(0)
    install(found!, setDone).then(() => setOpen(false), () => setOops(true)).finally(() => setDone(-1))
  }
  const later = () => {
    setSkip(found!.version)
    setOpen(false)
    setOops(false)
  }
  if (WEB) return <p className="px-8 pt-2 text-center text-sm"><span className="opacity-70">{t('安卓手机可以')}</span><a className="inline-block px-1 py-3 font-semibold text-primary" href="https://github.com/zhengziyi0117/instrument-coach/releases/latest" target="_blank">{t('装成应用')}</a><span className="opacity-70">{t('，没有网也能练')}</span></p>
  if (!now) return null
  const [zh, en] = found?.notes.split(/\n+English:\n+/) ?? [] // 发布说明先中文后英文，中间一行 English:
  const notes = lang === 'zh' ? zh : en ?? zh
  return (
    <>
      <p className="pt-2 text-center text-sm opacity-70">{t('版本 {0}', now)}<button className="min-h-11 px-2 font-semibold text-primary" onClick={() => (found ? setOpen(true) : look(false))}>{found ? t('有新版 {0}', found.version) : t(say)}</button></p>
      <Dialog opened={open} onBackdropClick={() => done < 0 && setOpen(false)}
        title={t(oops ? '没下载成功' : done >= 0 ? '正在下载' : '有新版本')}
        content={oops ? t('多半是网络连不上 GitHub。可以再试一次，或者用浏览器下载。')
          : done >= 0 ? <div className="py-2" role="status"><Progressbar progress={done} /><p className="pt-3">{t('下完会弹出安装界面，点「安装」或「更新」。')}</p></div>
          : found && <>
            <p>{t('{0}，{1} MB。琴谱和练习记录会留着。', found.version, Math.round(found.size / 1e6))}</p>
            {notes && <p className="mt-3 max-h-[30vh] overflow-y-auto text-left whitespace-pre-line opacity-75">{notes}</p>}
          </>}
        buttons={done >= 0 ? null : oops
          ? <><DialogButton onClick={() => { location.href = found!.url }}>{t('用浏览器')}</DialogButton><DialogButton strong onClick={go}>{t('再试一次')}</DialogButton></>
          : <><DialogButton onClick={later}>{t('以后再说')}</DialogButton><DialogButton strong onClick={go}>{t('更新')}</DialogButton></>} />
    </>
  )
}
