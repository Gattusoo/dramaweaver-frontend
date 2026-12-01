import type { HarnessDiagnostics } from '@/hooks/useAssistantSession'
import type { HarnessSpan } from '@/types/assistant'
import { toolLabel } from './labels'

const STOP_LABEL: Record<string, string> = {
  STOP_CLASS: '错误类型不可重试',
  STOP_MAX_ATTEMPTS: '达到单工具尝试上限',
  STOP_GLOBAL_BUDGET: '达到整轮工具预算',
}

const ERROR_CLASS_LABEL: Record<string, string> = {
  TRANSIENT: '瞬时错误',
  PERMANENT: '永久错误',
  VALIDATION: '参数校验失败',
  UNKNOWN: '未知错误',
}

const hasToolDetail = (s: HarnessSpan) => {
  const a = s.attributes
  return Boolean(a.retries || a.repaired || a.terminated || (a.fallback_chain?.length ?? 0))
}

/** 工具 span 的一行摘要：只展示已发生的重试 / 修复 / 降级 / 终止，不虚构「重试中」 */
function toolSummary(s: HarnessSpan): string {
  const a = s.attributes
  const name = toolLabel(String(a.tool ?? s.name), {})
  const parts: string[] = []
  if (a.attempts) parts.push(`${a.attempts} 次尝试`)
  if (a.retries) parts.push(`${a.retries} 次重试`)
  if (a.repaired) parts.push('参数已自动修复')
  if (a.fallback_chain?.length) parts.push(`降级到 ${a.fallback_chain.map((x) => toolLabel(x, {})).join(' → ')}`)
  if (a.terminated) parts.push(`已终止：${ERROR_CLASS_LABEL[String(a.error_class)] ?? a.error_class ?? '错误'}`)
  return `${name}${parts.length ? ` · ${parts.join(' · ')}` : ''}`
}

export interface HarnessSummaryProps {
  diagnostics: HarnessDiagnostics
}

/**
 * 本轮执行摘要：只消费后端已推送的 span / tool_error / compaction / reflection / eval。
 * tool_error 表示单次工具终止，整轮是否完成仍以 done 的实际结果为准。
 */
export function HarnessSummary({ diagnostics }: HarnessSummaryProps) {
  const toolSpans = diagnostics.spans.filter((s) => s.kind === 'tool_call')
  const modelSpans = diagnostics.spans.filter((s) => s.kind === 'model_call')
  const retries = toolSpans.reduce((n, s) => n + (Number(s.attributes.retries) || 0), 0)
  const repaired = toolSpans.filter((s) => s.attributes.repaired).length
  const fallbacks = toolSpans.reduce((n, s) => n + (s.attributes.fallback_chain?.length ?? 0), 0)
  const terminated = diagnostics.toolErrors.length
  const notable = retries || repaired || fallbacks || terminated
    || diagnostics.compactions.length || diagnostics.reflections.length || diagnostics.evals.length
  if (!notable) return null

  return (
    <section className="sp-harness" aria-label="本轮执行摘要">
      <details>
        <summary className="sp-harness__summary">
          <span className="sp-harness__title">本轮执行摘要</span>
          <span className="sp-harness__chips">
            {modelSpans.length > 0 && <span className="sp-harness__chip">{modelSpans.length} 次模型调用</span>}
            {toolSpans.length > 0 && <span className="sp-harness__chip">{toolSpans.length} 次工具调用</span>}
            {retries > 0 && <span className="sp-harness__chip sp-harness__chip--warn">重试 {retries} 次</span>}
            {repaired > 0 && <span className="sp-harness__chip">参数修复 {repaired}</span>}
            {fallbacks > 0 && <span className="sp-harness__chip">降级 {fallbacks}</span>}
            {terminated > 0 && <span className="sp-harness__chip sp-harness__chip--error">工具终止 {terminated}</span>}
            {diagnostics.compactions.length > 0 && <span className="sp-harness__chip">压缩 {diagnostics.compactions.length}</span>}
            {diagnostics.reflections.length > 0 && <span className="sp-harness__chip">反思 {diagnostics.reflections.length}</span>}
            {diagnostics.evals.length > 0 && <span className="sp-harness__chip">评估诊断 {diagnostics.evals.length}</span>}
          </span>
        </summary>
        <div className="sp-harness__body">
          {diagnostics.toolErrors.map((e, i) => (
            <p key={`${e.tool}-${i}`} className="sp-harness__error" role="status">
              工具「{toolLabel(e.tool, {})}」已终止：
              {ERROR_CLASS_LABEL[e.error_class] ?? e.error_class}
              {e.stop_reason ? ` · ${STOP_LABEL[e.stop_reason] ?? e.stop_reason}` : ''}
              {e.reason ? ` · ${e.reason}` : ''}
              <span className="sp-muted">（整轮仍可能按降级结果完成）</span>
            </p>
          ))}
          {toolSpans.some(hasToolDetail) && (
            <ul className="sp-harness__list">
              {toolSpans.filter(hasToolDetail).map((s) => (
                <li key={s.span_id}>{toolSummary(s)}</li>
              ))}
            </ul>
          )}
          {diagnostics.compactions.map((c, i) => (
            <p key={`c-${i}`} className="sp-harness__note">
              <strong>上下文已压缩</strong>：{c.summary}
            </p>
          ))}
          {diagnostics.reflections.map((r, i) => (
            <p key={`r-${i}`} className="sp-harness__note">
              <strong>反思</strong>（{toolLabel(r.tool, {})}）：{r.lessons_learned || r.root_cause}
            </p>
          ))}
          {diagnostics.evals.map((e, i) => (
            <p key={`e-${i}`} className="sp-harness__note sp-muted">
              <strong>评估诊断</strong>（{e.point}）：{e.results.map((r) => `${r.name}${r.ok ? ' 通过' : ' 失败'}`).join('、')}
              。仅作诊断，不作为质量评分。
            </p>
          ))}
        </div>
      </details>
    </section>
  )
}
