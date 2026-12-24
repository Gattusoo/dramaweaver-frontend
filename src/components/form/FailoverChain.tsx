import { ArrowDownOutlined, ArrowUpOutlined, CloseOutlined, HolderOutlined } from '@ant-design/icons'
import { Button, Select, Space, Tooltip } from 'antd'
import { useState } from 'react'
import { FailoverSourceTag } from '@/components/billing/FailoverSourceTag'
import type { AIModel, AIProvider, ProviderType } from '@/types/models'
import { modelLabel } from './modelLabel'

export interface FailoverChainProps {
  models: AIModel[]
  providers?: AIProvider[]
  modelType: ProviderType
  value?: number[]
  onChange?: (value: number[]) => void
  /** 由 Form.Item 注入，用于把 label 关联到降级链 */
  id?: string
  /** 当前用户有启用凭证的供应商 id；undefined = 未加载（不做无凭证禁用） */
  credentialedProviderIds?: Set<number> | undefined
}

/**
 * 降级链：有序 AIModel ID 数组。
 * 支持拖拽排序，同时提供上移/下移/移除按钮作为单指针与键盘替代（WCAG 2.5.7）。
 */
export function FailoverChain({ models, providers, modelType, value = [], onChange, id, credentialedProviderIds }: FailoverChainProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const [announce, setAnnounce] = useState('')
  const pool = models.filter((m) => m.model_type === modelType)
  const nameOf = (mid: number) => {
    const m = pool.find((x) => x.id === mid)
    return m ? modelLabel(m, providers).name : `模型 #${mid}`
  }
  const providerOf = (mid: number) => {
    const m = pool.find((x) => x.id === mid)
    return providers?.find((p) => p.id === m?.provider)
  }
  /** undefined = 未知/未加载；false 才表示确定无启用凭证 */
  const hasCredentialOf = (mid: number) => {
    const p = providerOf(mid)
    if (p?.visibility !== 'custom' || credentialedProviderIds === undefined) return undefined
    return credentialedProviderIds.has(p.id)
  }
  // 可添加候选同 ModelSelector：模型与供应商都须启用；pool 仍保留停用模型供已有值显示名称与来源标签
  const selectable = pool.filter((m) => {
    if (m.is_active === false) return false
    const p = providers?.find((x) => x.id === m.provider)
    return !p || p.is_active
  })
  const available = selectable.filter((m) => !value.includes(m.id))

  const move = (from: number, to: number) => {
    if (to < 0 || to >= value.length || from === to) return
    const next = [...value]
    const [item] = next.splice(from, 1)
    if (item === undefined) return
    next.splice(to, 0, item)
    onChange?.(next)
    setAnnounce(`${nameOf(item)} 移动到第 ${to + 1} 位`)
  }
  const remove = (idx: number) => {
    const removed = value[idx]
    if (removed === undefined) return
    setAnnounce(`已移除 ${nameOf(removed)}`)
    onChange?.(value.filter((_, i) => i !== idx))
  }

  return (
    <div id={id} className="sp-failover">
      {value.length === 0 ? (
        <div className="sp-failover__empty sp-muted">未配置降级链，将按全局供应商 priority 依次降级</div>
      ) : (
        <ol className="sp-failover__list" aria-label={`${modelType} 降级链`}>
          {value.map((mid, idx) => (
            <li
              key={mid}
              draggable
              onDragStart={(e) => {
                setDragIndex(idx)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setOverIndex(idx)
              }}
              onDragLeave={() => setOverIndex(null)}
              onDrop={(e) => {
                e.preventDefault()
                if (dragIndex !== null) move(dragIndex, idx)
                setDragIndex(null)
                setOverIndex(null)
              }}
              onDragEnd={() => {
                setDragIndex(null)
                setOverIndex(null)
              }}
              className={`sp-failover__item${overIndex === idx && dragIndex !== idx ? ' is-over' : ''}${dragIndex === idx ? ' is-dragging' : ''}`}
            >
              <HolderOutlined className="sp-failover__handle" aria-hidden="true" />
              <span className="sp-failover__rank sp-num">{idx + 1}</span>
              <span className="sp-failover__name">{nameOf(mid)}</span>
              <FailoverSourceTag provider={providerOf(mid)} hasCredential={hasCredentialOf(mid)} />
              <Space size={2}>
                <Tooltip title="上移">
                  <Button size="small" type="text" icon={<ArrowUpOutlined />} disabled={idx === 0} aria-label={`上移 ${nameOf(mid)}`} onClick={() => move(idx, idx - 1)} />
                </Tooltip>
                <Tooltip title="下移">
                  <Button size="small" type="text" icon={<ArrowDownOutlined />} disabled={idx === value.length - 1} aria-label={`下移 ${nameOf(mid)}`} onClick={() => move(idx, idx + 1)} />
                </Tooltip>
                <Tooltip title="移除">
                  <Button size="small" type="text" danger icon={<CloseOutlined />} aria-label={`移除 ${nameOf(mid)}`} onClick={() => remove(idx)} />
                </Tooltip>
              </Space>
            </li>
          ))}
        </ol>
      )}
      <div className="sp-failover__actions">
        <Select
          aria-label={`添加 ${modelType} 降级模型`}
          placeholder="添加模型"
          value={null}
          disabled={available.length === 0}
          options={available.map((m) => {
            const l = modelLabel(m, providers)
            const p = providers?.find((x) => x.id === m.provider)
            const missingCredential = Boolean(
              p?.visibility === 'custom' &&
                credentialedProviderIds !== undefined &&
                !credentialedProviderIds.has(p.id),
            )
            return {
              value: m.id,
              disabled: missingCredential,
              label: `${l.name}${l.provider ? ` · ${l.provider}` : ''}${missingCredential ? '（未配置凭证）' : ''}`,
            }
          })}
          onChange={(v: number) => {
            onChange?.([...value, v])
            setAnnounce(`已添加 ${nameOf(v)}`)
          }}
          style={{ width: 220 }}
        />
        <Button disabled={value.length === 0} onClick={() => onChange?.([])}>
          清空（使用全局 priority）
        </Button>
      </div>
      <span className="sp-visually-hidden" aria-live="polite">
        {announce}
      </span>
    </div>
  )
}

export default FailoverChain
