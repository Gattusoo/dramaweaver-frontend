import { CheckCircleOutlined, RedoOutlined, WarningOutlined } from '@ant-design/icons'
import { Button, Tag } from 'antd'
import type { AssetQuality } from '@/types/assetOptimization'

/** 后端 suggestions 既可能是 {suggestions, prompt_patch}，也可能直接是字符串数组 */
function qualitySuggestions(q: AssetQuality): string[] {
  const s = q.suggestions
  if (Array.isArray(s)) return s.filter(Boolean)
  return (s?.suggestions ?? []).filter(Boolean)
}

/** 列表/网格用的轻量标记：skipped 不渲染（无质检 ≠ 质检失败） */
export function AssetQualityBadge({ quality }: { quality?: AssetQuality | null | undefined }) {
  if (!quality || quality.skipped) return null
  return quality.needs_regeneration ? (
    <Tag color="warning" icon={<WarningOutlined />} style={{ marginInlineEnd: 0 }}>
      建议重做
    </Tag>
  ) : (
    <Tag color="success" icon={<CheckCircleOutlined />} style={{ marginInlineEnd: 0 }}>
      质检通过
    </Tag>
  )
}

export interface AssetQualityPanelProps {
  quality?: AssetQuality | null | undefined
  /** 「建议重做」只做引导，不自动派发；执行仍走既有 redo 预检链路 */
  onRedo?: (() => void) | undefined
}

/** IMAGE 资产视觉质检详情：问题、一致性对比、改进建议、预算中止提示 */
export function AssetQualityPanel({ quality, onRedo }: AssetQualityPanelProps) {
  if (!quality || quality.skipped) return null
  const issues = quality.analysis?.issues ?? []
  const mismatches = quality.comparison?.mismatches ?? []
  const suggestions = qualitySuggestions(quality)
  const promptPatch = Array.isArray(quality.suggestions) ? '' : (quality.suggestions?.prompt_patch ?? '')

  return (
    <div
      className="sp-quality"
      style={{
        border: '1px solid var(--sp-color-border)',
        borderRadius: 8,
        padding: 12,
        marginTop: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 13 }}>视觉质检</strong>
        <AssetQualityBadge quality={quality} />
        {quality.budget_stopped && <Tag color="orange">预算中止，结论不完整</Tag>}
        {quality.needs_regeneration && onRedo && (
          <Button size="small" danger icon={<RedoOutlined />} onClick={onRedo} style={{ marginLeft: 'auto' }}>
            去重做
          </Button>
        )}
      </div>

      {quality.analysis?.text && <p style={{ margin: 0, fontSize: 13 }}>{quality.analysis.text}</p>}

      {issues.length > 0 && (
        <div>
          <span className="sp-muted" style={{ fontSize: 12 }}>画面问题</span>
          <ul style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 13 }}>
            {issues.map((issue) => <li key={issue}>{issue}</li>)}
          </ul>
        </div>
      )}

      {quality.comparison && (quality.comparison.reason || mismatches.length > 0) && (
        <div>
          <span className="sp-muted" style={{ fontSize: 12 }}>
            与剧本要求的一致性
            {quality.comparison.consistency != null && (
              <span className="sp-num"> · {(quality.comparison.consistency * 100).toFixed(0)}%</span>
            )}
          </span>
          {quality.comparison.reason && <p style={{ margin: '4px 0 0', fontSize: 13 }}>{quality.comparison.reason}</p>}
          {mismatches.length > 0 && (
            <ul style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 13 }}>
              {mismatches.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )}
        </div>
      )}

      {suggestions.length > 0 && (
        <div>
          <span className="sp-muted" style={{ fontSize: 12 }}>改进建议</span>
          <ul style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 13 }}>
            {suggestions.map((item) => <li key={item}>{item}</li>)}
          </ul>
          {promptPatch && <p className="sp-mono sp-muted" style={{ margin: '6px 0 0', fontSize: 12 }}>建议 prompt：{promptPatch}</p>}
        </div>
      )}

      {!quality.needs_regeneration && !quality.budget_stopped && (
        <span className="sp-muted" style={{ fontSize: 13 }}>质检未发现需要返工的问题。</span>
      )}
    </div>
  )
}

export default AssetQualityPanel
