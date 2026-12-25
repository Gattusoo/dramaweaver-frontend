import { CloudServerOutlined, ManOutlined, PlusOutlined, SearchOutlined, SoundOutlined, TeamOutlined, WomanOutlined } from '@ant-design/icons'
import { App, Button, Form, Input, Modal, Segmented, Select, Skeleton, Tag } from 'antd'
import { useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { playsApi } from '@/api/plays'
import { aiProviderApi, voiceProfileApi, type VoiceProfilePayload } from '@/api/resources'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { Gender, VoiceProfile } from '@/types/models'
import { GENDER_OPTIONS } from '@/utils/labels'
import { VoiceCard, type VoiceBinding } from './VoiceCard'
import './assets.css'

type Sort = 'new' | 'name' | 'usage'

/**
 * 声线管理：借鉴 ElevenLabs Voice Library 的声线卡片——试听、标识、参数、使用情况集中在一张卡上。
 * 「绑定角色」由短剧角色的 voice_profile 反查（后端暂无统计接口），删除前据此提醒影响范围。
 */
export default function VoiceProfilePage() {
  const { message, modal } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [editing, setEditing] = useState<VoiceProfile | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [q, setQ] = useState('')
  const [gender, setGender] = useState<Gender | 'ALL'>('ALL')
  const [provider, setProvider] = useState<number | undefined>()
  const [sort, setSort] = useState<Sort>('usage')
  const [form] = Form.useForm<VoiceProfilePayload>()
  const { data = [], loading, refresh } = useRequest(() => voiceProfileApi.list())
  const { data: allProviders = [] } = useRequest(() => aiProviderApi.list())
  const { data: plays = [] } = useRequest(() => playsApi.list().catch(() => []))
  const providers = allProviders.filter((p) => p.provider_type === 'TTS')
  const providerName = (id: number) => allProviders.find((p) => p.id === id)?.name

  const bindings = useMemo(() => {
    const map = new Map<number, VoiceBinding[]>()
    for (const p of plays)
      for (const c of p.characters)
        if (c.voice_profile) map.set(c.voice_profile.id, [...(map.get(c.voice_profile.id) ?? []), { playId: p.id, playTitle: p.title, characterName: c.name }])
    return map
  }, [plays])
  const boundOf = (id: number) => bindings.get(id) ?? []

  const filtered = useMemo(() => {
    const kw = q.trim().toLowerCase()
    const list = data.filter(
      (v) =>
        (gender === 'ALL' || v.gender === gender) &&
        (provider == null || v.provider === provider) &&
        (!kw || v.name.toLowerCase().includes(kw) || v.voice_id.toLowerCase().includes(kw)),
    )
    const by: Record<Sort, (a: VoiceProfile, b: VoiceProfile) => number> = {
      new: (a, b) => b.created_at.localeCompare(a.created_at),
      name: (a, b) => a.name.localeCompare(b.name, 'zh-CN'),
      usage: (a, b) => (bindings.get(b.id)?.length ?? 0) - (bindings.get(a.id)?.length ?? 0),
    }
    return list.sort(by[sort])
  }, [data, q, gender, provider, sort, bindings])

  const male = data.filter((v) => v.gender === 'MALE').length
  const boundVoices = data.filter((v) => bindings.has(v.id)).length
  const boundChars = [...bindings.values()].reduce((n, l) => n + l.length, 0)
  const filtering = !!q.trim() || gender !== 'ALL' || provider != null
  const resetFilters = () => {
    setQ('')
    setGender('ALL')
    setProvider(undefined)
  }

  const openEditor = (item: VoiceProfile | 'new') => {
    setEditing(item)
    if (item === 'new') {
      form.resetFields()
      const firstProvider = providers[0]?.id
      form.setFieldsValue({
        gender: 'MALE',
        ...(firstProvider !== undefined ? { provider: firstProvider } : {}),
        preview_url: '',
        parameters: {},
      })
    } else form.setFieldsValue(item)
  }

  const save = async () => {
    const values = await form.validateFields()
    const payload = { ...values, preview_url: values.preview_url ?? '', parameters: editing && editing !== 'new' ? editing.parameters : {} }
    setSaving(true)
    try {
      if (editing === 'new') await voiceProfileApi.create(payload)
      else if (editing) await voiceProfileApi.update(editing.id, payload)
      message.success('声线已保存')
      setEditing(null)
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const remove = (v: VoiceProfile) => {
    const n = boundOf(v.id).length
    modal.confirm({
      title: `删除「${v.name}」？`,
      content: n ? `有 ${n} 个角色正在使用这条声线，删除后需要为它们重新选择声线。` : '目前没有角色使用这条声线。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await voiceProfileApi.remove(v.id)
          message.success(`已删除「${v.name}」`)
          await refresh(true)
        } catch (e) {
          message.error(getErrorMessage(e, '删除失败'))
        }
      },
    })
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      message.success('已复制')
    } catch {
      message.error('复制失败，请手动复制')
    }
  }

  return (
    <>
      <PageHeader
        title="声线管理"
        subtitle="为角色绑定 TTS 声线，生成对白音频时使用"
        extra={
          isAdmin ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditor('new')}>
              新增声线
            </Button>
          ) : (
            <Tag>只读</Tag>
          )
        }
      />

      <div className="sp-stat-grid" style={{ marginBottom: 'var(--sp-space-4)' }}>
        <StatCard title="声线总数" value={data.length} icon={<SoundOutlined />} loading={loading && !data.length} />
        <StatCard title="男声 / 女声" value={`${male} / ${data.length - male}`} icon={<TeamOutlined />} color="var(--sp-color-accent)" loading={loading && !data.length} />
        <StatCard
          title="已绑定角色"
          value={boundChars}
          suffix="个"
          icon={<TeamOutlined />}
          color="var(--sp-color-success)"
          hint={`${boundVoices} 条声线在使用中`}
          loading={loading && !data.length}
        />
        <StatCard title="TTS 供应商" value={providers.length} icon={<CloudServerOutlined />} color="var(--sp-color-warning)" />
      </div>

      <section className="sp-panel" aria-label="声线列表">
        <div className="sp-filterbar">
          <Input
            allowClear
            prefix={<SearchOutlined aria-hidden="true" />}
            placeholder="搜索名称或 voice_id"
            aria-label="搜索声线"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="sp-filterbar__search"
          />
          <Segmented<Gender | 'ALL'>
            aria-label="按性别筛选"
            value={gender}
            onChange={setGender}
            options={[
              { value: 'ALL', label: '全部' },
              { value: 'MALE', label: '男声', icon: <ManOutlined /> },
              { value: 'FEMALE', label: '女声', icon: <WomanOutlined /> },
            ]}
          />
          <Select
            allowClear
            placeholder="全部供应商"
            aria-label="按供应商筛选"
            value={provider}
            onChange={setProvider}
            options={providers.map((p) => ({ value: p.id, label: p.name }))}
            style={{ width: 150 }}
          />
          <div className="sp-filterbar__spacer" />
          <Select
            aria-label="排序"
            value={sort}
            onChange={setSort}
            options={[
              { value: 'usage', label: '使用最多' },
              { value: 'new', label: '最新添加' },
              { value: 'name', label: '名称' },
            ]}
            style={{ width: 120 }}
          />
        </div>

        <div className="sp-filterbar__summary" aria-live="polite">
          <span className="sp-num">共 {filtered.length} 条声线</span>
          {filtering && (
            <Button type="link" size="small" onClick={resetFilters}>
              清除筛选
            </Button>
          )}
        </div>

        {loading && data.length === 0 ? (
          <div className="sp-voice-grid">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton.Node key={i} active style={{ width: '100%', height: 220 }} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          filtering ? (
            <EmptyState title="没有符合条件的声线" description="换个关键词，或清除筛选后再看看" actionText="清除筛选" onAction={resetFilters} />
          ) : (
            <EmptyState
              title="还没有声线"
              description="先在 AI 供应商里接入 TTS 服务，再把供应商侧的声线登记到这里"
              {...(isAdmin ? { actionText: '新增声线', onAction: () => openEditor('new') } : {})}
            />
          )
        ) : (
          <ul className="sp-voice-grid">
            {filtered.map((v) => (
              <li key={v.id}>
                <VoiceCard voice={v} providerName={providerName(v.provider)} bindings={boundOf(v.id)} canManage={isAdmin} onEdit={openEditor} onDelete={remove} onCopy={(text) => { void copy(text) }} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={!!editing}
        title={editing === 'new' ? '新增声线' : '编辑声线'}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={() => { void save() }}
        onCancel={() => setEditing(null)}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Form.Item label="名称" name="name" rules={[{ required: true, message: '请填写名称' }]} extra="建议写明音色和适用角色，如「成熟男声-霸总」">
            <Input placeholder="如：成熟男声-霸总" maxLength={50} />
          </Form.Item>
          <Form.Item label="性别" name="gender" rules={[{ required: true }]}>
            <Select options={GENDER_OPTIONS} />
          </Form.Item>
          <Form.Item label="TTS 供应商" name="provider" rules={[{ required: true, message: '请选择供应商' }]}>
            <Select options={providers.map((p) => ({ value: p.id, label: p.name }))} placeholder="选择供应商" />
          </Form.Item>
          <Form.Item label="voice_id" name="voice_id" rules={[{ required: true, message: '请填写供应商侧的声线 ID' }]} extra="供应商控制台里的声线标识">
            <Input className="sp-mono" />
          </Form.Item>
          <Form.Item label="试听地址" name="preview_url" rules={[{ type: 'url', message: '请输入有效的 URL' }]}>
            <Input placeholder="https://" inputMode="url" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
