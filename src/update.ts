import { FileOpener } from '@capacitor-community/file-opener'
import { App } from '@capacitor/app'
import { Directory, Filesystem } from '@capacitor/filesystem'

// 自己更新：问 GitHub 最新发布的是哪版，比装着的新就下载安装包，再交给系统安装
const LATEST = 'https://api.github.com/repos/zhengziyi0117/instrument-coach/releases/latest'
const FILE = { path: 'update.apk', directory: Directory.Cache }
export type Update = { version: string; url: string; size: number; notes: string }
type Release = { tag_name: string; body: string | null; assets: { name: string; size: number; browser_download_url: string }[] }

/** 版本号最后一段是打包编号，和安装包里的 versionCode 是同一个数，只会越来越大 */
export function newer(r: Release, build: number): Update | null {
  const version = r.tag_name.replace(/^v/, '')
  const apk = r.assets.find(a => a.name.endsWith('.apk'))
  return apk && Number(version.split('.').at(-1)) > build ? { version, url: apk.browser_download_url, size: apk.size, notes: r.body?.trim() ?? '' } : null
}

export async function check(): Promise<Update | null> {
  const { build } = await App.getInfo()
  const r = await fetch(LATEST, { signal: AbortSignal.timeout?.(10000) })
  if (!r.ok) throw new Error(`GitHub ${r.status}`)
  const u = newer(await r.json(), +build)
  if (!u) Filesystem.deleteFile(FILE).catch(() => {}) // 已经装好了，安装包不用留
  return u
}

const size = () => Filesystem.stat(FILE).then(s => s.size, () => 0)

/** 下载并打开系统安装界面。装的时候取消了，再点一次不用重新下载 */
export async function install(u: Update, tick: (done: number) => void) {
  if (localStorage.getItem('apk') !== u.version || (await size()) !== u.size) {
    localStorage.removeItem('apk')
    const on = await Filesystem.addListener('progress', p => tick(p.bytes / u.size))
    try {
      await Filesystem.downloadFile({ url: u.url, ...FILE, progress: true, connectTimeout: 15000, readTimeout: 30000 })
    } finally {
      on.remove()
    }
    if ((await size()) !== u.size) throw new Error('没下完整')
    localStorage.setItem('apk', u.version)
  }
  tick(1)
  await FileOpener.open({ filePath: (await Filesystem.getUri(FILE)).uri, contentType: 'application/vnd.android.package-archive' })
}
