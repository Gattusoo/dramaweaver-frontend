import { ApartmentOutlined, BranchesOutlined, CompressOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons'
import { Alert, App, Button, Drawer, Empty, Input, Modal, Skeleton, Tabs, Tag, Tree } from 'antd'
import type { TreeDataNode } from 'antd'
import { useMemo, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useRequest } from '@/hooks/useRequest'
import type { HarnessDiagnostics, PlanState } from '@/hooks/useAssistantSession'
import type { CompactionData, SessionTreeEntryNode, TreeBranchEntry, TreeForkResponse } from '@/types/assistant'
import { PlanProgressIndicator } from './PlanProgressIndicator'

const ENTRY_TYPE_LABEL: Record<string, string> = {
  user_message: '用户消息',
  assistant_message: '助手消息',
  tool_result: '工具结果',
  compaction: '压缩摘要',
  reflection: '反思',
  branch_summary: '分支摘要',
  plan: '计划',
  plan_update: '计划更新',
  virtual: '起点',
  empty: '空会话',
}

const entryLabel = (type: string) => ENTRY_TYPE_LABEL[type] ?? type

function findEntry(node: SessionTreeEntryNode | undefined, id: string | null): SessionTreeEntryNode | undefined {
  if (!node || !id) return undefined
  if (node.id === id) return node
  for (const child of node.children) {
    const hit = findEntry(child, id)
    if (hit) return hit
  }
  return undefined
}

function toTreeData(node: SessionTreeEntryNode, activeId: string | null): TreeDataNode {
  return {
    key: node.id,
    title: (
      <span className="sp-tree__node">
        <span className="sp-tree__type">{entryLabel(node.type)}</span>
        {node.content_preview && <span className="sp-tree__preview">{node.content_preview}</span>}
        {node.id === activeId && <Tag color="cyan">当前</Tag>}
      </span>
    ),
    children: node.children.map((c) => toTreeData(c, activeId)),
  }
}

function branchPreview(entry: TreeBranchEntry) {
  const raw = entry.content?.preview ?? entry.content?.message_id ?? entry.content
  return typeof raw === 'string' ? raw : JSON.stringify(raw)
}

export interface HarnessDrawerProps {
  sessionId: number
  running: boolean
  canWrite: boolean
  plan: PlanState | null
  diagnostics: HarnessDiagnostics
  onClose: () => void
  /** 导航成功后重新加载消息、提案与计划 */
  onAfterNavigate: () => void | Promise<void>
  /** 压缩成功后刷新树与摘要 */
  onAfterCompact: () => void | Promise<void>
  /** 打开「放弃计划」确认（由工作台统一处理） */
  onRequestCancelPlan: () => void
}

/** 工作台运行诊断：只读会话树 + 导航/fork + 手动压缩 + 计划状态 */
export function HarnessDrawer(props: HarnessDrawerProps) {
  const { sessionId, running, canWrite, plan, diagnostics, onClose, onAfterNavigate, onAfterCompact, onRequestCancelPlan } = props
  const { message } = App.useApp()
  const [treeVersion, setTreeVersion] = useState(0)
  const treeReq = useRequest(() => assistantApi.getSessionTree(sessionId), [sessionId, treeVersion])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [navTarget, setNavTarget] = useState<string | null>(null)
  const [navigating, setNavigating] = useState(false)
  const [branchSummary, setBranchSummary] = useState<string | null>(null)
  const [fork, setFork] = useState<TreeForkResponse | null>(null)
  const [forkLoading, setForkLoading] = useState(false)

  const activeId = treeReq.data?.active_entry_id ?? null
  const currentId = selectedId ?? activeId
  const selected = findEntry(treeReq.data?.tree, currentId)
  const treeData = useMemo(
    () => (treeReq.data ? [toTreeData(treeReq.data.tree, activeId)] : []),
    [treeReq.data, activeId],
  )
  const alreadyActive = currentId != null && currentId === activeId
  const treeBlocked = running || !canWrite

  const navigate = async () => {
    if (!navTarget) return
    setNavigating(true)
    try {
      const res = await assistantApi.navigateTree(sessionId, navTarget)
      setSelectedId(res.active_entry_id)
      setBranchSummary(res.branch_summary)
      setTreeVersion((v) => v + 1)
      message.success('已切换分支，后续消息将从这里继续')
      await onAfterNavigate()
      setNavTarget(null)
    } catch (e) {
      // 服务端失败时不做本地乐观切换：当前活动条目与消息视图保持原样
      message.error(getErrorMessage(e, '导航失败，当前分支未改变'))
    } finally {
      setNavigating(false)
    }
  }

  const previewFork = async () => {
    if (!currentId) return
    setForkLoading(true)
    try {
      setFork(await assistantApi.forkTree(sessionId, currentId))
    } catch (e) {
      message.error(getErrorMessage(e, '分支预览失败'))
    } finally {
      setForkLoading(false)
    }
  }

  const [instructions, setInstructions] = useState('')
  const [compactOpen, setCompactOpen] = useState(false)
  const [compacting, setCompacting] = useState(false)
  const [compactError, setCompactError] = useState<unknown>()
  const [lastCompaction, setLastCompaction] = useState<CompactionData | null>(null)
  const compactions = lastCompaction
    ? [lastCompaction, ...diagnostics.compactions.filter((c) => c.summary !== lastCompaction.summary)]
    : diagnostics.compactions

  const compact = async () => {
    setCompacting(true)
    setCompactError(undefined)
    try {
      const res = await assistantApi.compactSession(sessionId, instructions.trim())
      setLastCompaction(res)
      setTreeVersion((v) => v + 1)
      message.success('上下文已压缩，原始条目仍保留在会话树中')
      await onAfterCompact()
      setCompactOpen(false)
    } catch (e) {
      setCompactError(e)
      message.error(getErrorMessage(e, '压缩失败'))
    } finally {
      setCompacting(false)
    }
  }

  const treePane = (
    <div className="sp-harness-pane">
      {branchSummary && (
        <Alert type="info" showIcon title="分支摘要" description={branchSummary} style={{ marginBottom: 12 }} />
      )}
      {treeReq.loading && !treeReq.data ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : treeReq.error ? (
        <Alert
          type="error"
          showIcon
          title="会话树加载失败"
          description={getErrorMessage(treeReq.error, '请稍后重试')}
          action={<Button size="small" onClick={() => { void treeReq.refresh() }}>重试</Button>}
        />
      ) : !treeReq.data || treeReq.data.total_entries === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="会话还没有历史条目" />
      ) : (
        <>
          <div className="sp-harness-tree" role="region" aria-label="会话历史树">
            <Tree
              key={`${sessionId}-${treeVersion}`}
              treeData={treeData}
              blockNode
              defaultExpandAll
              selectedKeys={currentId ? [currentId] : []}
              onSelect={(keys) => setSelectedId(keys[0] ? String(keys[0]) : null)}
            />
          </div>
          <div className="sp-harness-tree__detail">
            {selected ? (
              <>
                <div className="sp-harness-tree__meta">
                  <Tag>{entryLabel(selected.type)}</Tag>
                  <span className="sp-mono sp-muted">{selected.id}</span>
                </div>
                <p className="sp-harness-tree__preview">{selected.content_preview || '（无预览）'}</p>
              </>
            ) : (
              <p className="sp-muted">选择一个条目查看详情。</p>
            )}
            <div className="sp-harness-actions">
              <Button
                type="primary"
                icon={<BranchesOutlined />}
                disabled={!currentId || alreadyActive || treeBlocked}
                onClick={() => currentId && setNavTarget(currentId)}
              >
                从此处继续
              </Button>
              <Button icon={<ApartmentOutlined />} loading={forkLoading} disabled={!currentId} onClick={() => void previewFork()}>
                预览分支
              </Button>
            </div>
            <p className="sp-muted sp-harness-note">
              {running
                ? '本轮运行中，结束后才能切换分支。'
                : !canWrite
                  ? '你对该短剧只有查看权限，不能切换分支。'
                  : alreadyActive
                    ? '当前已经在该分支末尾。'
                    : '「从此处继续」会改变后续模型上下文，历史消息不会被删除。'}
            </p>
          </div>
        </>
      )}
    </div>
  )

  const compactPane = (
    <div className="sp-harness-pane">
      <Alert
        type="info"
        showIcon
        title="手动压缩上下文"
        description="压缩会让模型生成摘要并替换早期历史；原始条目仍保留在会话树中。运行中不能压缩。"
        style={{ marginBottom: 12 }}
      />
      <Input.TextArea
        value={instructions}
        onChange={(e) => setInstructions(e.target.value)}
        placeholder="可选：聚焦摘要重点，如「保留角色设定相关决策」"
        maxLength={1000}
        showCount
        autoSize={{ minRows: 2, maxRows: 5 }}
        disabled={treeBlocked}
      />
      <div className="sp-harness-actions" style={{ marginTop: 12 }}>
        <Button
          type="primary"
          icon={<CompressOutlined />}
          disabled={treeBlocked}
          onClick={() => setCompactOpen(true)}
        >
          压缩上下文
        </Button>
        <Button icon={<ReloadOutlined />} onClick={() => { void treeReq.refresh() }}>刷新树</Button>
      </div>
      {compactError != null && (
        <Alert
          type="error"
          showIcon
          style={{ marginTop: 12 }}
          title="压缩失败"
          description={getErrorMessage(compactError, '请稍后重试')}
        />
      )}
      {compactions.length > 0 && (
        <section className="sp-harness-section" aria-label="压缩摘要">
          <h3>压缩摘要</h3>
          {compactions.map((c, i) => (
            <article key={`${c.summary}-${i}`} className="sp-harness-card">
              <p>{c.summary}</p>
              <p className="sp-muted sp-num">
                压缩 {c.compacted} 条 · 压缩前 {c.tokens_before} token
              </p>
            </article>
          ))}
        </section>
      )}
      {diagnostics.reflections.length > 0 && (
        <section className="sp-harness-section" aria-label="反思摘要">
          <h3>反思摘要</h3>
          {diagnostics.reflections.map((r, i) => (
            <article key={`${r.tool}-${i}`} className="sp-harness-card">
              <p><strong>{r.tool}</strong>：{r.root_cause}</p>
              <p className="sp-muted">{r.lessons_learned}</p>
            </article>
          ))}
        </section>
      )}
      {diagnostics.evals.length > 0 && (
        <section className="sp-harness-section" aria-label="评估诊断">
          <h3>评估诊断</h3>
          <p className="sp-muted">评估只用于排查执行过程，不作为作品质量评分。</p>
          {diagnostics.evals.map((e, i) => (
            <p key={`${e.point}-${i}`} className="sp-harness-card">
              {e.point}：{e.results.map((r) => `${r.name}${r.ok ? ' 通过' : ' 失败'}`).join('、')}
            </p>
          ))}
        </section>
      )}
    </div>
  )

  const planPane = plan ? (
    <div className="sp-harness-pane">
      <PlanProgressIndicator plan={plan} onCancel={plan.status === 'ACTIVE' && canWrite && !running ? onRequestCancelPlan : undefined} />
      <p className="sp-muted sp-harness-note">
        计划来自服务端 GET /plan/，刷新或重新进入会话会恢复活跃计划。
      </p>
    </div>
  ) : (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前没有活跃计划" />
  )

  return (
    <Drawer open title="运行诊断" width={540} onClose={onClose} destroyOnHidden>
      <Tabs
        items={[
          { key: 'tree', label: '历史树', children: treePane },
          { key: 'compact', label: '压缩与摘要', children: compactPane },
          { key: 'plan', label: '计划', children: planPane },
        ]}
      />
      <ConfirmDialog
        open={navTarget != null}
        title="切换会话分支"
        content={
          <Alert
            type="warning"
            showIcon
            icon={<WarningOutlined />}
            title="后续消息将从此处继续"
            description="导航会改变模型后续使用的上下文；当前消息记录不会被删除。分支切换成功后视图会重新加载。"
          />
        }
        okText="切换分支"
        onConfirm={navigate}
        onCancel={() => setNavTarget(null)}
      />
      <ConfirmDialog
        open={compactOpen}
        title="压缩会话上下文"
        content={<Alert type="info" showIcon title="压缩会调用模型生成摘要，可能产生少量费用。" />}
        okText="压缩"
        onConfirm={compact}
        onCancel={() => setCompactOpen(false)}
      />
      <Modal
        open={fork != null}
        title="分支预览"
        onCancel={() => setFork(null)}
        footer={<Button onClick={() => setFork(null)}>关闭</Button>}
        width={560}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          title="仅预览，不会创建新会话"
          description="以下是从根到所选条目的路径，可用于判断分支内容。"
          style={{ marginBottom: 12 }}
        />
        <ol className="sp-harness-branch">
          {(fork?.path ?? []).map((e) => (
            <li key={e.id}>
              <Tag>{entryLabel(e.type)}</Tag>
              <span>{branchPreview(e)}</span>
            </li>
          ))}
        </ol>
      </Modal>
      {navigating && <div className="sp-visually-hidden" role="status">正在切换分支</div>}
      {compacting && <div className="sp-visually-hidden" role="status">正在压缩上下文</div>}
    </Drawer>
  )
}
