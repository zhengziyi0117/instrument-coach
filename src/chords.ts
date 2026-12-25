// 和弦的乐理：名字、组成音、升降调。具体怎么按在 instruments.ts
export const ROOT: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
// 用 Map 不用对象：对象会把 "7" "6" 这种键排到最前面，named() 靠顺序
const KINDS = new Map<string, number[]>([
  ['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['maj7', [0, 4, 7, 11]], ['M7', [0, 4, 7, 11]],
  ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['7sus4', [0, 5, 7, 10]], ['sus', [0, 5, 7]],
  ['dim', [0, 3, 6]], ['dim7', [0, 3, 6, 9]], ['aug', [0, 4, 8]], ['+', [0, 4, 8]], ['add9', [0, 2, 4, 7]], ['9', [2, 4, 7, 10]], ['m7b5', [0, 3, 6, 10]],
])
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
/** 吉他谱里花样多的后缀 → 最接近的常用后缀，从上往下先中先用 */
const NEAREST: [RegExp, string][] = [
  [/^(maj|M).*\d|7M/, 'maj7'], [/^(maj|M)/, ''], [/^(min|m|-)(7|9|11|13)/, 'm7'], [/^(min|m|-)/, 'm'], [/sus2/, 'sus2'],
  [/sus/, 'sus4'], [/^dim/, 'dim'], [/^(aug|\+)/, 'aug'], [/^6/, '6'], [/^(7|9|11|13)/, '7'], [/(?:)/, ''],
]

export const mod = (a: number, n: number) => ((a % n) + n) % n
export const same = (a: unknown, b: unknown) => String(a) === String(b)
export const range = (from: number, to?: number, step = 1) => {
  if (to === undefined) [from, to] = [0, from]
  const out: number[] = []
  for (let i = from; i < to; i += step) out.push(i)
  return out
}

/** 「x02210」→ [-1, 0, 2, 2, 1, 0] */
export const digits = (s: string) => [...s].map(c => (c === 'x' ? -1 : +c))

/** 和弦名 → [根音, 音程]；认不出返回 null。斜杠低音（C/E）忽略低音 */
export function spell(name: string): [number, number[]] | null {
  name = name.replaceAll('♯', '#').replaceAll('♭', 'b').trim().split('/')[0]
  if (!(name[0] in ROOT)) return null
  let root = ROOT[name[0]]
  let rest = name.slice(1)
  while (/^[#b]/.test(rest)) {
    root += rest[0] === '#' ? 1 : -1
    rest = rest.slice(1)
  }
  const kind = KINDS.get(rest.replaceAll('min', 'm').replaceAll('-', 'm').replaceAll('Maj', 'maj'))
  return kind ? [mod(root, 12), kind] : null
}

/** 认识的和弦原样返回，太花的换成相近的（Cadd11 → C，Am9 → Am7），不是和弦返回空 */
export function simple(name: string): string {
  if (spell(name)) return name
  const m = /^([A-G][#b♯♭]?)((?:maj|min|dim|aug|sus[24]*|add[#b]?\d+|no\d|[#b♯♭+-]?(?:5|6|7|9|11|13)|[mM+(),])+)$/.exec(name.split('/')[0])
  return m ? m[1] + NEAREST.find(n => n[0].test(m[2]))![1] : ''
}

/** 升 n 个半音 */
export const up = (name: string, n: number) => ROOTS[mod(spell(name)![0] + n, 12)] + name.split('/')[0].slice(1).replace(/^[#b♯♭]+/, '')

/** 几个音 → 和弦名，先拿最低音当根音试；凑不成和弦返回空 */
export function named(ps: number[]): string {
  const has = new Set(ps.map(p => p % 12))
  for (const r of [Math.min(...ps), ...range(12)])
    for (const [k, v] of KINDS) if (v.length === has.size && v.every(i => has.has((r + i) % 12))) return ROOTS[r % 12] + k
  return ''
}

/** 给没有现成指法的按法分配手指：从低品到高品依次用食指到小指，同品多根弦时食指横按 */
export function assign(fr: number[]): number[] {
  const out = fr.map(() => 0)
  const down = fr.filter(f => f > 0)
  if (!down.length) return out
  const used = (f: number) => fr.filter(x => x === f).length
  const low = Math.min(...down)
  let next = 1
  for (let f = low; f < low + 4; f++) {
    fr.forEach((x, i) => {
      if (x !== f) return
      out[i] = Math.min(next, 4)
      if (!(f === low && used(f) > 1 && (down.length >= 4 || used(f) > 2))) next++
    })
    if (f === low && used(f) > 1 && next === 1) next = 2
  }
  return out
}
