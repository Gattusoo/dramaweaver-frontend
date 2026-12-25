import { CloudUploadOutlined, EyeOutlined, PlayCircleOutlined, RedoOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Result, Skeleton, Space, Tag, Tooltip } from 'antd'
import { isAxiosError } from 'axios'
import dayjs from 'dayjs'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { billingFailureHint, getErrorMessage } from '@/api/client'
import { playsApi, taskRecordApi } from '@/api/plays'
import { aiProviderApi } from '@/api/resources'
import { healthApi } from '@/api/workbench'
import { AssistantEntry } from '@/components/assistant/AssistantEntry'
import { BillingErrorContent } from '@/components/billing/BillingErrorContent'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { CoverGlyph } from '@/pages/public/CoverGlyph'
import { coverStyle } from '@/pages/public/publicTheme'
import { useAuthStore } from '@/stores/authStore'
import type { Play, PlayStatus, TaskRecord } from '@/types/models'
import { completedEpisodes } from '@/utils/labels'
import { canManagePlay, canWritePlay } from '@/utils/permissions'
import { getStatusMeta, isPausedStatus, isTerminalStatus } from '@/utils/statusMap'
import { EpisodeGrid, PipelineSteps, TaskTable } from './ConsoleSections'
import { HealthCard } from './HealthCard'
import { RedoModal } from './RedoModal'
import { ReviewModal } from './ReviewModal'
import { TaskRecoveryModal } from './TaskRecoveryModal'

type Busy = 'start' | 'publish' | null

/**
 * 路由只换 :playId 参数时组件不会重挂载，promptedStatus / reviewOpen / redoOpen 会带进下一部短剧
 * （同为 PAUSED_AT_* 时自动弹审核失效，或带着上一部的弹窗状态渲染）。按 playId 重建工作区。
 */
export default function GenerationConsolePage() {
  const playId = Number(useParams().playId)
  return <GenerationConsoleWorkspace key={playId} playId={playId} />
}

function GenerationConsoleWorkspace({ playId }: { playId: number }) {
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const [updatedAt, setUpdatedAt] = useState<number>()
  const [busy, setBusy] = useState<Busy>(null)
  // 健康卡「查看待恢复任务」把任务表切到 recovery 筛选；恢复确认后切回最近任务并高亮新任务
  const [recoveryOnly, setRecoveryOnly] = useState(false)
  const [recovering, setRecovering] = useState<TaskRecord>()
  const [recoveryHighlight, setRecoveryHighlight] = useState<number>()
  // ?action=review|redo 直达对应弹窗（只在首次渲染读取，随后在 effect 中清掉 query）
  const [reviewOpen, setReviewOpen] = useState(() => search.get('action') === 'review')
  const [redoOpen, setRedoOpen] = useState(() => search.get('action') === 'redo')
  const [promptedStatus, setPromptedStatus] = useState<string>()
  const hasAction = search.has('action')
  useEffect(() => {
    if (hasAction) setSearch({}, { replace: true })
  }, [hasAction, setSearch])
  const statusRef = useRef<PlayStatus>(undefined)
  const shouldPoll = () => !!statusRef.current && !isTerminalStatus(statusRef.current)

  // 每 5s 轮询 GET /api/plays/{id}/；COMPLETED / PUBLISHED / DRAFT 时停止
  const { data: play, loading, error, refresh } = useRequest<Play>(
    () =>
      playsApi.get(playId).then((p) => {
        statusRef.current = p.status
        setUpdatedAt(Date.now())
        return p
      }),
    [playId],
    { pollInterval: 5000, shouldPoll },
  )
  const tasks = useRequest(() => taskRecordApi.recentForPlay(playId), [playId], { pollInterval: 5000, shouldPoll })
  // 本地工作台健康：60s 轮询，手动刷新按钮复用同一请求
  const health = useRequest(() => healthApi.get(), [playId], { pollInterval: 60_000 })
  // 待恢复任务可能不在最近 10 条内：只在筛选打开时全量查询
  const recoveryTasks = useRequest(
    () => (recoveryOnly ? taskRecordApi.recoveryForPlay(playId) : Promise.resolve<TaskRecord[]>([])),
    [playId, recoveryOnly],
    { pollInterval: 5000, shouldPoll },
  )
  // 供应商名称仅用于展示，非 admin 无权限时忽略
  const { data: providers = [] } = useRequest(() => aiProviderApi.list().catch(() => []))

  // 进入 PAUSED_AT_* 时自动弹出审核（同一状态只弹一次；已通过 query 打开弹窗时不重复弹）；
  // 只读成员不自动弹：审核动作是 edit 层，viewer 提交必 403
  if (play && promptedStatus !== play.status) {
    setPromptedStatus(play.status)
    if (isPausedStatus(play.status) && !redoOpen && canWritePlay(user, play)) setReviewOpen(true)
  }

  if (loading && !play) return <Skeleton active paragraph={{ rows: 12 }} />
  // 已有数据时某次轮询失败只提示，不卸载页面（否则审核弹窗里未提交的修改会丢）
  if (!play) {
    const notFound = isAxiosError(error) && error.response?.status === 404
    return notFound ? (
      <Result status="404" title="短剧不存在" extra={<Button onClick={() => { void navigate('/plays?view=queue') }}>返回控制台</Button>} />
    ) : (
      // 首次加载失败时 statusRef 为空，轮询不会启动，需要手动重试
      <Result
        status="error"
        title="加载失败"
        subTitle={getErrorMessage(error, '网络异常，请稍后重试')}
        extra={
          <Space>
            <Button type="primary" onClick={() => void refresh()}>
              重试
            </Button>
            <Button onClick={() => { void navigate('/plays?view=queue') }}>返回控制台</Button>
          </Space>
        }
      />
    )
  }

  const paused = isPausedStatus(play.status)
  const done = completedEpisodes(play)
  const noEpisodes = play.episodes.length === 0
  const canWrite = canWritePlay(user, play)
  // health 的 queue 计数是实例级；任务表恢复入口只属于 local 执行行。
  // health 未返回/失败时按 local 保留入口（否则一次健康检查失败会锁死恢复）；仅明确 shared 时隐藏。
  // 代价：shared 首屏 health 未返回/失败期间可能短暂显示「恢复」，点击会收到后端 400 提示；health 返回后隐藏。
  const deploymentMode = health.data?.deployment_mode
  const localMode = deploymentMode !== 'shared'
  // start/publish 属后端 manage_actions（仅 owner）；审核/重做属 edit 层（owner/editor）
  const canManage = canManagePlay(user, play)
  const displayTasks = recoveryOnly ? (recoveryTasks.data ?? []) : (tasks.data ?? [])
  const refreshAll = () =>
    Promise.all([refresh(true), tasks.refresh(true), health.refresh(true), recoveryTasks.refresh(true)])
  const refreshTasks = () => {
    void tasks.refresh(true)
    void recoveryTasks.refresh(true)
    void health.refresh(true)
  }

  const run = async (kind: Exclude<Busy, null>, fn: () => Promise<unknown>, ok: string) => {
    setBusy(kind)
    try {
      await fn()
      message.success(ok)
      await refreshAll()
    } catch (e) {
      message.error(<BillingErrorContent err={e} fallback="操作失败" />)
    } finally {
      setBusy(null)
    }
  }

  const statusLabel = getStatusMeta(play.status).label
  const latestTask = tasks.data?.[0]
  const billingBlock = latestTask?.status === 'FAILED' ? billingFailureHint(latestTask.error_message) : null

  return (
    <>
      <PageHeader
        title={`${play.title} · 生成控制台`}
        backTo={`/plays/${play.id}`}
        media={
          <span className="sp-page-header__media" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
            <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="sp-page-header__glyph" />
          </span>
        }
        subtitle={
          <Space size={12} wrap>
            <StatusBadge status={play.status} />
            <span className="sp-num">
              进度 {done}/{play.total_episodes} 集
            </span>
          </Space>
        }
        extra={
          <>
            {/* 审核大纲时直接带上大纲引用；按集修改的入口在审核弹窗里 */}
            <AssistantEntry play={play} mention={play.status === 'PAUSED_AT_OUTLINE' ? 'outline' : undefined} />
            {play.status === 'DRAFT' && (
              <Tooltip title={!canManage ? '仅短剧属主可启动生成' : noEpisodes ? '尚未建立分集，请先在短剧编辑页保存一次以补齐分集' : undefined}>
                <Button type="primary" icon={<PlayCircleOutlined />} loading={busy === 'start'} disabled={noEpisodes || !canManage} onClick={() => { void run('start', () => playsApi.start(play.id), '已提交启动，请在任务表查看状态') }}>
                  启动生成
                </Button>
              </Tooltip>
            )}
            <Tooltip title={canWrite ? undefined : '只读成员不能审核'}>
              <Button type={paused ? 'primary' : 'default'} icon={<EyeOutlined />} disabled={!paused || !canWrite} onClick={() => setReviewOpen(true)}>
                审核
              </Button>
            </Tooltip>
            <Tooltip title={canWrite ? undefined : '只读成员不能重做'}>
              <Button icon={<RedoOutlined />} disabled={play.status === 'DRAFT' || !canWrite} onClick={() => setRedoOpen(true)}>
                重做
              </Button>
            </Tooltip>
            <Tooltip title={!canManage ? '仅短剧属主可发布' : play.status === 'COMPLETED' ? undefined : '全部集数完成后可发布'}>
              <Button icon={<CloudUploadOutlined />} disabled={play.status !== 'COMPLETED' || !canManage} loading={busy === 'publish'} onClick={() => { void run('publish', () => playsApi.publish(play.id), '已提交发布') }}>
                发布
              </Button>
            </Tooltip>
          </>
        }
      />

      {/* 状态变化播报给屏幕阅读器 */}
      <div className="sp-visually-hidden" aria-live="polite" aria-atomic="true">
        当前状态：{statusLabel}，已完成 {done} / {play.total_episodes} 集
      </div>

      {error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`状态刷新失败，显示的可能不是最新数据：${getErrorMessage(error, '网络异常')}`}
          action={
            <Button size="small" onClick={() => void refreshAll()}>
              重试
            </Button>
          }
        />
      )}

      {paused && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`流水线已暂停在审核检查点（${statusLabel}）`}
          action={
            <Button size="small" type="primary" disabled={!canWrite} onClick={() => setReviewOpen(true)}>
              去审核
            </Button>
          }
        />
      )}

      {billingBlock && latestTask && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          title={`${billingBlock.label}：${latestTask.error_message}`}
          description={
            <span>
              任务在派发阶段被计费校验拒绝，未进入生成队列；处理余额或额度后重新提交。
              <a href="/settings?tab=wallet" style={{ marginLeft: 8 }}>
                查看钱包
              </a>
            </span>
          }
        />
      )}

      <HealthCard
        health={health.data}
        loading={health.loading && !health.data}
        error={health.error}
        onRefresh={() => void health.refresh()}
        onShowRecovery={() => setRecoveryOnly(true)}
      />

      <Card
        variant="outlined"
        title="Pipeline 进度"
        style={{ marginBottom: 16 }}
        extra={
          <Space size={8}>
            <span className="sp-muted" style={{ fontSize: 12 }}>
              {isTerminalStatus(play.status) ? '已停止自动刷新' : '每 5 秒自动刷新'}
              {updatedAt && ` · 上次更新 ${dayjs(updatedAt).format('HH:mm:ss')}`}
            </span>
            <Button size="small" icon={<ReloadOutlined />} aria-label="立即刷新" onClick={() => { void refreshAll() }} />
          </Space>
        }
      >
        <PipelineSteps status={play.status} />
      </Card>

      <Card variant="outlined" title={`Episode 进度（${play.episodes.length} 集）`} style={{ marginBottom: 16 }}>
        <EpisodeGrid episodes={play.episodes} onOpen={(id) => { void navigate(`/plays/${play.id}/episodes/${id}`) }} />
      </Card>

      <Card
        variant="outlined"
        title={recoveryOnly ? `待恢复任务（${displayTasks.length}）` : '最近任务'}
        extra={
          <Space size={8}>
            {recoveryOnly && <Tag color="red">筛选：仅待恢复</Tag>}
            <Button size="small" onClick={() => setRecoveryOnly((v) => !v)}>
              {recoveryOnly ? '显示最近任务' : '仅看待恢复'}
            </Button>
          </Space>
        }
      >
        <TaskTable
          tasks={displayTasks}
          loading={recoveryOnly ? recoveryTasks.loading && !recoveryTasks.data : tasks.loading && !tasks.data}
          providers={providers}
          episodes={play.episodes}
          canWrite={canWrite}
          workerAlive={localMode ? health.data?.worker.alive : undefined}
          localRecoveryEnabled={localMode}
          onChanged={refreshTasks}
          onRecover={setRecovering}
          highlightId={recoveryHighlight}
          emptyText={recoveryOnly ? '暂无待恢复任务' : undefined}
        />
      </Card>

      <ReviewModal
        open={reviewOpen && canWrite}
        play={play}
        canWrite={canWrite}
        onClose={() => setReviewOpen(false)}
        onDone={() => {
          setReviewOpen(false)
          void refreshAll()
        }}
      />
      <RedoModal
        open={redoOpen && canWrite}
        play={play}
        canWrite={canWrite}
        onClose={() => setRedoOpen(false)}
        onDone={() => {
          setRedoOpen(false)
          void refreshAll()
        }}
      />
      <TaskRecoveryModal
        open={!!recovering}
        task={recovering}
        onClose={() => setRecovering(undefined)}
        onDone={(newTaskId) => {
          setRecoveryOnly(false)
          setRecoveryHighlight(newTaskId)
          refreshTasks()
        }}
      />
    </>
  )
}
