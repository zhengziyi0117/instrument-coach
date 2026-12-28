import { Capacitor, registerPlugin } from '@capacitor/core'
import { useState } from 'react'
import { t } from './i18n'
import type { Kind } from './instruments'
import type { Tune } from './sheet'

/** 在浏览器里打开的，不是装的安卓应用 */
export const WEB = !Capacitor.isNativePlatform()
export const tooOld = () => t(WEB ? '浏览器太旧了，换新版的 Chrome、Edge 或 Safari 打开' : '更新一下手机的「Android System WebView」')

declare global { function paint(): void } // 在 index.html 里：照设置上深色或浅色
/** 安卓的状态栏、导航栏也跟着页面深浅走，见 Bars.java */
const bars = registerPlugin<{ set: (o: { dark: boolean }) => Promise<void>; full: (o: { on: boolean }) => Promise<void> }>('Bars')
/** 全屏并且横过来。苹果手机的浏览器两样都不让，由 style.css 把页面转过来 */
export function fill(on: boolean) {
  if (!WEB) bars.full({ on })
  else if (!on) document.fullscreenElement && document.exitFullscreen().catch(() => {})
  else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => (screen.orientation as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {})
}
if (!WEB) {
  addEventListener('paint', e => { bars.set({ dark: (e as CustomEvent<boolean>).detail }) })
  paint()
}

/** 导入的谱：存原谱，换了乐器再打开，会重新变成那件乐器的弹法。kind 是导入时选的乐器，早先存的没有，算尤克里里 */
export type Saved = { id: number; kind?: Kind; title: string; text: string; tune?: Tune; per: number; easy: boolean; solo?: boolean } // solo：有和弦的 tune，弹旋律还是弹和弦；没选过就看是什么乐器
export type Src = { lesson: number } | { song: number } | { drill: [string, string] }
/** 歌名怎么显示：课程的跟着语言走，自己的谱叫什么就是什么 */
export const titled = (title: string, src: Src) => ('lesson' in src || title === '我的谱子' ? t(title) : title)
export type Log = { at: number; kind: Kind; title: string; score: number; follow: boolean; src: Src }

/** 存在手机里的状态，卸载才会没。网页版存在浏览器里，清网站数据就没了 */
export function useSaved<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key)!) ?? init
    } catch {
      return init
    }
  })
  return [v, next => {
    set(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch { /* 存满了或者无痕模式：这次能用，下次没有 */ }
  }]
}
