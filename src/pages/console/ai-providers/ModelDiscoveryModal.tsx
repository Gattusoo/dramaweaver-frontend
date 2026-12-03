import { ApartmentOutlined, CloudDownloadOutlined } from '@ant-design/icons'
import { App, Empty, Modal, Space, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { gatewayApi } from '@/api/resources'
import { PageLoading } from '@/components/ui/PageLoading'
import { useRequest } from '@/hooks/useRequest'
import type { ProviderModelOption } from '@/types/api'
import type { AIProvider } from '@/types/models'
import { modelBadges } from '@/utils/modelBadges'

export interface ModelDiscoveryModalProps {
  provider: AIProvider
  onClose: () => void
  /** 导入成功后通知父级刷新供应商（模型列表会变化） */
  onImported: () => void
}

const MODEL_TYPE_LABEL: Record<string, string> = {
  LLM: '文本', IMAGE: '图像', VIDEO: '视频', TTS: '语音', BGM: '音乐',
}

/**
 * 获取模型弹窗：拉取供应商可用模型（live 实时 / static 内置清单），勾选批量导入为 AIModel。
 * 已导入项（在 existing 中）checkbox 禁用 + 置灰标「已导入」；导入幂等，重复导入进 skipped。
 */
export function ModelDiscoveryModal({ provider, onClose, onImported }: ModelDiscoveryModalProps) {
  const { message } = App.useApp()
  const [selected, setSelected] = useState<string[]>([])
  // 本地并入已导入的 model_name：导入成功后立即置灰，不必重开弹窗
  const [importedLocal, setImportedLocal] = useState<string[]>([])
  const [importing, setImporting] = useState(false)

  const request = useRequest(() => gatewayApi.providerModels(provider.id), [provider.id])
  const data = request.data
  // existing（后端已导入）+ importedLocal（本次会话已导入）合并成去重集合
  const existingSet = new Set([...(data?.existing ?? []), ...importedLocal])
  const models = data?.models ?? []
  const available = models.filter((m) => !existingSet.has(m.model_name))

  // 数据到位后默认全选未导入项；导入成功后重置为剩余未导入项
  useEffect(() => {
    if (data) setSelected(available.map((m) => m.model_name))
    // available 随导入变化，但只在 data 首次到位 / 导入后重算，避免勾选被覆盖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  const source = data?.source
  const columns: ColumnsType<ProviderModelOption> = [
    { title: '模型标识', dataIndex: 'model_name', render: (v: string) => <span className="sp-mono">{v}</span> },
    { title: '显示名称', dataIndex: 'display_name' },
    { title: '类型', dataIndex: 'model_type', width: 80, render: (v: string) => MODEL_TYPE_LABEL[v] ?? v },
    {
      title: '标签', width: 200,
      render: (_, record) => {
        const badges = modelBadges(record, { showType: false })
        if (!badges.length) return <span className="sp-muted">—</span>
        return (
          <Space size={4} wrap>
            {badges.map((badge) => (
              <span
                key={badge.kind}
                className={`sp-prov__badge is-${badge.kind}`}
                title={badge.kind === 'free' ? '供应商侧不收费' : undefined}
              >
                {badge.label}
              </span>
            ))}
          </Space>
        )
      },
    },
    {
      title: '状态', width: 110,
      render: (_, record) => existingSet.has(record.model_name)
        ? <Tag>已导入</Tag>
        : <Tag color="success">可导入</Tag>,
    },
  ]

  const doImport = async () => {
    if (!selected.length) return
    setImporting(true)
    try {
      const result = await gatewayApi.importProviderModels(provider.id, selected)
      const importedCount = result.imported.length
      const skippedCount = result.skipped.length
      message.success(`已导入 ${importedCount} 个，跳过 ${skippedCount} 个（已存在）`)
      setImportedLocal((prev) => [...prev, ...result.imported])
      setSelected((prev) => prev.filter((name) => !result.imported.includes(name)))
      onImported()
      if (!result.imported.length && skippedCount) message.info('所选模型均已存在，未新增')
    } catch (e) {
      message.error(getErrorMessage(e, '导入失败'))
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal
      open
      title={<Space>获取模型 · {provider.name}{source && <Tag color={source === 'live' ? 'success' : 'default'}>{source === 'live' ? '实时拉取' : '内置清单'}</Tag>}</Space>}
      okText={selected.length ? `导入所选（${selected.length}）` : '导入所选'}
      okButtonProps={{ disabled: !selected.length, loading: importing, icon: <CloudDownloadOutlined /> }}
      onOk={doImport}
      onCancel={onClose}
      cancelText="取消"
      width={760}
    >
      {request.loading && !data ? (
        <PageLoading />
      ) : request.error ? (
        <Empty description={getErrorMessage(request.error, '获取模型失败，请稍后重试')} />
      ) : !models.length ? (
        <Empty description="该供应商暂无可拉取的模型" />
      ) : (
        <>
          <p className="sp-muted" style={{ marginTop: 0 }}>
            <ApartmentOutlined /> 已导入 {existingSet.size} 个 · 可导入 {available.length} 个。勾选后导入为本供应商的可用模型。
          </p>
          <Table<ProviderModelOption>
            rowKey="model_name"
            size="small"
            columns={columns}
            dataSource={models}
            pagination={models.length > 10 ? { pageSize: 10, showSizeChanger: false } : false}
            rowSelection={{
              selectedRowKeys: selected,
              onChange: (keys) => setSelected(keys as string[]),
              getCheckboxProps: (record) => ({ disabled: existingSet.has(record.model_name) }),
            }}
            rowClassName={(record) => (existingSet.has(record.model_name) ? 'is-imported' : '')}
            locale={{ emptyText: '没有可用模型' }}
          />
        </>
      )}
    </Modal>
  )
}

export default ModelDiscoveryModal
