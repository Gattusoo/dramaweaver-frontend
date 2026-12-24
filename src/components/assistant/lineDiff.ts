export type DiffLine = { op: 'eq' | 'add' | 'del'; text: string }
export type DiffChunk = DiffLine | { op: 'fold'; count: number; lines: DiffLine[] }

/** 行级 LCS diff。剧本通常几十到几百行，O(n·m) 足够；超过上限退化为整段替换，避免卡死主线程 */
export function lineDiff(before: string, after: string, maxCells = 250_000): DiffLine[] {
  // 空文本视为 0 行，否则会多出一条空的删除/新增行
  const a = before ? before.split('\n') : []
  const b = after ? after.split('\n') : []
  if (a.length * b.length > maxCells) {
    return [...a.map((text) => ({ op: 'del' as const, text })), ...b.map((text) => ({ op: 'add' as const, text }))]
  }
  // dp[i][j] = a[i:] 与 b[j:] 的 LCS 长度
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    const row = dp[i]
    const nextRow = dp[i + 1]
    if (!row || !nextRow) continue
    for (let j = b.length - 1; j >= 0; j--) {
      row[j] = a[i] === b[j] ? (nextRow[j + 1] ?? 0) + 1 : Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0)
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const ai = a[i]
    const bj = b[j]
    const row = dp[i]
    const nextRow = dp[i + 1]
    if (ai === undefined || bj === undefined || !row || !nextRow) break
    if (ai === bj) {
      out.push({ op: 'eq', text: ai })
      i++
      j++
    } else if ((nextRow[j] ?? 0) >= (row[j + 1] ?? 0)) {
      out.push({ op: 'del', text: ai })
      i++
    } else {
      out.push({ op: 'add', text: bj })
      j++
    }
  }
  while (i < a.length) {
    const ai = a[i]
    if (ai === undefined) break
    out.push({ op: 'del', text: ai })
    i++
  }
  while (j < b.length) {
    const bj = b[j]
    if (bj === undefined) break
    out.push({ op: 'add', text: bj })
    j++
  }
  return out
}

/** 改动处前后保留 context 行，其余连续未改动行折叠（超过 3 行才折叠） */
export function foldUnchanged(lines: DiffLine[], context = 1): DiffChunk[] {
  const keep = lines.map((l) => l.op !== 'eq')
  lines.forEach((l, idx) => {
    if (l.op === 'eq') return
    for (let k = Math.max(0, idx - context); k <= Math.min(lines.length - 1, idx + context); k++) keep[k] = true
  })
  const out: DiffChunk[] = []
  let run: DiffLine[] = []
  const flush = () => {
    if (run.length > 3) out.push({ op: 'fold', count: run.length, lines: run })
    else out.push(...run)
    run = []
  }
  lines.forEach((l, idx) => {
    if (keep[idx]) {
      flush()
      out.push(l)
    } else run.push(l)
  })
  flush()
  return out
}

/** 行内片段：changed=true 表示这一段是改动的字 */
export type InlineSeg = { text: string; changed: boolean }

/**
 * 一对删除行/新增行的字级差异：剥掉公共前后缀，中间部分标为改动。
 * 中文剧本一段对白常占一整行，改两个字时用户能直接看到改了哪几个字。
 * 两行差异过大（公共部分不足 30%）时不做行内高亮，整行显示更清楚。
 */
export function inlineDiff(before: string, after: string): { del: InlineSeg[]; add: InlineSeg[] } | null {
  const a = Array.from(before)
  const b = Array.from(after)
  let p = 0
  while (p < a.length && p < b.length && a[p] === b[p]) p++
  let s = 0
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++
  if ((p + s) / Math.max(a.length, b.length, 1) < 0.3) return null
  const split = (chars: string[]): InlineSeg[] =>
    [
      { text: chars.slice(0, p).join(''), changed: false },
      { text: chars.slice(p, chars.length - s).join(''), changed: true },
      { text: chars.slice(chars.length - s).join(''), changed: false },
    ].filter((seg) => seg.text)
  return { del: split(a), add: split(b) }
}

/** 相邻的「删 k 行 + 增 k 行」两两配对，供行内高亮使用；返回 行对象 → 配对行文本（折叠后仍可按对象查找） */
export function pairChangedLines(lines: DiffLine[]): Map<DiffLine, string> {
  const pairs = new Map<DiffLine, string>()
  let i = 0
  while (i < lines.length) {
    const current = lines[i]
    if (current === undefined) break
    if (current.op !== 'del') {
      i++
      continue
    }
    const delStart = i
    while (i < lines.length) {
      const line = lines[i]
      if (line === undefined || line.op !== 'del') break
      i++
    }
    const addStart = i
    while (i < lines.length) {
      const line = lines[i]
      if (line === undefined || line.op !== 'add') break
      i++
    }
    const n = Math.min(addStart - delStart, i - addStart)
    for (let k = 0; k < n; k++) {
      const delLine = lines[delStart + k]
      const addLine = lines[addStart + k]
      if (delLine === undefined || addLine === undefined) continue
      pairs.set(delLine, addLine.text)
      pairs.set(addLine, delLine.text)
    }
  }
  return pairs
}

export const diffStats =(lines: DiffLine[]) => ({
  added: lines.filter((l) => l.op === 'add').length,
  removed: lines.filter((l) => l.op === 'del').length,
})
