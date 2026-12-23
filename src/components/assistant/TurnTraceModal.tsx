import { Alert, Button, Modal, Skeleton, Tag } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import type { EvalData, HarnessSpan, TurnTrace, TurnTraceResponse } from '@/types/assistant'
import { formatMoney } from '@/utils/labels'
import { toolLabel } from './labels'

const STATUS_LABEL: Record<string, string> = {
  PENDING: '排队中',
  RUNNING: '执行中',
  SUCCESS: '已完成',
  FAILED: '已失败',
  CANCELLED: '已取消',
}

const ERROR_CLASS_LABEL: Record<string, string> = {
  TRANSIENT: '瞬时错误',
  PERMANENT: '永久错误',
  VALIDATION: '参数校验失败',
  UNKNOWN: '未知错误',
}

const spanTitle = (s: HarnessSpan) =>
  s.kind === 'tool_call' ? toolLabel(String(s.attributes.tool ?? s.name), {}) : (s.attributes.model as string) || s.name

function spanMeta(s: HarnessSpan): string {
  const a = s.attributes
  if (s.kind === 'model_call') {
    const bits = [
      a.provider ? String(a.provider) : '',
      a.input_tokens != null ? `${a.input_tokens} 输入 token` : '',
      a.output_tokens != null ? `${a.output_tokens} 输出 token` : '',
      a.cost != null ? formatMoney(Number(a.cost)) : '',
      a.triggered_by_tool ? `由 ${toolLabel(String(a.triggered_by_tool), {})} 触发` : '',
    ]
    return bits.filter(Boolean).join(' · ')
  }
  const bits: string[] = []
  if (a.attempts) bits.push(`${a.attempts} 次尝试`)
  if (a.retries) bits.push(`${a.retries} 次重试`)
  if (a.repaired) bits.push('参数已修复')
  if (a.fallback_chain?.length) bits.push(`降级：${a.fallback_chain.map((x) => toolLabel(x, {})).join(' → ')}`)
  if (a.error_class) bits.push(ERROR_CLASS_LABEL[String(a.error_class)] ?? String(a.error_class))
  if (a.terminated) bits.push('已终止')
  return bits.join(' · ')
}

function EvalBlock({ evals }: { evals: EvalData[] }) {
  if (!evals.length) return null
  return (
    <section className="sp-trace__section" aria-label="评估诊断">
      <h4>评估诊断</h4>
      <p className="sp-muted">评估结果仅用于排查轮次执行，不作为作品质量评分。</p>
      <ul className="sp-trace__evals">
        {evals.map((e, i) => (
          <li key={`${e.point}-${i}`}>
            <strong>{e.point}</strong>
            {e.results.map((r) => (
              <details key={r.name} className="sp-trace__eval">
                <summary>
                  {r.name} <Tag color={r.ok ? 'success' : 'error'}>{r.ok ? '通过' : '失败'}</Tag>
                </summary>
                {r.detail != null && <pre className="sp-mono">{JSON.stringify(r.detail, null, 2)}</pre>}
              </details>
            ))}
          </li>
        ))}
      </ul>
    </section>
  )
}

function TraceBody({ trace }: { trace: TurnTrace }) {
  const t = trace.totals
  return (
    <>
      <dl className="sp-trace__totals">
        <div><dt>模型调用</dt><dd className="sp-num">{t.model_calls}</dd></div>
        <div><dt>工具调用</dt><dd className="sp-num">{t.tool_calls}</dd></div>
        <div><dt>重试 / 修复</dt><dd className="sp-num">{t.tool_retries} / {t.tool_repairs}</dd></div>
        <div><dt>输入 token</dt><dd className="sp-num">{t.input_tokens}</dd></div>
        <div><dt>输出 token</dt><dd className="sp-num">{t.output_tokens}</dd></div>
        <div><dt>费用</dt><dd className="sp-num">{formatMoney(Number(t.cost))}</dd></div>
      </dl>
      <section className="sp-trace__section" aria-label="调用时序">
        <h4>调用时序</h4>
        {trace.spans.length === 0 ? (
          <p className="sp-muted">本轮没有可展示的调用。</p>
        ) : (
          <ol className="sp-trace__spans">
            {trace.spans.map((s) => (
              <li key={s.span_id} className={s.status === 'error' ? 'is-error' : undefined}>
                <span className="sp-trace__kind">{s.kind === 'model_call' ? '模型' : s.kind === 'tool_call' ? '工具' : '轮次'}</span>
                <span className="sp-trace__name">{spanTitle(s)}</span>
                {s.duration_ms != null && <span className="sp-trace__dur sp-num">{s.duration_ms} ms</span>}
                <span className="sp-trace__status">{s.status ?? 'ok'}</span>
                {spanMeta(s) && <span className="sp-trace__meta">{spanMeta(s)}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>
      <EvalBlock evals={trace.evals} />
    </>
  )
}

export interface TurnTraceModalProps {
  open: boolean
  sessionId: number
  recordId: number | null
  onClose: () => void
}

/**
 * 轮次 trace：按需从后端加载，不依赖易失的事件流。
 * 尚未产出 trace 时展示轮次状态（不是错误）；加载失败可重试且不影响会话消息。
 */
export function TurnTraceModal({ open, sessionId, recordId, onClose }: TurnTraceModalProps) {
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>()
  const [data, setData] = useState<TurnTraceResponse>()

  const load = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    if (!open || recordId == null) return
    let alive = true
    // oxlint-disable-next-line react/set-state-in-effect -- 发起轨迹请求前重置加载态/错误/旧数据（外部数据同步）
    setLoading(true)
    setError(undefined)
    setData(undefined)
    assistantApi
      .getTurnTrace(sessionId, recordId)
      .then((res) => {
        if (alive) setData(res)
      })
      .catch((e) => {
        if (alive) setError(e)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [open, sessionId, recordId, attempt])

  const pending = data && !('trace' in data) ? data : null
  const ready = data && 'trace' in data ? data.trace : null

  return (
    <Modal
      open={open}
      title={`执行轨迹 · 轮次 #${recordId ?? '?'}`}
      onCancel={onClose}
      destroyOnHidden
      width={760}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      {loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : error ? (
        <Alert
          type="error"
          showIcon
          title="执行轨迹加载失败"
          description={getErrorMessage(error, '请稍后重试')}
          action={<Button size="small" onClick={load}>重试</Button>}
        />
      ) : pending ? (
        <Alert
          type="info"
          showIcon
          title={`该轮次${STATUS_LABEL[pending.status] ?? pending.status}，尚未产出执行轨迹`}
          description={pending.detail || '轮次结束后可查看完整轨迹。'}
          action={<Button size="small" onClick={load}>刷新</Button>}
        />
      ) : ready ? (
        <TraceBody trace={ready} />
      ) : null}
    </Modal>
  )
}
