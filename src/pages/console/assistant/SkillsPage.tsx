import { EditOutlined, InboxOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import {
  App,
  Button,
  Card,
  Empty,
  Form,
  Input,
  Modal,
  Progress,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableColumnsType,
} from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { skillLibraryApi } from '@/api/learning'
import { playsApi } from '@/api/plays'
import { PageHeader } from '@/components/ui/PageHeader'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { SkillLibraryEntry, SkillLibraryPayload, SkillScope, SkillType } from '@/types/learning'
import type { Play } from '@/types/models'
import { canWritePlay } from '@/utils/permissions'
import './learning.css'

const SKILL_TYPE_LABEL: Record<SkillType, string> = {
  STYLE: '风格',
  STRUCTURE: '结构',
  TOOL_SEQUENCE: '工具序列',
  RECOVERY: '失败恢复',
  OTHER: '其他',
}

const SKILL_TYPE_OPTIONS = (Object.keys(SKILL_TYPE_LABEL) as SkillType[]).map((value) => ({
  value,
  label: SKILL_TYPE_LABEL[value],
}))

const MAX_LIST_ITEMS = 8

type FormValues = {
  name: string
  scope: SkillScope
  play: number | null
  skill_type: SkillType
  description: string
  trigger_conditions: string[]
  execution_steps: string[]
  is_active: boolean
}

const DEFAULTS: FormValues = {
  name: '',
  scope: 'PLAY',
  play: null,
  skill_type: 'OTHER',
  description: '',
  trigger_conditions: [],
  execution_steps: [],
  is_active: true,
}

const percent = (v: number) => `${(v * 100).toFixed(1)}%`

/**
 * 技能库管理（learning）：运行期沉淀的可复用经验。
 * 置信度 / 成功失败计数只读；GLOBAL 作用域仅平台管理员可写。
 */
export default function SkillsPage() {
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [form] = Form.useForm<FormValues>()
  const scope = Form.useWatch('scope', form)
  const skills = useRequest(() => skillLibraryApi.list(), [])
  const plays = useRequest(() => playsApi.list(), [])
  const [playFilter, setPlayFilter] = useState<'all' | 'global' | number>('all')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<SkillLibraryEntry | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [archiving, setArchiving] = useState<SkillLibraryEntry | null>(null)

  const playById = useMemo(() => new Map((plays.data ?? []).map((p) => [p.id, p])), [plays.data])
  const writablePlays = useMemo(
    () => (plays.data ?? []).filter((p) => canWritePlay(user, p)),
    [plays.data, user],
  )

  const canEdit = (skill: SkillLibraryEntry) => {
    if (skill.play == null) return isAdmin
    return canWritePlay(user, playById.get(skill.play))
  }

  const rows = useMemo(() => {
    return (skills.data ?? [])
      .filter((s) => showArchived || s.is_active)
      .filter((s) => {
        if (playFilter === 'all') return true
        if (playFilter === 'global') return s.play == null
        return s.play == null || s.play === playFilter
      })
      .sort((a, b) => b.confidence - a.confidence || b.success_count - a.success_count || a.name.localeCompare(b.name))
  }, [skills.data, showArchived, playFilter])

  // 打开表单时回填（新建用默认值）；scope=GLOBAL 时 play 置空
  useEffect(() => {
    if (editing == null) return
    if (editing === 'new') {
      form.resetFields()
      form.setFieldsValue({
        ...DEFAULTS,
        scope: isAdmin ? 'GLOBAL' : 'PLAY',
        play: writablePlays[0]?.id ?? null,
      })
      return
    }
    form.resetFields()
    form.setFieldsValue({
      name: editing.name,
      scope: editing.scope,
      play: editing.play,
      skill_type: editing.skill_type,
      description: editing.description,
      trigger_conditions: editing.trigger_conditions,
      execution_steps: editing.execution_steps,
      is_active: editing.is_active,
    })
  }, [editing, form, isAdmin, writablePlays])

  const submit = async () => {
    const values = await form.validateFields()
    const payload: SkillLibraryPayload = {
      name: values.name.trim(),
      scope: values.scope,
      play: values.scope === 'GLOBAL' ? null : (values.play ?? null),
      skill_type: values.skill_type,
      description: values.description ?? '',
      trigger_conditions: (values.trigger_conditions ?? []).map((v) => v.trim()).filter(Boolean),
      execution_steps: (values.execution_steps ?? []).map((v) => v.trim()).filter(Boolean),
      is_active: values.is_active ?? true,
    }
    if (payload.scope === 'PLAY' && payload.play == null) {
      message.error('短剧级技能必须选择短剧')
      return
    }
    setSaving(true)
    try {
      if (editing === 'new') await skillLibraryApi.create(payload)
      else if (editing) await skillLibraryApi.update(editing.id, payload)
      message.success(editing === 'new' ? '技能已创建' : '技能已保存')
      setEditing(null)
      await skills.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const archive = async () => {
    if (!archiving) return
    try {
      await skillLibraryApi.archive(archiving.id)
      message.success('已归档，不再参与检索注入')
      setArchiving(null)
      await skills.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '归档失败'))
    }
  }

  const restore = async (skill: SkillLibraryEntry) => {
    try {
      await skillLibraryApi.update(skill.id, { is_active: true })
      message.success('已重新启用')
      await skills.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '启用失败'))
    }
  }

  const columns: TableColumnsType<SkillLibraryEntry> = [
    {
      title: '技能',
      dataIndex: 'name',
      render: (v: string, r) => (
        <div>
          <strong>{v}</strong>
          {r.description && (
            <Typography.Paragraph type="secondary" ellipsis={{ rows: 2, tooltip: r.description }} style={{ margin: '2px 0 0', fontSize: 12 }}>
              {r.description}
            </Typography.Paragraph>
          )}
        </div>
      ),
    },
    {
      title: '作用域',
      dataIndex: 'play',
      width: 150,
      render: (playId: number | null) =>
        playId == null ? (
          <Tag color="purple">全局</Tag>
        ) : (
          <Tag color="blue">{playById.get(playId)?.title ?? `短剧 #${playId}`}</Tag>
        ),
    },
    { title: '类型', dataIndex: 'skill_type', width: 100, render: (v: SkillType) => SKILL_TYPE_LABEL[v] ?? v },
    {
      title: '置信度',
      dataIndex: 'confidence',
      width: 150,
      sorter: (a, b) => a.confidence - b.confidence,
      defaultSortOrder: 'descend',
      render: (v: number, r) => (
        <Tooltip title={`Laplace 平滑：${r.success_count} 成功 / ${r.failure_count} 失败`}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Progress percent={Math.round(v * 1000) / 10} size="small" showInfo={false} style={{ flex: 1, minWidth: 70 }} />
            <span className="sp-num" style={{ fontSize: 12 }}>{percent(v)}</span>
          </div>
        </Tooltip>
      ),
    },
    {
      title: '成功 / 失败',
      key: 'samples',
      width: 110,
      align: 'right',
      render: (_, r) => (
        <span className="sp-num">
          {r.success_count} / {r.failure_count}
          <span className="sp-muted">（{r.samples}）</span>
        </span>
      ),
    },
    {
      title: '触发条件',
      dataIndex: 'trigger_conditions',
      render: (items: string[]) =>
        items.length ? (
          <Space size={[4, 4]} wrap>
            {items.slice(0, 3).map((t) => <Tag key={t}>{t}</Tag>)}
            {items.length > 3 && <span className="sp-muted">+{items.length - 3}</span>}
          </Space>
        ) : (
          <span className="sp-muted">—</span>
        ),
    },
    {
      title: '状态',
      dataIndex: 'is_active',
      width: 88,
      render: (v: boolean) => (v ? <Tag color="success">启用中</Tag> : <Tag>已归档</Tag>),
    },
    {
      title: '操作',
      key: 'op',
      width: 150,
      fixed: 'right',
      render: (_, r) => {
        const editable = canEdit(r)
        return (
          <Space size={0}>
            <Tooltip title={editable ? undefined : '仅管理员可维护全局技能；短剧技能需剧内写权限'}>
              <Button type="link" size="small" disabled={!editable} icon={<EditOutlined />} onClick={() => setEditing(r)}>
                编辑
              </Button>
            </Tooltip>
            {r.is_active ? (
              <Button type="link" size="small" danger disabled={!editable} onClick={() => setArchiving(r)}>
                归档
              </Button>
            ) : (
              <Button type="link" size="small" disabled={!editable} onClick={() => void restore(r)}>
                启用
              </Button>
            )}
          </Space>
        )
      },
    },
  ]

  return (
    <>
      <PageHeader
        title="技能库"
        subtitle="助手从成功轮次沉淀的可复用经验；置信度与计数由学习流程维护，只读"
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => void skills.refresh(true)}>
              刷新
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              disabled={!isAdmin && writablePlays.length === 0}
              onClick={() => setEditing('new')}
            >
              新建技能
            </Button>
          </Space>
        }
      >
        <div className="sp-toolbar" style={{ marginTop: 12 }}>
          <Select
            aria-label="按短剧过滤"
            value={playFilter}
            onChange={(v) => setPlayFilter(v)}
            style={{ minWidth: 220 }}
            options={[
              { value: 'all', label: '全部作用域' },
              { value: 'global', label: '仅全局技能' },
              ...(plays.data ?? []).map((p) => ({ value: p.id, label: `短剧 · ${p.title}（含全局）` })),
            ]}
          />
          <Segmented
            value={showArchived ? 'all' : 'active'}
            onChange={(v) => setShowArchived(v === 'all')}
            options={[
              { value: 'active', label: '启用中' },
              { value: 'all', label: '含已归档' },
            ]}
          />
          <span className="sp-muted" style={{ fontSize: 13 }}>
            共 {rows.length} 条
          </span>
        </div>
      </PageHeader>

      <Card variant="outlined">
        <Table<SkillLibraryEntry>
          rowKey="id"
          size="middle"
          loading={skills.loading && !skills.data}
          columns={columns}
          dataSource={rows}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          scroll={{ x: 1080 }}
          locale={{ emptyText: <Empty image={<InboxOutlined />} description="还没有技能；成功轮次会自动沉淀，也可以手动新建" /> }}
        />
      </Card>

      <Modal
        open={editing != null}
        title={editing === 'new' ? '新建技能' : `编辑技能：${editing ? editing.name : ''}`}
        okText="保存"
        cancelText="取消"
        confirmLoading={saving}
        onOk={() => void submit()}
        onCancel={() => setEditing(null)}
        destroyOnHidden
        width={720}
      >
        <Form form={form} layout="vertical" requiredMark="optional">
          <Form.Item label="技能名" name="name" rules={[{ required: true, whitespace: true, message: '请填写技能名' }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Space size={12} style={{ display: 'flex' }} align="start">
            <Form.Item label="作用域" name="scope" style={{ minWidth: 180 }} rules={[{ required: true }]}>
              <Select
                options={
                  isAdmin
                    ? [
                        { value: 'GLOBAL', label: '全局（仅管理员可写）' },
                        { value: 'PLAY', label: '短剧级' },
                      ]
                    : [{ value: 'PLAY', label: '短剧级' }]
                }
              />
            </Form.Item>
            {scope !== 'GLOBAL' && (
              <Form.Item
                label="短剧"
                name="play"
                style={{ flex: 1 }}
                rules={[{ required: true, message: '请选择短剧' }]}
                extra={writablePlays.length === 0 ? '你还没有可写的短剧' : undefined}
              >
                <Select
                  placeholder="选择短剧"
                  options={writablePlays.map((p: Play) => ({ value: p.id, label: p.title }))}
                />
              </Form.Item>
            )}
            <Form.Item label="类型" name="skill_type" style={{ minWidth: 150 }} rules={[{ required: true }]}>
              <Select options={SKILL_TYPE_OPTIONS} />
            </Form.Item>
          </Space>
          <Form.Item label="描述" name="description">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={500} showCount />
          </Form.Item>
          <Form.Item label="触发条件" extra={`最多 ${MAX_LIST_ITEMS} 条；技能检索按这些关键词匹配后续消息`}>
            <Form.List name="trigger_conditions">
              {(fields, { add, remove }) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {fields.map((field) => (
                    <Space key={field.key} align="start" style={{ width: '100%' }}>
                      <Form.Item {...field} style={{ marginBottom: 0, flex: 1 }} rules={[{ max: 100, message: '单条不超过 100 字' }]}>
                        <Input placeholder="如：反转、节奏" maxLength={100} />
                      </Form.Item>
                      <Button type="text" danger onClick={() => remove(field.name)} aria-label="删除触发条件">
                        删除
                      </Button>
                    </Space>
                  ))}
                  <Button type="dashed" onClick={() => add('')} disabled={fields.length >= MAX_LIST_ITEMS} icon={<PlusOutlined />}>
                    添加触发条件
                  </Button>
                </div>
              )}
            </Form.List>
          </Form.Item>
          <Form.Item label="执行步骤" extra={`最多 ${MAX_LIST_ITEMS} 条`}>
            <Form.List name="execution_steps">
              {(fields, { add, remove }) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {fields.map((field) => (
                    <Space key={field.key} align="start" style={{ width: '100%' }}>
                      <Form.Item {...field} style={{ marginBottom: 0, flex: 1 }} rules={[{ max: 100, message: '单条不超过 100 字' }]}>
                        <Input placeholder="如：读取相关剧本" maxLength={100} />
                      </Form.Item>
                      <Button type="text" danger onClick={() => remove(field.name)} aria-label="删除执行步骤">
                        删除
                      </Button>
                    </Space>
                  ))}
                  <Button type="dashed" onClick={() => add('')} disabled={fields.length >= MAX_LIST_ITEMS} icon={<PlusOutlined />}>
                    添加执行步骤
                  </Button>
                </div>
              )}
            </Form.List>
          </Form.Item>
          {editing !== 'new' && (
            <Form.Item label="启用" name="is_active" valuePropName="checked" extra="归档后不再参与检索注入，可随时重新启用">
              <Switch />
            </Form.Item>
          )}
        </Form>
      </Modal>

      <ConfirmDialog
        open={archiving != null}
        title="归档技能"
        okText="归档"
        content={
          <p style={{ margin: 0 }}>
            归档「{archiving?.name}」后，它不再参与检索与提示词注入；历史计数保留，可在「含已归档」中重新启用。
          </p>
        }
        onConfirm={archive}
        onCancel={() => setArchiving(null)}
      />
    </>
  )
}
