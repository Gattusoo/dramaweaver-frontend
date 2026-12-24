import { genreGradientColors } from '@/theme/tokens'

/** 题材 → 海报占位渐变（两端色均与白字对比 ≥ 4.5:1），没有封面图时保证网格整齐、可区分 */
const GENRE_GRADIENT: Record<string, [string, string]> = {
  霸总: [genreGradientColors.bossStart, genreGradientColors.bossEnd],
  穿越: [genreGradientColors.timeTravelStart, genreGradientColors.timeTravelEnd],
  重生: [genreGradientColors.rebirthStart, genreGradientColors.rebirthEnd],
  甜宠: [genreGradientColors.sweetStart, genreGradientColors.sweetEnd],
  逆袭: [genreGradientColors.counterStart, genreGradientColors.counterEnd],
  豪门: [genreGradientColors.wealthyStart, genreGradientColors.wealthyEnd],
  悬疑: [genreGradientColors.suspenseStart, genreGradientColors.suspenseEnd],
  古装: [genreGradientColors.costumeStart, genreGradientColors.costumeEnd],
}
const FALLBACK: [string, string] = [genreGradientColors.fallbackStart, genreGradientColors.fallbackEnd]

export function genreGradient(genre: string) {
  const [a, b] = GENRE_GRADIENT[genre] ?? FALLBACK
  return `linear-gradient(160deg, ${a} 0%, ${b} 100%)`
}

/**
 * 安全的封面图源：接受 http(s) 绝对地址、协议相对（//cdn/…）或站点相对（/media/…）路径，
 * 一律拒绝引号/括号/空白/分号/反斜杠/尖括号，杜绝 url() 值注入。
 * 与 PosterCard 直接喂给 <img src> 的字段保持一致：同一 cover_url 不会再出现「一处显示图、一处渐变」的分裂。
 * 注：data: URI 仍回退渐变——后端媒体地址不会用 data:，且允许其分号会削弱注入防护。
 */
const SAFE_IMAGE_RE = /^(?:https?:\/\/|\/\/|\/)[^\s"'()<>\\;]+$/i

/**
 * 图源能否安全渲染为 <img src>（PosterCard 的封面 <img> 与 coverStyle 的 url() 共用同一判定），
 * 保证同一 cover_url 在热榜渐变瓦片与海报网格不会出现「一处显示图、一处裂图」的分裂。
 */
export function isSafeImageSrc(url: string | undefined): url is string {
  return !!url && SAFE_IMAGE_RE.test(url)
}

/**
 * 封面背景：安全的 http(s) 图源优先，否则回退题材渐变。
 * cover_url / thumbnail_url 由创作者或后端提供，直接拼进 url() 可注入 CSS 值，必须经此校验。
 */
export function coverStyle(url: string | undefined, genre: string): { backgroundImage: string } | { background: string } {
  if (isSafeImageSrc(url)) return { backgroundImage: `url("${url}")` }
  return { background: genreGradient(genre) }
}
