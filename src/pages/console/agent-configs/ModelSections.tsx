import { Alert, Card, Col, Form, InputNumber, Row, Select, Switch, Tabs } from 'antd'
import { FailoverChain } from '@/components/form/FailoverChain'
import { ModelSelector } from '@/components/form/ModelSelector'
import { PromptEditor } from '@/components/form/PromptEditor'
import type { AIModel, AIProvider, ProviderType } from '@/types/models'
import { AUDIT_MODE_OPTIONS, CONSISTENCY_MODE_OPTIONS, PROVIDER_TYPE_LABEL, PROVIDER_TYPES, REDO_GRANULARITY_OPTIONS } from '@/utils/labels'

const MODEL_FIELD: Record<ProviderType, string> = { LLM: 'llm_model_id', TTS: 'tts_model_id', IMAGE: 'image_model_id', VIDEO: 'video_model_id' }
const FAILOVER_FIELD: Record<ProviderType, string> = { LLM: 'llm_failover', TTS: 'tts_failover', IMAGE: 'image_failover', VIDEO: 'video_failover' }

interface ModelProps {
  models: AIModel[]
  providers: AIProvider[]
  /** 当前用户有启用凭证的供应商 id；undefined = 未加载 */
  credentialedProviderIds?: Set<number> | undefined
}

export function ModelSection({ models, providers, loading, credentialedProviderIds }: ModelProps & { loading: boolean }) {
  return (
    <Card variant="outlined" title="模型选择" style={{ marginBottom: 16 }}>
      {!loading && models.length === 0 && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} title="暂无可选模型" description="AI 模型由管理员维护；非管理员账号无法读取模型列表。" />
      )}
      <Row gutter={16}>
        {PROVIDER_TYPES.map((t) => (
          <Col xs={24} md={12} xl={6} key={t}>
            <Form.Item label={`${t} · ${PROVIDER_TYPE_LABEL[t]}`} name={MODEL_FIELD[t]}>
              <ModelSelector models={models} providers={providers} modelType={t} loading={loading} credentialedProviderIds={credentialedProviderIds} />
            </Form.Item>
          </Col>
        ))}
      </Row>
      <Row gutter={16}>
        <Col xs={24} md={8}>
          <Form.Item label="失败重试次数" name="retry_count">
            <InputNumber min={0} max={10} precision={0} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={24} md={16}>
          <Form.Item label="限流时自动降级" name="fallback_on_limit" valuePropName="checked" extra="主模型触发限流时，按降级链切换到下一个模型">
            <Switch />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  )
}

export function FailoverSection({ models, providers, credentialedProviderIds }: ModelProps) {
  return (
    <Card
      variant="outlined"
      title="降级链"
      extra={<span className="sp-muted" style={{ fontSize: 12 }}>拖拽或使用上移/下移按钮排序，主模型失败时按顺序降级</span>}
      style={{ marginBottom: 16 }}
    >
      <Row gutter={[24, 8]}>
        {PROVIDER_TYPES.map((t) => (
          <Col xs={24} lg={12} key={t}>
            <Form.Item label={`${t} 降级顺序`} name={FAILOVER_FIELD[t]}>
              <FailoverChain models={models} providers={providers} modelType={t} credentialedProviderIds={credentialedProviderIds} />
            </Form.Item>
          </Col>
        ))}
      </Row>
    </Card>
  )
}

export function BehaviorSection() {
  return (
    <Card variant="outlined" title="默认行为" style={{ marginBottom: 16 }}>
      <Row gutter={16}>
        <Col xs={24} md={8}>
          <Form.Item label="审核模式" name="default_audit_mode" extra="关键节点：在大纲、分集剧本、素材生成后暂停等待审核">
            <Select options={AUDIT_MODE_OPTIONS} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item label="重做粒度" name="default_redo_granularity">
            <Select options={REDO_GRANULARITY_OPTIONS} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item label="角色一致性" name="consistency_mode">
            <Select options={CONSISTENCY_MODE_OPTIONS} />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  )
}

/**
 * 键名与后端 shortplay/tasks.py 读取的 prompt_templates 键一致。
 * 后端把模板原样作为 system prompt，不做变量替换（题材、大纲等由任务拼进 user prompt），
 * 因此这里不提示 {变量}。角色定妆照直接使用 Character.appearance_prompt，没有模板。
 */
const PROMPT_TABS = [
  { key: 'outline_system', label: '大纲' },
  { key: 'episode_script_system', label: '分集剧本' },
  { key: 'storyboard_system', label: '分镜' },
  { key: 'assistant_system', label: '创作助手' },
]

const supportsTools = (m: AIModel) => m.model_type === 'LLM' && m.capabilities?.supports_tools === true

/** 创作助手：模型只列出支持工具调用的 LLM，留空用 LLM 主模型；降级链同样只含支持工具的模型 */
/**
 * 与后端 validate_assistant_budget 一致：值为 null（留空，回落默认）或正数；
 * 次数类字段运行时会被 int() 截断，因此要求为 ≥1 的整数。
 * InputNumber 的 min 只在失焦时钳制，直接点保存仍可能提交 0，这里用表单规则兜底。
 */
const positiveRule = (integer: boolean) => [
  {
    validator: (_: unknown, v: number | null | undefined) =>
      v == null || (v > 0 && (!integer || Number.isInteger(v)))
        ? Promise.resolve()
        : Promise.reject(new Error(integer ? '应为不小于 1 的整数' : '应大于 0')),
  },
]

export function AssistantSection({ models, providers, loading, credentialedProviderIds }: ModelProps & { loading: boolean }) {
  const toolModels = models.filter(supportsTools)
  // small 档允许不支持工具调用的 LLM（后端 validate_assistant_models：摘要/压缩路径消费 small）
  const smallModels = models.filter((m) => m.model_type === 'LLM')
  return (
    <Card
      variant="outlined"
      title="创作助手"
      extra={<span className="sp-muted" style={{ fontSize: 12 }}>对话式修改剧本时使用</span>}
      style={{ marginBottom: 16 }}
    >
      {!loading && models.length > 0 && toolModels.length === 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} title="没有支持工具调用的模型" description="请管理员在 AI 模型的能力描述中设置 supports_tools，否则助手无法运行。" />
      )}
      <Row gutter={[24, 0]}>
        <Col xs={24} lg={12}>
          <Form.Item label="助手模型" name="assistant_model_id" extra="留空则使用上面的 LLM 主模型（需支持工具调用）">
            <ModelSelector models={toolModels} providers={providers} modelType="LLM" loading={loading} credentialedProviderIds={credentialedProviderIds} />
          </Form.Item>
          <Form.Item label="助手降级顺序" name="assistant_failover" extra="留空则沿用 LLM 降级链，并跳过不支持工具调用的模型">
            <FailoverChain models={toolModels} providers={providers} modelType="LLM" credentialedProviderIds={credentialedProviderIds} />
          </Form.Item>
        </Col>
        <Col xs={24} lg={12}>
          <Form.Item
            label="单会话费用上限（元）"
            name={['assistant_budget', 'max_cost']}
            extra="达到上限后本会话不能再发消息；留空表示不限"
            rules={positiveRule(false)}
          >
            <InputNumber min={0.01} max={1000} step={1} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item label="单轮最多模型调用" name={['assistant_budget', 'max_iterations']} rules={positiveRule(true)}>
                <InputNumber min={1} max={30} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="单轮最多工具调用" name={['assistant_budget', 'max_tool_calls']} rules={positiveRule(true)}>
                <InputNumber min={1} max={50} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item
                label="单工具最多尝试"
                name={['assistant_budget', 'max_tool_attempts']}
                extra="含首次调用"
                rules={positiveRule(true)}
              >
                <InputNumber min={1} max={10} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label="整轮工具尝试上限"
                name={['assistant_budget', 'max_total_tool_attempts']}
                extra="0 = 按工具调用数推导"
                rules={[{
                  validator: (_: unknown, v: number | null | undefined) =>
                    v == null || (Number.isInteger(v) && v >= 0)
                      ? Promise.resolve()
                      : Promise.reject(new Error('应为不小于 0 的整数')),
                }]}
              >
                <InputNumber min={0} max={200} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label="重试退避（毫秒）"
                name={['assistant_budget', 'tool_retry_backoff_ms']}
                rules={positiveRule(true)}
              >
                <InputNumber min={1} max={10000} step={50} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Col>
      </Row>
      <div style={{ borderTop: '1px solid var(--sp-color-border)', margin: '4px 0 16px' }} />
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <strong style={{ fontSize: 14 }}>多级模型（成本优化）</strong>
        <span className="sp-muted" style={{ fontSize: 12 }}>
          按任务复杂度自动选档：&lt;0.4 轻量 / 0.4–0.7 标准 / &gt;0.7 复杂；留空回退助手主模型
        </span>
      </div>
      <Row gutter={[16, 0]}>
        <Col xs={24} lg={8}>
          <Form.Item
            label="轻量档 · small"
            name={['assistant_models', 'small']}
            extra="复杂度 < 0.4；摘要/压缩可用，允许不支持工具调用的 LLM"
          >
            <ModelSelector models={smallModels} providers={providers} modelType="LLM" loading={loading} credentialedProviderIds={credentialedProviderIds} />
          </Form.Item>
        </Col>
        <Col xs={24} lg={8}>
          <Form.Item
            label="标准档 · medium"
            name={['assistant_models', 'medium']}
            extra="复杂度 0.4–0.7；须为支持工具调用的 LLM"
          >
            <ModelSelector models={toolModels} providers={providers} modelType="LLM" loading={loading} credentialedProviderIds={credentialedProviderIds} />
          </Form.Item>
        </Col>
        <Col xs={24} lg={8}>
          <Form.Item
            label="复杂档 · large"
            name={['assistant_models', 'large']}
            extra="复杂度 > 0.7；须为支持工具调用的 LLM"
          >
            <ModelSelector models={toolModels} providers={providers} modelType="LLM" loading={loading} credentialedProviderIds={credentialedProviderIds} />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  )
}

export function PromptSection() {
  return (
    <Card variant="outlined" title="Prompt 模板" style={{ marginBottom: 16 }}>
      <Tabs
        items={PROMPT_TABS.map((p) => ({
          key: p.key,
          label: p.label,
          forceRender: true,
          children: (
            <Form.Item name={['prompt_templates', p.key]} label={`${p.label} system prompt`} style={{ marginBottom: 0 }}>
              <PromptEditor placeholder="留空则使用平台默认模板" />
            </Form.Item>
          ),
        }))}
      />
    </Card>
  )
}
