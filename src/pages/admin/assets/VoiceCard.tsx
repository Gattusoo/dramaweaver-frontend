import { CopyOutlined, DeleteOutlined, EditOutlined, MoreOutlined, UserOutlined } from '@ant-design/icons'
import { Button, Dropdown, Popover, Tooltip } from 'antd'
import { Link } from 'react-router-dom'
import { AudioWaveform } from '@/components/asset/AudioWaveform'
import type { VoiceProfile } from '@/types/models'
import { GENDER_LABEL } from '@/utils/labels'
import { firstGrapheme, formatText } from '@/utils/text'

/** 声线被哪些角色使用（由短剧角色反查，后端没有直接的统计接口） */
export interface VoiceBinding {
  playId: number
  playTitle: string
  characterName: string
}

export interface VoiceCardProps {
  voice: VoiceProfile
  providerName?: string | undefined
  bindings: VoiceBinding[]
  /** 仅平台管理员可编辑/删除（后端声线写为 IsAdminOnly） */
  canManage?: boolean
  onEdit: (v: VoiceProfile) => void
  onDelete: (v: VoiceProfile) => void
  onCopy: (text: string) => void
}

const PARAM_LABEL: Record<string, string> = { speed: '语速', pitch: '音调', volume: '音量', emotion: '情绪' }

/** 声线卡片：头像（性别色）+ 名称 + 试听波形 + voice_id + 参数 + 绑定角色 */
export function VoiceCard({ voice: v, providerName, bindings, canManage = true, onEdit, onDelete, onCopy }: VoiceCardProps) {
  const params = Object.entries(v.parameters ?? {}).filter(([, val]) => val !== '' && val != null)
  const shown = bindings.slice(0, 2)

  return (
    <article className={`sp-voice sp-voice--${v.gender.toLowerCase()}`} aria-label={`声线 ${v.name}`}>
      <header className="sp-voice__head">
        <span className="sp-voice__avatar" aria-hidden="true">
          {firstGrapheme(v.name)}
        </span>
        <div className="sp-voice__title">
          <h3 className="sp-voice__name">{v.name}</h3>
          <span className="sp-voice__sub">
            <span className="sp-voice__gender">{GENDER_LABEL[v.gender]}</span>
            <span aria-hidden="true">·</span>
            <span>{providerName ?? `供应商 #${v.provider}`}</span>
          </span>
        </div>
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              ...(canManage ? [{ key: 'edit', icon: <EditOutlined />, label: '编辑', onClick: () => onEdit(v) }] : []),
              { key: 'copy', icon: <CopyOutlined />, label: '复制 voice_id', onClick: () => onCopy(v.voice_id) },
              ...(canManage
                ? [
                    { type: 'divider' as const },
                    { key: 'delete', icon: <DeleteOutlined />, label: '删除', danger: true, onClick: () => onDelete(v) },
                  ]
                : []),
            ],
          }}
        >
          <Button size="small" type="text" icon={<MoreOutlined />} aria-label={`${v.name} 的更多操作`} />
        </Dropdown>
      </header>

      <div className="sp-voice__player">
        <AudioWaveform src={v.preview_url || undefined} duration={3} label={v.name} bars={36} />
      </div>

      <dl className="sp-voice__facts">
        <div>
          <dt>voice_id</dt>
          <dd>
            <code className="sp-mono">{v.voice_id}</code>
            <Tooltip title="复制">
              <Button size="small" type="text" icon={<CopyOutlined />} aria-label={`复制 ${v.name} 的 voice_id`} onClick={() => onCopy(v.voice_id)} />
            </Tooltip>
          </dd>
        </div>
        {params.length > 0 && (
          <div>
            <dt>参数</dt>
            <dd className="sp-voice__params">
              {params.map(([k, val]) => (
                <span key={k} className="sp-voice__param sp-num">
                  {PARAM_LABEL[k] ?? k} {formatText(val, '—')}
                </span>
              ))}
            </dd>
          </div>
        )}
      </dl>

      <footer className="sp-voice__foot">
        <UserOutlined aria-hidden="true" />
        {bindings.length === 0 ? (
          <span className="sp-muted">未绑定角色</span>
        ) : (
          <>
            <span className="sp-voice__bound">
              {shown.map((b) => b.characterName).join('、')}
              {bindings.length > 2 && ` 等 ${bindings.length} 个角色`}
            </span>
            <Popover
              trigger="click"
              title={`使用「${v.name}」的角色`}
              content={
                <ul className="sp-voice__bindings">
                  {bindings.map((b, i) => (
                    <li key={i}>
                      <span>{b.characterName}</span>
                      <Link to={`/plays/${b.playId}`}>{b.playTitle}</Link>
                    </li>
                  ))}
                </ul>
              }
            >
              <Button size="small" type="link">
                查看
              </Button>
            </Popover>
          </>
        )}
      </footer>
    </article>
  )
}
