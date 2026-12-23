import { DiffOutlined, PictureOutlined, ReloadOutlined } from '@ant-design/icons'
import { App, Button, Drawer, Form, Input, InputNumber, Select, Space, Tag } from 'antd'
import { isAxiosError } from 'axios'
import { useEffect, useState } from 'react'
import { billingFailureHint, getErrorMessage } from '@/api/client'
import { assetApi, shotApi, taskRecordApi } from '@/api/plays'
import { AssetCompareModal } from '@/components/asset/AssetCompareModal'
import { AssetQualityPanel } from '@/components/asset/AssetQualityPanel'
import { ImageViewer } from '@/components/asset/ImageViewer'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import type { AssetQuality } from '@/types/assetOptimization'
import type { Asset, Character, Shot } from '@/types/models'
import { latestReadyAsset } from '@/utils/assets'
import { safeMediaUrl } from '@/utils/media'
import { shotDisplayStatus, type TtsEnabledInput } from '@/utils/shotStatus'
import { SHOT_TYPE_OPTIONS } from '@/utils/labels'
import { formatText } from '@/utils/text'

export interface ShotEditDrawerProps {
  shot: Shot | null
  /** 用于读取该镜头的素材、预览草稿与版本链 */
  playId: number
  canWrite: boolean
  characters: Character[]
  /** 剧级配音开关原值（gen_params.tts_enabled，按 isTtsEnabled 归一化） */
  ttsEnabled: TtsEnabledInput
  onClose: () => void
  onSaved: (shot: Shot) => void
  /** 「满意后去重做」：引导到既有 redo 预检链路，不自动派发 */
  onRedo?: () => void
}

type ShotForm = Pick<Shot, 'shot_type' | 'visual_prompt' | 'dialogue' | 'dialogue_character' | 'action_note' | 'emotion_tag' | 'duration_estimate'>

const PREVIEW_UNSUPPORTED_KEY = 'sp-asset-preview-unsupported'

/** Shot 编辑抽屉：保存调用 PATCH /api/shots/{id}/；同时承载预览草稿、质检与版本对比入口 */
export function ShotEditDrawer({ shot, playId, canWrite, characters, ttsEnabled, onClose, onSaved, onRedo }: ShotEditDrawerProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<ShotForm>()
  const [saving, setSaving] = useState(false)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [previewTaskId, setPreviewTaskId] = useState<number>()
  // ENABLE_ASSET_PREVIEW 关闭时后端首次 404；本会话内收起按钮，不再猜测开关状态
  const [previewUnsupported, setPreviewUnsupported] = useState(() => sessionStorage.getItem(PREVIEW_UNSUPPORTED_KEY) === '1')
  const [compareId, setCompareId] = useState<number>()
  const dialogue = Form.useWatch('dialogue', form)
  const assetsReq = useRequest(
    () => (shot ? assetApi.listForPlay(playId) : Promise.resolve<Asset[]>([])),
    [shot?.id, playId],
  )

  useEffect(() => {
    if (shot) form.setFieldsValue(shot)
  }, [shot, form])

  const refreshAssets = assetsReq.refresh
  // 预览任务提交后轮询几次资产：预览行不挂 shot FK，只能等任务完成后再按 metadata 关联发现
  useEffect(() => {
    if (previewTaskId == null) return
    let ticks = 0
    const timer = window.setInterval(() => {
      ticks += 1
      void refreshAssets(true)
      if (ticks >= 6) window.clearInterval(timer)
    }, 1200)
    return () => window.clearInterval(timer)
  }, [previewTaskId, refreshAssets])

  const assets = assetsReq.data ?? []
  // 预览行不挂 shot FK：按 metadata.preview_of_shot 关联（后端四路隔离设计）
  const shotAssets = shot ? assets.filter((a) => a.shot === shot.id) : []
  const previews = shot
    ? assets
        .filter((a) => a.metadata.preview_of_shot === shot.id)
        .sort((a, b) => b.version - a.version)
    : []
  const image = latestReadyAsset(shotAssets.filter((a) => a.asset_type === 'IMAGE'))
  const audio = latestReadyAsset(shotAssets.filter((a) => a.asset_type === 'AUDIO'))
  const quality =
    image && typeof image.metadata.quality === 'object' && image.metadata.quality != null
      ? (image.metadata.quality as AssetQuality)
      : undefined
  // 页面数据是打开时的快照；抽屉自己实时拉资产，徽章优先用实时资产派生，
  // 避免「生成完成后同一抽屉里版本/质检已就绪、标题却仍等待中」。
  // 资产请求返回后只用实时结果：快照 FK 可能指向已删除 / 已 SUPERSEDED 的资产。
  const displayShot =
    shot && assetsReq.data !== undefined
      ? {
          ...shot,
          current_image_asset: image?.id ?? null,
          current_audio_asset: audio?.id ?? null,
        }
      : shot

  const save = async () => {
    if (!shot) return
    const values = await form.validateFields()
    setSaving(true)
    try {
      const payload = { ...values, dialogue_character: values.dialogue ? values.dialogue_character : null }
      const updated = await shotApi.update(shot.id, payload)
      message.success(`Shot ${shot.shot_number} 已保存`)
      onSaved({ ...shot, ...payload, ...updated })
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const generatePreview = async () => {
    if (!shot || previewBusy) return
    setPreviewBusy(true)
    try {
      const result = await assetApi.previewGenerate(shot.id)
      // 真实后端计费闸是异步契约：201 后 TaskRecord 可能已置 FAILED；
      // 提交后核对任务状态，避免对计费拒绝弹「已提交」假成功提示
      let record: { status: string; error_message?: string } | undefined
      let probeFailed = false
      try {
        record = await taskRecordApi.get(result.task_record_id)
      } catch {
        // 状态核对失败不阻断提交结果（轮询仍会刷新素材），但不能再断言「已提交成功」
        probeFailed = true
      }
      if (record?.status === 'FAILED') {
        const hint = billingFailureHint(record.error_message)
        message.error(
          hint
            ? `${hint.label}：${record.error_message || '预览任务失败'}`
            : record.error_message || '预览任务失败',
        )
        return
      }
      if (probeFailed) {
        message.warning(`预览任务 #${result.task_record_id} 已提交，但状态核对失败，请在下方素材区确认结果`)
      } else {
        message.success(`预览任务 #${result.task_record_id} 已提交，产出后自动刷新`)
      }
      setPreviewTaskId(result.task_record_id)
    } catch (e) {
      const axiosErr = isAxiosError(e) ? e : undefined
      const status = axiosErr?.response?.status
      if (status === 404) {
        // 后端 404 有两种：预览开关关闭（detail=资产预览生成未启用）与镜头不存在。
        // 只有开关关闭才收起入口；镜头不存在按普通错误提示，不污染本会话的能力判断。
        const detail = formatText((axiosErr?.response?.data as { detail?: unknown } | undefined)?.detail, '')
        if (!detail || /未启用|not enabled/i.test(detail)) {
          sessionStorage.setItem(PREVIEW_UNSUPPORTED_KEY, '1')
          setPreviewUnsupported(true)
        } else {
          message.error(getErrorMessage(e, '预览任务提交失败'))
        }
      } else if (status === 409) {
        message.warning('该镜头已有进行中的预览任务，请等它完成')
      } else if (
        status === 401 || status === 403 || (status !== undefined && status >= 500) ||
        (!status && axiosErr && axiosErr.code !== 'ERR_CANCELED')
      ) {
        // 全局响应拦截器已统一提示（登录失效/无权限/服务器错误/网络异常），这里不重复 toast
      } else if (!axiosErr || axiosErr.code !== 'ERR_CANCELED') {
        // 其余业务 4xx（如 402/429 网关或限流）拦截器不提示，必须就地反馈
        message.error(getErrorMessage(e, '预览任务提交失败'))
      }
    } finally {
      setPreviewBusy(false)
    }
  }

  return (
    <>
      <Drawer
        open={!!shot}
        onClose={onClose}
        size={520}
        destroyOnHidden
        title={
          shot && (
            <Space>
              编辑 Shot {shot.shot_number}
              <StatusBadge status={shotDisplayStatus(displayShot ?? shot, { ttsEnabled, characters })} size="small" />
            </Space>
          )
        }
        extra={
          <Space>
            <Button onClick={onClose}>取消</Button>
            {canWrite && (
              <Button type="primary" loading={saving} onClick={() => { void save() }}>
                保存
              </Button>
            )}
          </Space>
        }
      >
        <Form form={form} layout="vertical" requiredMark="optional" disabled={!canWrite}>
          <Space.Compact block>
            <Form.Item label="镜头类型" name="shot_type" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select options={SHOT_TYPE_OPTIONS} />
            </Form.Item>
            <Form.Item
              label="预估时长（秒）"
              name="duration_estimate"
              rules={[{ required: true, message: '请填写时长' }]}
              style={{ width: 160, marginLeft: 12 }}
            >
              <InputNumber min={1} max={60} step={1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Form.Item
            label="画面 Prompt"
            name="visual_prompt"
            rules={[{ required: true, message: '请填写画面描述' }]}
            extra="描述构图、场景、光影与人物动作，用于图像/视频生成"
          >
            <Input.TextArea autoSize={{ minRows: 4, maxRows: 10 }} showCount maxLength={1000} />
          </Form.Item>
          <Form.Item label="对白" name="dialogue" extra="留空表示无对白镜头">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} showCount maxLength={200} />
          </Form.Item>
          <Form.Item
            label="对白角色"
            name="dialogue_character"
            rules={[{ required: !!dialogue, message: '有对白时需选择角色' }]}
          >
            <Select
              allowClear
              disabled={!canWrite || !dialogue}
              placeholder={dialogue ? '选择说话角色' : '无对白时无需选择'}
              options={characters.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item label="动作指示" name="action_note">
            <Input placeholder="如：镜头缓慢推近、人物转身" maxLength={200} />
          </Form.Item>
          <Form.Item label="情绪标注" name="emotion_tag" extra="影响配音语气与画面氛围">
            <Input placeholder="如：愤怒、委屈、冷笑" maxLength={100} />
          </Form.Item>
        </Form>

        {shot && (
          <section aria-label="镜头素材" style={{ borderTop: '1px solid var(--sp-color-border)', marginTop: 8, paddingTop: 16 }}>
            <div className="sp-toolbar" style={{ marginBottom: 12 }}>
              <strong style={{ fontSize: 14 }}>镜头素材</strong>
              <span className="sp-muted" style={{ fontSize: 12 }}>质检结论由视觉模型写入，不自动触发重做</span>
            </div>
            <Space wrap style={{ marginBottom: 8 }}>
              {canWrite && !previewUnsupported && (
                <Button icon={<PictureOutlined />} loading={previewBusy} onClick={() => void generatePreview()}>
                  预览画面
                </Button>
              )}
              {image && (
                <Button icon={<DiffOutlined />} onClick={() => setCompareId(image.id)}>
                  版本对比
                </Button>
              )}
              <Button icon={<ReloadOutlined />} loading={assetsReq.loading} onClick={() => void assetsReq.refresh(true)}>
                刷新素材
              </Button>
            </Space>
            {canWrite && previewUnsupported && (
              <p className="sp-muted" style={{ fontSize: 12 }}>
                资产预览功能未启用（后端 ENABLE_ASSET_PREVIEW 关闭），本会话不再展示该按钮。
              </p>
            )}
            {assetsReq.error !== undefined && !assetsReq.data && (
              <p className="sp-muted" style={{ fontSize: 12 }}>素材加载失败，质检与预览信息暂不可用。</p>
            )}
            <AssetQualityPanel quality={quality} onRedo={canWrite ? onRedo : undefined} />
            {previews.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className="sp-toolbar" style={{ marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>预览草稿</span>
                  <Tag color="purple">不替换正式画面</Tag>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
                  {previews.map((a) => (
                    <div key={a.id}>
                      <ImageViewer src={safeMediaUrl(a.artifact_url)} alt={`预览草稿 v${a.version}`} />
                      <div className="sp-muted" style={{ fontSize: 12, marginTop: 4 }}>
                        v{a.version}
                        {typeof a.metadata.preview_size === 'string' && ` · ${a.metadata.preview_size}`}
                      </div>
                    </div>
                  ))}
                </div>
                {canWrite && onRedo && (
                  <Button type="link" size="small" style={{ paddingInline: 0 }} onClick={onRedo}>
                    满意画面方向后去重做正式图
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </Drawer>
      <AssetCompareModal open={compareId != null} assetId={compareId} onClose={() => setCompareId(undefined)} />
    </>
  )
}

