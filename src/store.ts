import { Capacitor } from '@capacitor/core'
import { useState } from 'react'
import type { Kind } from './instruments'
import type { Tune } from './sheet'

/** 在浏览器里打开的，不是装的安卓应用 */
export const WEB = !Capacitor.isNativePlatform()
export const TOO_OLD = WEB ? '浏览器太旧了，换新版的 Chrome、Edge 或 Safari 打开' : '更新一下手机的「Android System WebView」'

/** 导入的谱：存原谱，换了乐器再打开，会重新变成那件乐器的弹法。kind 是导入时选的乐器，早先存的没有，算尤克里里 */
export type Saved = { id: number; kind?: Kind; title: string; text: string; tune?: Tune; per: number; easy: boolean }
export type Src = { lesson: number } | { song: number } | { drill: [string, string] }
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
