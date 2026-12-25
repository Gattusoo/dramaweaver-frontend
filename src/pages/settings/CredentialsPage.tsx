import { DeleteOutlined, KeyOutlined, LinkOutlined, PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { Alert, App, Button, Form, Input, Modal, Select, Space, Switch, Table, Tag, Tooltip } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { credentialApi } from '@/api/credentials'
import { aiProviderApi } from '@/api/resources'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthModalStore } from '@/stores/authModalStore'
import { useAuthStore } from '@/stores/authStore'
import type { AIProvider, UserProviderCredential } from '@/types/models'

interface CredentialFormValues {
  provider: number
  label?: string
  api_key?: string
  is_active?: boolean
}

/**
 * 我的凭证：用户自建（visibility=custom）供应商的 API Key。
 * Key 只写不读——列表只显示末 4 位；编辑时留空表示不更换 Key。
 * 平台供应商使用平台 Key，不允许也不需要在此外配置。
 */
export default function CredentialsPage() {
  const { message, modal } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  const openAuth = useAuthModalStore((s) => s.openModal)
  const [editing, setEditing] = useState<UserProviderCredential | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [verifyingId, setVerifyingId] = useState<number>()
  const [togglingId, setTogglingId] = useState<number>()
  const [form] = Form.useForm<CredentialFormValues>()

  const { data: credentials = [], loading, refresh } = useRequest(
    () => (token ? credentialApi.list() : Promise.resolve<UserProviderCredential[]>([])),
    [token],
  )
  const { data: providers = [] } = useRequest(
    () => (token ? aiProviderApi.list() : Promise.resolve<AIProvider[]>([])),
    [token],
  )

  if (!user || !token) {
    return (
      <>
        <PageHeader title="我的凭证" subtitle="仅本人可见的供应商 API Key" />
        <EmptyState
          title="登录后管理凭证"
          description="凭证只属于你本人；其他用户（包括平台管理员）都看不到明文 Key。"
          actionText="登录"
          onAction={() => openAuth('scan', '/settings?tab=providers&sub=credentials')}
        />
      </>
    )
  }

  const customProviders = providers.filter((p) => p.visibility === 'custom' && p.created_by === user.id)
  const usedProviderIds = new Set(credentials.map((c) => c.provider))
  const availableProviders = customProviders.filter((p) => !usedProviderIds.has(p.id))

  const openNew = () => {
    if (customProviders.length === 0) {
      message.info('请先接入一个自定义供应商，再为它添加凭证')
      return
    }
    form.resetFields()
    form.setFieldsValue({ is_active: true })
    setEditing('new')
  }

  const closeEditor = () => {
    // 明文 Key 只存在于输入框：关闭时清空，避免留在隐藏 Modal 的 DOM/表单状态里
    form.resetFields()
    setEditing(null)
  }

  const openEdit = (cred: UserProviderCredential) => {
    form.resetFields()
    form.setFieldsValue({
      provider: cred.provider,
      label: cred.label,
      is_active: cred.is_active,
      api_key: '',
    })
    setEditing(cred)
  }

  const submit = async () => {
    let values: CredentialFormValues
    try {
      values = await form.validateFields()
    } catch {
      return // 字段错误已由 Form 就地展示；吞掉 rejection，避免 Modal onOk 产生未处理 Promise
    }
    const isNew = editing === 'new'
    if (isNew && !values.api_key?.trim()) return
    setSaving(true)
    try {
      const payload = {
        provider: values.provider,
        label: values.label?.trim() ?? '',
        is_active: values.is_active ?? true,
        ...(values.api_key?.trim() ? { api_key: values.api_key.trim() } : {}),
      }
      if (isNew) await credentialApi.create({ ...payload, api_key: payload.api_key! })
      else if (editing) await credentialApi.update(editing.id, payload)
      message.success(isNew ? '凭证已添加' : '凭证已更新')
      closeEditor()
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const verify = async (cred: UserProviderCredential) => {
    setVerifyingId(cred.id)
    try {
      const res = await credentialApi.verify(cred.id)
      if (res.ok) {
        message.success(`校验通过 · ${dayjs(res.last_verified_at).format('MM-DD HH:mm')}`)
      } else {
        message.warning(`校验未通过：${res.reason || '未知原因'}`)
      }
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '校验失败'))
    } finally {
      setVerifyingId(undefined)
    }
  }

  const doToggle = async (cred: UserProviderCredential, active: boolean) => {
    setTogglingId(cred.id)
    try {
      await credentialApi.update(cred.id, { is_active: active })
      message.success(`凭证已${active ? '启用' : '停用'}`)
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '操作失败'))
    } finally {
      setTogglingId(undefined)
    }
  }

  const toggle = (cred: UserProviderCredential, active: boolean) => {
    // 停用会让引用该供应商的模型从降级链中消失：确认后再执行；启用无需确认
    if (active) {
      void doToggle(cred, true)
      return
    }
    modal.confirm({
      title: `停用「${cred.provider_name}」的凭证？`,
      content: '停用后引用该供应商的模型将不可用（降级链会跳过该节点）；可随时重新启用，凭证不会被删除。',
      okText: '停用',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => doToggle(cred, false),
    })
  }

  const remove = (cred: UserProviderCredential) => {
    modal.confirm({
      title: `删除「${cred.provider_name}」的凭证？`,
      content: '删除后引用该供应商的模型在生成时将不可用；历史调用记录保留。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await credentialApi.remove(cred.id)
          message.success('凭证已删除')
          await refresh(true)
        } catch (e) {
          message.error(getErrorMessage(e, '删除失败'))
        }
      },
    })
  }

  return (
    <>
      <PageHeader
        title="我的凭证"
        subtitle="用户自建供应商的 API Key：只写不读，仅本人可见"
        backTo="/settings"
        extra={
          <Tooltip title={customProviders.length === 0 ? '先接入一个自定义供应商' : undefined}>
            <Button type="primary" icon={<PlusOutlined />} onClick={openNew} disabled={customProviders.length === 0}>
              添加凭证
            </Button>
          </Tooltip>
        }
      />

      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          icon={<SafetyCertificateOutlined />}
          title="Key 只写不读"
          description="凭证加密存储，接口只回末 4 位；平台供应商由平台维护 Key，不需要也不允许配置个人凭证。"
        />
        {customProviders.length === 0 && (
          <Alert
            type="warning"
            showIcon
            title="还没有可用的自定义供应商"
            description={
              <span>
                凭证只能绑定用户自建（custom）供应商。请先到{' '}
                <Link to="/settings?tab=providers&sub=custom">
                  自定义供应商 <LinkOutlined />
                </Link>{' '}
                接入一个自定义供应商（仅支持公网 HTTPS，Key 走本页凭证）。
              </span>
            }
          />
        )}
        <Table<UserProviderCredential>
          rowKey="id"
          loading={loading}
          dataSource={credentials}
          locale={{
            emptyText: (
              <EmptyState
                title="还没有凭证"
                description={customProviders.length === 0 ? '先接入自定义供应商，再添加凭证' : '为你的自定义供应商添加 API Key'}
                actionText={customProviders.length === 0 ? undefined : '添加凭证'}
                onAction={customProviders.length === 0 ? undefined : openNew}
              />
            ),
          }}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          columns={[
            {
              title: '供应商',
              dataIndex: 'provider_name',
              render: (name: string, cred) => (
                <Space size={6}>
                  <KeyOutlined aria-hidden="true" />
                  <span>{name}</span>
                  {!cred.is_active && <Tag>已停用</Tag>}
                </Space>
              ),
            },
            { title: '备注', dataIndex: 'label', render: (label: string) => label || <span className="sp-muted">—</span> },
            {
              title: '密钥',
              dataIndex: 'key_last4',
              render: (last4: string) => <span className="sp-mono">{last4 ? `****${last4}` : '—'}</span>,
            },
            {
              title: '状态',
              dataIndex: 'is_active',
              width: 90,
              render: (active: boolean, cred) => (
                <Switch
                  size="small"
                  checked={active}
                  loading={togglingId === cred.id}
                  onChange={(v) => toggle(cred, v)}
                  aria-label={`${active ? '停用' : '启用'} ${cred.provider_name} 凭证`}
                />
              ),
            },
            {
              title: '上次校验',
              dataIndex: 'last_verified_at',
              render: (ts: string | null) => (ts ? dayjs(ts).format('YYYY-MM-DD HH:mm') : <span className="sp-muted">未校验</span>),
            },
            {
              title: '操作',
              width: 260,
              render: (_, cred) => (
                <Space size={4} wrap>
                  <Button size="small" loading={verifyingId === cred.id} onClick={() => { void verify(cred) }}>
                    校验
                  </Button>
                  <Button size="small" onClick={() => openEdit(cred)}>
                    编辑
                  </Button>
                  <Button size="small" danger type="text" icon={<DeleteOutlined />} onClick={() => remove(cred)}>
                    删除
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Space>

      <Modal
        open={!!editing}
        title={editing === 'new' ? '添加凭证' : '编辑凭证'}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={() => { void submit() }}
        onCancel={closeEditor}
        forceRender
        destroyOnHidden
      >
        <Form form={form} layout="vertical" requiredMark="optional">
          <Form.Item
            label="供应商"
            name="provider"
            rules={[{ required: true, message: '请选择自定义供应商' }]}
            extra="仅列出你自建的 custom 供应商；每个供应商一条凭证"
          >
            <Select
              placeholder="选择自定义供应商"
              disabled={editing !== 'new'}
              options={(editing === 'new' ? availableProviders : customProviders).map((p) => ({
                value: p.id,
                label: `${p.name}（${p.provider_type}）`,
              }))}
            />
          </Form.Item>
          <Form.Item label="备注" name="label" extra="用于区分用途，例如「主账号 / 测试 Key」">
            <Input maxLength={100} placeholder="主账号" />
          </Form.Item>
          <Form.Item
            label="API Key"
            name="api_key"
            rules={editing === 'new' ? [{ required: true, message: '请填写 API Key' }] : []}
            extra={editing === 'new' ? '只提交到后端加密存储，界面永不回显' : '留空表示保持原 Key；填写则替换'}
          >
            <Input.Password autoComplete="new-password" placeholder={editing === 'new' ? 'sk-...' : '留空保持不变'} className="sp-mono" />
          </Form.Item>
          <Form.Item label="启用" name="is_active" valuePropName="checked">
            <Switch />
          </Form.Item>
          {editing === 'new' && availableProviders.length === 0 && customProviders.length > 0 && (
            <Alert
              type="info"
              showIcon
              title="所有自定义供应商都已绑定凭证"
              description="每个供应商只能有一条凭证；如需更换 Key，请编辑现有凭证。"
            />
          )}
        </Form>
      </Modal>
    </>
  )
}