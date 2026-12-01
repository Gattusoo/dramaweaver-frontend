import { Tooltip } from 'antd'
import type { TotExplored } from '@/types/assistant'

export interface TotExploredBadgeProps {
  tot: TotExplored
}

/** ToT 多路径探索徽标（ENABLE_PLANNING_TOT、复杂度 > 0.7 时触发）：
 *  候选方案数 + 悬浮展示各方案描述/评分与选中的最佳方案 */
export function TotExploredBadge({ tot }: TotExploredBadgeProps) {
  const best = tot.candidates.find((c) => c.id === tot.best_id)
  return (
    <Tooltip
      title={
        <div className="sp-tot-tip">
          <p>{tot.decision}</p>
          <ul>
            {tot.candidates.map((c) => (
              <li key={c.id} data-best={c.id === tot.best_id || undefined}>
                {c.description}（评分 {c.score.toFixed(2)}）
                {c.id === tot.best_id ? ' ✓ 已选' : ''}
              </li>
            ))}
          </ul>
        </div>
      }
    >
      <button type="button" className="sp-tot-badge" aria-label={`助手探索了 ${tot.candidates.length} 个方案，点按查看详情`}>
        探索了 {tot.candidates.length} 个方案
        {best ? `，选用「${best.description}」` : ''}
      </button>
    </Tooltip>
  )
}
