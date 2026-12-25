import {
  DeleteOutlined,
  EditOutlined,
  InboxOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SendOutlined,
  ShopOutlined,
} from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, Form, Input, Modal, Space, Table, Tag, Tooltip, Typography, type TableColumnsType } from 'antd'
import { isAxiosError } from 'axios'
import dayjs from 'dayjs'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toolApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { rememberToolCategories } from '@/components/assistant/labels'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { ToolRegistryEntry, ToolTryRunResult } from '@/types/assistant'

type ToolForm = {
  tool_name: string
  category: string
  description: string
  input_schema: string
  handler_code: string
}

const NEW_DEFAULTS: ToolForm = {
  tool_name: '',
  category: '',
  description: '',
  input_schema: '{\n  "type": "object",\n  "properties": {}\n}',
  handler_code: 'def run(args):\n    return {"ok": True}\n',
}

function parseSchema(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text)
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('input_schema 必须是 JSON 对象')
  return parsed as Record<string, unknown>
}

/**
 * 我的工具（工具注册表）：普通用户=自己的工具 + 已验证官方工具；管理员=全部。
 * 后端开关关闭时 list 返回 enabled=false，页面展示未启用空态。
 */
export default function ToolsPage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [form] = Form.useForm<ToolForm>()
  const tools = useRequest(() => toolApi.list(), [])
  const enabled = tools.data?.enabled !== false
  const [editing, setEditing] = useState<ToolRegistryEntry | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [tryTarget, setTryTarget] = useState<ToolRegistryEntry | null>(null)
  const [tryArgs, setTryArgs] = useState('{}')
  const [tryResult, setTryResult] = useState<ToolTryRunResult>()
  const [tryError, setTryError] = useState('')
  const [trying, setTrying] = useState(false)
  const [submitTarget, setSubmitTarget] = useState<ToolRegistryEntry | null>(null)
  const [submitNote, setSubmitNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState<ToolRegistryEntry | null>(null)

  useEffect(() => {
    if (tools.data?.tools) rememberToolCategories(tools.data.tools)
  }, [tools.data])

  // 打开表单时回填；编辑态用当前版本快照（乐观锁 expected_version）
  useEffect(() => {
    if (editing == null) return
    form.resetFields()
    if (editing === 'new') {
      form.setFieldsValue(NEW_DEFAULTS)
      return
    }
    form.setFieldsValue({
      tool_name: editing.tool_name,
      category: editing.category,
      description: editing.description,
      input_schema: JSON.stringify(editing.input_schema ?? {}, null, 2),
      handler_code: editing.handler_code ?? '',
    })
  }, [editing, form])

  // handler_code 为空说明是他人官方工具：后端只对作者/管理员回源码，前端据此收敛操作
  const canManage = (tool: ToolRegistryEntry) => isAdmin || tool.mine || tool.handler_code != null
  const editingEntry = editing !== null && editing !== 'new' ? editing : null
  // 管理员可管理他人条目，但列表不回他人源码：编辑时可留空表示保留现有源码
  const codeRequired = editing === 'new' || editingEntry?.handler_code != null

  const save = async () => {
    const values = await form.validateFields()
    let schema: Record<string, unknown>
    try {
      schema = parseSchema(values.input_schema)
    } catch (e) {
      form.setFields([{ name: 'input_schema', errors: [e instanceof Error ? e.message : '不是合法 JSON'] }])
      return
    }
    const payload = {
      tool_name: values.tool_name.trim(),
      category: (values.category ?? '').trim(),
      description: values.description.trim(),
      input_schema: schema,
    }
    setSaving(true)
    setFormError('')
    try {
      if (editing === 'new') {
        await toolApi.create({ ...payload, handler_code: values.handler_code, tool_type: 'CUSTOM' })
        message.success('工具已创建（默认停用）；试运行通过后再启用')
      } else if (editing) {
        await toolApi.update(editing.id, {
          ...payload,
          ...(values.handler_code ? { handler_code: values.handler_code } : {}),
          expected_version: editing.version,
        })
        message.success('工具已保存，新版本对模型生效存在 ≤60 秒缓存延迟')
      }
      setEditing(null)
      await tools.refresh(true)
    } catch (e) {
      if (isAxiosError(e) && e.response?.status === 409) {
        // 乐观锁冲突：刷新最新值并让表单回填最新版本，避免用户基于过期内容重复提交
        setFormError(getErrorMessage(e, '版本冲突'))
        const latest = await tools.refresh(true)
        const row = latest?.tools.find((t) => t.id === (editing !== 'new' && editing ? editing.id : -1))
        if (row) setEditing({ ...row })
      } else {
        setFormError(getErrorMessage(e, '保存失败'))
      }
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (tool: ToolRegistryEntry) => {
    const wasActive = tool.is_active
    setTogglingId(tool.id)
    try {
      if (wasActive) await toolApi.deactivate(tool.id)
      else await toolApi.activate(tool.id)
      message.success(wasActive ? '已停用，≤60 秒后对模型不可见' : '已启用，≤60 秒后对模型可见')
      await tools.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, wasActive ? '停用失败' : '启用失败'))
    } finally {
      setTogglingId(null)
    }
  }

  const runTry = async () => {
    if (!tryTarget) return
    let args: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(tryArgs || '{}')
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('样例入参必须是 JSON 对象')
      args = parsed as Record<string, unknown>
    } catch (e) {
      setTryError(e instanceof Error ? e.message : '样例入参不是合法 JSON')
      return
    }
    setTrying(true)
    setTryError('')
    setTryResult(undefined)
    try {
      const res = await toolApi.tryRun(tryTarget.id, args)
      setTryResult(res)
      if (res.ok) message.success('试运行成功（沙箱返回，不产生提案）')
    } catch (e) {
      setTryError(getErrorMessage(e, '试运行请求失败'))
    } finally {
      setTrying(false)
    }
  }

  const submitReview = async () => {
    if (!submitTarget) return
    setSubmitting(true)
    try {
      await toolApi.submit(submitTarget.id, submitNote.trim())
      message.success('已送审；平台管理员可在审核工作台处理')
      setSubmitTarget(null)
      setSubmitNote('')
      await tools.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '送审失败'))
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    try {
      await toolApi.remove(deleting.id)
      message.success('工具已删除')
      setDeleting(null)
      await tools.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '删除失败'))
    }
  }

  const columns: TableColumnsType<ToolRegistryEntry> = [
    {
      title: '工具',
      dataIndex: 'tool_name',
      render: (value: string, row) => (
        <div>
          <Space size={6} wrap>
            <strong className="sp-mono">{value}</strong>
            <Tag color={row.tool_type === 'OFFICIAL' ? 'gold' : 'default'}>{row.tool_type === 'OFFICIAL' ? '官方' : '自定义'}</Tag>
            {row.is_verified && <Tag color="success">已验证</Tag>}
            {row.installed_from != null && <Tag color="purple">来自市场</Tag>}
            {row.review_action === 'REJECT' && <Tag color="error">已驳回</Tag>}
            {row.review_action === 'REVOKE' && <Tag color="error">已下架</Tag>}
          </Space>
          <Typography.Paragraph type="secondary" ellipsis={{ rows: 2, tooltip: row.description }} style={{ margin: '2px 0 0', fontSize: 12 }}>
            {row.description}
          </Typography.Paragraph>
          {row.review_note && (
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: 6, padding: '4px 10px' }}
              title={`审核意见：${row.review_note}`}
            />
          )}
        </div>
      ),
    },
    { title: '分类', dataIndex: 'category', width: 110, render: (v: string) => v || <span className="sp-muted">—</span> },
    {
      title: '状态',
      dataIndex: 'is_active',
      width: 92,
      render: (v: boolean) => (v ? <Tag color="success">启用中</Tag> : <Tag>已停用</Tag>),
    },
    { title: '版本', dataIndex: 'version', width: 74, render: (v: number) => <span className="sp-num">v{v}</span> },
    {
      title: '更新时间',
      dataIndex: 'updated_at',
      width: 150,
      render: (v: string) => <span className="sp-num">{dayjs(v).format('YYYY-MM-DD HH:mm')}</span>,
    },
    {
      title: '操作',
      key: 'op',
      width: 330,
      fixed: 'right',
      render: (_, row) => {
        if (!canManage(row)) {
          return (
            <Tooltip title="他人官方工具只读；市场安装副本可在我的工具中管理">
              <span className="sp-muted" style={{ fontSize: 12 }}>
                官方工具（只读）
              </span>
            </Tooltip>
          )
        }
        return (
          <Space size={0} wrap>
            <Button type="link" size="small" icon={<PlayCircleOutlined />} onClick={() => { setTryTarget(row); setTryArgs('{}'); setTryResult(undefined); setTryError('') }}>
              试运行
            </Button>
            <Button type="link" size="small" loading={togglingId === row.id} onClick={() => void toggleActive(row)}>
              {row.is_active ? '停用' : '启用'}
            </Button>
            {row.tool_type === 'CUSTOM' && !row.is_verified && (
              <Button type="link" size="small" icon={<SendOutlined />} onClick={() => { setSubmitTarget(row); setSubmitNote('') }}>
                送审
              </Button>
            )}
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => { setFormError(''); setEditing(row) }}>
              编辑
            </Button>
            <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => setDeleting(row)}>
              删除
            </Button>
          </Space>
        )
      },
    },
  ]

  const toolsDisabled = !enabled && tools.data !== undefined

  return (
    <>
      <PageHeader
        title="我的工具"
        subtitle="数据库存储的纯函数助手工具：JSON 进 JSON 出，在隔离子进程执行；创建后默认停用，试运行通过后再启用"
        extra={
          <Space wrap>
            <Button icon={<ShopOutlined />} onClick={() => { void navigate('/settings?tab=tools&sub=marketplace') }}>
              工具市场
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => void tools.refresh(true)}>
              刷新
            </Button>
            {enabled && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { setFormError(''); setEditing('new') }}>
                新建工具
              </Button>
            )}
          </Space>
        }
      />

      {tools.error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`加载失败：${getErrorMessage(tools.error, '网络异常')}`}
          action={<Button size="small" onClick={() => void tools.refresh()}>重试</Button>}
        />
      )}

      <Card variant="outlined">
        {toolsDisabled ? (
          <EmptyState
            title="工具注册表未启用"
            description="后端开关 ENABLE_TOOL_REGISTRY 关闭（默认关闭）。开启后这里可以创建、启停与试运行自定义工具；审核与市场同样依赖该开关。"
            icon={<ToolIcon />}
          />
        ) : (
          <Table<ToolRegistryEntry>
            rowKey="id"
            size="middle"
            loading={tools.loading && !tools.data}
            columns={columns}
            dataSource={tools.data?.tools ?? []}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            scroll={{ x: 1120 }}
            locale={{ emptyText: <Empty image={<InboxOutlined />} description="还没有工具；新建后先试运行，再启用并送审" /> }}
          />
        )}
      </Card>

      <Modal
        open={editing != null}
        title={editing === 'new' ? '新建工具' : `编辑工具：${editing ? editing.tool_name : ''}`}
        width={760}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={() => void save()}
        onCancel={() => setEditing(null)}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="创建即静态检查"
          description="语法、import 白名单、危险调用与 run(args) 契约会在保存时检查；handler 只能 import json/math/re 等白名单模块，无网络/文件/数据库访问。"
        />
        {formError && <Alert type="error" showIcon style={{ marginBottom: 12 }} title={formError} />}
        <Form form={form} layout="vertical" requiredMark="optional">
          <Space size={12} style={{ display: 'flex' }} align="start">
            <Form.Item
              label="工具名"
              name="tool_name"
              style={{ minWidth: 260 }}
              rules={[
                { required: true, whitespace: true, message: '请填写工具名' },
                { pattern: /^[a-z][a-z0-9_]{2,49}$/, message: '3-50 位小写字母/数字/下划线，且以字母开头' },
              ]}
            >
              <Input maxLength={50} placeholder="如 text_cleanup" className="sp-mono" />
            </Form.Item>
            <Form.Item label="分类" name="category" style={{ flex: 1 }}>
              <Input maxLength={50} placeholder="如 文本处理" />
            </Form.Item>
          </Space>
          <Form.Item label="描述" name="description" rules={[{ required: true, whitespace: true, message: '请填写工具描述' }]} extra="描述会进入模型上下文；请写清能力与边界，最多 300 字">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={300} showCount />
          </Form.Item>
          <Form.Item label="input_schema（JSON）" name="input_schema" rules={[{ required: true, message: '请填写 input_schema' }]} extra="顶层须为 object；required 中的字段必须已在 properties 声明">
            <Input.TextArea autoSize={{ minRows: 4, maxRows: 10 }} className="sp-mono" spellCheck={false} />
          </Form.Item>
          <Form.Item
            label="handler_code（Python）"
            name="handler_code"
            rules={codeRequired ? [{ required: true, whitespace: true, message: '请填写 handler 源码' }] : []}
            extra={
              codeRequired
                ? '顶层定义 run(args)；JSON 进 JSON 出，禁止 eval/exec/open 等调用'
                : '源码仅作者可见；留空表示保留现有源码，仅修改元数据'
            }
          >
            <Input.TextArea autoSize={{ minRows: 8, maxRows: 18 }} className="sp-mono" spellCheck={false} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={tryTarget != null}
        title={`试运行：${tryTarget?.tool_name ?? ''}`}
        width={640}
        okText="运行"
        cancelText="关闭"
        confirmLoading={trying}
        onOk={() => void runTry()}
        onCancel={() => setTryTarget(null)}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          title="与正式调用同一沙箱（超时减半）"
          description="试运行不产生提案、不接触会话/短剧数据；超时、崩溃与输出超限是确定性错误，不会自动重试。"
        />
        <label htmlFor="sp-tool-try-args" style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
          样例入参（JSON 对象）
        </label>
        <Input.TextArea
          id="sp-tool-try-args"
          value={tryArgs}
          onChange={(e) => setTryArgs(e.target.value)}
          autoSize={{ minRows: 5, maxRows: 10 }}
          className="sp-mono"
          spellCheck={false}
          aria-label="样例入参"
        />
        {tryError && <Alert type="error" showIcon style={{ marginTop: 12 }} title={tryError} />}
        {tryResult?.ok && (
          <Alert
            type="success"
            showIcon
            style={{ marginTop: 12 }}
            title="试运行成功"
            description={<pre className="sp-mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(tryResult.result, null, 2)}</pre>}
          />
        )}
        {tryResult && !tryResult.ok && (
          <Alert
            type="error"
            showIcon
            style={{ marginTop: 12 }}
            title="沙箱执行失败（确定性错误，不会自动重试）"
            description={<span className="sp-mono">{tryResult.error}</span>}
          />
        )}
      </Modal>

      <Modal
        open={submitTarget != null}
        title={`送审：${submitTarget?.tool_name ?? ''}`}
        width={520}
        okText="提交送审"
        cancelText="取消"
        confirmLoading={submitting}
        onOk={() => void submitReview()}
        onCancel={() => setSubmitTarget(null)}
        destroyOnHidden
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title="送审会写入不可修改的审核审计"
          description="平台管理员在「工具审核」工作台验证或驳回；驳回原因会回显给你。"
        />
        <Input.TextArea
          value={submitNote}
          onChange={(e) => setSubmitNote(e.target.value)}
          placeholder="送审说明（可选，≤500 字）"
          maxLength={500}
          showCount
          autoSize={{ minRows: 3, maxRows: 6 }}
          aria-label="送审说明"
        />
      </Modal>

      <ConfirmDialog
        open={deleting != null}
        danger
        title="删除工具"
        okText="删除"
        content={
          <p style={{ margin: 0 }}>
            删除「{deleting?.tool_name}」后，其评分与审核日志一并删除且不可恢复；已安装的副本会保留，但不再与源关联。
          </p>
        }
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </>
  )
}

/** 空态图标：避免再引入一个仅此处使用的 antd 图标语义 */
function ToolIcon() {
  return <ShopOutlined />
}
