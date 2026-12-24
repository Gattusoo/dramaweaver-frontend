import { SoundOutlined } from '@ant-design/icons'
import { Tooltip } from 'antd'
import type { Character, Shot } from '@/types/models'
import { characterMarkerColors } from '@/theme/tokens'
import { SHOT_TYPE_LABEL } from '@/utils/labels'

export interface ShotTimelineProps {
  shots: Shot[]
  characters?: Character[]
  selectedId?: number | undefined
  onSelect?: (shot: Shot) => void
}

// 角色标记色：暗底对比度 ≥ 3:1，避开品牌紫防止和交互色混淆
const CHARACTER_COLORS = [
  characterMarkerColors.amber,
  characterMarkerColors.teal,
  characterMarkerColors.coral,
  characterMarkerColors.sky,
  characterMarkerColors.orchid,
  characterMarkerColors.lime,
]

/** Shot 横向时间轴：宽度按 duration_estimate 比例分配，有对白的镜头显示角色色标 */
export function ShotTimeline({ shots, characters = [], selectedId, onSelect }: ShotTimelineProps) {
  const total = shots.reduce((s, x) => s + x.duration_estimate, 0) || 1
  const colorOf = (id: number | null) => {
    const idx = characters.findIndex((c) => c.id === id)
    return idx >= 0 ? CHARACTER_COLORS[idx % CHARACTER_COLORS.length] : undefined
  }
  const speakers = characters.filter((c) => shots.some((s) => s.dialogue && s.dialogue_character === c.id))

  return (
    <div className="sp-timeline">
      <div className="sp-timeline__track" role="list" aria-label={`镜头时间轴，共 ${shots.length} 个镜头，总时长 ${total.toFixed(1)} 秒`}>
        {shots.map((shot) => {
          const color = shot.dialogue ? colorOf(shot.dialogue_character) : undefined
          const speaker = characters.find((c) => c.id === shot.dialogue_character)
          return (
            <Tooltip
              key={shot.id}
              title={shot.dialogue ? `${speaker?.name ?? '旁白'}：${shot.dialogue}` : '无对白'}
            >
              <button
                type="button"
                role="listitem"
                className={`sp-timeline__shot${selectedId === shot.id ? ' is-selected' : ''}${shot.status === 'REDO' ? ' is-failed' : ''}`}
                style={{ flexGrow: shot.duration_estimate, flexBasis: 0, borderTopColor: color }}
                onClick={() => onSelect?.(shot)}
                aria-pressed={selectedId === shot.id}
                aria-label={`Shot ${shot.shot_number}，${SHOT_TYPE_LABEL[shot.shot_type]}，${shot.duration_estimate} 秒${shot.dialogue ? `，${speaker?.name ?? ''}有对白` : '，无对白'}`}
              >
                <span className="sp-timeline__no">#{shot.shot_number}</span>
                <span className="sp-timeline__type">{SHOT_TYPE_LABEL[shot.shot_type]}</span>
                <span className="sp-timeline__dur sp-num">
                  {shot.dialogue && <SoundOutlined aria-hidden="true" style={{ color }} />} {shot.duration_estimate}s
                </span>
              </button>
            </Tooltip>
          )
        })}
      </div>
      <div className="sp-timeline__scale sp-num" aria-hidden="true">
        <span>0s</span>
        <span>{total.toFixed(1)}s</span>
      </div>
      {speakers.length > 0 && (
        <ul className="sp-timeline__legend" aria-label="对白角色图例">
          {speakers.map((c) => (
            <li key={c.id}>
              <span className="sp-dot" style={{ background: colorOf(c.id) }} aria-hidden="true" />
              {c.name}
            </li>
          ))}
          <li>
            <span className="sp-dot sp-dot--none" aria-hidden="true" />
            无对白
          </li>
        </ul>
      )}
    </div>
  )
}

export default ShotTimeline
