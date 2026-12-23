import { App, Button, Col, Form, Input, InputNumber, Modal, Row, Select, Switch, Tooltip } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { aiProviderApi, gatewayApi, type AIProviderPayload } from '@/api/resources'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { AIProvider, ProviderType } from '@/types/models'
import { PROVIDER_TYPE_LABEL, PROVIDER_TYPES } from '@/utils/labels'

export interface ProviderFormModalProps {
  /** null 关闭；'new' 新增；对象为编辑 */
  target: AIProvider | 'new' | null
  defaultType: ProviderType
  onClose: () => void
  onSaved: () => void
}

/** 表单值：rate_limit JSON 平铺为两个数字字段；api_key 单独输入，留空不修改；protocol_config 在表单里是 JSON 字符串 */
interface FormValues extends Omit<AIProviderPayload, 'rate_limit' | 'api_key_encrypted' | 'protocol_config'> {
  max_rpm?: number
  max_concurrent?: number
  api_key?: string
  protocol_config?: string
}

/** 只显示末 4 位，不在界面上回显完整密钥 */
export function maskKey(hasKey: boolean | undefined) {
  return hasKey ? '已配置（密钥不回显）' : '未配置'
}

/** 五类协议家族（与后端 protocols.py PROTOCOLS / PROTOCOL_FAMILIES 对齐，2026-12-07 核实）。
 *  普通用户不能读管理员 adapters 端点，用这份内置清单兜底。 */
const FALLBACK_PROTOCOLS: { family: string; value: string; label: string; types: ProviderType[] }[] = [
  { family: 'OpenAI 兼容', value: 'openai_compat', label: 'openai_compat · OpenAI 兼容（Chat/Images/Audio/Videos）', types: ['LLM', 'IMAGE', 'TTS', 'VIDEO'] },
  { family: 'OpenAI Responses', value: 'openai_responses', label: 'openai_responses · OpenAI Responses', types: ['LLM'] },
  { family: 'Anthropic 兼容', value: 'anthropic_messages', label: 'anthropic_messages · Anthropic 兼容（Messages）', types: ['LLM'] },
  { family: 'Gemini 兼容', value: 'gemini_generate', label: 'gemini_generate · Gemini 兼容（generateContent）', types: ['LLM'] },
  { family: '自定义协议', value: 'comfyui_workflow', label: 'comfyui_workflow · ComfyUI Workflow', types: ['IMAGE'] },
  { family: '自定义协议', value: 'bfl_async', label: 'bfl_async · BFL Async', types: ['IMAGE'] },
  { family: '自定义协议', value: 'azure_speech', label: 'azure_speech · Azure Speech', types: ['TTS'] },
  { family: '自定义协议', value: 'cosyvoice_http', label: 'cosyvoice_http · CosyVoice HTTP', types: ['TTS'] },
  { family: '自定义协议', value: 'edge_speech', label: 'edge_speech · Edge Speech', types: ['TTS'] },
  { family: '自定义协议', value: 'minimax_t2a', label: 'minimax_t2a · MiniMax T2A', types: ['TTS'] },
  { family: '自定义协议', value: 'kling_async', label: 'kling_async · Kling Async', types: ['VIDEO'] },
  { family: '自定义协议', value: 'hailuo_async', label: 'hailuo_async · Hailuo Async', types: ['VIDEO'] },
]

/** 旧 adapter_type / 旧按能力拆分协议名 → 五类协议（后端 protocols.py PROTOCOL_ALIASES）：
 *  原 openai_chat/openai_images/custom_openai 等统一归一为 openai_compat。 */
const PROTOCOL_ALIASES: Record<string, string> = {
  openai_chat: 'openai_compat', openai_completions: 'openai_compat', openai_images: 'openai_compat',
  openai_audio_speech: 'openai_compat', openai_videos: 'openai_compat', custom_openai: 'openai_compat',
  custom: 'openai_compat', openai: 'openai_compat', deepseek: 'openai_compat', qwen: 'openai_compat',
  sensenova: 'openai_compat', zhipu: 'openai_compat', kimi: 'openai_compat', moonshot: 'openai_compat',
  wenxin: 'openai_compat', doubao: 'openai_compat', hunyuan: 'openai_compat', minimax: 'openai_compat',
  gemini: 'openai_compat', ollama: 'openai_compat', siliconflow: 'openai_compat',
  openrouter: 'openai_compat', groq: 'openai_compat', dall_e: 'openai_compat', seedream: 'openai_compat',
  jimeng: 'openai_compat', custom_openai_image: 'openai_compat', openai_tts: 'openai_compat',
  volcengine_doubao: 'openai_compat', custom_openai_tts: 'openai_compat',
  claude: 'anthropic_messages',
  sd_comfyui: 'comfyui_workflow', comfyui: 'comfyui_workflow', flux: 'bfl_async',
  azure_tts: 'azure_speech', cosyvoice: 'cosyvoice_http', edge_tts: 'edge_speech', edge: 'edge_speech',
  minimax_tts: 'minimax_t2a', kling: 'kling_async', hailuo: 'hailuo_async',
}

const KNOWN_PROTOCOLS = new Set(FALLBACK_PROTOCOLS.map((p) => p.value))

/** 归一 adapter_type / 旧协议名到五类协议；已知协议原样，未知返回 undefined。
 *  不再把未知原值透传（避免把后端不认识的协议提交上去）。 */
export function normalizeProtocol(adapterType: string | null | undefined): string | undefined {
  if (!adapterType) return undefined
  const value = adapterType.trim().toLowerCase()
  if (KNOWN_PROTOCOLS.has(value)) return value
  return PROTOCOL_ALIASES[value]
}

/** 协议是否支持某模型能力。导入回退时用它校验 provider 默认协议，
 *  避免历史脏数据（如 LLM provider 存了仅 IMAGE 的 bfl_async）被原样提交。 */
export function protocolSupportsType(protocol: string | undefined, type: ProviderType): boolean {
  if (!protocol) return false
  return FALLBACK_PROTOCOLS.some((p) => p.value === protocol && p.types.includes(type))
}

/** 特殊供应商的填写约定：键为归一后的协议值（legacy alias 经 normalizeProtocol 后再查）。 */
const ADAPTER_FIELD_EXTRA: Record<string, Partial<Record<'base_url' | 'api_key', string>>> = {
  kling_async: { api_key: '填 access_key:secret_key（冒号分隔），用于签 JWT' },
  hailuo_async: { base_url: '需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123' },
  minimax_t2a: { base_url: '需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123' },
  openai_compat: { base_url: '任意 OpenAI 兼容端点，填 base_url + api_key 即可' },
  gemini_generate: { base_url: '模型名会插入 URL 路径：model_name 仅限字母/数字/._-，长度 ≤128' },
}

/** 按当前协议（兼容 legacy adapter_type 展示值）返回某字段的填写提示；未命中特殊适配器时返回 undefined，走 Form.Item 默认 extra。 */
export function fieldExtra(adapterType: string | undefined, field: 'base_url' | 'api_key'): string | undefined {
  if (!adapterType) return undefined
  return ADAPTER_FIELD_EXTRA[normalizeProtocol(adapterType) ?? adapterType]?.[field]
}

export function ProviderFormModal({ target, defaultType, onClose, onSaved }: ProviderFormModalProps) {
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)
  // adapters 端点返回 {count, families:[{family,label,types,protocols}], protocols:{...}}（design D2.5）
  const { data: adaptersResult } = useRequest(
    () => (isAdmin ? gatewayApi.adapters().catch(() => undefined) : Promise.resolve(undefined)),
    [isAdmin],
  )
  const isNew = target === 'new'
  const editing = target && target !== 'new' ? target : null
  // 跟随当前协议显示特殊填写提示（可灵 ak:sk、海螺 GroupId 等；legacy adapter_type 先归一）
  const adapterType = Form.useWatch('adapter_type', form) as string | undefined
  const visibility = (Form.useWatch('visibility', form) as 'platform' | 'custom' | undefined) ?? (isAdmin ? 'platform' : 'custom')
  const isCustom = visibility === 'custom'
  // 协议分组下拉选项：admin 用 adapters 端点的 families（五类家族）；普通用户走 FALLBACK。
  const protocolOptions = useMemo(() => {
    const families = adaptersResult?.families
    if (families?.length) {
      return families.flatMap((f) => (f.protocols ?? []).map((o) => ({
        family: f.label || f.family,
        value: o.protocol,
        label: `${o.protocol} · ${o.label}${o.types?.length ? `（${o.types.join('/')}）` : ''}`,
      })))
    }
    // 兼容旧后端（按能力分组的 protocols 视图）
    if (adaptersResult?.protocols) {
      return Object.entries(adaptersResult.protocols).flatMap(([family, opts]) =>
        (opts ?? []).map((o) => ({ family, value: o.protocol, label: `${o.protocol} · ${o.label}` })),
      )
    }
    return FALLBACK_PROTOCOLS.map((p) => ({ family: p.family, value: p.value, label: p.label }))
  }, [adaptersResult])
  // 归一 adapter_type 到协议做展示；非 alias 值原样（可能已是协议）
  const normalizedProtocol = useMemo(() => normalizeProtocol(adapterType), [adapterType])
  const isAlias = adapterType ? PROTOCOL_ALIASES[adapterType.trim().toLowerCase()] !== undefined : false
  // protocol_config 仅 openai_compat（OpenAI 兼容家族）支持路径覆盖
  const isOpenAiCompat = normalizedProtocol === 'openai_compat'
  // 协议 → 支持的能力集合：优先 adapters.families[].protocols[].types；旧后端用分组视图推导；
  // 无 adapters 权限时用 FALLBACK_PROTOCOLS，保证前端预校验与服务端同口径。
  const protocolTypes = useMemo(() => {
    const map: Record<string, ProviderType[]> = {}
    const families = adaptersResult?.families
    if (families?.length) {
      for (const f of families) {
        for (const p of f.protocols ?? []) map[p.protocol] = p.types ?? f.types ?? []
      }
    } else if (adaptersResult?.protocols) {
      for (const [group, opts] of Object.entries(adaptersResult.protocols)) {
        if (group === 'CUSTOM') continue // 兼容视图不提供 CUSTOM 内各协议的能力
        for (const o of opts ?? []) {
          map[o.protocol] = Array.from(new Set([...(map[o.protocol] ?? []), group as ProviderType]))
        }
      }
    } else {
      for (const p of FALLBACK_PROTOCOLS) map[p.value] = p.types
    }
    return map
  }, [adaptersResult])

  useEffect(() => {
    if (!target) return
    form.resetFields()
    if (editing) {
      const { rate_limit, api_key_encrypted: _secret, models: _models, protocol_config, ...rest } = editing
      form.setFieldsValue({
        ...rest,
        // 显式协议优先于 legacy adapter_type；后端只归一已存储 api_protocol，legacy 值由本地 alias 兜底（design D2.5）
        adapter_type: editing.api_protocol || editing.adapter_type,
        visibility: editing.visibility,
        max_rpm: rate_limit?.max_rpm,
        max_concurrent: rate_limit?.max_concurrent,
        protocol_config: protocol_config ? JSON.stringify(protocol_config, null, 2) : undefined,
      })
    } else {
      form.setFieldsValue({
        provider_type: defaultType,
        visibility: isAdmin ? 'platform' : 'custom',
        max_rpm: 60,
        max_concurrent: 5,
        timeout_seconds: 60,
        retry_count: 3,
        priority: 1,
        is_active: true,
      })
    }
  }, [target, editing, defaultType, form, isAdmin])

  const save = async () => {
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return // 字段错误已由 Form 就地展示；吞掉 rejection，避免 Modal onOk 产生未处理 Promise
    }
    const { max_rpm, max_concurrent, api_key, protocol_config, adapter_type: adapterField, ...rest } = values
    // 归一 adapter_type 得到 api_protocol；协议可留空（后端 blank/null 合法，空表示按旧 adapter_type 别名解析）。
    // 保存只提交 api_protocol，不再提交 legacy adapter_type（design D2.5；serializers.py:221-254）。
    const api_protocol = normalizeProtocol(adapterField)
    // 协议能力预校验：协议声明的 types 必须包含 provider_type（五类协议模型，openai_compat 覆盖四类能力）。
    // 普通用户无 adapters 权限时用 FALLBACK_PROTOCOLS 的能力表；未知协议交由后端 protocol_capability_mismatch 兜底。
    const supportedTypes = api_protocol ? protocolTypes[api_protocol] : undefined
    if (api_protocol && supportedTypes?.length && rest.provider_type && !supportedTypes.includes(rest.provider_type)) {
      message.error(`协议 ${api_protocol} 仅支持 ${supportedTypes.join('/')} 能力，不能用于 ${rest.provider_type} 供应商`)
      return
    }
    // protocol_config 仅 openai_compat 合法；其他协议提交空对象以清空旧配置（serializers.py:256-277）
    const keepProtocolConfig = api_protocol === 'openai_compat'
    const parsedConfig = keepProtocolConfig && protocol_config
      ? (JSON.parse(protocol_config) as Record<string, unknown>)
      : {}
    const payload: AIProviderPayload = {
      ...rest,
      api_protocol: api_protocol ?? null,
      protocol_config: keepProtocolConfig ? parsedConfig : {},
      rate_limit: { ...editing?.rate_limit, max_rpm, max_concurrent },
    }
    // custom 行的 Key 走「我的凭证」，供应商表单不提交 Key
    if (api_key && payload.visibility === 'platform') payload.api_key_encrypted = api_key
    setSaving(true)
    try {
      if (isNew) await aiProviderApi.create(payload)
      else if (editing) await aiProviderApi.update(editing.id, payload)
      message.success('供应商配置已保存')
      form.resetFields() // 不把平台 Key 留在隐藏表单状态
      onSaved()
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={!!target}
      title={isNew ? (isAdmin ? '新增供应商' : '接入自定义供应商') : `配置 ${editing?.name ?? ''}`}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      onOk={() => { void save() }}
      onCancel={() => {
        form.resetFields()
        onClose()
      }}
      footer={(_, { OkBtn, CancelBtn }) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Tooltip title="第二期开放（probe）">
            <span className="sp-prov__gate"><Button disabled>检测协议（第二期）</Button></span>
          </Tooltip>
          <div style={{ flex: 1 }} />
          <CancelBtn />
          <OkBtn />
        </div>
      )}
      width={600}
      forceRender
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <Row gutter={16}>
          <Col span={14}>
            <Form.Item label="名称" name="name" rules={[{ required: true, message: '请填写名称' }]}>
              <Input maxLength={100} />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item label="类型" name="provider_type" rules={[{ required: true }]}>
              <Select disabled={!isNew} options={PROVIDER_TYPES.map((t) => ({ value: t, label: `${t} · ${PROVIDER_TYPE_LABEL[t]}` }))} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item
          label="可见性"
          name="visibility"
          extra={
            isCustom
              ? '自定义供应商归你个人管理，仅你本人可编辑；Key 在「我的凭证」配置'
              : '平台供应商由平台管理员维护，可配平台 Key'
          }
        >
          <Select
            disabled={!isAdmin || !isNew}
            options={[
              { value: 'platform', label: 'platform · 平台内置' },
              { value: 'custom', label: 'custom · 用户自建' },
            ]}
          />
        </Form.Item>
        <Form.Item
          label="协议"
          name="adapter_type"
          extra={
            isAlias
              ? `当前存储值为 legacy alias「${adapterType}」· 将归一为协议 ${normalizedProtocol}（保存时只提交 api_protocol）`
              : '决定网关以哪种协议调用该供应商'
          }
        >
          <Select
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            placeholder="选择协议"
            options={Object.entries(
              protocolOptions.reduce<Record<string, { value: string; label: string }[]>>((acc, o) => {
                ;(acc[o.family] ??= []).push({ value: o.value, label: o.label })
                return acc
              }, {}),
            ).map(([family, options]) => ({ label: family, options }))}
          />
        </Form.Item>
        {isOpenAiCompat && (
          <Form.Item
            label="protocol_config"
            name="protocol_config"
            extra="仅 openai_compat 合法的路径覆盖（JSON），键仅限 models_path / chat_path / images_path / audio_path / videos_path，值为以 / 开头的相对路径；其他协议必须为空"
            rules={[
              {
                validator: (_, value?: string) => {
                  if (!value) return Promise.resolve()
                  try {
                    JSON.parse(value)
                    return Promise.resolve()
                  } catch {
                    return Promise.reject(new Error('protocol_config 必须是合法 JSON'))
                  }
                },
              },
            ]}
          >
            <Input.TextArea rows={3} className="sp-mono" placeholder='{"chat_path": "/v1/chat/completions"}' />
          </Form.Item>
        )}
        <Form.Item
          label="Base URL"
          name="base_url"
          rules={[
            { required: true, message: '请填写接口地址' },
            { type: 'url', message: '请输入有效的 URL' },
            {
              validator: (_, value?: string) =>
                isCustom && value && !/^https:\/\//i.test(value)
                  ? Promise.reject(new Error('自定义供应商仅支持公网 HTTPS 地址'))
                  : Promise.resolve(),
            },
          ]}
          extra={fieldExtra(adapterType, 'base_url') ?? (isCustom ? '仅支持公网 HTTPS（http 与内网地址会被后端拒绝）' : '网关以该地址调用供应商接口')}
        >
          <Input placeholder={isCustom ? 'https://api.example.com/v1' : 'https://api.example.com/v1'} inputMode="url" className="sp-mono" />
        </Form.Item>
        {!isCustom && (
          <Form.Item
            label="API Key"
            name="api_key"
            rules={isNew ? [{ required: true, message: '请填写 API Key' }] : []}
            extra={fieldExtra(adapterType, 'api_key') ?? (editing ? `当前：${maskKey(editing.has_key)}，留空则不修改` : '仅提交到后端存储，界面不回显完整密钥')}
          >
            <Input.Password autoComplete="new-password" placeholder={editing ? '留空保持不变' : 'sk-...'} className="sp-mono" />
          </Form.Item>
        )}
        {isCustom && (
          <Form.Item label="API Key" extra="自定义供应商的 Key 不在供应商表单填写；保存后到「我的凭证」为该供应商添加。">
            <span className="sp-muted">由「我的凭证」管理（只写不读）</span>
          </Form.Item>
        )}
        <Row gutter={16}>
          <Col xs={12} md={8}>
            <Form.Item label="限流（RPM）" name="max_rpm">
              <InputNumber min={1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item label="最大并发" name="max_concurrent">
              <InputNumber min={1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item label="超时（秒）" name="timeout_seconds" rules={[{ required: true }]}>
              <InputNumber min={1} max={600} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item label="重试次数" name="retry_count" rules={[{ required: true }]}>
              <InputNumber min={0} max={10} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item label="优先级" name="priority" extra="数字越小越优先" rules={[{ required: true }]}>
              <InputNumber min={1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item label="启用" name="is_active" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </Modal>
  )
}
