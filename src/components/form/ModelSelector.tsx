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
  const options = models
    .filter((m) => m.model_type === modelType && m.is_active)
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
