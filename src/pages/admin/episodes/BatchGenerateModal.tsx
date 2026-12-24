import { App, Alert, Button, Card, Checkbox, Col, Modal, Row, Space, Statistic, Tag, Typography } from 'antd'
import { useNavigate } from 'react-router-dom'
import { useState, type ReactNode } from 'react'
import { getErrorMessage, isFrozenError } from '@/api/client'
import { playsApi } from '@/api/plays'
import type {
  BatchAssetType,
  BatchGenerateEntry,
  BatchGenerateResponse,
  BatchScope,
} from '@/types/assetOptimization'

const TYPE_LABEL: Record<BatchAssetType, string> = { IMAGE: '画面', AUDIO: '配音' }
const TYPE_OPTIONS = [
  { value: 'IMAGE' as const, label: '画面（IMAGE）' },
  { value: 'AUDIO' as const, label: '配音（AUDIO）' },
]

const REASON_LABEL: Record<string, string> = {
  already_ready: '已就绪，无需重复生成',
  in_progress: '同类任务进行中，本次跳过',
  no_dialogue: '镜头无对白，无需配音',
  tts_disabled: '本剧已关闭配音，跳过配音',
  billing_gate: '计费闸拒绝，未进入生成队列',
}

const entryLabel = (e: BatchGenerateEntry) => `镜头 #${e.shot_id} · ${TYPE_LABEL[e.asset_type] ?? e.asset_type}`

export interface BatchGenerateModalProps {
  open: boolean
  playId: number
  scope: BatchScope
  targetId?: number | undefined
  targetLabel: string
  onClose: () => void
  onDone?: () => void
}

/**
 * 批量生成素材：逐镜头逐类型走既有守卫，结果按 dispatched / reused / skipped 三桶展示。
 * 权限与冻结由后端强制；入口本身已按剧内 edit 权限隐藏。
 */
export function BatchGenerateModal({ open, playId, scope, targetId, targetLabel, onClose, onDone }: BatchGenerateModalProps) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [types, setTypes] = useState<BatchAssetType[]>(['IMAGE', 'AUDIO'])
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<BatchGenerateResponse>()
  const [error, setError] = useState<string>()
  // 弹窗常驻挂载：每次打开重置上一轮结果
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  const openKey = open ? `${playId}:${scope}:${targetId}:${targetLabel}` : null
  if (openedFor !== openKey) {
    setOpenedFor(openKey)
    setTypes(['IMAGE', 'AUDIO'])
    setResult(undefined)
    setError(undefined)
  }

  const submit = async () => {
    if (targetId == null || !types.length) return
    setSubmitting(true)
    setError(undefined)
    try {
      const data = await playsApi.batchGenerate(playId, { scope, target_id: targetId, asset_types: types })
      setResult(data)
      message.success(`批量任务已处理：派发 ${data.summary.dispatched}，复用 ${data.summary.reused}，跳过 ${data.summary.skipped}`)
      onDone?.()
    } catch (e) {
      setError(
        isFrozenError(e)
          ? `该作品已被冻结，无法批量生成：${getErrorMessage(e, '请联系平台管理员解冻')}`
          : getErrorMessage(e, '批量生成失败'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  const bucket = (title: string, color: string, items: BatchGenerateEntry[], content: (e: BatchGenerateEntry) => ReactNode) => (
    <Card size="small" variant="outlined" title={<Space><Tag color={color}>{title}</Tag><span className="sp-num">{items.length}</span></Space>}>
      {items.length === 0 ? (
        <span className="sp-muted" style={{ fontSize: 13 }}>无</span>
      ) : (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
          {items.map((e, i) => (
            <li key={`${e.shot_id}-${e.asset_type}-${i}`} style={{ marginBottom: 4 }}>
              <span className="sp-mono">{entryLabel(e)}</span>
              <div style={{ marginTop: 2 }}>{content(e)}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )

  return (
    <Modal
      open={open}
      title={`批量生成素材 · ${targetLabel}`}
      onCancel={onClose}
      destroyOnHidden
      width={860}
      footer={
        result ? (
          <Button onClick={onClose}>关闭</Button>
        ) : (
          <Space>
            <Button onClick={onClose}>取消</Button>
            <Button
              type="primary"
              loading={submitting}
              disabled={targetId == null || !types.length}
              onClick={() => void submit()}
            >
              开始批量生成
            </Button>
          </Space>
        )
      }
    >
      {!result ? (
        <>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            title="逐镜头逐类型复用既有生成守卫"
            description="已就绪的素材不会重复生成；无对白镜头不派配音；同类任务进行中会跳过；每个任务单独过计费闸。"
          />
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div>
              <div style={{ marginBottom: 6 }}>生成类型</div>
              <Checkbox.Group
                aria-label="生成类型"
                value={types}
                options={TYPE_OPTIONS}
                onChange={(values) => setTypes(values as BatchAssetType[])}
              />
            </div>
            <span className="sp-muted" style={{ fontSize: 13 }}>
              目标：{scope === 'scene' ? '场景' : '分集'} · {targetLabel}
            </span>
          </Space>
          {error && <Alert type="error" showIcon title={error} style={{ marginTop: 16 }} />}
        </>
      ) : (
        <>
          <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
            <Col xs={12} md={6}><Card size="small"><Statistic title="镜头数" value={result.summary.shot_count} /></Card></Col>
            <Col xs={12} md={6}><Card size="small"><Statistic title="已派发" value={result.summary.dispatched} valueStyle={{ color: 'var(--sp-color-primary)' }} /></Card></Col>
            <Col xs={12} md={6}><Card size="small"><Statistic title="复用" value={result.summary.reused} /></Card></Col>
            <Col xs={12} md={6}><Card size="small"><Statistic title="跳过" value={result.summary.skipped} /></Card></Col>
          </Row>
          <Row gutter={[12, 12]}>
            <Col xs={24} lg={8}>
              {bucket('已派发', 'processing', result.dispatched, (e) => (
                <Space size={8} wrap>
                  {e.task_record_id != null && <span className="sp-mono">任务 #{e.task_record_id}</span>}
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0 }}
                    onClick={() => { void navigate(`/console/${playId}`) }}
                  >
                    在控制台查看任务
                  </Button>
                </Space>
              ))}
            </Col>
            <Col xs={24} lg={8}>
              {bucket('已复用', 'default', result.reused, (e) => (
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {REASON_LABEL[e.reason ?? 'already_ready'] ?? e.reason}
                </Typography.Text>
              ))}
            </Col>
            <Col xs={24} lg={8}>
              {bucket('已跳过', 'warning', result.skipped, (e) => (
                <div>
                  <Typography.Text type={e.reason === 'billing_gate' ? 'danger' : 'secondary'} style={{ fontSize: 13 }}>
                    {REASON_LABEL[e.reason ?? ''] ?? e.reason}
                  </Typography.Text>
                  {e.error && <div className="sp-muted" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>{e.error}</div>}
                </div>
              ))}
            </Col>
          </Row>
        </>
      )}
    </Modal>
  )
}

export default BatchGenerateModal
