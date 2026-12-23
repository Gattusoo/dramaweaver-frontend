import { PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Descriptions, Empty, Form, Input, Modal, Space, Switch, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useRef, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { channelApi } from '@/api/resources'
import { JSONEditor } from '@/components/form/JSONEditor'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import { formatDateTime } from '@/utils/labels'
import { formatText } from '@/utils/text'
import type { ChannelPayload } from '@/types/distribution'
import type { DistributionChannel } from '@/types/models'
import './distribution.css'

/** 与后端 dvadmin/utils/media.py validate_requirements 对齐；这里前置提示，最终以后端 400 为准。 */
const REQ_NUMBER_RULES: Record<string, { label: string; min: number; max: number }> = {
  fps: { label: '帧率', min: 1, max: 120 },
  max_bitrate_kbps: { label: '最大码率（kbps）', min: 100, max: 200000 },
  max_size_mb: { label: '最大文件（MB）', min: 1, max: 100000 },
  max_duration: { label: '最大时长（秒）', min: 1, max: 36000 },
  loudness_lufs: { label: '目标响度（LUFS）', min: -70, max: -5 },
}

function validateRequirements(value: Record<string, unknown> | undefined): string[] {
  if (!value) return []
  const errors: string[] = []
  const resolution = value.resolution
  if (resolution !== undefined && resolution !== null && resolution !== '') {
    if (typeof resolution !== 'string' || !/^\d{2,5}x\d{2,5}$/.test(resolution)) {
      errors.push('resolution 格式应为 宽x高（如 720x1280）')
    }
  }
  const ratio = value.aspect_ratio
  if (ratio !== undefined && ratio !== null && ratio !== '') {
    if (typeof ratio !== 'string' || !/^\d{1,3}:\d{1,3}$/.test(ratio)) {
      errors.push('aspect_ratio 格式应为 宽:高（如 9:16）')
    }
  }
  for (const [key, rule] of Object.entries(REQ_NUMBER_RULES)) {
    const raw = value[key]
    if (raw === undefined || raw === null || raw === '') continue
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < rule.min || raw > rule.max) {
      errors.push(`${rule.label}应为 ${rule.min}~${rule.max} 的数字`)
    }
  }
  return errors
}

export function ChannelPage() {
  const user = useAuthStore((state) => state.user)
  if (!user) return <><PageHeader title="发布渠道" subtitle="配置对接平台的名称、启用状态与格式要求" /><Alert type="info" showIcon title="请先登录后管理发布渠道" /></>
  // 身份切换时重建请求，避免显示上一个账号的数据。
  return <ChannelWorkspace key={`${user.id}:${user.is_platform_admin ? 'admin' : 'user'}`} />
}

function ChannelWorkspace() {
  const { message } = App.useApp()
  const [editing, setEditing] = useState<DistributionChannel | 'new' | null>(null)
  const [removing, setRemoving] = useState<DistributionChannel | null>(null)
  const [busyId, setBusyId] = useState<number>()
  const [actionError, setActionError] = useState<string>()
  const busyRef = useRef(false)
  const request = useRequest(() => channelApi.list())
  const channels = request.data ?? []
  const loading = request.loading

  const refresh = () => request.refresh()
  const remove = async () => {
    if (!removing || busyRef.current) return
    busyRef.current = true
    setBusyId(removing.id)
    setActionError(undefined)
    try {
      await channelApi.remove(removing.id)
      message.success('发布渠道已删除；平台上已发布的视频不受影响')
      setRemoving(null)
      await refresh()
    } catch (err) {
      setActionError(getErrorMessage(err, '删除渠道失败，请重试'))
    } finally {
      busyRef.current = false
      setBusyId(undefined)
    }
  }

  const columns: ColumnsType<DistributionChannel> = [
    { title: '渠道 ID', dataIndex: 'id', width: 90, render: (value: number) => `#${value}` },
    { title: '名称 / 平台', key: 'name', width: 260, render: (_, channel) => <div>
      <Typography.Text strong>{channel.name || '未命名渠道'}</Typography.Text>
      <div className="sp-muted">{channel.platform || '未填写平台标识'}</div>
    </div> },
    { title: '启用状态', dataIndex: 'is_active', key: 'status', width: 120, render: (active: boolean) => active ? <Tag color="success">已启用</Tag> : <Tag>已停用</Tag> },
    { title: '格式要求', key: 'requirements', width: 300, render: (_, channel) => {
      const requirements = channel.format_requirements ?? {}
      const keys = Object.keys(requirements)
      return keys.length ? <span className="sp-mono">{keys.map((key) => `${key}=${formatText(requirements[key], '')}`).join('，')}</span> : <Typography.Text type="secondary">不限制（母版直接可用）</Typography.Text>
    } },
    { title: '创建时间', dataIndex: 'created_at', key: 'created_at', width: 160, render: formatDateTime },
    { title: '操作', key: 'actions', width: 200, render: (_, channel) => (
      <Space size={0}>
        <Button type="link" disabled={busyId !== undefined} onClick={() => setEditing(channel)}>编辑</Button>
        <Button type="link" danger disabled={busyId !== undefined} onClick={() => { setActionError(undefined); setRemoving(channel) }}>删除</Button>
      </Space>
    ) },
  ]

  return (
    <>
      <PageHeader title="发布渠道" subtitle="配置对接平台的名称、启用状态、API 参数与视频格式要求" extra={<Space wrap>
        <Button icon={<ReloadOutlined aria-hidden="true" />} loading={loading} disabled={busyId !== undefined} onClick={() => void refresh()}>刷新</Button>
        <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} disabled={busyId !== undefined} onClick={() => setEditing('new')}>新增渠道</Button>
      </Space>} />
      <div className="sp-distribution-stack">
        <Alert type="info" showIcon title="渠道配置只影响本地适配与发布记录" description="格式要求用于判断母版是否需要转码；停用渠道后，新发布记录不再选择它，已有记录不变。API 配置中的密钥按后端现状原样返回，请勿在共享环境明文存放敏感凭据。" />
        {!!request.error && <Alert type="error" showIcon title="发布渠道加载失败" description={getErrorMessage(request.error, '请刷新重试')} action={<Button onClick={() => void refresh()}>重试</Button>} />}
        <section className="sp-panel" aria-label="发布渠道列表" style={{ minWidth: 0 }}>
          <Typography.Text type="secondary" aria-live="polite">{loading ? '正在加载渠道…' : `共 ${channels.length} 个渠道`}</Typography.Text>
          <Table<DistributionChannel> rowKey="id" columns={columns} dataSource={channels} loading={loading}
            scroll={{ x: 980 }} pagination={channels.length > 10 ? { defaultPageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 条` } : false}
            expandable={{ expandedRowRender: (channel) => <ChannelDetails channel={channel} />, columnTitle: '配置详情', columnWidth: 90 }}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无发布渠道，新增后才能创建发布记录" /> }} />
        </section>
      </div>
      {editing && <ChannelEditor key={editing === 'new' ? 'new' : editing.id} channel={editing} onSaved={() => { setEditing(null); void refresh() }} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!removing} danger title={removing ? `删除发布渠道「${removing.name}」？` : '删除发布渠道？'} okText="删除渠道"
        content={<div className="sp-distribution-stack">
          <Typography.Paragraph style={{ marginBottom: 0 }}>将永久删除此渠道配置；该渠道下已有的发布记录会一并删除，但不会删除原视频，也不会下架平台上已发布的视频。</Typography.Paragraph>
          {actionError && <Alert type="error" showIcon title="操作未完成" description={actionError} />}
        </div>}
        onConfirm={remove} onCancel={() => { if (!busyRef.current) { setRemoving(null); setActionError(undefined) } }} />
    </>
  )
}

function ChannelDetails({ channel }: { channel: DistributionChannel }) {
  const api = Object.keys(channel.api_config ?? {})
  return <div className="sp-distribution-stack" style={{ overflowWrap: 'anywhere' }}>
    <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
      { key: 'platform', label: '平台标识', children: channel.platform || '未填写' },
      { key: 'created', label: '创建时间', children: formatDateTime(channel.created_at) },
      { key: 'requirements', label: '格式要求', span: 2, children: <span className="sp-mono">{JSON.stringify(channel.format_requirements ?? {}, null, 2)}</span> },
      { key: 'api', label: 'API 配置键', span: 2, children: api.length ? <span className="sp-mono">{api.join('，')}</span> : '未配置（值已隐藏，请按后端安全现状确认是否明文存储）' },
    ]} />
  </div>
}

interface ChannelValues { name: string; platform: string; is_active: boolean; api_config: Record<string, unknown>; format_requirements: Record<string, unknown> }

function ChannelEditor({ channel, onSaved, onClose }: { channel: DistributionChannel | 'new'; onSaved: () => void; onClose: () => void }) {
  const { message } = App.useApp()
  const [form] = Form.useForm<ChannelValues>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const [reqValid, setReqValid] = useState(true)
  const [apiValid, setApiValid] = useState(true)
  const savingRef = useRef(false)

  const save = async (values: ChannelValues) => {
    if (savingRef.current) return
    if (!apiValid || !reqValid) { setError('JSON 配置未通过校验，请修正后重试'); return }
    const requirementErrors = validateRequirements(values.format_requirements)
    if (requirementErrors.length) { setError(requirementErrors.join('；')); return }
    savingRef.current = true
    setSaving(true)
    setError(undefined)
    const payload: ChannelPayload = {
      name: values.name.trim(), platform: values.platform.trim(), is_active: values.is_active,
      api_config: values.api_config ?? {}, format_requirements: values.format_requirements ?? {},
    }
    try {
      if (channel === 'new') await channelApi.create(payload)
      else await channelApi.update(channel.id, payload)
      message.success(channel === 'new' ? '发布渠道已创建' : '发布渠道已保存')
      onSaved()
    } catch (err) {
      setError(getErrorMessage(err, '保存发布渠道失败，草稿已保留，请重试'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Modal open title={channel === 'new' ? '新增发布渠道' : `编辑发布渠道 #${channel.id}`} width={680} okText={channel === 'new' ? '创建渠道' : '保存渠道'} cancelText="取消"
      confirmLoading={saving} okButtonProps={{ disabled: saving || !apiValid || !reqValid }} onOk={() => form.submit()}
      onCancel={() => { if (!savingRef.current) onClose() }} closable={!saving} mask={{ closable: !saving }} cancelButtonProps={{ disabled: saving }}>
      <div className="sp-distribution-stack">
        {error && <Alert type="error" showIcon title="保存失败，草稿已保留" description={error} />}
        <Form form={form} name="channel-editor" layout="vertical" disabled={saving} onFinish={(values: ChannelValues) => { void save(values) }} scrollToFirstError={{ focus: true }}
          initialValues={channel === 'new'
            ? { name: '', platform: '', is_active: true, api_config: {}, format_requirements: {} }
            : { name: channel.name, platform: channel.platform, is_active: channel.is_active, api_config: channel.api_config ?? {}, format_requirements: channel.format_requirements ?? {} }}>
          <Form.Item label="渠道名称" name="name" rules={[{ required: true, whitespace: true, message: '请输入渠道名称' }, { max: 100, message: '名称最多 100 个字符' }]}>
            <Input maxLength={100} showCount placeholder="例如 抖音官方号" />
          </Form.Item>
          <Form.Item label="平台标识" name="platform" rules={[{ required: true, whitespace: true, message: '请输入平台标识' }, { max: 50, message: '平台标识最多 50 个字符' }]}
            extra="后端用于区分平台的小写标识，例如 douyin、kuaishou。">
            <Input maxLength={50} showCount placeholder="douyin" />
          </Form.Item>
          <Form.Item label="启用状态" name="is_active" valuePropName="checked" extra="停用后新发布记录不再选择此渠道，已有记录保持不变。">
            <Switch checkedChildren="启用" unCheckedChildren="停用" />
          </Form.Item>
          <Form.Item label="格式要求（JSON）" name="format_requirements" extra="留空表示母版可直接发布。支持 resolution（宽x高）、aspect_ratio（宽:高）、fps、max_bitrate_kbps、max_size_mb、max_duration、loudness_lufs。">
            <JSONEditor onValidityChange={setReqValid} />
          </Form.Item>
          <Form.Item label="API 配置（JSON）" name="api_config" extra="平台接口参数，由后端原样返回；请确认密钥的存储与展示是否符合安全要求。">
            <JSONEditor onValidityChange={setApiValid} />
          </Form.Item>
        </Form>
      </div>
    </Modal>
  )
}

export default ChannelPage
