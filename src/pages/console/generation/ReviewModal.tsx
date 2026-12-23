import { CheckOutlined, CloseOutlined, EditOutlined } from '@ant-design/icons'
import { Alert, App, Button, Form, Input, Modal, Select, Skeleton, Space } from 'antd'
import { useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { assetApi, playsApi } from '@/api/plays'
import { AssetPreview } from '@/components/asset/AssetPreview'
import { AssistantEntry } from '@/components/assistant/AssistantEntry'
import { useRequest } from '@/hooks/useRequest'
import type { Play } from '@/types/models'
import { latestAsset } from '@/utils/assets'
import { REVIEW_POINT_LABEL, REVIEW_POINT_OF } from '@/utils/statusMap'
import { ReviewAssetsGrid } from './ReviewAssetsGrid'

export interface ReviewModalProps {
  open: boolean
  play: Play
  onClose: () => void
  onDone: () => void
  /** 审核是 edit 层（owner/editor）；viewer 只读，提交按钮禁用（防御：入口已 gating） */
  canWrite?: boolean
}

type Action = 'approve' | 'reject' | 'modify'

/**
 * 审核检查点（对应后端 checkpoints.py）：
 * - 大纲：预览 OUTLINE 文本，可修改后通过（先 PATCH 资产 metadata.text，再 approve）
 * - 分集剧本 / 素材：按集查看，驳回需指定集（reject 的 episode 参数）
 */
export function ReviewModal({ open, play, onClose, onDone, canWrite = true }: ReviewModalProps) {
  const { message } = App.useApp()
  const reviewPoint = REVIEW_POINT_OF[play.status]
  const [pickedEpisodeId, setEpisodeId] = useState<number>()
  const [comment, setComment] = useState('')
  const [commentError, setCommentError] = useState<string>()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [submitting, setSubmitting] = useState<Action>()
  // 弹窗常驻挂载：每次打开 / 切换短剧时重置选择与编辑状态
  const openKey = open ? play.id : null
  const [openedFor, setOpenedFor] = useState(openKey)
  if (openedFor !== openKey) {
    setOpenedFor(openKey)
    setEpisodeId(undefined)
    setEditing(false)
    setComment('')
    setCommentError(undefined)
  }
  // 选择须属于当前短剧的分集；未选或已失效时回落到第一集（分集晚于挂载到达时也能取到）
  const episodeId = play.episodes.some((e) => e.id === pickedEpisodeId) ? pickedEpisodeId : play.episodes[0]?.id
  const { data: assets = [], loading } = useRequest(
    () => (open && reviewPoint ? assetApi.listForPlay(play.id) : Promise.resolve([])),
    [open, play.id, reviewPoint],
  )

  // useRequest 切换短剧时会保留上一部的资产，按 play 过滤掉
  const ready = useMemo(() => assets.filter((a) => a.play === play.id && a.status === 'READY'), [assets, play.id])
  const textAsset =
    reviewPoint === 'OUTLINE'
      ? latestAsset(ready.filter((a) => a.asset_type === 'OUTLINE'))
      : reviewPoint === 'EPISODE_SCRIPT'
        ? latestAsset(ready.filter((a) => a.asset_type === 'EPISODE_SCRIPT' && a.episode === episodeId))
        : undefined
  const perEpisode = reviewPoint === 'EPISODE_SCRIPT' || reviewPoint === 'ASSETS'
  const label = reviewPoint ? REVIEW_POINT_LABEL[reviewPoint] : ''

  const reset = () => {
    setComment('')
    setCommentError(undefined)
    setEditing(false)
  }

  const submit = async (action: Action) => {
    if (!canWrite) return message.warning('只读成员不能审核')
    if (!reviewPoint) return
    if (action === 'reject' && !comment.trim()) {
      setCommentError('驳回时请填写审核意见，便于智能体按意见重新生成')
      return
    }
    setSubmitting(action)
    try {
      if (action === 'reject') {
        await playsApi.reject(play.id, { review_point: reviewPoint, comment, episode: perEpisode ? episodeId : undefined })
        message.success(`已驳回，${label}将重新生成`)
      } else {
        if (action === 'modify' && textAsset) {
          await assetApi.update(textAsset.id, { metadata: { ...textAsset.metadata, text: draft } })
        }
        await playsApi.approve(play.id, { review_point: reviewPoint, comment: comment || undefined })
        message.success(action === 'modify' ? '已保存修改并通过，流水线恢复' : '审核通过，流水线恢复')
      }
      reset()
      onDone()
    } catch (e) {
      message.error(getErrorMessage(e, '提交失败'))
    } finally {
      setSubmitting(undefined)
    }
  }

  const busy = (a: Action) => !!submitting && submitting !== a
  // 轮询发现状态已被外部推进时 reviewPoint 会变空：此时必须显式传 null 去掉页脚，
  // 传 undefined 会让 antd Modal 渲染默认的「确定/取消」按钮
  const footer = !reviewPoint ? null : (
    <Space wrap>
      <Button danger icon={<CloseOutlined />} loading={submitting === 'reject'} disabled={!canWrite || busy('reject')} onClick={() => { void submit('reject') }}>
        驳回{perEpisode ? '此集' : ''}
      </Button>
      {/* 文本类检查点：交给创作助手按意图改写，带上当前查看的集作为引用 */}
      {textAsset && !editing && (
        <AssistantEntry
          play={play}
          mention={reviewPoint === 'OUTLINE' ? 'outline' : `ep:${play.episodes.find((e) => e.id === episodeId)?.episode_number ?? ''}`}
        />
      )}
      {textAsset &&
        (editing ? (
          <Button icon={<CheckOutlined />} loading={submitting === 'modify'} disabled={!canWrite || busy('modify')} onClick={() => { void submit('modify') }}>
            保存修改并通过
          </Button>
        ) : (
          <Button icon={<EditOutlined />} disabled={!canWrite} onClick={() => (setDraft(textAsset.metadata.text ?? ''), setEditing(true))}>
            修改后通过
          </Button>
        ))}
      <Button type="primary" icon={<CheckOutlined />} loading={submitting === 'approve'} disabled={!canWrite || busy('approve')} onClick={() => { void submit('approve') }}>
        通过
      </Button>
    </Space>
  )

  return (
    <Modal open={open} title={`审核检查点：${label || '—'}`} onCancel={() => (reset(), onClose())} width={760} destroyOnHidden footer={footer}>
      {!reviewPoint ? (
        <Alert type="info" showIcon title="当前没有待审核的检查点" />
      ) : (
        <Form layout="vertical">
          <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={`流水线已在「${label}」暂停，审核通过后继续派发下游任务`} />
          {perEpisode && (
            <Form.Item label="查看分集" extra={reviewPoint === 'ASSETS' ? '驳回只会让所选集的图片与配音重新生成' : '驳回只会让所选集的剧本重新生成'}>
              <Select
                value={episodeId}
                onChange={(v) => (setEpisodeId(v), setEditing(false))}
                options={play.episodes.map((e) => ({ value: e.id, label: `EP${e.episode_number} · ${e.title}` }))}
                style={{ maxWidth: 360 }}
              />
            </Form.Item>
          )}
          {loading ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : reviewPoint === 'ASSETS' ? (
            <ReviewAssetsGrid assets={ready.filter((a) => a.episode === episodeId)} episode={play.episodes.find((e) => e.id === episodeId)} />
          ) : editing ? (
            <Form.Item label={`修改${label}内容`} extra="保存后将以修改后的内容作为下游输入">
              <Input.TextArea value={draft} onChange={(e) => setDraft(e.target.value)} autoSize={{ minRows: 10, maxRows: 20 }} autoFocus />
            </Form.Item>
          ) : textAsset ? (
            <div style={{ marginBottom: 16 }}>
              <AssetPreview asset_type={textAsset.asset_type} content={textAsset.metadata.text} title={`${label} v${textAsset.version}`} />
            </div>
          ) : (
            <Alert type="info" showIcon style={{ marginBottom: 16 }} title={`未找到已就绪的${label}产出`} description="可能仍在生成中，或已被驳回失效。" />
          )}
          {/* showCount 的字数统计绝对定位在输入框下方，预留空间避免压住底部按钮 */}
          <Form.Item label="审核意见" validateStatus={commentError ? 'error' : undefined} help={commentError} style={{ marginBottom: 24 }}>
            <Input.TextArea
              value={comment}
              onChange={(e) => (setComment(e.target.value), setCommentError(undefined))}
              placeholder="通过时可选；驳回时必填"
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={500}
              showCount
            />
          </Form.Item>
        </Form>
      )}
    </Modal>
  )
}
