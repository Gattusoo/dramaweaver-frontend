import { AppstoreOutlined, BarsOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { App, Button, Form, Input, InputNumber, Modal, Pagination, Segmented, Select, Skeleton, Switch } from 'antd'
import { useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { assetLibraryApi } from '@/api/resources'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import type { AssetType, LibraryAsset, LibraryAssetType } from '@/types/models'
import { LIBRARY_TYPE_LABEL, LIBRARY_TYPES } from '@/utils/labels'
import { LibraryCard, typeMetaOf } from './LibraryCard'
import { LibraryDrawer } from './LibraryDrawer'
import { LibraryList } from './LibraryList'
import './assets.css'

/** 表单值：metadata 中的时长/标签平铺为字段；asset_type 可能是后端返回的非内置类型（编辑时原样保留） */
interface FormValues {
  name: string
  asset_type: AssetType
  file_url: string
  thumbnail_url?: string
  duration?: number
  tags?: string[]
  is_public: boolean
}

type Sort = 'new' | 'name' | 'duration'
type View = 'grid' | 'list'
const PAGE_SIZE = 24
const VIEW_KEY = 'sp-library-view'

/**
 * 公共素材库：借鉴 Epidemic Sound / Artlist 的音乐库与 Canva、Eagle 的素材网格。
 * 顶部分类概览（兼作类型筛选）→ 工具栏（搜索、标签、可见性、排序、视图）→ 网格/列表 → 详情抽屉。
 */
export default function AssetLibraryPage() {
  const { message, modal } = App.useApp()
  const [type, setType] = useState<LibraryAssetType | 'ALL'>('ALL')
  const [q, setQ] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [vis, setVis] = useState<'all' | 'public' | 'private'>('all')
  const [sort, setSort] = useState<Sort>('new')
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'))
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState<LibraryAsset | null>(null)
  const [editing, setEditing] = useState<LibraryAsset | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [form] = Form.useForm<FormValues>()
  const { data: all = [], loading, refresh } = useRequest(() => assetLibraryApi.list())

  const counts = useMemo(() => {
    const c = Object.fromEntries(LIBRARY_TYPES.map((t) => [t, 0])) as Record<string, number>
    // 后端可返回 LIBRARY_TYPES 之外的类型（SFX/IMAGE 等）：归入独立桶，不能对未知键做 += 得到 NaN
    for (const a of all) c[a.asset_type] = (c[a.asset_type] ?? 0) + 1
    return c
  }, [all])
  const allTags = useMemo(() => [...new Set(all.flatMap((a) => a.metadata.tags ?? []))].sort(), [all])

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase()
    const list = all.filter(
      (a) =>
        (type === 'ALL' || a.asset_type === type) &&
        (vis === 'all' || a.is_public === (vis === 'public')) &&
        tags.every((t) => a.metadata.tags?.includes(t)) &&
        (!kw || a.name.toLowerCase().includes(kw) || a.metadata.tags?.some((t) => t.toLowerCase().includes(kw))),
    )
    const by: Record<Sort, (x: LibraryAsset, y: LibraryAsset) => number> = {
      new: (x, y) => y.created_at.localeCompare(x.created_at),
      name: (x, y) => x.name.localeCompare(y.name, 'zh-CN'),
      duration: (x, y) => (y.metadata.duration ?? -1) - (x.metadata.duration ?? -1),
    }
    return list.sort(by[sort])
  }, [all, type, vis, tags, q, sort])

  // 筛选变化后页码超界时回到第一页（渲染期计算，不用 effect）
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const curPage = Math.min(page, pageCount)
  const pageItems = filtered.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE)
  const filtering = type !== 'ALL' || !!q.trim() || tags.length > 0 || vis !== 'all'
  const resetFilters = () => {
    setType('ALL')
    setQ('')
    setTags([])
    setVis('all')
    setPage(1)
  }

  const openEditor = (item: LibraryAsset | 'new') => {
    setDetail(null)
    setEditing(item)
    form.resetFields()
    form.setFieldsValue(
      item === 'new'
        ? { asset_type: type === 'ALL' ? 'BGM' : type, is_public: true, tags: [] }
        : { ...item, duration: item.metadata.duration, tags: item.metadata.tags ?? [] },
    )
  }

  const save = async () => {
    const { duration, tags: t, ...values } = await form.validateFields()
    const metadata = { ...(editing && editing !== 'new' ? editing.metadata : {}), duration, tags: t }
    const payload = { ...values, thumbnail_url: values.thumbnail_url ?? '', metadata }
    setSaving(true)
    try {
      if (editing === 'new') await assetLibraryApi.create(payload)
      else if (editing) await assetLibraryApi.update(editing.id, payload)
      message.success('已保存')
      setEditing(null)
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const remove = (item: LibraryAsset) =>
    modal.confirm({
      title: `删除「${item.name}」？`,
      content: '已经引用此素材的成片不受影响，之后的合成将不能再选择它。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await assetLibraryApi.remove(item.id)
          message.success(`已删除「${item.name}」`)
          setDetail(null)
          await refresh(true)
        } catch (e) {
          message.error(getErrorMessage(e, '删除失败'))
        }
      },
    })

  const copy = async (item: LibraryAsset) => {
    try {
      await navigator.clipboard.writeText(item.file_url)
      message.success('已复制文件地址')
    } catch {
      message.error('复制失败，请手动复制')
    }
  }

  const addTag = (t: string) => {
    setTags((list) => (list.includes(t) ? list : [...list, t]))
    setPage(1)
  }
  const handlers = { onOpen: setDetail, onEdit: openEditor, onDelete: remove, onCopy: copy, onTag: addTag }

  return (
    <>
      <PageHeader
        title="公共素材库"
        subtitle="BGM、转场、片头片尾与背景图，可在所有短剧的合成环节复用"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditor('new')}>
            新增素材
          </Button>
        }
      />

      {/* 分类概览：数量一目了然，点击即按类型筛选 */}
      <div className="sp-lib-types" role="group" aria-label="按类型筛选">
        <button type="button" className={`sp-lib-type${type === 'ALL' ? ' is-active' : ''}`} aria-pressed={type === 'ALL'} onClick={() => (setType('ALL'), setPage(1))}>
          <span className="sp-lib-type__icon sp-lib-type__icon--all" aria-hidden="true">
            <AppstoreOutlined />
          </span>
          <span className="sp-lib-type__text">
            <span className="sp-lib-type__label">全部素材</span>
            <span className="sp-lib-type__desc">所有类型</span>
          </span>
          <span className="sp-lib-type__count sp-num">{all.length}</span>
        </button>
        {LIBRARY_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={`sp-lib-type${type === t ? ' is-active' : ''}`}
            style={{ '--sp-type': typeMetaOf(t).color } as React.CSSProperties}
            aria-pressed={type === t}
            onClick={() => (setType(t), setPage(1))}
          >
            <span className="sp-lib-type__icon" aria-hidden="true">
              {typeMetaOf(t).icon}
            </span>
            <span className="sp-lib-type__text">
              <span className="sp-lib-type__label">{LIBRARY_TYPE_LABEL[t]}</span>
              <span className="sp-lib-type__desc">{typeMetaOf(t).desc}</span>
            </span>
            <span className="sp-lib-type__count sp-num">{counts[t]}</span>
          </button>
        ))}
      </div>

      <section className="sp-panel" aria-label="素材列表">
        <div className="sp-filterbar">
          <Input
            allowClear
            prefix={<SearchOutlined aria-hidden="true" />}
            placeholder="搜索名称或标签"
            aria-label="搜索素材"
            value={q}
            onChange={(e) => (setQ(e.target.value), setPage(1))}
            className="sp-filterbar__search"
          />
          <Select
            mode="multiple"
            allowClear
            placeholder="标签"
            aria-label="按标签筛选"
            value={tags}
            onChange={(v) => (setTags(v), setPage(1))}
            options={allTags.map((t) => ({ value: t, label: t }))}
            maxTagCount="responsive"
            className="sp-filterbar__tags"
          />
          <Select
            aria-label="可见性"
            value={vis}
            onChange={(v) => (setVis(v), setPage(1))}
            options={[
              { value: 'all', label: '全部可见性' },
              { value: 'public', label: '全局可用' },
              { value: 'private', label: '仅自己' },
            ]}
            style={{ width: 128 }}
          />
          <div className="sp-filterbar__spacer" />
          <Select
            aria-label="排序"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'new', label: '最新添加' },
              { value: 'name', label: '名称' },
              { value: 'duration', label: '时长最长' },
            ]}
            style={{ width: 120 }}
          />
          <Segmented<View>
            aria-label="视图"
            value={view}
            onChange={(v) => (setView(v), localStorage.setItem(VIEW_KEY, v))}
            options={[
              { value: 'grid', icon: <AppstoreOutlined />, title: '网格视图' },
              { value: 'list', icon: <BarsOutlined />, title: '列表视图' },
            ]}
          />
        </div>

        <div className="sp-filterbar__summary" aria-live="polite">
          <span className="sp-num">共 {filtered.length} 个素材</span>
          {filtering && (
            <Button type="link" size="small" onClick={resetFilters}>
              清除筛选
            </Button>
          )}
        </div>

        {loading && all.length === 0 ? (
          <div className="sp-lib-grid">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton.Node key={i} active style={{ width: '100%', height: 200 }} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          filtering ? (
            <EmptyState title="没有符合条件的素材" description="换个关键词，或清除筛选后再看看" actionText="清除筛选" onAction={resetFilters} />
          ) : (
            <EmptyState title="素材库还是空的" description="上传 BGM、转场、片头片尾或背景图后，所有短剧合成时都能复用" actionText="新增素材" onAction={() => openEditor('new')} />
          )
        ) : view === 'grid' ? (
          <ul className="sp-lib-grid">
            {pageItems.map((a) => (
              <li key={a.id}>
                <LibraryCard asset={a} {...handlers} />
              </li>
            ))}
          </ul>
        ) : (
          <LibraryList items={pageItems} {...handlers} />
        )}

        {filtered.length > PAGE_SIZE && (
          <Pagination className="sp-panel__pager" current={curPage} pageSize={PAGE_SIZE} total={filtered.length} onChange={setPage} showSizeChanger={false} />
        )}
      </section>

      <LibraryDrawer asset={detail} onClose={() => setDetail(null)} onEdit={openEditor} onDelete={remove} onCopy={copy} />

      <Modal
        open={!!editing}
        title={editing === 'new' ? '新增素材' : '编辑素材'}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={save}
        onCancel={() => setEditing(null)}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Form.Item label="名称" name="name" rules={[{ required: true, message: '请填写名称' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item label="类型" name="asset_type" rules={[{ required: true }]}>
            <Select options={LIBRARY_TYPES.map((t) => ({ value: t, label: LIBRARY_TYPE_LABEL[t] }))} />
          </Form.Item>
          <Form.Item label="文件地址" name="file_url" rules={[{ required: true, message: '请填写文件 URL' }, { type: 'url', message: '请输入有效的 URL' }]} extra="对象存储中的素材 URL">
            <Input placeholder="https://" inputMode="url" />
          </Form.Item>
          <Form.Item label="缩略图地址" name="thumbnail_url" rules={[{ type: 'url', message: '请输入有效的 URL' }]}>
            <Input placeholder="https://（可选）" inputMode="url" />
          </Form.Item>
          <Form.Item label="时长（秒）" name="duration">
            <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="标签" name="tags" extra="用于筛选，例如题材（甜宠、悬疑）或情绪（紧张、抒情）">
            <Select mode="tags" placeholder="输入后回车添加" options={allTags.map((t) => ({ value: t, label: t }))} />
          </Form.Item>
          <Form.Item label="全局可用" name="is_public" valuePropName="checked" extra="关闭后仅自己可见">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
