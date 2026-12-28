import { Segmented, SegmentedButton, Sheet } from 'konsta/react'
import { Settings as Gear } from 'lucide-react'
import { useState } from 'react'
import { lang, LANGS, t, type Lang } from './i18n'
import { useSaved } from './store'

const LOOKS = { auto: '跟随系统', light: '浅色', dark: '深色' }

/** 右上角的齿轮：深浅色和语言 */
export function Settings({ setLang }: { setLang: (l: Lang) => void }) {
  const [open, setOpen] = useState(false)
  const [look, setLook] = useSaved<keyof typeof LOOKS>('look', 'auto') // 真正上色的是 index.html 里的 paint
  return (
    <>
      <button aria-label={t('设置')} className="grid size-11 place-items-center" onClick={() => setOpen(true)}><Gear className="size-6 opacity-70" /></button>
      <Sheet opened={open} className="mx-auto w-full max-w-lg pb-safe-4" onBackdropClick={() => setOpen(false)}>
        <div className="space-y-6 px-6 pt-7 pb-3">
          <div>
            <p className="pb-2 font-semibold">{t('外观')}</p>
            <Segmented strong rounded>{(Object.keys(LOOKS) as (keyof typeof LOOKS)[]).map(k => <SegmentedButton key={k} active={k === look} onClick={() => {
              setLook(k)
              paint()
            }}>{t(LOOKS[k])}</SegmentedButton>)}</Segmented>
          </div>
          <div>
            <p className="pb-2 font-semibold">{t('语言')}</p>
            <Segmented strong rounded>{(Object.keys(LANGS) as Lang[]).map(k => <SegmentedButton key={k} active={k === lang} onClick={() => setLang(k)}>{LANGS[k]}</SegmentedButton>)}</Segmented>
          </div>
        </div>
      </Sheet>
    </>
  )
}
