import { AppstoreOutlined, BarsOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { Alert, App, Button, Form, Input, InputNumber, Modal, Pagination, Segmented, Select, Skeleton, Switch } from 'antd'
import { useMemo, useState } from 'react'
import { getErrorMessage, getFieldErrors } from '@/api/client'
import { assetLibraryApi, type LibraryAssetPayload } from '@/api/resources'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { AssetType, LibraryAsset, LibraryAssetType } from '@/types/models'
import { isPublicBgm } from '@/utils/library'
import { LIBRARY_TYPE_LABEL, LIBRARY_TYPES } from '@/utils/labels'
import { formatScalar } from '@/utils/text'
import { LibraryCard, type LibraryCardProps } from './LibraryCard'
import { typeMetaOf } from './libraryMeta'
import { LibraryDrawer } from './LibraryDrawer'
import { LibraryList } from './LibraryList'
import './assets.css'

/** 表单值：metadata 中的时长/标签平铺为字段；asset_type 可能是后端返回的非内置类型（编辑时原样保留） */
interface FormValues {
  name: string
  asset_type: AssetType
  file_url: string
  thumbnail_url?: string
  duration?: number | undefined
  tags?: string[] | undefined
  license?: string
  source?: string
  attribution?: string
  is_public: boolean
}

type Sort = 'new' | 'name' | 'duration'
type Handlers = Omit<LibraryCardProps, 'asset' | 'editable'>
type View = 'grid' | 'list'
const PAGE_SIZE = 24
const VIEW_KEY = 'sp-library-view'
/** 后端 data.errors 中可映射到弹层表单字段的键（其余字段错误走表单顶部 Alert） */
const FORM_FIELD_KEYS = new Set(['name', 'asset_type', 'file_url', 'thumbnail_url', 'license', 'source', 'attribution', 'is_public'])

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
  const [saveError, setSaveError] = useState<string | null>(null)
  const [form] = Form.useForm<FormValues>()
  const currentUserId = useAuthStore((s) => s.user?.id ?? null)
  const canEdit = (a: LibraryAsset) => currentUserId != null && a.owner === currentUserId
  const assetType = Form.useWatch('asset_type', form)
  const isPublic = Form.useWatch('is_public', form)
  const requireLicense = isPublicBgm(assetType, isPublic)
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
    setSaveError(null)
    form.resetFields()
    form.setFieldsValue(
      item === 'new'
        ? { asset_type: type === 'ALL' ? 'BGM' : type, is_public: true, tags: [], license: '', source: '', attribution: '' }
        : {
            ...item,
            license: item.license ?? '',
            source: item.source ?? '',
            attribution: item.attribution ?? '',
            duration: item.metadata.duration,
            tags: item.metadata.tags ?? [],
          },
    )
  }

  /** 公开 BGM 时三字段必填（trim 后非空）；规则单一定义在 src/utils/library.ts，与 mock 同构 */
  const licenseRule = (label: string) => ({
    validator: (_: unknown, value: unknown) => {
      if (isPublicBgm(form.getFieldValue('asset_type'), form.getFieldValue('is_public')) && !formatScalar(value, '').trim()) {
        return Promise.reject(new Error(`公开 BGM 必须填写${label}`))
      }
      return Promise.resolve()
    },
  })

  const focusField = (name: string | number | (string | number)[]) => {
    form.scrollToField(name)
    ;(form.getFieldInstance(name) as { focus?: () => void } | undefined)?.focus?.()
  }

  const save = async () => {
    setSaveError(null)
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch (e) {
      const first = (e as { errorFields?: { name: (string | number)[] }[] }).errorFields?.[0]?.name
      if (first !== undefined) focusField(first)
      return
    }
    const { duration, tags: t, ...rest } = values
    const metadata = { ...(editing && editing !== 'new' ? editing.metadata : {}), duration, tags: t }
    const payload: LibraryAssetPayload = {
      ...rest,
      asset_type: rest.asset_type,
      thumbnail_url: rest.thumbnail_url ?? '',
      license: (rest.license ?? '').trim(),
      source: (rest.source ?? '').trim(),
      attribution: (rest.attribution ?? '').trim(),
      is_public: rest.is_public ?? true,
      metadata,
    }
    setSaving(true)
    try {
      if (editing === 'new') await assetLibraryApi.create(payload)
      else if (editing) await assetLibraryApi.update(editing.id, payload)
      message.success('已保存')
      setEditing(null)
      await refresh(true)
    } catch (e) {
      // 后端 400 字段错误按 data.errors 映射到对应字段（保留用户输入）；无法映射的错误展示在表单顶部
      const fieldErrors = getFieldErrors(e)
      const known = Object.keys(fieldErrors).filter((k) => FORM_FIELD_KEYS.has(k))
      const first = known[0]
      if (first !== undefined) {
        form.setFields(
          known.flatMap((name) => {
            const errors = fieldErrors[name]
            return errors ? [{ name: name as keyof FormValues, errors }] : []
          }),
        )
        focusField(first)
      }
      if (!known.length || Object.keys(fieldErrors).some((k) => !FORM_FIELD_KEYS.has(k))) {
        const msg = getErrorMessage(e, '保存失败')
        setSaveError(msg)
        message.error(msg)
      }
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
  const handlers: Handlers = {
    onOpen: setDetail,
    onEdit: openEditor,
    onDelete: (item) => { void remove(item) },
    onCopy: (item) => { void copy(item) },
    onTag: addTag,
  }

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
                <LibraryCard asset={a} editable={canEdit(a)} {...handlers} />
              </li>
            ))}
          </ul>
        ) : (
          <LibraryList items={pageItems} canEdit={canEdit} {...handlers} />
        )}

        {filtered.length > PAGE_SIZE && (
          <Pagination className="sp-panel__pager" current={curPage} pageSize={PAGE_SIZE} total={filtered.length} onChange={setPage} showSizeChanger={false} />
        )}
      </section>

      <LibraryDrawer
        asset={detail}
        editable={detail ? canEdit(detail) : false}
        onClose={() => setDetail(null)}
        onEdit={openEditor}
        onDelete={(item) => { void remove(item) }}
        onCopy={(item) => { void copy(item) }}
      />

      <Modal
        open={!!editing}
        title={editing === 'new' ? '新增素材' : '编辑素材'}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={() => { void save() }}
        onCancel={() => setEditing(null)}
        forceRender
      >
        {saveError && <Alert className="sp-lib-form__error" type="error" showIcon message={saveError} />}
        <Form form={form} layout="vertical">
          <Form.Item label="名称" name="name" rules={[{ required: true, whitespace: true, message: '请填写名称' }]}>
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
          <Form.Item
            label="授权协议"
            name="license"
            dependencies={['asset_type', 'is_public']}
            required={requireLicense}
            rules={[licenseRule('授权协议')]}
            extra="公开 BGM 必须填写授权协议、来源与署名文案；私有 BGM 与非 BGM 素材可选填。"
          >
            <Input maxLength={100} placeholder="如 CC-BY-4.0" />
          </Form.Item>
          <Form.Item label="来源" name="source" dependencies={['asset_type', 'is_public']} required={requireLicense} rules={[licenseRule('来源')]}>
            <Input maxLength={500} placeholder="素材来源 URL 或说明" />
          </Form.Item>
          <Form.Item label="署名文案" name="attribution" dependencies={['asset_type', 'is_public']} required={requireLicense} rules={[licenseRule('署名文案')]}>
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="发布时展示的署名文案" />
          </Form.Item>
          <Form.Item label="全局可用" name="is_public" valuePropName="checked" extra="关闭后仅自己可见">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
