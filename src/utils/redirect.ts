const FALLBACK = '/create'

/**
 * 仅允许站内相对路径，防止开放重定向。
 * raw 来自 URLSearchParams.get，已解码过一次（写入方 encodeURIComponent 一次），这里不再二次解码，
 * 否则路径里原本编码的 %2F 等字符会被破坏。
 * 拒绝 `//host` 与 `/\host`（浏览器把反斜杠当作斜杠，history 导航会抛 SecurityError），
 * 并用 URL 解析兜底校验同源（浏览器会剔除制表符/换行，`/\t/evil.com` 也会变成协议相对地址）。
 */
export function safeRedirect(raw: string | null) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return FALLBACK
  try {
    const url = new URL(raw, window.location.origin)
    if (url.origin !== window.location.origin) return FALLBACK
    return url.pathname + url.search + url.hash
  } catch {
    return FALLBACK
  }
}
