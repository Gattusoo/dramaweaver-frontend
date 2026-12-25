import { App, Alert, Button, Form, Modal, Space } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import {
  DEFAULT_RECIPE_NAME, isDefaultRecipe, isModelUsable, pickDefaultModelIds, saveDefaultRecipeModels,
  type DefaultModelIds,
} from '@/api/agentConfigDefaults'
import { agentConfigApi, aiProviderApi } from '@/api/resources'
import { playsApi } from '@/api/plays'
import { ModelSelector } from '@/components/form/ModelSelector'
import { useCredentialedProviderIdsState } from '@/hooks/useCredentialedProviderIds'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { AIModel } from '@/types/models'

export interface QuickModelConfigModalProps {
  open: boolean
  playId: number
  /** 短剧属主（后端 flow 用 play.created_by 判定模型可用性；编辑他人短剧只能用平台模型） */
  playOwnerId?: number | null
  /** 当前绑定的配方（可为空）；仅用于提示，保存目标是个人默认配方 */
  currentConfigId?: number | null
  currentConfigName?: string | null
  onClose: () => void
  onSaved: () => void
  /** 切剧后旧请求返回的守卫（父级 playIdRef）：晚到结果不得写到新剧 */
  isCurrentPlay?: (id: number) => boolean
}

/** 凭证列表未知时的严格口径：custom 供应商不视为可用（避免保存后才 400 / flow 仍阻塞） */
const NO_CREDENTIALS: Set<number> = new Set()

/**
 * 流程阻塞项的一键模型配置：选 LLM / IMAGE / TTS → 写入个人「默认配方」→ 绑定本剧。
 * 只改当前用户自己的默认配方；模板/他人配方只读，保存后会切换到默认配方而不是改原配方。
 */
export function QuickModelConfigModal({
  open, playId, playOwnerId, currentConfigId, currentConfigName, onClose, onSaved, isCurrentPlay = () => true,
}: QuickModelConfigModalProps) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  // 加载失败必须可见：配方列表失败时静默当「无默认配方」会在保存时覆盖已有模型
  const providersReq = useRequest(() => aiProviderApi.list())
  // 稳定引用：每次渲染 `?? []` 会生成新数组，导致依赖 providers 的 useMemo/useEffect 每渲染重跑
  const providers = useMemo(() => providersReq.data ?? [], [providersReq.data])
  const configsReq = useRequest(() => agentConfigApi.list())
  const configs = configsReq.data
  const providersLoading = providersReq.loading
  const configsLoading = configsReq.loading
  const credentials = useCredentialedProviderIdsState()
  const credentialedProviderIds = credentials.ids
  // 凭证失败（非 loading）与供应商/配方失败一样视为加载失败：自定义模型是否可用未知，
  // 不能静默按「无默认配方」预填/保存（会覆盖已有模型或选到不可用节点）
  const credentialsFailed = Boolean(credentials.error) && credentialedProviderIds === undefined
  // 凭证仍在加载：候选/可用性未定，不能展示「没有可用模型」或允许基于不完整候选保存
  const credentialsPending = credentialedProviderIds === undefined && credentials.loading
  const loadFailed = Boolean(providersReq.error || configsReq.error || credentialsFailed)
  const boundReq = useRequest(
    () => (currentConfigId
      ? agentConfigApi.get(currentConfigId, { optionalEndpoint: true }).catch(() => undefined)
      : Promise.resolve(undefined)),
    [currentConfigId],
  )
  const providerById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers])
  const models = useMemo(() => providers.flatMap((p) => p.models), [providers])
  // 后端 flow 用属主（play.created_by）判定自定义模型可用性（防御：非属主入口未来也可能打开弹窗）
  const usabilityUserId = playOwnerId ?? user?.id ?? null
  const strictCredentials = credentialedProviderIds ?? NO_CREDENTIALS
  // 可选模型按后端可用性口径收敛：停用的供应商/模型、无平台 Key、custom 无凭证都不算
  const usableModels = useMemo(
    () => models.filter((m) => isModelUsable(providerById.get(m.provider), m, usabilityUserId, strictCredentials)),
    [models, providerById, usabilityUserId, strictCredentials],
  )
  const defaultRecipe = useMemo(
    () => (configs ?? []).find((c) => user != null && isDefaultRecipe(c, user.id)),
    [configs, user],
  )
  const [llmId, setLlmId] = useState<number | null>(null)
  const [imageId, setImageId] = useState<number | null>(null)
  const [ttsId, setTtsId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  // 按字段记录「用户已手选 / 已预填」：预填只补未触碰字段，保存只提交已知字段。
  // 否则加载窗口内手选 LLM 会让整段预填跳过，保存时把共享默认配方的 IMAGE/TTS 以 null 清空。
  const touchedRef = useRef({ llm: false, image: false, tts: false })
  const filledRef = useRef({ llm: false, image: false, tts: false })
  const pick = (field: 'llm' | 'image' | 'tts', setter: (v: number | null) => void) => (v: number | null) => {
    touchedRef.current[field] = true
    setter(v)
  }

  // 预填就绪：供应商/配方/绑定配方/凭证状态都明确后才允许预填与保存。
  // 保存必须等它就绪，避免「默认配方是否已有 IMAGE/TTS 未知」时提交 null 覆盖共享配方。
  const prefillReady = !providersLoading && !configsLoading &&
    (!currentConfigId || !boundReq.loading) && !credentialsPending && !credentialsFailed

  // 预填优先级：默认配方 → 当前绑定配方 → 自动挑可用模型；按字段只填一次，
  // 用户已手选的字段不覆盖，未触碰字段在数据就绪后补齐
  useEffect(() => {
    if (!prefillReady) return
    const source = defaultRecipe ?? boundReq.data
    const auto = pickDefaultModelIds(providers, usabilityUserId, strictCredentials)
    // 源配方里的模型也可能已停用/失凭证：不可用时回退到自动挑选
    const usableId = (m: AIModel | null | undefined) =>
      m && isModelUsable(providerById.get(m.provider), m, usabilityUserId, strictCredentials) ? m.id : null
    const next = {
      llm: usableId(source?.llm_model) ?? auto.llm_model_id,
      image: usableId(source?.image_model) ?? auto.image_model_id,
      tts: usableId(source?.tts_model) ?? auto.tts_model_id,
    }
    if (!touchedRef.current.llm && !filledRef.current.llm) {
      filledRef.current.llm = true
      setLlmId(next.llm)
    }
    if (!touchedRef.current.image && !filledRef.current.image) {
      filledRef.current.image = true
      setImageId(next.image)
    }
    if (!touchedRef.current.tts && !filledRef.current.tts) {
      filledRef.current.tts = true
      setTtsId(next.tts)
    }
  }, [
    prefillReady, boundReq.data, defaultRecipe, providers, providerById, usabilityUserId, strictCredentials,
  ])

  const retryLoad = () => {
    filledRef.current = { llm: false, image: false, tts: false }
    void providersReq.refresh()
    void configsReq.refresh()
    credentials.refresh()
  }

  const hasActiveModel = usableModels.length > 0
  const hasLlmModel = usableModels.some((m) => m.model_type === 'LLM')
  const targetName = defaultRecipe?.name ?? DEFAULT_RECIPE_NAME
  const switchingRecipe = Boolean(currentConfigId && currentConfigId !== defaultRecipe?.id)

  const save = async () => {
    if (loadFailed) return message.warning('模型配置未加载成功，请先重试')
    if (!user) return message.warning('请先登录')
    if (!llmId) return message.warning('请选择 LLM 模型：剧本与分镜生成需要它')
    if (!prefillReady) return message.warning('模型配置正在加载，请稍候再保存')
    // 只提交「用户手选或预填过」的字段：未就绪字段保持服务端原值，不误清共享默认配方
    const modelIds: Partial<DefaultModelIds> = {}
    if (touchedRef.current.llm || filledRef.current.llm) modelIds.llm_model_id = llmId
    if (touchedRef.current.image || filledRef.current.image) modelIds.image_model_id = imageId
    if (touchedRef.current.tts || filledRef.current.tts) modelIds.tts_model_id = ttsId
    setSaving(true)
    try {
      const recipe = await saveDefaultRecipeModels(user.id, modelIds)
      await playsApi.update(playId, { agent_config_id: recipe.id })
      if (!isCurrentPlay(playId)) return
      message.success(`已更新「${recipe.name}」并绑定到本剧`)
      onSaved()
    } catch (e) {
      if (!isCurrentPlay(playId)) return
      message.error(getErrorMessage(e, '保存模型配置失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title="配置模型"
      width={560}
      destroyOnHidden
      // 保存中禁止取消/遮罩/Esc 关闭：请求会继续完成绑定，关窗后弹出成功提示会让用户误判
      mask={{ closable: !saving }}
      closable={!saving}
      keyboard={!saving}
      onCancel={() => { if (!saving) onClose() }}
      footer={(
        <Space>
          <Button disabled={saving} onClick={onClose}>取消</Button>
          <Button
            type="primary"
            loading={saving}
            disabled={loadFailed || credentialsPending || !prefillReady || !hasActiveModel || !llmId}
            onClick={() => void save()}
          >
            保存并绑定
          </Button>
        </Space>
      )}
    >
      <p style={{ marginTop: 0 }}>
        选择本剧生成要用的模型。保存后写入你的个人「{targetName}」并绑定本剧；该配方会被所有使用它的剧共用，
        后续可在配方管理中细调降级链与 Prompt。
      </p>
      {switchingRecipe && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title={`当前配方「${currentConfigName ?? '未命名'}」缺少可用模型`}
          description={`保存后本剧改用「${targetName}」；原配方不会被修改。`}
        />
      )}
      {loadFailed && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          title="模型配置加载失败"
          description="无法确认可用模型、凭证与默认配方，保存已禁用；请重试后再配置。"
          action={<Button size="small" onClick={retryLoad}>重试</Button>}
        />
      )}
      {!loadFailed && !providersLoading && !configsLoading && !credentialsPending && !hasLlmModel && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title="没有可用模型"
          description={user?.is_platform_admin
            ? '至少需要一个启用的 LLM 模型（剧本与分镜生成必需）；先在 AI 供应商中启用并配置平台 Key。'
            : '至少需要一个启用的 LLM 模型；请联系平台管理员启用，或为自己的自定义供应商添加凭证。'}
          action={(
            <Button
              size="small"
              onClick={() => { void navigate(user?.is_platform_admin ? '/admin?tab=ai-providers' : '/settings?tab=providers&sub=credentials') }}
            >
              {user?.is_platform_admin ? '去 AI 供应商' : '去凭证配置'}
            </Button>
          )}
        />
      )}
      <Form layout="vertical">
        <Form.Item label="LLM · 剧本与分镜（必选）" required>
          <ModelSelector
            id="quick-llm-model"
            models={usableModels}
            providers={providers}
            modelType="LLM"
            loading={providersLoading}
            value={llmId}
            onChange={pick('llm', setLlmId)}
            credentialedProviderIds={credentialedProviderIds}
          />
        </Form.Item>
        <Form.Item label="图像 · 角色定妆与素材">
          <ModelSelector
            id="quick-image-model"
            models={usableModels}
            providers={providers}
            modelType="IMAGE"
            loading={providersLoading}
            value={imageId}
            onChange={pick('image', setImageId)}
            credentialedProviderIds={credentialedProviderIds}
          />
        </Form.Item>
        <Form.Item label="TTS · 配音（可选，缺失仅提醒）" style={{ marginBottom: 0 }}>
          <ModelSelector
            id="quick-tts-model"
            models={usableModels}
            providers={providers}
            modelType="TTS"
            loading={providersLoading}
            value={ttsId}
            onChange={pick('tts', setTtsId)}
            credentialedProviderIds={credentialedProviderIds}
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}

export default QuickModelConfigModal
