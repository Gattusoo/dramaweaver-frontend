import { ApartmentOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useMemo, useState, type ReactNode } from 'react'
import type { AssistantMessage, AssistantProposal, ContentBlock, ToolResultBlock } from '@/types/assistant'
import type { HarnessDiagnostics, TurnNotice } from '@/hooks/useAssistantSession'
import { HarnessSummary } from './HarnessSummary'
import { toolLabel } from './labels'
import { ToolCallGroup, type ToolStep } from './ToolCallChip'
import { TurnTraceModal } from './TurnTraceModal'

export interface MessageListProps {
  sessionId: number
  messages: AssistantMessage[]
  proposals: AssistantProposal[]
  running: boolean
  activeTool: { name: string; input: Record<string, unknown> } | null
  notice: TurnNotice
  harness: HarnessDiagnostics
  /** 用户消息 → 轮次 TaskRecord id（历史 task_record 优先） */
  taskRecordOf: (m: AssistantMessage) => number | null
  /** 当前等待执行审批的 tool_use_id（该步骤显示「待审批」而非「失败」） */
  pendingApprovalToolUseId?: string | null
  renderProposal: (p: AssistantProposal) => ReactNode
  onRetry: () => void
}

const blocks = (c: AssistantMessage['content']): ContentBlock[] => (typeof c === 'string' ? [{ type: 'text', text: c }] : c)

type Item =
  | { kind: 'user'; key: string; text: string; recordId: number | null }
  | { kind: 'text'; key: string; text: string }
  | { kind: 'tools'; key: string; steps: ToolStep[] }
  | { kind: 'proposals'; key: string; list: AssistantProposal[] }

/** 把消息流展开成渲染单元：连续的工具调用合并为一组，提案紧跟其所属消息 */
function toItems(messages: AssistantMessage[], proposals: AssistantProposal[], taskRecordOf: MessageListProps['taskRecordOf']): Item[] {
  const results = new Map<string, ToolResultBlock>()
  for (const m of messages) for (const b of blocks(m.content)) if (b.type === 'tool_result') results.set(b.tool_use_id, b)

  const items: Item[] = []
  let group: ToolStep[] = []
  const flush = () => {
    const first = group[0]
    if (first !== undefined) items.push({ kind: 'tools', key: `t-${first.use.id}`, steps: group })
    group = []
  }
  const pushOwnProposals = (id: number) => {
    const own = proposals.filter((p) => p.message === id)
    if (own.length) {
      flush()
      items.push({ kind: 'proposals', key: `p-${id}`, list: own })
    }
  }
  for (const m of messages) {
    if (m.role === 'tool') {
      // 结果已并入对应的 tool_use；但提案可能挂在 tool 消息上（生成提案的工具调用），不能跳过
      pushOwnProposals(m.id)
      continue
    }
    if (m.role === 'user') {
      flush()
      const text = blocks(m.content).map((b) => (b.type === 'text' ? b.text : '')).join('')
      items.push({ kind: 'user', key: `u-${m.id}`, text, recordId: taskRecordOf(m) })
      continue
    }
    blocks(m.content).forEach((b, i) => {
      if (b.type === 'tool_use') group.push({ use: b, result: results.get(b.id) })
      else if (b.type === 'text' && b.text.trim()) {
        flush()
        items.push({ kind: 'text', key: `a-${m.id}-${i}`, text: b.text })
      }
    })
    pushOwnProposals(m.id)
  }
  flush()
  // 找不到所属消息的提案（如消息尚未加载）放在末尾，不丢失
  const placed = new Set(messages.map((m) => m.id))
  const orphans = proposals.filter((p) => !placed.has(p.message))
  if (orphans.length) items.push({ kind: 'proposals', key: 'p-orphans', list: orphans })
  return items
}

export function MessageList({ sessionId, messages, proposals, running, activeTool, notice, harness, taskRecordOf, pendingApprovalToolUseId, renderProposal, onRetry }: MessageListProps) {
  // 每条助手事件都会触发父级重渲染（tool_call/tool_result 不改变消息或提案），展开结果按输入缓存
  const items = useMemo(() => toItems(messages, proposals, taskRecordOf), [messages, proposals, taskRecordOf])
  const [trace, setTrace] = useState<{ sessionId: number; recordId: number } | null>(null)
  // 切换会话时关闭轨迹弹窗，避免把上一会话的轮次结果展示在新会话里
  if (trace && trace.sessionId !== sessionId) setTrace(null)
  return (
    <>
      <HarnessSummary diagnostics={harness} />
      <ol className="sp-chat" aria-label="对话记录">
        {items.map((it) => {
          if (it.kind === 'user') {
            return (
              <li key={it.key} className="sp-chat__item sp-chat__item--user">
                <span className="sp-visually-hidden">你说：</span>
                <div className="sp-chat__bubble-row">
                  <div className="sp-chat__bubble">{it.text}</div>
                  {it.recordId != null && (
                    <Button
                      size="small"
                      type="text"
                      className="sp-chat__trace"
                      icon={<ApartmentOutlined />}
                      aria-label="查看本轮执行轨迹"
                      onClick={() => setTrace({ sessionId, recordId: it.recordId! })}
                    >
                      轨迹
                    </Button>
                  )}
                </div>
              </li>
            )
          }
          if (it.kind === 'text') {
            return (
              <li key={it.key} className="sp-chat__item sp-chat__item--ai">
                <div className="sp-chat__meta">助手 · AI 生成</div>
                <div className="sp-chat__text">{it.text}</div>
              </li>
            )
          }
          if (it.kind === 'tools') {
            return (
              <li key={it.key} className="sp-chat__item sp-chat__item--tool">
                <ToolCallGroup steps={it.steps} running={running} pendingApprovalToolUseId={pendingApprovalToolUseId} />
              </li>
            )
          }
          return (
            <li key={it.key} className="sp-chat__item sp-chat__item--proposal">
              {it.list.map((p) => (
                <div key={p.id}>{renderProposal(p)}</div>
              ))}
            </li>
          )
        })}

        {running && (
          <li className="sp-chat__item sp-chat__item--ai">
            <div className="sp-typing">
              <span className="sp-typing__dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>{activeTool ? `正在${toolLabel(activeTool.name, activeTool.input)}…` : '正在思考…'}</span>
            </div>
          </li>
        )}

        {!running && notice?.kind === 'error' && (
          <li className="sp-chat__item">
            <div className="sp-chat__error" role="alert">
              <span>{notice.text}</span>
              <Button size="small" onClick={onRetry}>
                重试
              </Button>
            </div>
          </li>
        )}
        {!running && notice?.kind === 'failure' && (
          <li className="sp-chat__item">
            <div className="sp-chat__error" role="alert">
              <span>{notice.text}</span>
            </div>
          </li>
        )}
        {!running && notice?.kind === 'billing' && (
          <li className="sp-chat__item">
            <div className="sp-chat__error" role="alert">
              <span>
                {notice.text}
                <a href="/settings?tab=wallet" style={{ marginLeft: 8, whiteSpace: 'nowrap' }}>
                  查看钱包
                </a>
              </span>
            </div>
          </li>
        )}
        {!running && notice?.kind === 'cancelled' && (
          <li className="sp-chat__item sp-muted" style={{ fontSize: 12 }}>
            {notice.text}
          </li>
        )}
      </ol>
      {trace && (
        <TurnTraceModal
          open
          sessionId={trace.sessionId}
          recordId={trace.recordId}
          onClose={() => setTrace(null)}
        />
      )}
    </>
  )
}
