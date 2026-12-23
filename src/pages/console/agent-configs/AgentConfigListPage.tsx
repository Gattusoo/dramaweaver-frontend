import { CopyOutlined, DeleteOutlined, EditOutlined, ExperimentOutlined, PlusOutlined } from '@ant-design/icons'
import { App, Button, Card, Skeleton, Space, Tag, Tooltip } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { agentConfigApi } from '@/api/resources'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import type { AgentConfig, AIModel } from '@/types/models'
import { AUDIT_MODE_LABEL, REDO_GRANULARITY_LABEL, timeAgo } from '@/utils/labels'

export default function AgentConfigListPage() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { data = [], loading, refresh } = useRequest(() => agentConfigApi.list())
  const [deleting, setDeleting] = useState<AgentConfig | null>(null)
  const [cloningId, setCloningId] = useState<number>()
  // 配方读侧已嵌套 AIModel，无需再查模型列表
  const modelName = (m: AIModel | null) => (m ? m.display_name || m.model_name : '不使用')

  const clone = async (cfg: AgentConfig) => {
    setCloningId(cfg.id)
    try {
      const copy = await agentConfigApi.clone(cfg.id)
      message.success('已克隆，正在打开新配方')
      void navigate(`/agent-configs/${copy.id}`)
    } catch (e) {
      message.error(getErrorMessage(e, '克隆失败'))
    } finally {
      setCloningId(undefined)
    }
  }

  const remove = async () => {
    if (!deleting) return
    try {
      await agentConfigApi.remove(deleting.id)
      message.success('已删除')
      setDeleting(null)
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '删除失败'))
    }
  }

  return (
    <>
      <PageHeader
        title="智能体配置"
        subtitle="配方 = 模型选择 + 降级链 + Prompt 模板 + 默认审核/重做策略"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { void navigate('/agent-configs/new') }}>
            新建配方
          </Button>
        }
      />
      {loading && data.length === 0 ? (
        <div className="sp-card-grid">
          {[0, 1, 2].map((i) => (
            <Card key={i} variant="outlined">
              <Skeleton active />
            </Card>
          ))}
        </div>
      ) : data.length === 0 ? (
        <Card variant="outlined">
          <EmptyState icon={<ExperimentOutlined />} title="暂无配方" description="新建一个配方，或克隆模板开始" actionText="新建配方" onAction={() => { void navigate('/agent-configs/new') }} />
        </Card>
      ) : (
        <div className="sp-card-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
          {data.map((cfg) => (
            <Card
              key={cfg.id}
              variant="outlined"
              title={
                <Space size={8}>
                  <span>{cfg.name}</span>
                  {cfg.is_template && <Tag color="cyan">模板</Tag>}
                </Space>
              }
              actions={[
                <Button key="edit" type="text" icon={<EditOutlined />} onClick={() => { void navigate(`/agent-configs/${cfg.id}`) }}>
                  编辑
                </Button>,
                <Button key="clone" type="text" icon={<CopyOutlined />} loading={cloningId === cfg.id} onClick={() => { void clone(cfg) }}>
                  克隆
                </Button>,
                <Tooltip key="del" title={cfg.is_template ? '模板配方不可删除，可克隆后修改' : undefined}>
                  <Button type="text" danger icon={<DeleteOutlined />} disabled={cfg.is_template} onClick={() => setDeleting(cfg)}>
                    删除
                  </Button>
                </Tooltip>,
              ]}
            >
              <p className="sp-muted" style={{ marginTop: 0, minHeight: 44 }}>
                {cfg.description || '暂无描述'}
              </p>
              <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', margin: 0, fontSize: 13 }}>
                <dt className="sp-muted">LLM</dt>
                <dd style={{ margin: 0 }}>{modelName(cfg.llm_model)}</dd>
                <dt className="sp-muted">TTS</dt>
                <dd style={{ margin: 0 }}>{modelName(cfg.tts_model)}</dd>
                <dt className="sp-muted">图像 / 视频</dt>
                <dd style={{ margin: 0 }}>
                  {modelName(cfg.image_model)} / {modelName(cfg.video_model)}
                </dd>
                <dt className="sp-muted">策略</dt>
                <dd style={{ margin: 0 }}>
                  {AUDIT_MODE_LABEL[cfg.default_audit_mode]} · {REDO_GRANULARITY_LABEL[cfg.default_redo_granularity]}
                </dd>
              </dl>
              <div className="sp-muted" style={{ fontSize: 12, marginTop: 12 }}>
                创建于 {timeAgo(cfg.created_at)}
              </div>
            </Card>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        danger
        title="删除配方"
        okText="删除"
        content={<p style={{ margin: 0 }}>删除「{deleting?.name}」后，使用该配方的短剧需重新选择配方。</p>}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </>
  )
}
