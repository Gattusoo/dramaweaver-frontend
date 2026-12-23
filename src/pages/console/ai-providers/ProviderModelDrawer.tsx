import { DeleteOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { Alert, App, Button, Checkbox, Drawer, Grid, Input, Segmented, Select, Space, Tag, Tooltip, Switch } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { aiModelApi, gatewayApi } from '@/api/resources'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { useRequest } from '@/hooks/useRequest'
import type { ImportModelsResult, ImportModelItem, ModelReference, ProviderModelOption } from '@/types/api'
import type { AIModel, AIProvider, ProviderType } from '@/types/models'
import { PROVIDER_TYPE_LABEL } from '@/utils/labels'
import { modelBadges } from '@/utils/modelBadges'
import { firstGrapheme, formatText } from '@/utils/text'
import { normalizeProtocol, protocolSupportsType } from './ProviderFormModal'

export interface ProviderModelDrawerProps {
  provider: AIProvider
  onClose: () => void
  /** 模型/供应商数据变化后通知父级刷新；父级返回数据（undefined 表示失败），刷新按钮据此提示成败 */
  onChanged: () => Promise<unknown>
}

const MODEL_TYPE_LABEL: Record<ProviderType, string> = {
  LLM: '文本', IMAGE: '图像', TTS: '语音', VIDEO: '视频',
}
const TYPE_GLYPH: Record<ProviderType, string> = { LLM: '文', IMAGE: '图', TTS: '声', VIDEO: '视' }
const TYPE_TAG: Record<ProviderType, string> = { LLM: 'blue', IMAGE: 'gold', TTS: 'green', VIDEO: 'purple' }
const TYPE_OPTIONS = (Object.keys(MODEL_TYPE_LABEL) as ProviderType[]).map((value) => ({
  value, label: MODEL_TYPE_LABEL[value],
}))
const TYPE_FILTER_OPTIONS = [{ value: 'ALL', label: '全部' }, ...TYPE_OPTIONS]

/** unknown 类型占位：不默认 LLM；用户显式选择后才可添加（design D2 Q8）。 */
const PLACEHOLDER = '请选择类型'

/** 导入时必须显式带 api_protocol：后端用 explicit || provider 默认协议做能力族校验。
 *  五类协议模型（2026-12-07 后端）：openai_compat 覆盖 LLM/IMAGE/TTS/VIDEO，用户改类型后的通用兜底；
 *  其余协议按其 types 只服务单一能力。 */
export function importProtocolFor(provider: AIProvider, model: ProviderModelOption, type: ProviderType): string {
  if (model.suggested_model_type === type && model.suggested_protocol) return model.suggested_protocol
  const providerProtocol = normalizeProtocol(provider.api_protocol ?? provider.adapter_type)
  // 历史脏数据可能让 provider 默认协议不支持当前能力（如 LLM provider 存了 bfl_async），
  // 此时必须回退 openai_compat，否则逐行/全部添加会被后端判 protocol_capability_mismatch。
  if (provider.provider_type === type && providerProtocol && protocolSupportsType(providerProtocol, type)) return providerProtocol
  return 'openai_compat'
}

type ParameterField = { type?: string; default?: unknown; values?: unknown[] }

/** 参数摘要 chip：capabilities.parameters.fields 的 key 列表 + hover 逐字段详情（design D2 Q10）。 */
function ParametersChip({ model }: { model: AIModel }) {
  const params = (model.capabilities?.parameters ?? null) as { fields?: Record<string, ParameterField> } | null
  const fields = params?.fields
  if (!fields || !Object.keys(fields).length) return null
  const keys = Object.keys(fields)
  const tooltip = keys
    .map((k) => {
      const f = fields[k]
      const enumCount = Array.isArray(f.values) ? ` · enum ${f.values.length}` : ''
      const def = f.default !== undefined ? ` · default ${formatText(f.default, f.default === null ? 'null' : '—')}` : ''
      return `${k}: ${f.type ?? 'any'}${def}${enumCount}`
    })
    .join('\n')
  return (
    <Tooltip title={<pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{tooltip}</pre>}>
      <span className="sp-prov-models__params">参数 · {keys.join(', ')}</span>
    </Tooltip>
  )
}

/** 删除被引用时的 references 清单：config_name 链接到配方编辑页（design D2 Q4）。 */
function ReferencesAlert({ references }: { references: ModelReference[] }) {
  return (
    <div className="sp-prov-models__refs">
      <span>删除被引用：</span>
      {references.map((r) => (
        <a key={`${r.config_id}-${r.field}`} href={`/agent-configs/${r.config_id}`} className="sp-prov-models__ref-link">
          {r.config_name} → {r.field}
        </a>
      ))}
    </div>
  )
}

type SectionView = 'all' | 'active' | 'inactive' | 'available' | 'conflict'

/**
 * 统一模型工作台（2026-12-07 Magpie 式改造，取代获取/管理两个弹窗）：
 * 统计卡筛选 + 搜索/类型筛选 + 已启用/已停用/可添加/冲突分组；
 * 已有模型行内启停/删除 + checkbox 批量；可添加模型逐行/全部添加（显式协议）。
 * 契约：GET models（suggested_model_type / suggested_protocol / existing_models / models_truncated）、
 * POST import {models:[{model_name,model_type,api_protocol?}]}、POST ai-models/bulk {ids,action}。
 */
export function ProviderModelDrawer({ provider, onClose, onChanged }: ProviderModelDrawerProps) {
  const { message } = App.useApp()
  const screens = Grid.useBreakpoint()
  const [keyword, setKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState<'ALL' | ProviderType>('ALL')
  const [view, setView] = useState<SectionView>('all')
  const [typeOverrides, setTypeOverrides] = useState<Record<string, ProviderType>>({})
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [rowBusyId, setRowBusyId] = useState<number | null>(null)
  const [addingName, setAddingName] = useState<string | null>(null)
  const [addAllBusy, setAddAllBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [result, setResult] = useState<ImportModelsResult | null>(null)
  const [blocked, setBlocked] = useState<Record<number, ModelReference[]>>({})

  const request = useRequest(() => gatewayApi.providerModels(provider.id), [provider.id])
  const data = request.data

  const existingModels = provider.models
  // 已存在集合联赛发现结果：导入后父级 provider 刷新可能慢于 discovery 刷新，
  // 两边任一声明已存在都不能再出现在「可添加」，避免重复导入 / 冲突。
  const existingNames = useMemo(() => {
    const names = new Set<string>()
    for (const m of existingModels) names.add(m.model_name.toLowerCase())
    for (const m of data?.existing_models ?? []) names.add(m.model_name.toLowerCase())
    for (const n of data?.existing ?? []) names.add(n.toLowerCase())
    return names
  }, [existingModels, data])
  const existingByName = useMemo(() => {
    const map = new Map<string, AIModel>()
    for (const m of existingModels) map.set(m.model_name.toLowerCase(), m)
    return map
  }, [existingModels])

  const available = useMemo(
    () => (data?.models ?? []).filter((m) => !existingNames.has(m.model_name.toLowerCase())),
    [data, existingNames],
  )

  const effectiveType = (m: ProviderModelOption): ProviderType | null =>
    typeOverrides[m.model_name] ?? m.suggested_model_type ?? m.model_type ?? null

  const keywordMatch = (name: string, display?: string) => {
    const kw = keyword.trim().toLowerCase()
    if (!kw) return true
    return name.toLowerCase().includes(kw) || (display ?? '').toLowerCase().includes(kw)
  }
  const typeMatchExisting = (m: AIModel) => typeFilter === 'ALL' || m.model_type === typeFilter
  const typeMatchAvailable = (m: ProviderModelOption) => typeFilter === 'ALL' || effectiveType(m) === typeFilter

  // 不使用 useMemo：mock 会在原对象上改 is_active（provider.models 数组引用可能不变），
  // memo 依赖数组引用会漏掉这种原地更新；模型量级很小，直接派生更稳。
  const activeModels = existingModels
    .filter((m) => m.is_active !== false && typeMatchExisting(m) && keywordMatch(m.model_name, m.display_name))
    .sort((a, b) => (a.display_name || a.model_name).localeCompare(b.display_name || b.model_name, 'zh-CN'))
  const inactiveModels = existingModels
    .filter((m) => m.is_active === false && typeMatchExisting(m) && keywordMatch(m.model_name, m.display_name))
    .sort((a, b) => (a.display_name || a.model_name).localeCompare(b.display_name || b.model_name, 'zh-CN'))
  const visibleAvailable = useMemo(
    () => available
      .filter((m) => typeMatchAvailable(m) && keywordMatch(m.model_name, m.display_name))
      .sort((a, b) => (a.display_name || a.model_name).localeCompare(b.display_name || b.model_name, 'zh-CN')),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 过滤辅助函数为渲染期定义，实际依赖值 typeFilter/keyword/typeOverrides 已列全
    [available, typeFilter, keyword, typeOverrides],
  )

  const conflictRows = useMemo(
    () => (result?.conflicts ?? []).filter((c) => existingNames.has(c.model_name.toLowerCase())),
    [result, existingNames],
  )
  const failedNames = result?.failed ?? []

  // 父级刷新后移除已不存在的选中项，避免批量操作发送失效 id
  useEffect(() => {
    setSelectedIds((prev) => {
      if (!prev.length) return prev
      const valid = new Set(provider.models.map((m) => m.id))
      const next = prev.filter((id) => valid.has(id))
      return next.length === prev.length ? prev : next
    })
  }, [provider.models])

  const showSection = (key: Exclude<SectionView, 'all'>) => view === 'all' || view === key

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const toggleSelection = (ids: number[], checked: boolean) => {
    setSelectedIds((prev) => (checked
      ? Array.from(new Set([...prev, ...ids]))
      : prev.filter((id) => !ids.includes(id))))
  }
  // 批量操作只作用于当前视图内可见的选中行：筛选后看不到的选中项不得被静默删除/停用。
  const existingById = useMemo(() => new Map(existingModels.map((m) => [m.id, m])), [existingModels])
  const visibleSelectedIds = selectedIds.filter((id) => {
    const m = existingById.get(id)
    if (!m) return false
    const matches = typeMatchExisting(m) && keywordMatch(m.model_name, m.display_name)
    if (!matches) return false
    return (m.is_active !== false && showSection('active')) || (m.is_active === false && showSection('inactive'))
  })
  const hiddenSelectedCount = selectedIds.length - visibleSelectedIds.length
  // 单一变更锁：逐行添加、全部添加、行内启停、批量操作互斥，避免同一模型并发 import/refresh 互相覆盖结果。
  const mutationRef = useRef(false)
  const [mutating, setMutating] = useState(false)
  const mutationBusy = mutating || bulkBusy || rowBusyId != null || refreshing

  const runMutation = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (mutationRef.current) return undefined
    mutationRef.current = true
    setMutating(true)
    try {
      return await fn()
    } finally {
      mutationRef.current = false
      setMutating(false)
    }
  }

  const importItems = async (items: ImportModelItem[]) => {
    if (!items.length) return
    await runMutation(async () => {
      try {
        const res = await gatewayApi.importProviderModels(provider.id, items)
        setResult(res)
        const imported = res.imported.length
        const conflicts = res.conflicts?.length ?? 0
        const failed = res.failed?.length ?? 0
        const skipped = res.skipped.length
        if (imported) message.success(`已导入 ${imported} 个模型`)
        else if (conflicts) message.warning(`导入冲突 ${conflicts} 个：旧模型未被覆盖`)
        else if (failed) message.error(`导入失败 ${failed} 个`)
        else if (skipped) message.info('所选模型已存在，无变化')
        await onChanged()
        // 重新拉取发现结果：刚导入行进入已有分组，避免再次添加
        await request.refresh()
      } catch (e) {
        message.error(getErrorMessage(e, '导入失败'))
      }
    })
  }

  const addOne = async (m: ProviderModelOption) => {
    const type = effectiveType(m)
    if (!type) return
    setAddingName(m.model_name)
    try {
      await importItems([{ model_name: m.model_name, model_type: type, api_protocol: importProtocolFor(provider, m, type) }])
    } finally {
      setAddingName(null)
    }
  }

  const addAll = async () => {
    const addable = visibleAvailable.filter((m) => effectiveType(m) != null)
    const missing = visibleAvailable.length - addable.length
    if (!addable.length) {
      message.info(missing ? '未识别模型需先选择类型' : '没有可添加的模型')
      return
    }
    if (missing) message.info(`${missing} 个未识别模型需先选择类型，已跳过`)
    setAddAllBusy(true)
    try {
      await importItems(addable.map((m) => {
        const type = effectiveType(m) as ProviderType
        return { model_name: m.model_name, model_type: type, api_protocol: importProtocolFor(provider, m, type) }
      }))
    } finally {
      setAddAllBusy(false)
    }
  }

  const toggleOne = async (m: AIModel, active: boolean) => {
    await runMutation(async () => {
      setRowBusyId(m.id)
      try {
        await aiModelApi.bulk([m.id], active ? 'enable' : 'disable')
        message.success(`${m.display_name || m.model_name} 已${active ? '启用' : '停用'}`)
        await onChanged()
      } catch (e) {
        message.error(getErrorMessage(e, active ? '启用失败' : '停用失败'))
      } finally {
        setRowBusyId(null)
      }
    })
  }

  const applyBulk = async (ids: number[], action: 'enable' | 'disable' | 'delete') => {
    if (!ids.length) return undefined
    return runMutation(async () => {
      setBulkBusy(true)
      try {
        const res = await aiModelApi.bulk(ids, action)
        if (action === 'delete') {
          const refs: Record<number, ModelReference[]> = {}
          for (const b of res.blocked) {
            if (b.references?.length) refs[b.id] = b.references
          }
          setBlocked(refs)
          if (res.deleted.length) message.success(`已删除 ${res.deleted.length} 个模型`)
          if (Object.keys(refs).length) message.warning('部分模型被配方引用，未删除')
        } else {
          message.success(`已${action === 'enable' ? '启用' : '停用'} ${res.updated.length} 个模型`)
        }
        setSelectedIds((prev) => prev.filter((id) => !res.deleted.includes(id)))
        await onChanged()
        if (action === 'delete') await request.refresh()
        return res
      } catch (e) {
        message.error(getErrorMessage(e, '批量操作失败'))
        return undefined
      } finally {
        setBulkBusy(false)
      }
    })
  }

  const removeConflictOld = async (modelName: string) => {
    const existing = existingByName.get(modelName.toLowerCase())
    if (!existing) return
    const res = await applyBulk([existing.id], 'delete')
    if (res?.deleted.includes(existing.id)) {
      setResult((prev) => (prev
        ? { ...prev, conflicts: (prev.conflicts ?? []).filter((c) => c.model_name !== modelName) }
        : prev))
    }
  }

  const toggleSection = (models: AIModel[]) => {
    const ids = models.map((m) => m.id)
    const allChecked = ids.length > 0 && ids.every((id) => selectedSet.has(id))
    toggleSelection(ids, !allChecked)
  }

  /** 刷新 = 重新拉取两份数据：父级供应商列表（已启用/已停行）+ discovery（可添加/冲突来源）。
   *  只刷新服务端数据，不保存本地未提交的编辑（未点「添加」的类型/搜索/筛选/勾选仍是客户端状态）。
   *  useRequest.refresh 失败时返回 undefined；两个请求任一失败都不得提示成功。 */
  const reloadAll = async () => {
    if (mutationRef.current) return
    setRefreshing(true)
    try {
      const [providerResult, discoveryResult] = await Promise.all([onChanged(), request.refresh()])
      if (providerResult === undefined || discoveryResult === undefined) {
        message.error('重新拉取失败，请稍后重试')
        return
      }
      message.success('已重新拉取供应商与模型列表')
    } finally {
      setRefreshing(false)
    }
  }

  const source = data?.source
  const effectiveProviderProtocol = normalizeProtocol(provider.api_protocol ?? provider.adapter_type)
    ?? provider.api_protocol ?? provider.adapter_type
  const stats = [
    { key: 'active' as const, label: '已启用', count: existingModels.filter((m) => m.is_active !== false).length, tone: 'ok' },
    { key: 'inactive' as const, label: '已停用', count: existingModels.filter((m) => m.is_active === false).length, tone: 'muted' },
    { key: 'available' as const, label: '可添加', count: available.length, tone: 'accent' },
    { key: 'conflict' as const, label: '冲突', count: conflictRows.length, tone: 'danger' },
  ]
  const viewCounts: Record<Exclude<SectionView, 'all'>, number> = {
    active: activeModels.length,
    inactive: inactiveModels.length,
    available: visibleAvailable.length,
    conflict: conflictRows.length,
  }
  const allVisibleCount = Object.values(viewCounts).reduce((n, v) => n + v, 0)

  const rowBadges = (model: AIModel | ProviderModelOption) => modelBadges(model, { showType: false })

  const existingRow = (m: AIModel) => (
    <div key={m.id} className={`sp-prov-models__row${m.is_active === false ? ' is-off' : ''}`} data-model-name={m.model_name}>
      <Checkbox
        checked={selectedSet.has(m.id)}
        disabled={mutationBusy}
        onChange={(e) => toggleSelection([m.id], e.target.checked)}
        aria-label={`选择模型 ${m.display_name || m.model_name}`}
      />
      <span className={`sp-prov-models__icon is-${(m.model_type ?? 'LLM').toLowerCase()}`} aria-hidden="true">
        {m.model_type ? TYPE_GLYPH[m.model_type] : '?'}
      </span>
      <div className="sp-prov-models__main">
        <div className="sp-prov-models__title">
          <span className="sp-prov-models__name">{m.display_name || m.model_name}</span>
          {m.model_type && <Tag color={TYPE_TAG[m.model_type]}>{MODEL_TYPE_LABEL[m.model_type]}</Tag>}
          {m.is_active === false && <Tag>已停用</Tag>}
          {rowBadges(m).map((badge) => (
            <span key={badge.kind} className={`sp-prov__badge is-${badge.kind}`} title={badge.kind === 'free' ? '供应商侧不收费' : undefined}>
              {badge.label}
            </span>
          ))}
        </div>
        <div className="sp-prov-models__id">{m.model_name}</div>
        {blocked[m.id] && <ReferencesAlert references={blocked[m.id]} />}
      </div>
      <div className="sp-prov-models__meta">
        <ParametersChip model={m} />
        <span className="sp-prov-models__proto" title="模型协议；null 表示继承 provider">
          {m.api_protocol ?? '继承 provider'}
        </span>
        <Tooltip title={m.is_active === false ? '启用模型' : '停用模型'}>
          <Switch
            size="small"
            checked={m.is_active !== false}
            loading={rowBusyId === m.id}
            disabled={mutationBusy && rowBusyId !== m.id}
            onChange={(checked) => void toggleOne(m, checked)}
            aria-label={`${m.is_active === false ? '启用' : '停用'} ${m.display_name || m.model_name}`}
          />
        </Tooltip>
        <AsyncPopconfirm
          title={`删除模型「${m.display_name || m.model_name}」？`}
          description="被智能体配方引用时会被拒绝并展示引用清单"
          okText="删除"
          okButtonProps={{ danger: true }}
          onConfirm={() => applyBulk([m.id], 'delete')}
        >
          <Tooltip title="删除模型">
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              loading={bulkBusy}
              disabled={mutationBusy && !bulkBusy}
              aria-label={`删除模型 ${m.display_name || m.model_name}`}
            />
          </Tooltip>
        </AsyncPopconfirm>
      </div>
    </div>
  )

  const availableRow = (m: ProviderModelOption) => {
    const type = effectiveType(m)
    const protocol = type ? importProtocolFor(provider, m, type) : null
    const isUnknown = m.model_type == null && m.model_type_source === 'unknown'
    return (
      <div key={m.model_name} className="sp-prov-models__row" data-available-name={m.model_name}>
        <span className={`sp-prov-models__icon is-${(type ?? 'unknown').toLowerCase()}`} aria-hidden="true">
          {type ? TYPE_GLYPH[type] : '?'}
        </span>
        <div className="sp-prov-models__main">
          <div className="sp-prov-models__title">
            <span className="sp-prov-models__name">{m.display_name || m.model_name}</span>
            {m.confidence === 'low' && <Tag color="warning">低置信</Tag>}
            {isUnknown && !type && <Tag color="warning">待确认</Tag>}
            {rowBadges(m).map((badge) => (
              <span key={badge.kind} className={`sp-prov__badge is-${badge.kind}`} title={badge.kind === 'free' ? '供应商侧不收费' : undefined}>
                {badge.label}
              </span>
            ))}
          </div>
          <div className="sp-prov-models__id">{m.model_name}</div>
        </div>
        <div className="sp-prov-models__meta">
          <Select
            size="small"
            value={type ?? undefined}
            placeholder={PLACEHOLDER}
            className={type == null ? 'is-placeholder' : undefined}
            style={{ minWidth: 104 }}
            options={TYPE_OPTIONS}
            onChange={(v) => setTypeOverrides((prev) => ({ ...prev, [m.model_name]: v as ProviderType }))}
            aria-label={`${m.model_name} 的模型类型`}
          />
          <span className="sp-prov-models__proto" title="导入时提交的协议">
            {protocol ?? '继承 provider'}
          </span>
          <Button
            size="small"
            type="primary"
            ghost
            icon={<PlusOutlined />}
            disabled={!type || mutationBusy}
            loading={addingName === m.model_name}
            onClick={() => void addOne(m)}
          >
            添加
          </Button>
        </div>
      </div>
    )
  }

  const sectionHeader = (title: string, count: number, models?: AIModel[], extra?: React.ReactNode) => (
    <header className="sp-prov-models__section-head">
      {models && (
        <Checkbox
          checked={models.length > 0 && models.every((m) => selectedSet.has(m.id))}
          indeterminate={models.some((m) => selectedSet.has(m.id)) && !models.every((m) => selectedSet.has(m.id))}
          disabled={mutationBusy}
          onChange={() => toggleSection(models)}
          aria-label={`全选${title}`}
        />
      )}
      <span className="sp-prov-models__section-title">{title}</span>
      <span className="sp-prov-models__section-count">{count}</span>
      <span className="sp-prov-models__section-line" />
      {extra}
    </header>
  )

  return (
    <Drawer
      open
      onClose={onClose}
      size={screens.md ? 820 : '100%'}
      destroyOnHidden
      className="sp-prov-models"
      title={(
        <div className="sp-prov-models__identity">
          <span className="sp-prov-models__logo" aria-hidden="true">{firstGrapheme(provider.name)}</span>
          <div className="sp-prov-models__identity-main">
            <div className="sp-prov-models__heading">
              <span className="sp-prov-models__provider-name">{provider.name}</span>
              <Tag color="blue">{PROVIDER_TYPE_LABEL[provider.provider_type]}</Tag>
              {provider.is_active ? <Tag color="success">启用中</Tag> : <Tag>已停用</Tag>}
            </div>
            <div className="sp-prov-models__sub">
              {effectiveProviderProtocol && <span className="sp-mono">{effectiveProviderProtocol}</span>}
              <span>{provider.visibility === 'custom' ? '自定义供应商' : '平台供应商'}</span>
              {source && <Tag color={source === 'live' ? 'success' : 'default'}>{source === 'live' ? '实时拉取' : '内置清单'}</Tag>}
            </div>
          </div>
        </div>
      )}
      extra={(
        <Tooltip title="重新拉取供应商与模型列表">
          <Button
            icon={<ReloadOutlined />}
            loading={refreshing || request.loading}
            disabled={mutating || bulkBusy || rowBusyId != null}
            onClick={() => void reloadAll()}
          >
            刷新
          </Button>
        </Tooltip>
      )}
      footer={(
        <div className="sp-prov-models__bulk">
          <span className="sp-prov-models__bulk-count">
            已选 <b>{selectedIds.length}</b> 项 · 共 {provider.models.length} 个已导入模型
            {hiddenSelectedCount > 0 && `（其中 ${hiddenSelectedCount} 个被当前筛选隐藏，不会参与批量操作）`}
          </span>
          <span className="sp-prov-models__spacer" />
          <Button
            disabled={!visibleSelectedIds.length || mutationBusy}
            onClick={() => void applyBulk(visibleSelectedIds, 'enable')}
          >
            启用
          </Button>
          <Button
            disabled={!visibleSelectedIds.length || mutationBusy}
            onClick={() => void applyBulk(visibleSelectedIds, 'disable')}
          >
            停用
          </Button>
          <AsyncPopconfirm
            title={`删除所选 ${visibleSelectedIds.length} 个模型？`}
            description="被智能体配方引用的模型会被拒绝删除并展示引用清单"
            okText="删除"
            okButtonProps={{ danger: true }}
            onConfirm={() => applyBulk(visibleSelectedIds, 'delete')}
          >
            <Button danger disabled={!visibleSelectedIds.length || mutationBusy}>删除</Button>
          </AsyncPopconfirm>
        </div>
      )}
    >
      <div className="sp-prov-models__stats">
        {stats.map((s) => (
          <button
            key={s.key}
            type="button"
            className={`sp-prov-models__stat is-${s.tone}${view === s.key ? ' is-active' : ''}`}
            aria-pressed={view === s.key}
            onClick={() => setView((prev) => (prev === s.key ? 'all' : s.key))}
          >
            <span className="sp-prov-models__stat-n">{s.count}</span>
            <span className="sp-prov-models__stat-l">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="sp-prov-models__toolbar">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="搜索模型名称或 model id…"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="sp-prov-models__search"
          aria-label="搜索模型"
        />
        <Segmented
          size="small"
          value={typeFilter}
          options={TYPE_FILTER_OPTIONS}
          onChange={(v) => setTypeFilter(v as 'ALL' | ProviderType)}
          aria-label="按模型类型筛选"
        />
      </div>

      {data?.models_truncated && (
        <Alert type="info" showIcon className="sp-prov-models__alert" message="列表被截断（已达上限），请缩小供应商目录范围后重试" />
      )}

      {result && (
        <div className="sp-prov-models__result">
          <Space size={14} wrap>
            <span className="is-ok">已导入 <b>{result.imported.length}</b></span>
            <span>跳过 <b>{result.skipped.length}</b></span>
            <span className={failedNames.length ? 'is-fail' : undefined}>失败 <b>{failedNames.length}</b></span>
            <span className={conflictRows.length ? 'is-warn' : undefined}>冲突 <b>{conflictRows.length}</b></span>
            <span className={(result.warnings?.length ?? 0) ? 'is-warn' : undefined}>警告 <b>{result.warnings?.length ?? 0}</b></span>
          </Space>
          {result.imported.length > 0 && (
            <div className="sp-prov-models__result-names is-ok">已导入：{result.imported.join(', ')}</div>
          )}
          {result.skipped.length > 0 && (
            <div className="sp-prov-models__result-names">跳过（已存在）：{result.skipped.join(', ')}</div>
          )}
          {failedNames.length > 0 && (
            <Alert type="error" showIcon message={`失败：${failedNames.join(', ')}`} />
          )}
          {result.warnings?.includes('legacy_default_type') && (
            <Alert type="warning" showIcon message="legacy_default_type：旧契约按供应商默认类型导入，建议显式选择类型" />
          )}
        </div>
      )}

      <div className="sp-prov-models__list">
        {request.loading && !data && (
          <div className="sp-prov-models__loading">正在拉取可添加模型…</div>
        )}
        {Boolean(request.error) && (
          <Alert
            type="error"
            showIcon
            className="sp-prov-models__alert"
            message={getErrorMessage(request.error, '获取可添加模型失败；已有模型仍可管理')}
            action={<Button size="small" onClick={() => void request.refresh()}>重试</Button>}
          />
        )}

        {showSection('active') && activeModels.length > 0 && (
          <section className="sp-prov-models__section" data-section="active">
            {sectionHeader('已启用', activeModels.length, activeModels)}
            {activeModels.map(existingRow)}
          </section>
        )}

        {showSection('inactive') && inactiveModels.length > 0 && (
          <section className="sp-prov-models__section" data-section="inactive">
            {sectionHeader('已停用', inactiveModels.length, inactiveModels)}
            {inactiveModels.map(existingRow)}
          </section>
        )}

        {!request.error && showSection('available') && (
          <section className="sp-prov-models__section" data-section="available">
            {sectionHeader('可添加', visibleAvailable.length, undefined, (
              <Button
                size="small"
                type="primary"
                ghost
                icon={<PlusOutlined />}
                disabled={mutationBusy || !visibleAvailable.some((m) => effectiveType(m) != null)}
                loading={addAllBusy}
                onClick={() => void addAll()}
              >
                全部添加（{visibleAvailable.filter((m) => effectiveType(m) != null).length}）
              </Button>
            ))}
            {visibleAvailable.length ? (
              visibleAvailable.map(availableRow)
            ) : (
              <div className="sp-prov-models__empty">
                {available.length ? '没有匹配筛选的可添加模型' : '没有可添加的模型（目录为空或已全部导入）'}
              </div>
            )}
          </section>
        )}

        {!request.error && showSection('conflict') && conflictRows.length > 0 && (
          <section className="sp-prov-models__section" data-section="conflict">
            {sectionHeader('冲突', conflictRows.length, undefined, <span className="sp-muted">旧模型未被覆盖</span>)}
            {conflictRows.map((c) => {
              const existing = existingByName.get(c.model_name.toLowerCase())
              return (
                <div key={c.model_name} className="sp-prov-models__row is-conflict" data-conflict={c.model_name}>
                  <span className="sp-prov-models__icon is-conflict" aria-hidden="true">!</span>
                  <div className="sp-prov-models__main">
                    <div className="sp-prov-models__title">
                      <span className="sp-prov-models__name">{c.model_name}</span>
                      <Tag color="error">冲突</Tag>
                    </div>
                    <div className="sp-prov-models__diff">
                      已存在：<b>{c.existing.model_type ? MODEL_TYPE_LABEL[c.existing.model_type] : '未知'} · {c.existing.api_protocol ?? '继承 provider'}</b>
                      <span className="sp-prov-models__diff-arrow">→</span>
                      本次请求：<b>{c.requested.model_type ? MODEL_TYPE_LABEL[c.requested.model_type] : '未知'} · {c.requested.api_protocol ?? '继承 provider'}</b>
                    </div>
                    {existing && blocked[existing.id] && <ReferencesAlert references={blocked[existing.id]} />}
                  </div>
                  {existing && (
                    <div className="sp-prov-models__meta">
                      <AsyncPopconfirm
                        title={`删除旧模型「${existing.display_name || existing.model_name}」？`}
                        description="删除后该模型会回到「可添加」，可重新以新类型导入"
                        okText="删除"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => removeConflictOld(c.model_name)}
                      >
                        <Button size="small" danger loading={rowBusyId === existing.id || bulkBusy} disabled={mutationBusy && rowBusyId !== existing.id && !bulkBusy}>
                          删除旧模型
                        </Button>
                      </AsyncPopconfirm>
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )}

        {view !== 'all' && view !== 'available' && !request.error && viewCounts[view] === 0 && (
          <div className="sp-prov-models__empty">当前分组没有模型</div>
        )}
        {view === 'all' && !request.error && allVisibleCount === 0 && (
          <div className="sp-prov-models__empty">
            {existingModels.length === 0 && available.length === 0
              ? '该供应商暂无可管理的模型'
              : '没有匹配搜索/类型筛选的模型'}
          </div>
        )}
      </div>
    </Drawer>
  )
}

export default ProviderModelDrawer
