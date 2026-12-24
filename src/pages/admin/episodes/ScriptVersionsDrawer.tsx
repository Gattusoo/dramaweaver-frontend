import { BranchesOutlined, DiffOutlined, PlusOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Collapse,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
  type TableColumnsType,
} from 'antd'
import { isAxiosError } from 'axios'
import dayjs from 'dayjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { scriptVersionApi } from '@/api/learning'
import type { MergeResolutions, ScriptDiff, ScriptVersion, ScriptVersionsResponse } from '@/types/learning'
import { timeAgo } from '@/utils/labels'
import '@/pages/console/assistant/learning.css'

export interface ScriptVersionsDrawerProps {
  open: boolean
  playId: number
  episodeNumber: number
  canWrite: boolean
  onClose: () => void
}

type SnapshotValues = { branch_name: string; summary?: string }
type BranchValues = { branch_name: string; summary?: string }
type MergeValues = { base: number; ours: number; theirs: number; branch_name: string; resolutionsText: string }

type CompareState = {
  from: ScriptVersion
  target: number
  diff?: ScriptDiff
  loading: boolean
  error?: string
}

const showValue = (v: unknown) => {
  if (v == null || v === '') return '—'
  return typeof v === 'string' ? v : JSON.stringify(v)
}

/** 结构化剧本 diff：正文行级 + 场景字段级（scene_changes 路径 → {from,to}） */
function DiffView({ diff }: { diff: ScriptDiff }) {
  const rows = useMemo(
    () =>
      Object.entries(diff.scene_changes).flatMap(([scene, fields]) =>
        Object.entries(fields).map(([field, change]) => ({
          key: `${scene}-${field}`,
          scene: field === '__scene__' ? `场景 ${scene} · 存在性` : `场景 ${scene} · ${field}`,
          from: field === '__scene__' ? (change.from ? '存在' : '不存在') : showValue(change.from),
          to: field === '__scene__' ? (change.to ? '存在' : '不存在') : showValue(change.to),
        })),
      ),
    [diff],
  )

  if (diff.identical) return <Alert type="success" showIcon title="两个版本内容一致" />
  return (
    <div>
      <h4 style={{ margin: '0 0 8px' }}>
        {diff.from.branch} v{diff.from.version} → {diff.to.branch} v{diff.to.version}
      </h4>
      <h5 className="sp-section-title" style={{ marginTop: 0 }}>正文</h5>
      {diff.text_changes.length ? (
        <div className="sp-script-diff" aria-label="正文行级差异">
          {diff.text_changes.map((c, i) => (
            <div key={`${c.kind}-${i}`} className={`sp-script-diff__line sp-script-diff__line--${c.kind}`}>
              <span className="sp-script-diff__mark" aria-hidden="true">{c.kind === 'add' ? '+' : '−'}</span>
              <span>{c.line}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="sp-muted" style={{ marginTop: 0 }}>正文无差异</p>
      )}
      <h5 className="sp-section-title">场景字段</h5>
      {rows.length ? (
        <Table
          rowKey="key"
          size="small"
          pagination={false}
          dataSource={rows}
          columns={[
            { title: '字段', dataIndex: 'scene', width: 200 },
            { title: '旧值', dataIndex: 'from', render: (v: string) => <span className="sp-mono">{v}</span> },
            { title: '新值', dataIndex: 'to', render: (v: string) => <span className="sp-mono">{v}</span> },
          ]}
        />
      ) : (
        <p className="sp-muted" style={{ marginTop: 0 }}>场景字段无差异</p>
      )}
    </div>
  )
}

/**
 * 剧本版本抽屉：按分支分组列出快照，支持创建快照 / 建分支 / 版本对比 / 三方合并。
 * 只读成员可查看与对比；写操作按剧内 edit 权限由后端强制，前端同步隐藏按钮。
 */
export function ScriptVersionsDrawer({ open, playId, episodeNumber, canWrite, onClose }: ScriptVersionsDrawerProps) {
  const { message } = App.useApp()
  const [data, setData] = useState<ScriptVersionsResponse>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [snapshotOpen, setSnapshotOpen] = useState(false)
  const [snapshotForm] = Form.useForm<SnapshotValues>()
  const [creating, setCreating] = useState(false)
  const [branchFrom, setBranchFrom] = useState<ScriptVersion | null>(null)
  const [branchForm] = Form.useForm<BranchValues>()
  const [branching, setBranching] = useState(false)
  const [compare, setCompare] = useState<CompareState | null>(null)
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeForm] = Form.useForm<MergeValues>()
  const [merging, setMerging] = useState(false)
  const [mergeError, setMergeError] = useState<string>()

  const load = useCallback(async () => {
    setLoading(true)
    setError(undefined)
    try {
      setData(await scriptVersionApi.list(playId, { episode: episodeNumber }))
    } catch (e) {
      setError(getErrorMessage(e, '加载版本失败'))
    } finally {
      setLoading(false)
    }
  }, [playId, episodeNumber])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- 抽屉打开时触发版本列表请求，load 内同步置加载态（外部数据同步）
    if (open) void load()
  }, [open, load])

  const versions = useMemo(() => data?.versions ?? [], [data])
  const groups = useMemo(() => {
    const map = new Map<string, ScriptVersion[]>()
    for (const v of versions) map.set(v.branch_name, [...(map.get(v.branch_name) ?? []), v])
    for (const list of map.values()) list.sort((a, b) => b.version - a.version)
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [versions])

  const openSnapshot = () => {
    snapshotForm.setFieldsValue({ branch_name: 'main', summary: '' })
    setSnapshotOpen(true)
  }

  const createSnapshot = async () => {
    const values = await snapshotForm.validateFields()
    setCreating(true)
    try {
      await scriptVersionApi.create(playId, {
        episode: episodeNumber,
        branch_name: values.branch_name.trim(),
        summary: values.summary ?? '',
      })
      message.success('版本快照已创建')
      setSnapshotOpen(false)
      await load()
    } catch (e) {
      message.error(getErrorMessage(e, '创建快照失败'))
    } finally {
      setCreating(false)
    }
  }

  const openBranch = (version: ScriptVersion) => {
    branchForm.setFieldsValue({ branch_name: `${version.branch_name}-fork`, summary: '' })
    setBranchFrom(version)
  }

  const createBranch = async () => {
    if (!branchFrom) return
    const values = await branchForm.validateFields()
    setBranching(true)
    try {
      await scriptVersionApi.branch(playId, branchFrom.id, {
        branch_name: values.branch_name.trim(),
        summary: values.summary ?? '',
      })
      message.success('分支已创建')
      setBranchFrom(null)
      await load()
    } catch (e) {
      message.error(getErrorMessage(e, '创建分支失败'))
    } finally {
      setBranching(false)
    }
  }

  const runDiff = async (from: ScriptVersion, target: number) => {
    setCompare({ from, target, loading: true })
    try {
      const diff = await scriptVersionApi.diff(playId, from.id, target)
      setCompare({ from, target, diff, loading: false })
    } catch (e) {
      setCompare({ from, target, loading: false, error: getErrorMessage(e, '对比失败') })
    }
  }

  const openCompare = (version: ScriptVersion) => {
    const target = versions.find((v) => v.id !== version.id)
    if (!target) {
      message.info('至少需要两个版本才能对比')
      return
    }
    void runDiff(version, target.id)
  }

  const openMerge = () => {
    const first = versions[0]
    const second = versions[1]
    const last = versions[versions.length - 1]
    if (versions.length < 3 || !first || !second || !last) {
      message.info('三方合并至少需要三个版本')
      return
    }
    const firstBranch = first.branch_name
    const ours = first
    const theirs = versions.find((v) => v.branch_name !== firstBranch) ?? second
    const base = last
    mergeForm.setFieldsValue({
      base: base.id,
      ours: ours.id,
      theirs: theirs.id,
      branch_name: `merge-${dayjs().format('MMDD-HHmm')}`,
      resolutionsText: '{}',
    })
    setMergeError(undefined)
    setMergeOpen(true)
  }

  const submitMerge = async () => {
    const values = await mergeForm.validateFields()
    let resolutions: MergeResolutions
    try {
      const parsed: unknown = JSON.parse(values.resolutionsText || '{}')
      if (typeof parsed !== 'object' || parsed == null || Array.isArray(parsed)) throw new Error('resolutions 必须是 JSON 对象')
      resolutions = parsed as MergeResolutions
    } catch (e) {
      message.error(e instanceof SyntaxError ? `resolutions JSON 语法错误：${e.message}` : (e as Error).message)
      return
    }
    setMerging(true)
    setMergeError(undefined)
    try {
      const merged = await scriptVersionApi.merge(playId, {
        base: values.base,
        ours: values.ours,
        theirs: values.theirs,
        branch_name: values.branch_name.trim(),
        resolutions,
      })
      message.success(`已合并为 ${merged.branch_name} v${merged.version}`)
      setMergeOpen(false)
      await load()
    } catch (e) {
      const detail = getErrorMessage(e, '合并失败')
      const conflict = isAxiosError(e) && e.response?.status === 409
      setMergeError(
        conflict
          ? `${detail}。后端当前只返回冲突数量、不返回冲突路径；请在上方 resolutions 中按字段路径显式指定 ours / theirs 后重试。`
          : detail,
      )
    } finally {
      setMerging(false)
    }
  }

  const versionOptions = versions.map((v) => ({
    value: v.id,
    label: `${v.branch_name} v${v.version}${v.summary ? ` · ${v.summary}` : ''}`,
  }))

  const versionColumns: TableColumnsType<ScriptVersion> = [
    {
      title: '版本',
      dataIndex: 'version',
      width: 90,
      render: (v: number, r) => (
        <span>
          <strong className="sp-num">v{v}</strong>
          {r.parent != null && <Tag style={{ marginLeft: 6 }}>父 {r.parent}</Tag>}
        </span>
      ),
    },
    {
      title: '说明',
      dataIndex: 'summary',
      render: (v: string) => (v ? <Typography.Text ellipsis={{ tooltip: v }}>{v}</Typography.Text> : <span className="sp-muted">—</span>),
    },
    {
      title: '创建',
      dataIndex: 'created_at',
      width: 110,
      render: (v: string) => <span title={dayjs(v).format('YYYY-MM-DD HH:mm:ss')}>{timeAgo(v)}</span>,
    },
    {
      title: '操作',
      key: 'op',
      width: 150,
      render: (_, r) => (
        <Space size={0}>
          <Button type="link" size="small" icon={<DiffOutlined />} onClick={() => openCompare(r)}>
            对比
          </Button>
          {canWrite && (
            <Button type="link" size="small" icon={<BranchesOutlined />} onClick={() => openBranch(r)}>
              建分支
            </Button>
          )}
        </Space>
      ),
    },
  ]

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        size={860}
        title={`剧本版本 · EP${episodeNumber}`}
        extra={
          <Space>
            {canWrite && (
              <>
                <Button icon={<PlusOutlined />} onClick={openSnapshot}>
                  新建快照
                </Button>
                <Button icon={<BranchesOutlined />} disabled={versions.length < 3} onClick={openMerge}>
                  三方合并
                </Button>
              </>
            )}
            <Button onClick={onClose}>关闭</Button>
          </Space>
        }
      >
        {!canWrite && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            title="你对该短剧只有查看权限，可以浏览版本与对比内容，不能创建快照、分支或合并。"
          />
        )}
        {error ? (
          <Alert
            type="error"
            showIcon
            title={error}
            action={<Button size="small" onClick={() => void load()}>重试</Button>}
          />
        ) : loading && !data ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : groups.length === 0 ? (
          <Empty description="还没有版本快照；写权限成员可以创建第一个" />
        ) : (
          <>
            <div className="sp-toolbar" style={{ marginBottom: 12 }}>
              {data?.branches.map((b) => (
                <Tag key={b.branch_name} color="blue">
                  {b.branch_name} · v{b.version}
                </Tag>
              ))}
              <span className="sp-muted" style={{ fontSize: 12 }}>共 {versions.length} 个版本</span>
            </div>
            <Collapse
              defaultActiveKey={groups.map(([name]) => name)}
              items={groups.map(([branch, list]) => ({
                key: branch,
                label: `${branch}（${list.length} 个版本）`,
                children: (
                  <Table<ScriptVersion>
                    rowKey="id"
                    size="small"
                    columns={versionColumns}
                    dataSource={list}
                    pagination={false}
                  />
                ),
              }))}
            />
          </>
        )}
      </Drawer>

      <Modal
        open={snapshotOpen}
        title={`新建版本快照 · EP${episodeNumber}`}
        okText="创建"
        cancelText="取消"
        confirmLoading={creating}
        onOk={() => void createSnapshot()}
        onCancel={() => setSnapshotOpen(false)}
        destroyOnHidden
      >
        <Form form={snapshotForm} layout="vertical">
          <Form.Item label="分支名" name="branch_name" rules={[{ required: true, whitespace: true, message: '请填写分支名' }]}>
            <Input maxLength={100} placeholder="main" />
          </Form.Item>
          <Form.Item label="说明" name="summary">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={500} showCount placeholder="这次快照改了什么" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={branchFrom != null}
        title={branchFrom ? `从 ${branchFrom.branch_name} v${branchFrom.version} 创建分支` : '创建分支'}
        okText="创建分支"
        cancelText="取消"
        confirmLoading={branching}
        onOk={() => void createBranch()}
        onCancel={() => setBranchFrom(null)}
        destroyOnHidden
      >
        <Form form={branchForm} layout="vertical">
          <Form.Item label="新分支名" name="branch_name" rules={[{ required: true, whitespace: true, message: '请填写分支名' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item label="说明" name="summary">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={500} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={compare != null}
        title={compare ? `版本对比：${compare.from.branch_name} v${compare.from.version}` : '版本对比'}
        onCancel={() => setCompare(null)}
        footer={<Button onClick={() => setCompare(null)}>关闭</Button>}
        destroyOnHidden
        width={860}
      >
        {compare && (
          <>
            <Select
              aria-label="对比目标版本"
              value={compare.target}
              style={{ width: '100%', marginBottom: 12 }}
              options={versionOptions.filter((o) => o.value !== compare.from.id)}
              onChange={(v) => void runDiff(compare.from, Number(v))}
            />
            {compare.loading ? (
              <Skeleton active paragraph={{ rows: 6 }} />
            ) : compare.error ? (
              <Alert type="error" showIcon title={compare.error} />
            ) : compare.diff ? (
              <DiffView diff={compare.diff} />
            ) : null}
          </>
        )}
      </Modal>

      <Modal
        open={mergeOpen}
        title="三方合并"
        okText="合并"
        cancelText="取消"
        confirmLoading={merging}
        onOk={() => void submitMerge()}
        onCancel={() => setMergeOpen(false)}
        destroyOnHidden
        width={720}
      >
        <Form form={mergeForm} layout="vertical">
          <Space size={12} style={{ display: 'flex' }} align="start">
            <Form.Item label="base（共同祖先）" name="base" style={{ flex: 1 }} rules={[{ required: true }]}>
              <Select options={versionOptions} />
            </Form.Item>
            <Form.Item label="ours（主线）" name="ours" style={{ flex: 1 }} rules={[{ required: true }]}>
              <Select options={versionOptions} />
            </Form.Item>
            <Form.Item label="theirs（合入）" name="theirs" style={{ flex: 1 }} rules={[{ required: true }]}>
              <Select options={versionOptions} />
            </Form.Item>
          </Space>
          <Form.Item label="新分支名" name="branch_name" rules={[{ required: true, whitespace: true, message: '请填写分支名' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            label="resolutions（可选）"
            name="resolutionsText"
            extra={'字段路径 → "ours" | "theirs" | 值。例如 {"text":"ours","scenes.1.description":"theirs"}；未指定的冲突会导致 409。'}
          >
            <Input.TextArea className="sp-mono" autoSize={{ minRows: 5, maxRows: 12 }} spellCheck={false} />
          </Form.Item>
        </Form>
        {mergeError && <Alert type="error" showIcon title={mergeError} style={{ marginTop: 8 }} />}
      </Modal>
    </>
  )
}

export default ScriptVersionsDrawer
