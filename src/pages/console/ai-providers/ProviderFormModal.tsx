import { App, Col, Form, Input, InputNumber, Modal, Row, Select, Switch } from 'antd'
import { useEffect, useState } from 'react'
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

/** 表单值：rate_limit JSON 平铺为两个数字字段；api_key 单独输入，留空不修改 */
interface FormValues extends Omit<AIProviderPayload, 'rate_limit' | 'api_key_encrypted'> {
  max_rpm?: number
  max_concurrent?: number
  api_key?: string
}

/** 只显示末 4 位，不在界面上回显完整密钥 */
export function maskKey(hasKey: boolean | undefined) {
  return hasKey ? '已配置（密钥不回显）' : '未配置'
}

/** 普通用户不能读管理员 adapters 端点：用内置清单兜底（custom 适配器 + 常见平台适配器） */
const FALLBACK_ADAPTERS = [
  { adapter_type: 'custom_openai', label: 'OpenAI 兼容' },
  { adapter_type: 'custom_openai_image', label: 'OpenAI 兼容（图像）' },
  { adapter_type: 'custom_openai_tts', label: 'OpenAI 兼容（语音）' },
  { adapter_type: 'openai', label: 'OpenAI' },
  { adapter_type: 'deepseek', label: 'DeepSeek 深度求索' },
  { adapter_type: 'qwen', label: '通义千问' },
  { adapter_type: 'cosyvoice', label: 'CosyVoice' },
  { adapter_type: 'flux', label: 'Flux' },
  { adapter_type: 'kling', label: '可灵 Kling' },
]

/** 特殊供应商的填写约定：命中才覆盖默认提示，未命中返回 undefined（用默认提示）。 */
const ADAPTER_FIELD_EXTRA: Record<string, Partial<Record<'base_url' | 'api_key', string>>> = {
  kling: { api_key: '填 access_key:secret_key（冒号分隔），用于签 JWT' },
  hailuo: { base_url: '需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123' },
  minimax_tts: { base_url: '需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123' },
  custom_openai: { base_url: '任意 OpenAI 兼容端点，填 base_url + api_key 即可' },
  custom_openai_image: { base_url: '任意 OpenAI 兼容端点，填 base_url + api_key 即可' },
  custom_openai_tts: { base_url: '任意 OpenAI 兼容端点，填 base_url + api_key 即可' },
}

/** 按当前适配器返回某字段的填写提示；未命中特殊适配器时返回 undefined，走 Form.Item 默认 extra。 */
export function fieldExtra(adapterType: string | undefined, field: 'base_url' | 'api_key'): string | undefined {
  if (!adapterType) return undefined
  return ADAPTER_FIELD_EXTRA[adapterType]?.[field]
}

export function ProviderFormModal({ target, defaultType, onClose, onSaved }: ProviderFormModalProps) {
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [form] = Form.useForm<FormValues>()
  const [saving, setSaving] = useState(false)
  const { data: adapters = [] } = useRequest(
    () => (isAdmin ? gatewayApi.adapters().catch(() => []) : Promise.resolve([])),
    [isAdmin],
  )
  const isNew = target === 'new'
  const editing = target && target !== 'new' ? target : null
  // 跟随当前适配器显示特殊填写提示（可灵 ak:sk、海螺 GroupId 等）
  const adapterType = Form.useWatch('adapter_type', form) as string | undefined
  const visibility = (Form.useWatch('visibility', form) as 'platform' | 'custom' | undefined) ?? (isAdmin ? 'platform' : 'custom')
  const isCustom = visibility === 'custom'
  const adapterOptions = adapters.length ? adapters : FALLBACK_ADAPTERS

  useEffect(() => {
    if (!target) return
    form.resetFields()
    if (editing) {
      const { rate_limit, api_key_encrypted: _secret, models: _models, ...rest } = editing
      form.setFieldsValue({
        ...rest,
        visibility: editing.visibility,
        max_rpm: rate_limit?.max_rpm,
        max_concurrent: rate_limit?.max_concurrent,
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
    const { max_rpm, max_concurrent, api_key, ...rest } = values
    const payload: AIProviderPayload = {
      ...rest,
      adapter_type: rest.adapter_type ?? '',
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
      onOk={save}
      onCancel={() => {
        form.resetFields()
        onClose()
      }}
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
        <Form.Item label="适配器" name="adapter_type" extra="决定网关以哪种协议调用该供应商">
          <Select allowClear showSearch={{ optionFilterProp: 'label' }} placeholder="选择适配器" options={adapterOptions.map((a) => ({ value: a.adapter_type, label: `${a.label}（${a.adapter_type}）` }))} />
        </Form.Item>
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
