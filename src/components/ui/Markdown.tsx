import type { ReactNode } from 'react'

/**
 * 极简安全 Markdown 渲染：只支持后端 docs 生成器实际产出的子集
 * （标题 / 列表 / 表格 / 围栏代码 / 段落 / 行内 code 与粗体），
 * 不使用 dangerouslySetInnerHTML——工具文档含用户可控的描述文本，不能当 HTML 执行。
 */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
    return <span key={i}>{part}</span>
  })
}

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())

const isTableSeparator = (line: string) => /^\|?\s*:?-{3,}/.test(line.trim())

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < lines.length) {
    const line = lines[i]
    if (line === undefined) break
    if (!line.trim()) {
      i += 1
      continue
    }
    if (line.trim().startsWith('```')) {
      const code: string[] = []
      i += 1
      while (i < lines.length) {
        const codeLine = lines[i]
        if (codeLine === undefined || codeLine.trim().startsWith('```')) break
        code.push(codeLine)
        i += 1
      }
      i += 1
      blocks.push(
        <pre key={key++} className="sp-markdown__code">
          <code>{code.join('\n')}</code>
        </pre>,
      )
      continue
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const hashes = heading[1] ?? ''
      const title = heading[2] ?? ''
      const level = Math.min(hashes.length + 2, 6) // 页面已有 h1，文档标题从 h3 起
      const Tag = `h${level}` as 'h3' | 'h4' | 'h5' | 'h6'
      blocks.push(<Tag key={key++}>{renderInline(title)}</Tag>)
      i += 1
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length) {
        const itemLine = lines[i]
        if (itemLine === undefined || !/^\s*[-*]\s+/.test(itemLine)) break
        items.push(itemLine.replace(/^\s*[-*]\s+/, ''))
        i += 1
      }
      blocks.push(
        <ul key={key++} className="sp-markdown__list">
          {items.map((item, n) => (
            <li key={n}>{renderInline(item)}</li>
          ))}
        </ul>,
      )
      continue
    }
    if (line.trim().startsWith('|')) {
      const rows: string[][] = []
      while (i < lines.length) {
        const rowLine = lines[i]
        if (rowLine === undefined || !rowLine.trim().startsWith('|')) break
        if (!isTableSeparator(rowLine)) rows.push(splitRow(rowLine))
        i += 1
      }
      const [head, ...body] = rows
      blocks.push(
        <table key={key++} className="sp-markdown__table">
          {head && (
            <thead>
              <tr>
                {head.map((cell, n) => (
                  <th key={n}>{renderInline(cell)}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map((row, n) => (
              <tr key={n}>
                {row.map((cell, c) => (
                  <td key={c}>{renderInline(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      )
      continue
    }
    const paragraph: string[] = []
    while (i < lines.length) {
      const paragraphLine = lines[i]
      if (
        paragraphLine === undefined ||
        !paragraphLine.trim() ||
        paragraphLine.trim().startsWith('|') ||
        paragraphLine.trim().startsWith('```') ||
        /^(#{1,6})\s+/.test(paragraphLine) ||
        /^\s*[-*]\s+/.test(paragraphLine)
      ) break
      paragraph.push(paragraphLine)
      i += 1
    }
    blocks.push(<p key={key++}>{renderInline(paragraph.join(' '))}</p>)
  }

  return <div className="sp-markdown">{blocks}</div>
}

export default Markdown
