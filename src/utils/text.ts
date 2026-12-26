/** 把未知值安全转成文本：string / 有限 number / boolean / bigint 直出，其余返回 fallback（避免 `[object Object]`）。 */
export function formatScalar(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : fallback
  if (typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return fallback
}

/** 把任意值转成展示/日志文本：标量直出，对象/数组 JSON 化；null/undefined/symbol/function/不可序列化值返回 fallback。 */
export function formatText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : fallback
  if (typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value == null) return fallback
  try {
    return JSON.stringify(value) ?? fallback
  } catch {
    return fallback
  }
}

let graphemeSegmenter: Intl.Segmenter | null | undefined

/** 懒初始化并守卫 Intl.Segmenter：不支持该 API 的浏览器回退为按 code point 取首字，避免模块导入期崩溃。 */
function getGraphemeSegmenter(): Intl.Segmenter | null {
  if (graphemeSegmenter === undefined) {
    graphemeSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      : null
  }
  return graphemeSegmenter
}

/** 按 Unicode code point 计数（与后端 Python `len` 一致；JS `.length` 按 UTF-16 单元会把 emoji 算成 2）。 */
export function countChars(text: string): number {
  let count = 0
  // 规则要求不展开字符串拆字符；for...of 与展开同为 code point 语义
  for (const ch of text) {
    if (ch !== '') count += 1
  }
  return count
}

/** 取首个用户可见字符（字素），组合 emoji / ZWJ 序列不会被拆散；不支持 Segmenter 时回退首个 code point。 */
export function firstGrapheme(text: string): string {
  if (!text) return ''
  const segmenter = getGraphemeSegmenter()
  if (segmenter) {
    for (const part of segmenter.segment(text)) return part.segment
    return ''
  }
  const codePoint = text.codePointAt(0)
  return codePoint === undefined ? '' : String.fromCodePoint(codePoint)
}
