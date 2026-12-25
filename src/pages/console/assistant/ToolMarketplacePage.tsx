import { DownloadOutlined, FileTextOutlined, ReloadOutlined, StarOutlined, ToolOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Col, Empty, Input, Modal, Rate, Row, Select, Space, Tag, Typography } from 'antd'
import { isAxiosError } from 'axios'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toolApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { rememberToolCategories } from '@/components/assistant/labels'
import { EmptyState } from '@/components/ui/EmptyState'
import { Markdown } from '@/components/ui/Markdown'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { MarketplaceTool } from '@/types/assistant'

/**
 * 工具市场：verified OFFICIAL 目录 + 评分/安装聚合。
 * 安装是复制式副本（源更新/下架不追溯）；评分 upsert，不能评自己的工具。
 */
export default function ToolMarketplacePage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState<string[]>([])
  const market = useRequest(
    () => toolApi.marketplace({ category: category || undefined, q: query || undefined }),
    [category, query],
  )
  const enabled = market.data?.enabled !== false
  const [installingId, setInstallingId] = useState<number | null>(null)
  const [docsTarget, setDocsTarget] = useState<MarketplaceTool | null>(null)
  const [docs, setDocs] = useState('')
  const [docsLoading, setDocsLoading] = useState(false)
  const [docsError, setDocsError] = useState('')
  const [rateTarget, setRateTarget] = useState<MarketplaceTool | null>(null)
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [ratingSaving, setRatingSaving] = useState(false)

  useEffect(() => {
    if (market.data?.tools) rememberToolCategories(market.data.tools)
  }, [market.data])

  // 分类选项按已加载条目累积：筛选后响应收窄也不会丢掉其他分类入口；
  // 集合未变化时返回原数组，避免刷新数据把已打开的下拉重置关闭
  useEffect(() => {
    const loaded = (market.data?.tools ?? []).map((t) => t.category).filter(Boolean)
    // oxlint-disable-next-line react/set-state-in-effect -- 已加载工具分类变化时累积分类选项（外部数据同步，集合未变返回原数组）
    setCategories((prev) => {
      const next = [...new Set([...prev, ...loaded])].sort((a, b) => a.localeCompare(b, 'zh-CN'))
      return next.length === prev.length && next.every((value, i) => value === prev[i]) ? prev : next
    })
  }, [market.data])

  const isOwn = (tool: MarketplaceTool) => tool.mine || tool.handler_code != null

  const install = async (tool: MarketplaceTool) => {
    setInstallingId(tool.id)
    try {
      const res = await toolApi.install(tool.id)
      if (res.installed) {
        message.success('已安装副本；请到「我的工具」启用后使用')
      } else {
        message.info('你已安装过该工具，请在「我的工具」中查看')
      }
      await market.refresh(true)
    } catch (e) {
      if (isAxiosError(e) && e.response?.status === 409) {
        message.error(`${getErrorMessage(e, '安装失败')}（可先在「我的工具」中给同名工具改名后再安装）`)
      } else {
        message.error(getErrorMessage(e, '安装失败'))
      }
    } finally {
      setInstallingId(null)
    }
  }

  const openDocs = async (tool: MarketplaceTool) => {
    setDocsTarget(tool)
    setDocs('')
    setDocsError('')
    setDocsLoading(true)
    try {
      const res = await toolApi.docs(tool.id)
      setDocs(res.doc)
    } catch (e) {
      setDocsError(getErrorMessage(e, '文档加载失败'))
    } finally {
      setDocsLoading(false)
    }
  }

  const openRate = (tool: MarketplaceTool) => {
    setRateTarget(tool)
    setRating(tool.my_rating ?? 5)
    setComment('')
  }

  const submitRating = async () => {
    if (!rateTarget) return
    if (rating < 1) {
      message.error('请选择 1-5 星')
      return
    }
    setRatingSaving(true)
    try {
      const res = await toolApi.rate(rateTarget.id, { rating, comment: comment.trim() })
      message.success(`已评分 ${res.rating} 星；当前均分 ${res.avg_rating ?? '暂无'}`)
      setRateTarget(null)
      await market.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '评分失败'))
    } finally {
      setRatingSaving(false)
    }
  }

  const rows = useMemo(() => market.data?.tools ?? [], [market.data])

  return (
    <>
      <PageHeader
        title="工具市场"
        subtitle="已验证官方工具的公开目录；安装为复制式副本（源更新/下架不追溯），评分每人一条、可覆盖"
        extra={
          <Space wrap>
            <Button icon={<ToolOutlined />} onClick={() => { void navigate('/settings?tab=tools&sub=mine') }}>
              我的工具
            </Button>
            {isAdmin && <Button onClick={() => { void navigate('/admin?tab=tool-reviews') }}>审核工作台</Button>}
            <Button icon={<ReloadOutlined />} onClick={() => void market.refresh(true)}>
              刷新
            </Button>
          </Space>
        }
      >
        <div className="sp-toolbar" style={{ marginTop: 12 }}>
          <Input.Search
            allowClear
            placeholder="搜索工具名或描述"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onSearch={(value) => setQuery(value.trim())}
            style={{ maxWidth: 320 }}
            aria-label="搜索工具"
          />
          <Select
            allowClear
            placeholder="全部分类"
            value={category || undefined}
            onChange={(value) => setCategory(value ?? '')}
            style={{ minWidth: 180 }}
            aria-label="按分类过滤"
            options={categories.map((c) => ({ value: c, label: c }))}
          />
          <span className="sp-muted" style={{ fontSize: 13 }}>
            共 {rows.length} 个工具
          </span>
        </div>
      </PageHeader>

      {market.error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`加载失败：${getErrorMessage(market.error, '网络异常')}`}
          action={<Button size="small" onClick={() => void market.refresh()}>重试</Button>}
        />
      )}

      {!enabled && market.data !== undefined ? (
        <Card variant="outlined">
          <EmptyState
            title="工具市场未启用"
            description="市场与审核流复用 ENABLE_TOOL_REGISTRY 开关；后端开启后，这里会列出已验证的官方工具。"
            icon={<ToolOutlined />}
          />
        </Card>
      ) : rows.length === 0 && !market.loading ? (
        <Card variant="outlined">
          <Empty description={query || category ? '没有匹配的工具' : '市场暂无已验证的官方工具'} />
        </Card>
      ) : (
        <Row gutter={[16, 16]}>
          {rows.map((tool) => (
            <Col key={tool.id} xs={24} md={12} xl={8}>
              <Card
                variant="outlined"
                style={{ height: '100%' }}
                title={
                  <Space size={6} wrap>
                    <span className="sp-mono">{tool.tool_name}</span>
                    <Tag color="success">已验证</Tag>
                    {tool.has_docs && <Tag color="blue">含参数文档</Tag>}
                  </Space>
                }
                actions={[
                  <Button key="docs" type="link" icon={<FileTextOutlined />} onClick={() => void openDocs(tool)}>
                    使用文档
                  </Button>,
                  <Button
                    key="install"
                    type="link"
                    icon={<DownloadOutlined />}
                    loading={installingId === tool.id}
                    onClick={() => void install(tool)}
                  >
                    安装
                  </Button>,
                  <Button
                    key="rate"
                    type="link"
                    icon={<StarOutlined />}
                    disabled={isOwn(tool)}
                    onClick={() => openRate(tool)}
                  >
                    评分
                  </Button>,
                ]}
              >
                <Typography.Paragraph type="secondary" ellipsis={{ rows: 3, tooltip: tool.description }} style={{ minHeight: 60 }}>
                  {tool.description}
                </Typography.Paragraph>
                <Space size={8} wrap style={{ marginBottom: 8 }}>
                  {tool.category && <Tag>{tool.category}</Tag>}
                  {tool.my_rating != null && <Tag color="purple">我的评分 {tool.my_rating} 星</Tag>}
                </Space>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Rate disabled allowHalf value={Number(tool.avg_rating ?? 0)} style={{ fontSize: 13 }} />
                  <span className="sp-num" style={{ fontSize: 12 }}>
                    {tool.avg_rating ?? '暂无评分'}
                  </span>
                  <span className="sp-muted" style={{ fontSize: 12 }}>
                    （{tool.rating_count} 人评分）
                  </span>
                </div>
                <div className="sp-muted" style={{ fontSize: 12, marginTop: 4 }}>
                  已安装 {tool.install_count} 次
                  {isOwn(tool) && ' · 你自己发布的工具，不能自评'}
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      <Modal
        open={docsTarget != null}
        title={`使用文档：${docsTarget?.tool_name ?? ''}`}
        width={720}
        footer={<Button onClick={() => setDocsTarget(null)}>关闭</Button>}
        onCancel={() => setDocsTarget(null)}
        destroyOnHidden
      >
        {docsLoading && <Typography.Paragraph type="secondary">正在加载文档…</Typography.Paragraph>}
        {docsError && <Alert type="error" showIcon title={docsError} />}
        {!docsLoading && !docsError && <Markdown source={docs} />}
      </Modal>

      <Modal
        open={rateTarget != null}
        title={`评分：${rateTarget?.tool_name ?? ''}`}
        width={480}
        okText="提交评分"
        cancelText="取消"
        confirmLoading={ratingSaving}
        onOk={() => void submitRating()}
        onCancel={() => setRateTarget(null)}
        destroyOnHidden
      >
        <div style={{ marginBottom: 12 }}>
          <Rate value={rating} onChange={setRating} allowClear={false} aria-label="评分星级" />
          <span className="sp-num" style={{ marginLeft: 10 }}>{rating} 星</span>
        </div>
        <Input.TextArea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="评论（可选，≤200 字；置空并重新提交即撤评）"
          maxLength={200}
          showCount
          autoSize={{ minRows: 3, maxRows: 6 }}
          aria-label="评分评论"
        />
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 12 }}
          title="每个工具只保留你的一条评分"
          description="重复提交会覆盖旧评分与评论；作者不能评价自己的工具。"
        />
      </Modal>
    </>
  )
}
