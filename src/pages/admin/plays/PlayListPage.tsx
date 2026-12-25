import { CloudUploadOutlined, DownOutlined, ImportOutlined, PlusOutlined, SearchOutlined, VideoCameraOutlined } from '@ant-design/icons'
import { Button, Checkbox, Dropdown, Input, Segmented, Space } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { playsApi } from '@/api/plays'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { WorkCard, WorkCardSkeleton } from '@/components/work/WorkCard'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import { canWritePlay } from '@/utils/permissions'
import { getStatusMeta, isPausedStatus } from '@/utils/statusMap'
import { ImportPlayModal } from './ImportPlayModal'
import { MyInvitationsCard } from './MyInvitationsCard'
import { PlayQueueView } from './PlayQueueView'

const STATUS_FILTERS = [
  'DRAFT',
  'OUTLINING',
  'SCRIPTING',
  'STORYBOARDING',
  'ASSET_GEN',
  'COMPOSING',
  'PAUSED_AT_OUTLINE',
  'PAUSED_AT_SCRIPT',
  'PAUSED_AT_ASSETS',
  'COMPLETED',
  'PUBLISHED',
].map((s) => ({ value: s, label: getStatusMeta(s).label }))

type SortKey = 'updated' | 'created' | 'title'
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'updated', label: '最近更新' },
  { value: 'created', label: '最近创建' },
  { value: 'title', label: '按标题' },
]

/** 全文搜索：标题、简介、类型都参与匹配 */
function matchesSearch(p: { title: string; synopsis?: string; genre?: string }, q: string): boolean {
  const lower = q.toLowerCase()
  return (
    p.title.toLowerCase().includes(lower) ||
    (p.synopsis ?? '').toLowerCase().includes(lower) ||
    (p.genre ?? '').toLowerCase().includes(lower)
  )
}

/** 作品页：view=all 作品墙 / view=queue 状态队列，同一份 playsApi.list() 数据；队列视图 15s 轮询 */
export default function PlayListPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const user = useAuthStore((s) => s.user)
  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [genreFilter, setGenreFilter] = useState<string[]>([])
  const [sort, setSort] = useState<SortKey>('updated')
  const [importOpen, setImportOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)

  const rawView = searchParams.get('view')
  const view = rawView === 'queue' ? 'queue' : 'all'
  const isQueue = view === 'queue'

  // 搜索防抖 300ms
  const [searchQuery, setSearchQuery] = useState('')
  useEffect(() => {
    const t = window.setTimeout(() => setSearchQuery(keyword.trim()), 300)
    return () => window.clearTimeout(t)
  }, [keyword])

  // 仅队列视图开启 15s 轮询；作品墙与队列共用同一次列表请求
  const { data, loading } = useRequest(() => playsApi.list(), [], isQueue ? { pollInterval: 15_000 } : {})

  // 类型选项：从用户实际作品的 genre 动态聚合 + 计数（不用预设 GENRES 常量，避免漏掉用户自定义类型）
  const genreOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of data ?? []) {
      if (p.genre) counts.set(p.genre, (counts.get(p.genre) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([genre, count]) => ({ value: genre, label: `${genre} (${count})` }))
  }, [data])

  // 搜索 + 类型筛选：两种视图共用；队列按状态分组，状态多选只在作品墙生效
  const basePlays = useMemo(() => {
    let result = data ?? []
    if (searchQuery) result = result.filter((p) => matchesSearch(p, searchQuery))
    if (genreFilter.length > 0) result = result.filter((p) => p.genre && genreFilter.includes(p.genre))
    return result
  }, [data, searchQuery, genreFilter])

  // 作品墙：状态多选 + 排序；待拍板（审核暂停）排最前
  const plays = useMemo(() => {
    let result = basePlays
    if (!isQueue && statusFilter.length > 0) result = result.filter((p) => statusFilter.includes(p.status))
    const compare = (a: (typeof result)[number], b: (typeof result)[number]) => {
      if (sort === 'created') return +new Date(b.created_at) - +new Date(a.created_at)
      if (sort === 'title') return a.title.localeCompare(b.title, 'zh-CN')
      return +new Date(b.updated_at) - +new Date(a.updated_at)
    }
    return [...result].sort((a, b) => Number(isPausedStatus(b.status)) - Number(isPausedStatus(a.status)) || compare(a, b))
  }, [basePlays, statusFilter, sort, isQueue])

  const totalCount = data?.length ?? 0
  const pendingCount = useMemo(() => (data ?? []).filter((p) => isPausedStatus(p.status)).length, [data])
  const hasFilter = Boolean(searchQuery || genreFilter.length > 0 || (!isQueue && statusFilter.length > 0))
  const activeFilterCount = genreFilter.length + (!isQueue ? statusFilter.length + (sort !== 'updated' ? 1 : 0) : 0)

  const switchView = (next: 'all' | 'queue') => {
    const params = new URLSearchParams(searchParams)
    params.set('view', next)
    setSearchParams(params, { replace: true })
    if (next === 'queue') setStatusFilter([])
  }

  const filterContent = (
    <div className="sp-filter-panel" onClick={(e) => e.stopPropagation()}>
      {!isQueue && (
        <div className="sp-filter-panel__section">
          <div className="sp-filter-panel__label">状态</div>
          <Checkbox.Group
            value={statusFilter}
            onChange={(values) => setStatusFilter(values as string[])}
            className="sp-filter-panel__group"
          >
            {STATUS_FILTERS.map((s) => (
              <Checkbox key={s.value} value={s.value}>{s.label}</Checkbox>
            ))}
          </Checkbox.Group>
        </div>
      )}
      <div className="sp-filter-panel__section">
        <div className="sp-filter-panel__label">类型（按你的作品聚合）</div>
        {genreOptions.length === 0 ? (
          <p className="sp-filter-panel__empty">暂无类型数据</p>
        ) : (
          <Checkbox.Group
            value={genreFilter}
            onChange={(values) => setGenreFilter(values as string[])}
            className="sp-filter-panel__group"
          >
            {genreOptions.map((g) => (
              <Checkbox key={g.value} value={g.value}>{g.label}</Checkbox>
            ))}
          </Checkbox.Group>
        )}
      </div>
      {!isQueue && (
        <div className="sp-filter-panel__section">
          <div className="sp-filter-panel__label">排序</div>
          <Checkbox.Group
            value={[sort]}
            onChange={(values) => {
              const next = (values as SortKey[]).filter((v) => v !== sort)
              if (next[0]) setSort(next[0])
            }}
            className="sp-filter-panel__group"
          >
            {SORT_OPTIONS.map((s) => (
              <Checkbox key={s.value} value={s.value} checked={sort === s.value}>{s.label}</Checkbox>
            ))}
          </Checkbox.Group>
        </div>
      )}
      {(genreFilter.length > 0 || (!isQueue && (statusFilter.length > 0 || sort !== 'updated'))) && (
        <div className="sp-filter-panel__footer">
          <Button
            type="link"
            size="small"
            onClick={() => {
              setStatusFilter([])
              setGenreFilter([])
              setSort('updated')
            }}
          >
            清空筛选
          </Button>
        </div>
      )}
    </div>
  )

  return (
    <>
      <PageHeader
        title="我的作品"
        subtitle={
          loading
            ? '加载中…'
            : isQueue
              ? `共 ${totalCount} 部 · 按状态分组跟踪进度`
              : hasFilter
                ? `筛选出 ${plays.length} / ${totalCount} 部`
                : `${totalCount} 部${pendingCount > 0 ? ` · ${pendingCount} 部待处理` : ''}`
        }
        extra={
          <Space wrap>
            <Segmented
              aria-label="作品视图"
              value={view}
              onChange={(v) => switchView(v === 'queue' ? 'queue' : 'all')}
              options={[
                { value: 'all', label: '作品墙' },
                { value: 'queue', label: '队列' },
              ]}
            />
            <Button icon={<CloudUploadOutlined />} onClick={() => { void navigate('/publications') }}>
              发布记录
            </Button>
            <Button icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>
              导入
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => { void navigate('/create') }}>
              新建短剧
            </Button>
          </Space>
        }
      >
        <div className="sp-toolbar sp-toolbar--search" role="search">
          <Input
            allowClear
            prefix={<SearchOutlined aria-hidden="true" />}
            placeholder="搜索标题、简介、类型..."
            aria-label="搜索短剧"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="sp-toolbar__search"
          />
          <Dropdown
            open={filterOpen}
            onOpenChange={setFilterOpen}
            trigger={['click']}
            dropdownRender={() => filterContent}
            placement="bottomRight"
          >
            <Button icon={<DownOutlined />} iconPosition="end">
              筛选{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
            </Button>
          </Dropdown>
        </div>
      </PageHeader>

      {isQueue ? (
        <PlayQueueView plays={basePlays} loading={loading} filtering={hasFilter} />
      ) : (
        <>
          <MyInvitationsCard />

          {loading && !data ? (
            <div className="sp-work-grid" aria-busy="true">
              {Array.from({ length: 12 }, (_, i) => (
                <WorkCardSkeleton key={i} />
              ))}
            </div>
          ) : plays.length === 0 ? (
            hasFilter ? (
              <EmptyState title="没有符合条件的短剧" description="试试调整搜索词或筛选条件" icon={<SearchOutlined />} />
            ) : (
              <EmptyState
                title="暂无短剧"
                description="创建第一部短剧，交给智能体完成大纲、剧本到成片的全流程"
                icon={<VideoCameraOutlined />}
                actionText="去创作"
                onAction={() => { void navigate('/create') }}
              />
            )
          ) : (
            <ul className="sp-work-grid">
              {plays.map((p) => (
                <li key={p.id}>
                  <WorkCard
                    play={p}
                    reviewTo={
                      isPausedStatus(p.status) && canWritePlay(user, p)
                        ? `/console/${p.id}?action=review`
                        : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <ImportPlayModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(res) => {
          setImportOpen(false)
          void navigate(`/plays/${res.play_id}`, { state: { imported: true, importedRemote: res.assets_remote } })
        }}
      />
    </>
  )
}
