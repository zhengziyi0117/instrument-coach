import { EN } from './en'

// 界面上的字都写中文，经过 t() 才显示；别的语言是一本「中文 → 译文」的字典。加一种语言：照 en.ts 再写一本，加进 DICT 和 LANGS
export type Lang = 'zh' | 'en'
export const LANGS: Record<Lang, string> = { zh: '中文', en: 'English' }
const DICT: Partial<Record<Lang, Record<string, string>>> = { en: EN }

export let lang: Lang = 'zh'
export const setLang = (l: Lang) => { lang = l }
/** 没选过语言时，跟着手机或浏览器走 */
export const guess = (): Lang => (navigator.language.startsWith('zh') ? 'zh' : 'en')

/** {0} 换成第 0 个参数，是字的话也翻译；{0|beat|beats} 按第 0 个参数是不是 1 选一个。字典里没有就原样返回，所以歌名也能放心传进来 */
export const t = (s: string, ...a: (string | number)[]): string =>
  (DICT[lang]?.[s] ?? s).replace(/\{(\d)(?:\|([^|}]*)\|([^}]*))?\}/g, (_, i, one, many) => {
    const v = a[+i]
    return one !== undefined ? (+v === 1 ? one : many) : typeof v === 'string' ? t(v) : String(v)
  })
