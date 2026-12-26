import { expect, test } from 'vitest'
import { newer } from '../src/update'

test('只有编号更大的发布才算新版', () => {
  const r = (tag_name: string, name = 'instrument-coach.apk') => ({ tag_name, body: '改了什么\n', assets: [{ name: 'x.txt', size: 1, browser_download_url: '' }, { name, size: 9, browser_download_url: 'https://github.com/a.apk' }] })
  expect(newer(r('v2027.102.10'), 9)).toEqual({ version: '2027.102.10', url: 'https://github.com/a.apk', size: 9, notes: '改了什么' })
  expect(newer(r('v2026.1226.9'), 9)).toBeNull()
  expect(newer(r('v2026.1226.8'), 9)).toBeNull()
  expect(newer(r('v2026.1226.10', 'mac.zip'), 9)).toBeNull() // 没有安装包
})
