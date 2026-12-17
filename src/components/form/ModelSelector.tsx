import { Select } from 'antd'
import type { AIModel, AIProvider, ProviderType } from '@/types/models'

/** AIModel 只带 provider id，名称从供应商列表中查 */
export function modelLabel(m: AIModel, providers: AIProvider[] = []) {
  const p = providers.find((x) => x.id === m.provider)
  return { name: m.display_name || m.model_name, provider: p?.name ?? '' }
}

export interface ModelSelectorProps {
  models: AIModel[]
  providers?: AIProvider[]
  modelType: ProviderType
  value?: number | null
  onChange?: (value: number | null) => void
  id?: string
  loading?: boolean
  /** 当前用户有启用凭证的供应商 id；undefined = 未加载（不做无凭证禁用） */
  credentialedProviderIds?: Set<number>
}

/** 按 model_type 过滤的 AIModel 下拉，选项显示供应商名；「不使用」映射为 null */
export function ModelSelector({ models, providers, modelType, value, onChange, id, loading, credentialedProviderIds }: ModelSelectorProps) {
  const isUsable = (m: AIModel) => {
    if (!m.is_active) return false
    const provider = providers?.find((p) => p.id === m.provider)
    return !provider || provider.is_active
  }
  const options = models
    // 与后端 AgentConfigSerializer 模型校验对齐：模型与所属供应商都须启用（停用供应商的启用模型保存会 400）
    .filter((m) => m.model_type === modelType && isUsable(m))
    .map((m) => {
      const l = modelLabel(m, providers)
      const provider = providers?.find((x) => x.id === m.provider)
      // custom 供应商无启用凭证时后端会跳过该节点：选项禁选并明确提示，不展示成可用
      const missingCredential = Boolean(
        provider?.visibility === 'custom' &&
          credentialedProviderIds !== undefined &&
          !credentialedProviderIds.has(provider.id),
      )
      return {
        value: m.id,
        disabled: missingCredential,
        label: (
          <span>
            {l.name}
            <span className="sp-muted" style={{ marginLeft: 8, fontSize: 12 }}>
              {l.provider}
            </span>
            {missingCredential && <span className="sp-muted" style={{ marginLeft: 8, fontSize: 12 }}>未配置凭证</span>}
          </span>
        ),
        searchText: `${l.name} ${l.provider} ${m.model_name}${missingCredential ? ' 未配置凭证' : ''}`,
      }
    })

  // 当前已选值可能因模型/供应商停用被过滤出候选：补一个 disabled 选项用于回显当前模型，
  // 否则 rc-select 找不到 option 时只显示空白，用户看不到既有配置（已有值仍可改选其他模型或「不使用」）。
  const selectedId = typeof value === 'number' && value > 0 ? value : null
  if (selectedId != null && !options.some((o) => o.value === selectedId)) {
    const selected = models.find((m) => m.id === selectedId)
    const l = selected ? modelLabel(selected, providers) : null
    const provider = selected ? providers?.find((p) => p.id === selected.provider) : undefined
    const staleReason = !selected
      ? '模型不存在或不可用'
      : selected.model_type !== modelType
        ? '模型类型不匹配'
        : !selected.is_active
          ? '模型已停用'
          : provider && !provider.is_active
            ? '供应商已停用'
            : '模型不可用'
    options.push({
      value: selectedId,
      disabled: true,
      label: (
        <span>
          {l?.name ?? `模型 #${selectedId}`}
          <span className="sp-muted" style={{ marginLeft: 8, fontSize: 12 }}>
            {l?.provider ? `${l.provider} · ` : ''}{staleReason}
          </span>
        </span>
      ),
      searchText: `${l?.name ?? ''} ${l?.provider ?? ''} ${selected?.model_name ?? ''} ${staleReason}`,
    })
  }

  return (
    <Select
      id={id}
      loading={loading}
      value={value ?? 0}
      onChange={(v) => onChange?.(v === 0 ? null : v)}
      options={[{ value: 0, label: <span className="sp-muted">不使用</span>, searchText: '不使用' }, ...options]}
      showSearch={{ filterOption: (input, opt) => String(opt?.searchText ?? '').toLowerCase().includes(input.toLowerCase()) }}
      placeholder="选择模型"
      style={{ width: '100%' }}
    />
  )
}

export default ModelSelector
