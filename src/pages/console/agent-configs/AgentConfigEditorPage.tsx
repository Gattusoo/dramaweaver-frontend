import { CopyOutlined, DeleteOutlined, SaveOutlined } from '@ant-design/icons'
import { App, Button, Card, Col, Form, Input, Result, Row, Skeleton, Tag } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { agentConfigApi, aiProviderApi, type AgentConfigPayload } from '@/api/resources'
import type { AgentConfig } from '@/types/models'
import { JSONEditor } from '@/components/form/JSONEditor'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useCredentialedProviderIds } from '@/hooks/useCredentialedProviderIds'
import { AssistantSection, BehaviorSection, FailoverSection, ModelSection, PromptSection } from './ModelSections'

const DEFAULTS: AgentConfigPayload = {
  name: '',
  description: '',
  is_template: false,
  llm_model_id: null,
  tts_model_id: null,
  image_model_id: null,
  video_model_id: null,
  llm_failover: [],
  tts_failover: [],
  image_failover: [],
  video_failover: [],
  retry_count: 3,
  retry_backoff: {},
  fallback_on_limit: true,
  default_audit_mode: 'KEY_CHECKPOINTS',
  default_redo_granularity: 'SHOT',
  consistency_mode: 'REFERENCE_IMAGE',
  prompt_templates: {},
  style_params: { aspect_ratio: '9:16' },
  assistant_model_id: null,
  assistant_failover: [],
  assistant_budget: {
    max_cost: 5, max_iterations: 8, max_tool_calls: 12,
    max_tool_attempts: 3, max_total_tool_attempts: 0, tool_retry_backoff_ms: 250,
  },
}

/** 读侧（嵌套 AIModel）→ 写侧表单（*_model_id） */
function toForm(cfg: AgentConfig): AgentConfigPayload {
  const { llm_model, tts_model, image_model, video_model, assistant_model, ...rest } = cfg
  return {
    ...DEFAULTS,
    ...rest,
    assistant_model_id: assistant_model?.id ?? null,
    assistant_budget: { ...DEFAULTS.assistant_budget, ...rest.assistant_budget },
    llm_model_id: llm_model?.id ?? null,
    tts_model_id: tts_model?.id ?? null,
    image_model_id: image_model?.id ?? null,
    video_model_id: video_model?.id ?? null,
  }
}

/**
 * 合并 prompt 模板：表单只注册了部分键，validateFields 返回的对象会丢掉其余键，
 * 直接覆盖会删掉后端/助手用到的模板。留空的键删除，让后端回落到默认模板
 * （后端用 dict.get(key, 默认)，存空串会得到空 system prompt）。
 */
function mergePromptTemplates(base: Record<string, string>, edited: Record<string, string | undefined> = {}) {
  const out: Record<string, string> = { ...base }
  for (const [k, v] of Object.entries(edited)) {
    if (v && v.trim()) out[k] = v
    else delete out[k]
  }
  return out
}

/** 只提交写侧字段，避免把只读字段回传给后端 */
function toPayload(base: AgentConfigPayload, values: Partial<AgentConfigPayload>): AgentConfigPayload {
  const merged = {
    ...base,
    ...values,
    prompt_templates: mergePromptTemplates(base.prompt_templates, values.prompt_templates),
  }
  return (Object.keys(DEFAULTS) as (keyof AgentConfigPayload)[]).reduce(
    (acc, k) => ({ ...acc, [k]: merged[k] }),
    {} as AgentConfigPayload,
  )
}

/**
 * 按路由 id 重新挂载编辑器：useRequest 切换 id 时会保留旧数据，
 * 克隆后跳到新 id 等场景下若不重挂载，会在新 id 下展示/保存上一个配方的内容。
 */
export default function AgentConfigEditorPage() {
  const { id = '' } = useParams()
  return <AgentConfigEditor key={id} id={id} />
}

function AgentConfigEditor({ id }: { id: string }) {
  const isNew = id === 'new'
  const configId = Number(id)
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [form] = Form.useForm<AgentConfigPayload>()
  const [dirty, setDirty] = useState(false)
  const [jsonValid, setJsonValid] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cloning, setCloning] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // 模型从「可见供应商」的嵌套 models 派生：普通用户只拿到 platform + 自己的 custom，
  // 不会看到他人私有模型；也不再请求管理员专属的 /ai-models/（403 → 空列表会让配方无法选用模型）。
  const { data: providers = [], loading: modelsLoading } = useRequest(() => aiProviderApi.list().catch(() => []))
  const models = useMemo(() => providers.flatMap((p) => p.models), [providers])
  const credentialedProviderIds = useCredentialedProviderIds()
  const { data: config, loading, error } = useRequest(() => (isNew ? Promise.resolve(undefined) : agentConfigApi.get(configId)), [id])

  // 加载/切换配方时重置表单与修改标记（setFieldsValue 不会触发 onValuesChange）
  const [loadedFor, setLoadedFor] = useState<unknown>(null)
  if (loadedFor !== (config ?? id)) {
    setLoadedFor(config ?? id)
    setDirty(false)
    setJsonValid(true) // JSONEditor 收到新值时会清掉自己的错误
  }
  // 编辑已有配方时，等数据到达、<Form> 挂载后再回填（加载中渲染的是骨架屏）
  // 先 resetFields：setFieldsValue 是深合并，切换配方时上一个配方的嵌套键会残留
  useEffect(() => {
    if (!config && !isNew) return
    form.resetFields()
    form.setFieldsValue(config ? toForm(config) : DEFAULTS)
  }, [config, isNew, form])

  // 有未保存修改时，关闭/刷新页面前提醒
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  if (!isNew && loading && !config) return <Skeleton active paragraph={{ rows: 14 }} />
  if (!isNew && (error || !config)) {
    return <Result status="404" title="配方不存在" extra={<Button onClick={() => navigate('/agent-configs')}>返回配方列表</Button>} />
  }

  const save = async () => {
    if (!jsonValid) {
      message.error('风格参数 JSON 有误，请修正后再保存')
      return
    }
    const values = await form.validateFields()
    const payload = toPayload(config ? toForm(config) : DEFAULTS, values)
    setSaving(true)
    try {
      if (isNew) {
        const created = await agentConfigApi.create(payload)
        message.success('配方已创建')
        setDirty(false)
        navigate(`/agent-configs/${created.id}`, { replace: true })
      } else {
        await agentConfigApi.update(configId, payload)
        message.success('配方已保存')
        setDirty(false)
      }
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const clone = async () => {
    setCloning(true)
    try {
      const copy = await agentConfigApi.clone(configId)
      message.success('已克隆')
      navigate(`/agent-configs/${copy.id}`)
    } catch (e) {
      message.error(getErrorMessage(e, '克隆失败'))
    } finally {
      setCloning(false)
    }
  }

  const remove = async () => {
    try {
      await agentConfigApi.remove(configId)
      message.success('已删除')
      navigate('/agent-configs', { replace: true })
    } catch (e) {
      message.error(getErrorMessage(e, '删除失败'))
    }
  }

  return (
    <>
      <PageHeader
        title={isNew ? '新建配方' : `编辑配方：${config?.name}`}
        subtitle={config?.is_template ? <Tag color="cyan">模板配方</Tag> : undefined}
        backTo="/agent-configs"
        extra={
          !isNew && (
            <>
              <Button icon={<CopyOutlined />} loading={cloning} onClick={clone}>
                克隆
              </Button>
              <Button danger icon={<DeleteOutlined />} disabled={config?.is_template} onClick={() => setConfirmDelete(true)}>
                删除
              </Button>
            </>
          )
        }
      />
      <Form form={form} layout="vertical" onValuesChange={() => setDirty(true)} requiredMark="optional">
        <Card variant="outlined" title="基本信息" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={10}>
              <Form.Item label="名称" name="name" rules={[{ required: true, message: '请填写配方名称' }]}>
                <Input maxLength={100} />
              </Form.Item>
            </Col>
            <Col xs={24} md={14}>
              <Form.Item label="描述" name="description">
                <Input maxLength={300} />
              </Form.Item>
            </Col>
          </Row>
        </Card>
        <ModelSection models={models} providers={providers} loading={modelsLoading} credentialedProviderIds={credentialedProviderIds} />
        <FailoverSection models={models} providers={providers} credentialedProviderIds={credentialedProviderIds} />
        <BehaviorSection />
        <AssistantSection models={models} providers={providers} loading={modelsLoading} credentialedProviderIds={credentialedProviderIds} />
        <PromptSection />
        <Card variant="outlined" title="风格参数" extra={<span className="sp-muted" style={{ fontSize: 12 }}>JSON 对象，透传给生成模型</span>}>
          <Form.Item name="style_params" style={{ marginBottom: 0 }} label="style_params">
            <JSONEditor onValidityChange={setJsonValid} />
          </Form.Item>
        </Card>
        <div className="sp-save-bar">
          <span className="sp-muted" role="status" style={{ fontSize: 13 }}>
            {dirty ? '有未保存的修改' : '所有修改已保存'}
          </span>
          <Button onClick={() => navigate('/agent-configs')}>返回</Button>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
            保存
          </Button>
        </div>
      </Form>
      <ConfirmDialog
        open={confirmDelete}
        danger
        title="删除配方"
        okText="删除"
        content={<p style={{ margin: 0 }}>删除「{config?.name}」后，使用该配方的短剧需重新选择配方。</p>}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  )
}
