import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { App, Button, Card, Input, Rate, Segmented, Select, Space, Table, Tag, Tooltip, Typography, type TableColumnsType } from 'antd'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { inspirationApi } from '@/api/inspiration'
import { playsApi } from '@/api/plays'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { EmptyState } from '@/components/ui/EmptyState'
import LoginPrompt from '@/components/ui/LoginPrompt'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageLoading } from '@/components/ui/PageLoading'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { Inspiration, InspirationCategory, InspirationSource } from '@/types/inspiration'
import { canWritePlay } from '@/utils/permissions'
import InspirationFormModal from './InspirationFormModal'
import {
  CATEGORY_OPTIONS,
  CATEGORY_TAG,
  SCOPE_OPTIONS,
  filterInspirations,
  formatTime,
  isInspirationScope,
  type InspirationScope,
} from './meta'
import './inspirations.css'

type PlaySelectValue = number | 'all'

/**
 * 灵感库（/inspirations）：跨会话复用的创意素材。
 * URL 驱动 ?play=<id>&scope=all|play|global；列表全量拉取后客户端按 scope/play/category/q 过滤并排序。
 * 权限与后端 InspirationViewSet 一致：GLOBAL 新建仅管理员，PLAY 级新建需 canWritePlay 或管理员；
 * 已有条目按创建者本人 / GLOBAL 管理员 / PLAY 级 canWritePlay 维护（管理员对他人 PLAY 级无绕过）。
 */
export default function InspirationsPage() {
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [searchParams, setSearchParams] = useSearchParams()
  const [category, setCategory] = useState<InspirationCategory | 'all'>('all')
  const [keyword, setKeyword] = useState('')
  const [formTarget, setFormTarget] = useState<Inspiration | 'new' | null>(null)

  const rawScope = searchParams.get('scope')
  const scope: InspirationScope = isInspirationScope(rawScope) ? rawScope : 'all'
  const rawPlay = searchParams.get('play')
  const playId = rawPlay !== null && /^\d+$/.test(rawPlay) ? Number(rawPlay) : null

  // 灵感库 REST 需登录；未登录时不发请求，渲染既有登录提示（点击唤起 AuthModal 浮层）
  const inspirations = useRequest(() => inspirationApi.list(), [token], { manual: !token })
  const plays = useRequest(() => playsApi.list(), [token], { manual: !token })

  const playById = useMemo(() => new Map((plays.data ?? []).map((p) => [p.id, p])), [plays.data])
  const creatablePlays = useMemo(
    () => (plays.data ?? []).filter((p) => isAdmin || canWritePlay(user, p)),
    [plays.data, isAdmin, user],
  )
  const playsReady = plays.data !== undefined || !plays.loading
  const playIdCreatable = playId !== null && (isAdmin || creatablePlays.some((p) => p.id === playId))
  // 新建入口按当前视图判定：新条目必须落在当前视图可见范围内（全局视图仅管理员可建；指定短剧视图需对该剧可写或为管理员）
  let createBlockedReason = ''
  if (!playsReady) {
    createBlockedReason = '正在加载短剧列表…'
  } else if (scope === 'global') {
    if (!isAdmin) createBlockedReason = '仅平台管理员可创建全局灵感；请切换到全部或本剧视图新建短剧灵感'
  } else if (scope === 'play' && playId === null) {
    createBlockedReason = '请先选择短剧'
  } else if (playId !== null) {
    if (!playIdCreatable) createBlockedReason = '你对当前短剧没有写权限；请切换到可写的短剧或全部视图'
  } else if (!isAdmin && creatablePlays.length === 0) {
    createBlockedReason = '你还没有可写的短剧（需为 owner 或 editor）'
  }
  const canOpenCreate = createBlockedReason === ''
  // 全局视图新建默认「全局灵感」（仅管理员能打开）；其它视图带入 URL 短剧（可建时）；null 交给弹窗回退
  const newDefaultPlay: number | 'global' | null =
    scope === 'global' ? 'global' : playId !== null && playIdCreatable ? playId : null

  const scopedRows = useMemo(
    () => filterInspirations(inspirations.data ?? [], { scope, playId, category: 'all', keyword: '' }),
    [inspirations.data, scope, playId],
  )
  const visibleRows = useMemo(
    () => filterInspirations(inspirations.data ?? [], { scope, playId, category, keyword }),
    [inspirations.data, scope, playId, category, keyword],
  )

  const playOptions = useMemo(() => {
    const options: { value: PlaySelectValue; label: string }[] = [{ value: 'all', label: '全部短剧' }]
    for (const p of plays.data ?? []) options.push({ value: p.id, label: p.title })
    if (playId !== null && !playById.has(playId)) options.push({ value: playId, label: `短剧 #${playId}` })
    return options
  }, [plays.data, playId, playById])

  const writeParams = (patch: { play?: number | null; scope?: InspirationScope }) => {
    const next = new URLSearchParams(searchParams)
    if ('play' in patch) {
      if (patch.play == null) next.delete('play')
      else next.set('play', String(patch.play))
    }
    if (patch.scope !== undefined) next.set('scope', patch.scope)
    setSearchParams(next, { replace: true })
  }

  const changePlay = (value: PlaySelectValue) => {
    if (value === 'all') {
      // 「本剧」视图没有短剧上下文时退回全部，避免停留在无效组合
      writeParams(scope === 'play' ? { play: null, scope: 'all' } : { play: null })
    } else {
      writeParams({ play: value })
    }
  }

  // 与后端 _check_write 一致：创建者本人直接允许；GLOBAL 仅管理员；PLAY 级按 canWritePlay（管理员无绕过）
  const canMaintain = (insp: Inspiration): boolean => {
    if (!user) return false
    if (insp.user === user.id) return true
    if (insp.play === null) return isAdmin
    return canWritePlay(user, playById.get(insp.play))
  }
  const deniedReason = (insp: Inspiration): string => {
    if (insp.play === null) return '仅创建者本人或平台管理员可维护全局灵感'
    if (insp.user === user?.id) return ''
    if (isAdmin) return '管理员只能维护自己创建的短剧灵感；其余请由创建者本人或本剧可写成员操作'
    return '只读成员不能维护灵感；仅创建者本人或本剧 owner/editor 可维护'
  }

  // useRequest.refresh 吞掉异常并返回 undefined：写操作成功但随后刷新失败时要给可见提示，避免保留旧行误导用户
  const refreshList = async (failureTip: string) => {
    const refreshed = await inspirations.refresh(true)
    if (refreshed === undefined) message.warning(failureTip)
    return refreshed
  }

  const removeInspiration = async (insp: Inspiration) => {
    try {
      await inspirationApi.remove(insp.id)
      message.success('灵感已删除')
      await refreshList('灵感已删除，但列表刷新失败，请点击“刷新”重试')
    } catch (e) {
      // 403/404：提示错误且不移除条目（不刷新、不本地删除）；rethrow 让确认弹层保持打开
      message.error(getErrorMessage(e, '删除失败'))
      throw e
    }
  }

  const columns: TableColumnsType<Inspiration> = [
    {
      title: '内容',
      dataIndex: 'content',
      render: (v: string) => (
        <Typography.Paragraph ellipsis={{ rows: 3, tooltip: v }} style={{ margin: 0, maxWidth: 420 }}>
          {v}
        </Typography.Paragraph>
      ),
    },
    {
      title: '分类',
      dataIndex: 'category',
      width: 96,
      render: (v: InspirationCategory) => {
        const meta = CATEGORY_TAG[v]
        return meta.color ? <Tag color={meta.color}>{meta.label}</Tag> : <Tag>{meta.label}</Tag>
      },
    },
    {
      title: '来源',
      dataIndex: 'source',
      width: 104,
      render: (v: InspirationSource) => (v === 'agent' ? <Tag color="purple">助手沉淀</Tag> : <Tag>手动</Tag>),
    },
    {
      title: '评分',
      dataIndex: 'rating',
      width: 128,
      render: (v: number) => (
        <span className="sp-insp-rating" aria-label={`评分 ${v}`}>
          <Rate disabled count={5} value={v} />
          <span className="sp-num">{v}</span>
        </span>
      ),
    },
    {
      title: '使用次数',
      dataIndex: 'used_count',
      width: 92,
      align: 'right',
      render: (v: number) => (
        <Tooltip title="使用次数由灵感检索/推荐自动累计，只读">
          <span className="sp-num">{v}</span>
        </Tooltip>
      ),
    },
    {
      title: '所属',
      dataIndex: 'play',
      width: 148,
      render: (play: number | null) =>
        play === null ? (
          <Tag color="purple">全局</Tag>
        ) : (
          <Tag color="blue">{playById.get(play)?.title ?? `短剧 #${play}`}</Tag>
        ),
    },
    {
      title: '创建 / 更新',
      key: 'time',
      width: 152,
      render: (_, r) => (
        <div className="sp-insp-time">
          <span className="sp-num">{formatTime(r.created_at)}</span>
          <span className="sp-num sp-muted">{formatTime(r.updated_at)}</span>
        </div>
      ),
    },
    {
      title: '操作',
      key: 'op',
      width: 140,
      fixed: 'right',
      render: (_, r) => {
        const editable = canMaintain(r)
        const reason = deniedReason(r)
        return (
          <Space size={0}>
            <Tooltip title={editable ? undefined : reason}>
              <span>
                <Button type="link" size="small" icon={<EditOutlined />} disabled={!editable} onClick={() => setFormTarget(r)}>
                  编辑
                </Button>
              </span>
            </Tooltip>
            <Tooltip title={editable ? undefined : reason}>
              <span>
                <AsyncPopconfirm
                  title="删除灵感"
                  description="删除后不可恢复，确定删除这条灵感吗？"
                  okText="删除"
                  cancelText="取消"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => removeInspiration(r)}
                >
                  <Button type="link" size="small" danger icon={<DeleteOutlined />} disabled={!editable}>
                    删除
                  </Button>
                </AsyncPopconfirm>
              </span>
            </Tooltip>
          </Space>
        )
      },
    },
  ]

  if (!token || !user) {
    return <LoginPrompt title="灵感库" description="登录后查看与管理全局灵感和你参与短剧的灵感条目。" />
  }

  const loading = inspirations.loading && !inspirations.data
  const failed = !loading && Boolean(inspirations.error) && !inspirations.data
  let emptyNode: React.ReactNode = null
  if (!loading && !failed && scopedRows.length === 0) {
    if (scope === 'global') {
      emptyNode = (
        <EmptyState
          title="还没有全局灵感"
          description="全局灵感对所有创作者可见，仅平台管理员可新建。"
          actionText={isAdmin && canOpenCreate ? '新建全局灵感' : undefined}
          onAction={isAdmin && canOpenCreate ? () => setFormTarget('new') : undefined}
        />
      )
    } else if (scope === 'play' && playId === null) {
      emptyNode = <EmptyState title="请选择短剧" description="选择一部短剧后查看它的灵感条目；也可以切换到全局视图。" />
    } else if (scope === 'play' || playId !== null) {
      emptyNode = (
        <EmptyState
          title="暂无可查看的灵感"
          description="这部短剧还没有灵感，或你不是该短剧成员、无法查看它的灵感。"
          actionText={canOpenCreate ? '新建灵感' : undefined}
          onAction={canOpenCreate ? () => setFormTarget('new') : undefined}
        />
      )
    } else {
      emptyNode = (
        <EmptyState
          title="还没有灵感"
          description="还没有可查看的灵感条目；可以新建短剧灵感或全局灵感。"
          actionText={canOpenCreate ? '新建灵感' : undefined}
          onAction={canOpenCreate ? () => setFormTarget('new') : undefined}
        />
      )
    }
  } else if (!loading && !failed && visibleRows.length === 0) {
    emptyNode = (
      <EmptyState
        title="没有符合筛选条件的灵感"
        description="换个分类或关键词试试。"
        actionText="清除筛选"
        onAction={() => {
          setCategory('all')
          setKeyword('')
        }}
      />
    )
  }

  return (
    <>
      <PageHeader
        title="灵感库"
        subtitle="跨会话复用的创意素材：全局灵感全员可读，短剧灵感由本剧成员维护"
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => { void inspirations.refresh(true) }}>
              刷新
            </Button>
            <Tooltip title={canOpenCreate ? undefined : createBlockedReason}>
              <span>
                <Button type="primary" icon={<PlusOutlined />} disabled={!canOpenCreate} onClick={() => setFormTarget('new')}>
                  新建灵感
                </Button>
              </span>
            </Tooltip>
          </Space>
        }
      >
        <div className="sp-toolbar">
          <Segmented
            aria-label="灵感范围"
            value={scope}
            onChange={(value) => {
              if (typeof value === 'string' && isInspirationScope(value)) writeParams({ scope: value })
            }}
            options={SCOPE_OPTIONS}
          />
          <Select<PlaySelectValue>
            aria-label="选择短剧"
            value={playId ?? 'all'}
            onChange={changePlay}
            disabled={scope === 'global'}
            style={{ minWidth: 220 }}
            options={playOptions}
          />
          <Select<InspirationCategory | 'all'>
            aria-label="按分类筛选"
            value={category}
            onChange={setCategory}
            style={{ minWidth: 140 }}
            options={[{ value: 'all', label: '全部分类' }, ...CATEGORY_OPTIONS]}
          />
          <Input
            aria-label="搜索灵感"
            className="sp-insp-search"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索内容或分类（如 plot_twist）"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <span className="sp-muted" style={{ fontSize: 13 }}>
            共 {visibleRows.length} 条
          </span>
        </div>
      </PageHeader>

      <Card variant="outlined">
        {loading ? (
          <PageLoading />
        ) : failed ? (
          <EmptyState
            title="灵感加载失败"
            description={getErrorMessage(inspirations.error, '请稍后重试')}
            actionText="重试"
            onAction={() => { void inspirations.refresh(true) }}
          />
        ) : emptyNode ?? (
          <Table<Inspiration>
            rowKey="id"
            size="middle"
            columns={columns}
            dataSource={visibleRows}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            scroll={{ x: 1110 }}
          />
        )}
      </Card>

      {formTarget !== null && (
        <InspirationFormModal
          key={formTarget === 'new' ? 'new' : `edit-${formTarget.id}`}
          target={formTarget}
          user={user}
          plays={plays.data ?? []}
          defaultPlay={newDefaultPlay}
          onCancel={() => setFormTarget(null)}
          onSaved={() => refreshList('已保存，但列表刷新失败，请点击“刷新”重试')}
        />
      )}
    </>
  )
}
