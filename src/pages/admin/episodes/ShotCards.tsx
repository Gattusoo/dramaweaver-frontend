import { EditOutlined } from '@ant-design/icons'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { Character, Shot } from '@/types/models'
import { SHOT_TYPE_LABEL } from '@/utils/labels'
import { shotDisplayStatus, type TtsEnabledInput } from '@/utils/shotStatus'
import './episode-editor.css'

export interface ShotCardsProps {
  shots: Shot[]
  characters: Character[]
  /** 剧级配音开关原值（gen_params.tts_enabled，按 isTtsEnabled 归一化） */
  ttsEnabled: TtsEnabledInput
  onEdit: (shot: Shot) => void
}

/**
 * 分镜卡片网格：景别 + 画面 prompt + 台词 + 时长/状态，整卡打开 ShotEditDrawer。
 * 镜头是创作主单位，卡片让 prompt 与台词完整可见（表格里永远只能省略）。
 */
export function ShotCards({ shots, characters, ttsEnabled, onEdit }: ShotCardsProps) {
  const nameOf = (id: number | null) => characters.find((c) => c.id === id)?.name
  const sorted = [...shots].sort((a, b) => a.shot_number - b.shot_number)

  if (sorted.length === 0) {
    return <p className="ee-shots__empty">本场还没有镜头，待分镜生成后自动填充。</p>
  }

  return (
    <ul className="ee-shots" aria-label="分镜列表">
      {sorted.map((shot) => {
        const speaker = shot.dialogue ? (nameOf(shot.dialogue_character) ?? '旁白') : null
        return (
          <li key={shot.id}>
            <button
              type="button"
              id={`ee-shot-${shot.id}`}
              className="ee-shot"
              aria-label={`编辑镜头 ${shot.shot_number}：${SHOT_TYPE_LABEL[shot.shot_type]}`}
              onClick={() => onEdit(shot)}
            >
              <span className="ee-shot__top">
                <span className="ee-shot__num sp-num">#{shot.shot_number}</span>
                <span className="ee-shot__type">{SHOT_TYPE_LABEL[shot.shot_type]}</span>
                <StatusBadge status={shotDisplayStatus(shot, { ttsEnabled, characters })} size="small" />
              </span>
              <span className="ee-shot__prompt" title={shot.visual_prompt}>
                {shot.visual_prompt || '画面描述待生成'}
              </span>
              {shot.dialogue && (
                <span className="ee-shot__dialogue" title={shot.dialogue}>
                  <b>{speaker}</b>：{shot.dialogue}
                </span>
              )}
              <span className="ee-shot__meta">
                <span className="sp-num">{shot.duration_estimate}s</span>
                <span className="ee-shot__go">
                  <EditOutlined aria-hidden="true" /> 编辑
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** 场景分段导航 chip：横向滚动，点击滚动到对应场 */
export function SceneChips({
  scenes,
  activeId,
  onJump,
}: {
  scenes: { id: number; scene_number: number; location: string; timeLabel: string; shots: number }[]
  activeId?: number | undefined
  onJump: (id: number) => void
}) {
  return (
    <nav className="ee-scenes" aria-label="场景导航">
      {scenes.map((s) => (
        <button
          key={s.id}
          type="button"
          className={`ee-scenes__chip${activeId === s.id ? ' is-active' : ''}`}
          aria-current={activeId === s.id ? 'true' : undefined}
          onClick={() => onJump(s.id)}
        >
          <span className="sp-num">SC{s.scene_number}</span>
          <span className="ee-scenes__loc">{s.location || '未命名场景'}</span>
          <span className="ee-scenes__time">{s.timeLabel}</span>
          <span className="ee-scenes__shots sp-num">{s.shots} 镜</span>
        </button>
      ))}
    </nav>
  )
}
