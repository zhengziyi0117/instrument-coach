import * as ort from 'onnxruntime-web/wasm'
import { Reader, readSheet, type Found } from './photo'

// 认谱要算好几秒，放后台线程，界面不卡
ort.env.wasm.numThreads = 1

export type Ask = { files: File[]; parts: ArrayBuffer[] } // parts：运行库、找字模型、认字模型、字表
export type Answer = { done: number } | { found: Found[] } | { oops: string }
const say = (a: Answer) => postMessage(a)

async function pixels(f: File) {
  const pic = await createImageBitmap(f).catch(() => { throw new Error('这张图片打不开') })
  const z = Math.min(1, 2200 / Math.max(pic.width, pic.height))
  const [w, h] = [Math.round(pic.width * z), Math.round(pic.height * z)]
  const g = new OffscreenCanvas(w, h).getContext('2d')!
  g.fillStyle = '#fff' // 透明底当白纸
  g.fillRect(0, 0, w, h)
  g.imageSmoothingQuality = 'high'
  g.drawImage(pic, 0, 0, w, h)
  const c = g.getImageData(0, 0, w, h).data
  const d = new Uint8Array(w * h)
  for (let i = 0; i < d.length; i++) d[i] = c[i * 4] * 0.3 + c[i * 4 + 1] * 0.59 + c[i * 4 + 2] * 0.11
  return { w, h, d }
}

onmessage = async ({ data: { files, parts } }: MessageEvent<Ask>) => {
  try {
    ort.env.wasm.wasmBinary = parts[0]
    const read = await Reader.open(parts.slice(1))
    const pages: Found[][] = []
    let oops = ''
    for (const [i, f] of files.entries()) {
      try {
        pages.push(await readSheet(read, await pixels(f), n => say({ done: (i + n) / files.length })))
      } catch (e) {
        oops = (e as Error).message
      }
    }
    if (!pages.length) return say({ oops })
    // 几页接起来，歌名、速度用第一页的
    const kinds = [...new Set(pages.flat().map(p => p.kind))]
    say({ found: kinds.map(kind => {
      const own = pages.flat().filter(p => p.kind === kind)
      return { ...own[0], text: own.map(p => p.text).join('\n\n') }
    }) })
  } catch (e) {
    console.error(e)
    say({ oops: '识别没能启动。更新一下手机的「Android System WebView」再试。' })
  }
}
