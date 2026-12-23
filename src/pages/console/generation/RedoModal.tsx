import { Alert, App, Empty, Form, Modal, Radio, Select, Spin, Tag } from 'antd'
import { useMemo, useRef, useState } from 'react'
import { assetApi, playsApi } from '@/api/plays'
import { BillingErrorContent } from '@/components/billing/BillingErrorContent'
import { useRequest } from '@/hooks/useRequest'
import type { Asset, Play, RedoGranularity } from '@/types/models'
import { formatTarget, REDO_GRANULARITY_OPTIONS } from '@/utils/labels'

export interface RedoModalProps {
  open: boolean
  play: Play
  onClose: () => void
  onDone: () => void
  /** 重做是 edit 层（owner/editor）；viewer 只读，确认按钮禁用（防御：入口已 gating） */
  canWrite?: boolean
  /** 切剧后旧请求返回的守卫（父级 playIdRef）：晚到结果不得写到新剧 */
  isCurrentPlay?: (id: number) => boolean
}

const ASSET_COLOR: Record<string, string> = { IMAGE: 'teal', AUDIO: 'cyan', VIDEO: 'orange', EPISODE_SCRIPT: 'blue', STORYBOARD: 'geekblue' }

/**
 * 级联失效预览（前端按 pipeline/redo.py 的规则推算，后端无预览接口）：
 * - 镜头 / 场景：失效镜头下 READY 的 IMAGE、AUDIO，下游成片随之失效
 * - 集：失效该集除 VIDEO 外的全部 READY 资产，剧本重新生成
 */
function previewInvalidation(assets: Asset[], play: Play, granularity: RedoGranularity, targetId: number) {
  const ready = assets.filter((a) => a.status === 'READY')
  if (granularity === 'EPISODE') return ready.filter((a) => a.episode === targetId && a.asset_type !== 'VIDEO')
  const shotIds = new Set(
    play.episodes.flatMap((e) =>
      e.scenes.flatMap((s) => s.shots.filter((sh) => (granularity === 'SHOT' ? sh.id === targetId : s.id === targetId)).map((sh) => sh.id)),
    ),
  )
  return ready.filter((a) => a.shot !== null && shotIds.has(a.shot) && (a.asset_type === 'IMAGE' || a.asset_type === 'AUDIO'))
}

/** 重做：选择粒度 → 选择目标 → 预览级联失效 → 确认 */
export function RedoModal({ open, play, onClose, onDone, canWrite = true, isCurrentPlay = () => true }: RedoModalProps) {
  const { message } = App.useApp()
  const [granularity, setGranularity] = useState<RedoGranularity>(play.redo_granularity)
  const [pickedTarget, setTarget] = useState<number>()
  const [submitting, setSubmitting] = useState(false)
  const submitSeqRef = useRef(0)
  // 弹窗常驻挂载：每次打开 / 切换短剧时按当前短剧的默认粒度重置
  const openKey = open ? play.id : null
  const [openedFor, setOpenedFor] = useState(openKey)
  if (openedFor !== openKey) {
    setOpenedFor(openKey)
    setGranularity(play.redo_granularity)
    setTarget(undefined)
  }
  const { data: rawAssets = [], loading } = useRequest(() => (open ? assetApi.listForPlay(play.id) : Promise.resolve([])), [open, play.id])
  // useRequest 切换短剧时会保留上一部的资产，按 play 过滤掉
  const assets = rawAssets.filter((a) => a.play === play.id)

  const options = useMemo(() => {
    if (granularity === 'EPISODE') return play.episodes.map((e) => ({ value: e.id, label: `EP${e.episode_number} · ${e.title}` }))
    if (granularity === 'SCENE') {
      return play.episodes.flatMap((e) => e.scenes.map((s) => ({ value: s.id, label: `EP${e.episode_number} · SC${s.scene_number} ${s.location}` })))
    }
    return play.episodes.flatMap((e) =>
      e.scenes.flatMap((s) => s.shots.map((sh) => ({ value: sh.id, label: `EP${e.episode_number} · SC${s.scene_number} · SH${sh.shot_number}` }))),
    )
  }, [granularity, play.episodes])
  // 目标须存在于当前选项中（轮询刷新后目标可能被删除），否则视为未选
  const target = options.some((o) => o.value === pickedTarget) ? pickedTarget : undefined

  const invalidated = useMemo(
    () => (target === undefined ? [] : previewInvalidation(assets, play, granularity, target)),
    [assets, play, granularity, target],
  )

  const locate = (a: Asset) => {
    const ep = play.episodes.find((e) => e.id === a.episode)
    const sc = ep?.scenes.find((s) => s.id === a.scene)
    const sh = sc?.shots.find((x) => x.id === a.shot)
    return formatTarget(ep?.episode_number, sc?.scene_number, sh?.shot_number)
  }

  const close = () => {
    setTarget(undefined)
    onClose()
  }

  const confirm = async () => {
    if (!canWrite) return message.warning('只读成员不能重做')
    if (target === undefined) return
    const seq = ++submitSeqRef.current
    setSubmitting(true)
    try {
      await playsApi.redo(play.id, { granularity, target_id: target })
      if (!isCurrentPlay(play.id)) return
      message.success(`已触发重做，${invalidated.length} 个素材将重新生成`)
      setTarget(undefined)
      onDone()
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(<BillingErrorContent err={e} fallback="重做失败" />)
    } finally {
      if (seq === submitSeqRef.current) setSubmitting(false)
    }
  }

  const count = invalidated.length
  const noTree = options.length === 0

  return (
    <Modal
      open={open}
      title={`重做 · ${play.title}`}
      okText={count ? `确认重做（${count} 个素材）` : '确认重做'}
      cancelText="取消"
      okButtonProps={{ danger: true, disabled: target === undefined || !canWrite, loading: submitting }}
      onOk={() => { void confirm() }}
      onCancel={close}
      width={640}
      destroyOnHidden
    >
      <Form layout="vertical">
        <Form.Item label="重做粒度">
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            value={granularity}
            onChange={(e) => (setGranularity(e.target.value), setTarget(undefined))}
            options={REDO_GRANULARITY_OPTIONS}
          />
        </Form.Item>
        <Form.Item label="重做目标" required extra={noTree ? '当前粒度下还没有可选目标（分镜生成后才有场景与镜头）' : undefined}>
          <Select showSearch={{ optionFilterProp: 'label' }} placeholder="选择要重做的目标" value={target} onChange={setTarget} options={options} disabled={noTree} />
        </Form.Item>
      </Form>
      {target !== undefined && (
        <Spin spinning={loading}>
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title={`将失效 ${count} 个素材${granularity === 'EPISODE' ? '，并重新生成该集剧本' : ''}，下游成片会随之重新合成`}
            description="失效素材标记为「已失效」并保留历史版本，重新生成后版本号自动递增。"
          />
          {count === 0 && !loading ? (
            <Empty description="该目标下暂无已生成的素材，重做将直接重新派发生成任务" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            <ul className="sp-redo-list" aria-label="将失效的素材">
              {invalidated.map((a) => (
                <li key={a.id}>
                  <span className="sp-mono">
                    {locate(a)} · v{a.version}
                  </span>
                  <Tag color={ASSET_COLOR[a.asset_type] ?? 'default'} style={{ marginInlineEnd: 0 }}>
                    {a.asset_type}
                  </Tag>
                </li>
              ))}
            </ul>
          )}
        </Spin>
      )}
    </Modal>
  )
}
