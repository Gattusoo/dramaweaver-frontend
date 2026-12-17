/**
 * 成本优化报告按 UTC 自然月分桶：后端 TIME_ZONE=UTC，analytics.py 用 timezone.now() 与
 * created_at__date 过滤（mock 同口径）。前端默认月份与近 12 个月可选边界必须用 UTC 月键，
 * 否则东八区每月 1 日 00:00–08:00 本地已进新月而 UTC 仍是上月，默认当月会查到空桶。
 */
const pad = (n: number) => String(n).padStart(2, '0')

/** Date → UTC 月键 YYYY-MM */
export function utcMonthKey(date: Date = new Date()): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`
}

/** 最近 count 个 UTC 月键（最新在前）；now 可注入用于月界测试 */
export function recentUtcMonthKeys(count = 12, now: Date = new Date()): string[] {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth()
  return Array.from({ length: count }, (_, i) => utcMonthKey(new Date(Date.UTC(year, month - i, 1))))
}
