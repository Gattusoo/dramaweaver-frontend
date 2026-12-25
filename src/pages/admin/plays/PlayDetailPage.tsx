import {
  ArrowLeftOutlined,
  ClearOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  HistoryOutlined,
  MoreOutlined,
  PlayCircleOutlined,
  RedoOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
  SettingOutlined,
} from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Dropdown, Modal, Result, Skeleton, Space, Tabs, Tag, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import { isAxiosError } from 'axios'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { ensureEpisodes, playsApi } from '@/api/plays'
import { workbenchApi } from '@/api/workbench'
import { BillingErrorContent } from '@/components/billing/BillingErrorContent'
import { AssistantEntry } from '@/components/assistant/AssistantEntry'
import { CreatorFlowPanel } from '@/components/creator-flow/CreatorFlowPanel'
import { QuickModelConfigModal } from '@/components/creator-flow/QuickModelConfigModal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { RedoModal } from '@/pages/console/generation/RedoModal'
import { CoverGlyph } from '@/pages/public/CoverGlyph'
import { coverStyle } from '@/pages/public/publicTheme'
import { useAuthStore } from '@/stores/authStore'
import type { ClearCacheResult, ExportSummary, SaveResult } from '@/types/workbench'
import { completedEpisodes } from '@/utils/labels'
import { downloadBlob } from '@/utils/media'
import { canManagePlay, canWritePlay } from '@/utils/permissions'
import { isPausedStatus, REVIEW_POINT_LABEL, REVIEW_POINT_OF } from '@/utils/statusMap'
import { CharacterList } from './CharacterList'
import { EpisodeCards } from './EpisodeCards'
import { PlaySettingsDrawer, type PlaySettingsSection } from './PlaySettingsDrawer'
import './play-detail.css'
import './play-form.css'

const EXCLUDED_LABEL: Record<string, string> = {
  agent_sessions: '助手会话',
  proposal_history: '提案历史',
  play_scoped_skills: '剧内技能',
  evaluation_metrics: '评估指标',
  agent_communications: '智能体通信',
  cache: '缓存',
  logs: '日志',
  credentials: '凭据',
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i += 1
  }
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export default function PlayDetailPage() {
  // 非数字 / 非正整数的 id 直接视为无效，不再发 /plays/NaN/ 这类畸形请求（与公开详情页 WatchPage 同一守卫）
  const rawId = Number(useParams().id)
  const invalidId = !Number.isInteger(rawId) || rawId <= 0
  const playId = invalidId ? 0 : rawId
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const importedState = (location.state as { imported?: boolean; importedRemote?: number; openFlow?: boolean } | null) ?? {}
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmCache, setConfirmCache] = useState(false)
  const [redoOpen, setRedoOpen] = useState(false)
  const [quickConfigOpen, setQuickConfigOpen] = useState(false)
  const [busy, setBusy] = useState<'start' | 'publish' | 'save' | 'export' | 'cache' | 'episode' | null>(null)
  // 新建页 creator_flow=true 后带 state.openFlow 跳转；?tab=flow|assets 支持深链与截图
  const [tab, setTab] = useState<'flow' | 'episodes' | 'assets'>(() => {
    const queryTab = searchParams.get('tab')
    if (queryTab === 'flow' || queryTab === 'assets' || queryTab === 'episodes') return queryTab
    return importedState.openFlow ? 'flow' : 'episodes'
  })
  // Phase 1 兼容：队列卡片/待审核快捷操作指向 Phase 2 的项目 runs 阶段；壳层落地前桥接到旧控制台，
  // 保留 action 等其余 query（?action=review 由控制台直接打开审核弹窗）。Phase 2 接入 runs 阶段后移除。
  const runsBridge = !invalidId && searchParams.get('stage') === 'runs'
  useEffect(() => {
    if (!runsBridge) return
    const next = new URLSearchParams(searchParams)
    next.delete('stage')
    const qs = next.toString()
    void navigate(`/console/${playId}${qs ? `?${qs}` : ''}`, { replace: true })
  }, [runsBridge, playId, searchParams, navigate])
  const [saveResult, setSaveResult] = useState<SaveResult>()
  const [exportInfo, setExportInfo] = useState<{ filename: string; size: number; summary: ExportSummary }>()
  const [cacheResult, setCacheResult] = useState<ClearCacheResult>()
  const [settingsSection, setSettingsSection] = useState<PlaySettingsSection | null>(null)
  // 设置抽屉保存后让 CreatorFlowPanel 立即重拉 flow（TTS 开关会改变顶栏与步骤告警/CTA）
  const [flowRefreshToken, setFlowRefreshToken] = useState(0)
  // 晚到的异步结果只允许写回发起时的剧：切剧后旧请求返回不得在新剧上弹结果/跳转
  const playIdRef = useRef(playId)
  // 提交时同步当前剧 id：layout effect 在提交阶段同步执行，早于异步回调/微任务，避免旧请求守卫出现窗口
  useLayoutEffect(() => {
    playIdRef.current = playId
  }, [playId])
  // 页面卸载后 playIdRef 不再更新；用 alive 标记把「离页」也判定为旧请求
  const aliveRef = useRef(true)
  const isCurrentPlay = (id: number) => aliveRef.current && id === playIdRef.current
  // 同一部剧内也可能有动作重叠（如保存中再点发布）；token 只用于 busy 清理，
  // 晚到结果本身按剧 id 守卫（旧请求不得清掉新动作的 loading）
  const actionSeqRef = useRef(0)
  const beginAction = (kind: NonNullable<typeof busy>) => {
    const seq = ++actionSeqRef.current
    setBusy(kind)
    return seq
  }
  const endAction = (seq: number, id: number) => {
    if (seq === actionSeqRef.current && isCurrentPlay(id)) setBusy(null)
  }
  // 路由切到另一部剧时关闭页面级弹窗/抽屉、清掉上一部的操作结果：同一 :id 路由组件不重挂载，
  // 前进/后退切剧后 skeleton 卸载会让旧弹窗状态为新剧自动重开或显示上一部的结果
  useEffect(() => {
    aliveRef.current = true
    // oxlint-disable-next-line react/set-state-in-effect -- 路由切到另一部剧时关闭页面级弹窗/抽屉并清掉上一部操作结果（同一路由组件不重挂载）
    setQuickConfigOpen(false)
    setSettingsSection(null)
    setRedoOpen(false)
    setConfirmDelete(false)
    setConfirmCache(false)
    actionSeqRef.current += 1
    setBusy(null)
    setSaveResult(undefined)
    setExportInfo(undefined)
    setCacheResult(undefined)
    return () => { aliveRef.current = false }
  }, [playId])
  const { data, loading, error, refresh } = useRequest(
    () => (invalidId ? Promise.reject(new Error('无效作品')) : playsApi.get(playId)),
    [playId],
  )
  // useRequest 切换 id 时保留旧数据；只认当前 id 的短剧，避免新 id 加载失败时把上一部当成当前页
  const play = data?.id === playId ? data : undefined

  if (loading && !play) {
    return (
      <Card variant="outlined">
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    )
  }
  // 已有数据时静默刷新失败只提示，不替换整页；仅在没有数据时区分 404 与其他错误
  if (!play) {
    const notFound = invalidId || (isAxiosError(error) && error.response?.status === 404)
    return notFound ? (
      <Result status="404" title="短剧不存在或已删除" extra={<Button onClick={() => { void navigate('/plays') }}>返回列表</Button>} />
    ) : (
      <Result
        status="error"
        title="加载失败"
        subTitle={getErrorMessage(error, '网络异常，请稍后重试')}
        extra={
          <Space>
            <Button type="primary" onClick={() => void refresh()}>
              重试
            </Button>
            <Button onClick={() => { void navigate('/plays') }}>返回列表</Button>
          </Space>
        }
      />
    )
  }

  const done = completedEpisodes(play)
  const canStart = play.status === 'DRAFT'
  const noEpisodes = play.episodes.length === 0
  const canReview = isPausedStatus(play.status)
  const canPublish = play.status === 'COMPLETED'
  const canWrite = canWritePlay(user, play)
  const canManage = canManagePlay(user, play)
  /** 分集编辑器深链；?shot= 用于从流程 blocker 直接定位镜头 */
  const editorOf = (episodeId: number, target?: { scene?: number; shot?: number }) => {
    const query = new URLSearchParams()
    if (target?.scene != null) query.set('scene', String(target.scene))
    if (target?.shot != null) query.set('shot', String(target.shot))
    const qs = query.toString()
    void navigate(`/plays/${play.id}/episodes/${episodeId}${qs ? `?${qs}` : ''}`)
  }
  const reviewPoint = REVIEW_POINT_OF[play.status]
  const reviewLabel = reviewPoint ? REVIEW_POINT_LABEL[reviewPoint] : '当前节点'

  /** 主操作随状态唯一：草稿启动 / 暂停审阅 / 完成发布 / 其余进控制台 */
  const renderPrimaryAction = () => {
    if (canStart) {
      return (
        <Tooltip title={!canManage ? '仅短剧属主可启动生成' : noEpisodes ? '尚未建立分集，先新增一集再启动' : undefined}>
          <Button type="primary" icon={<PlayCircleOutlined />} loading={busy === 'start'} disabled={noEpisodes || !canManage} onClick={() => { void start() }}>
            启动生成
          </Button>
        </Tooltip>
      )
    }
    if (canReview) {
      return (
        <Tooltip title={canWrite ? undefined : '只读成员不能审核'}>
          <Button type="primary" icon={<EyeOutlined />} disabled={!canWrite} onClick={() => { void navigate(`/console/${play.id}?action=review`) }}>
            审阅·{reviewLabel}
          </Button>
        </Tooltip>
      )
    }
    if (canPublish) {
      return (
        <Tooltip title={canManage ? undefined : '仅短剧属主可发布'}>
          <Button type="primary" icon={<CloudUploadOutlined />} loading={busy === 'publish'} disabled={!canManage} onClick={() => { void publish() }}>
            发布
          </Button>
        </Tooltip>
      )
    }
    if (play.status === 'PUBLISHED') {
      return (
        <Button type="primary" icon={<CloudUploadOutlined />} onClick={() => { void navigate(`/publications?play=${play.id}`) }}>
          发布记录
        </Button>
      )
    }
    return (
      <Button type="primary" icon={<PlayCircleOutlined />} onClick={() => { void navigate(`/console/${play.id}`) }}>
        进入控制台
      </Button>
    )
  }

  // 低频操作全部收进「更多」：编辑制作规则、授权、发布记录、重做、保存、导出、清缓存、删除
  // 「编辑作品信息」由头部设置按钮承载，菜单里不再重复
  const moreItems: NonNullable<MenuProps['items']> = [
    // 剧设置保存走 PATCH /plays/（后端 manage 层 = owner）；editor/viewer 打开也只能 403，直接禁用
    { key: 'edit-production', icon: <EditOutlined />, label: '编辑制作规则', disabled: !canManage, onClick: () => setSettingsSection('production') },
    { type: 'divider' },
    { key: 'access', icon: <SafetyCertificateOutlined />, label: '作品授权', onClick: () => { void navigate(`/plays/${play.id}/access`) } },
  ]
  // 草稿还没有发布记录；已发布状态下主按钮就是「发布记录」，菜单里不再重复
  if (play.status !== 'DRAFT' && play.status !== 'PUBLISHED') {
    moreItems.push({ key: 'publications', icon: <HistoryOutlined />, label: '发布记录', onClick: () => { void navigate(`/publications?play=${play.id}`) } })
  }
  if (play.status !== 'DRAFT') {
    moreItems.push({ type: 'divider' })
    if (canReview || canPublish || play.status === 'PUBLISHED') {
      moreItems.push({ key: 'console', icon: <PlayCircleOutlined />, label: '进入控制台', onClick: () => { void navigate(`/console/${play.id}`) } })
    }
    // 重做属 edit 层：只读成员进入控制台后弹窗也会被 gating，这里直接禁用入口
    moreItems.push({ key: 'redo', icon: <RedoOutlined />, label: '重做', disabled: !canWrite, onClick: () => { void navigate(`/console/${play.id}?action=redo`) } })
  }
  moreItems.push(
    { type: 'divider' },
    // oxlint-disable-next-line react/refs -- onClick 仅在点击时执行；save 内的 ref 守卫不在渲染期访问（oxlint 对象字面量误报）
    { key: 'save', icon: <SaveOutlined />, label: '保存版本', disabled: !canWrite || busy !== null, onClick: () => { void save() } },
    // oxlint-disable-next-line react/refs -- onClick 仅在点击时执行；exportProject 内的 ref 守卫不在渲染期访问（oxlint 对象字面量误报）
    { key: 'export', icon: <DownloadOutlined />, label: '导出项目', disabled: !canWrite || busy !== null, onClick: () => { void exportProject() } },
  )
  if (canManage) {
    moreItems.push(
      { type: 'divider' },
      { key: 'cache', icon: <ClearOutlined />, label: '清理缓存', danger: true, disabled: busy !== null, onClick: () => setConfirmCache(true) },
    )
  }
  moreItems.push(
    { type: 'divider' },
    // 删除走 manage_actions（仅 owner）；editor/viewer 点击必 403，直接禁用
    { key: 'delete', icon: <DeleteOutlined />, label: '删除短剧', danger: true, disabled: !canManage, onClick: () => setConfirmDelete(true) },
  )

  const start = async () => {
    const seq = beginAction('start')
    try {
      await playsApi.start(play.id)
      if (!isCurrentPlay(play.id)) return
      message.success('已提交启动，请在生成控制台查看任务状态')
      void navigate(`/console/${play.id}`)
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(<BillingErrorContent err={e} fallback="启动失败" />)
    } finally {
      endAction(seq, play.id)
    }
  }

  const publish = async () => {
    const seq = beginAction('publish')
    try {
      const res = await playsApi.publish(play.id)
      if (!isCurrentPlay(play.id)) return
      message.success(`已提交发布，创建 ${res.publication_ids.length} 条发布记录`)
      await refresh(true)
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(<BillingErrorContent err={e} fallback="发布失败" />)
    } finally {
      endAction(seq, play.id)
    }
  }

  /** 新增一集：复用设置抽屉的「改集数 + 补齐分集」路径，不引入新的后端语义 */
  const addEpisode = async () => {
    const nextTotal = Math.max(play.total_episodes, ...play.episodes.map((e) => e.episode_number), 0) + 1
    if (nextTotal > 100) {
      message.warning('单部短剧最多 100 集')
      return
    }
    const seq = beginAction('episode')
    try {
      const updated = await playsApi.update(play.id, { total_episodes: nextTotal })
      const created = await ensureEpisodes(updated)
      if (!isCurrentPlay(play.id)) return
      message.success(created > 1 ? `已补齐 ${created} 集` : created === 1 ? `已新增第 ${nextTotal} 集` : '集数已更新')
      await refresh(true)
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(getErrorMessage(e, '新增分集失败'))
    } finally {
      endAction(seq, play.id)
    }
  }

  const remove = async () => {
    try {
      await playsApi.remove(play.id)
      if (!isCurrentPlay(play.id)) return
      message.success('已删除')
      void navigate('/plays', { replace: true })
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(getErrorMessage(e, '删除失败'))
    }
  }

  const save = async () => {
    const seq = beginAction('save')
    try {
      const res = await workbenchApi.save(play.id)
      if (!isCurrentPlay(play.id)) return
      setSaveResult(res)
      message.success('版本快照与项目清单已保存')
      await refresh(true)
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      endAction(seq, play.id)
    }
  }

  const exportProject = async () => {
    const seq = beginAction('export')
    try {
      const res = await workbenchApi.export(play.id)
      // 下载是用户显式发起的副作用：切剧后仍完成；摘要弹窗/成功提示只属于发起时的剧
      downloadBlob(res.blob, res.filename)
      if (!isCurrentPlay(play.id)) return
      setExportInfo({ filename: res.filename, size: res.blob.size, summary: res.summary })
      message.success(`项目 ZIP 已开始下载：${res.filename}`)
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(getErrorMessage(e, '导出失败'))
    } finally {
      endAction(seq, play.id)
    }
  }

  const clearCache = async () => {
    const seq = beginAction('cache')
    try {
      const res = await workbenchApi.clearCache(play.id)
      if (!isCurrentPlay(play.id)) return
      setCacheResult(res)
      setConfirmCache(false)
      message.success(`缓存已清理，释放 ${formatBytes(res.bytes_freed)}`)
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(getErrorMessage(e, '清理缓存失败'))
    } finally {
      endAction(seq, play.id)
    }
  }

  return (
    <>
      <header className="pd-head" aria-labelledby="pd-head-title">
        <Tooltip title="返回全部作品">
          <Button
            type="text"
            className="pd-head__back"
            icon={<ArrowLeftOutlined />}
            aria-label="返回全部作品"
            onClick={() => { void navigate('/plays') }}
          />
        </Tooltip>
        <span className="pd-head__cover" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
          <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="pd-head__glyph" />
        </span>
        <div className="pd-head__id">
          <div className="pd-head__title-row">
            <h1 id="pd-head-title" className="pd-head__title">
              {play.title}
            </h1>
            <StatusBadge status={play.status} />
          </div>
          <div className="pd-head__meta">
            <span className="pd-head__chip">{play.genre || '未分类'}</span>
            <span className="pd-head__chip">
              <b className="sp-num">{play.total_episodes > 0 ? `${done}/${play.total_episodes}` : '0'}</b> 集
            </span>
            <span className="pd-head__chip">
              <b className="sp-num">{play.characters.length}</b> 角色
            </span>
            <span className="pd-head__chip pd-head__chip--recipe" title={`配方：${play.agent_config?.name ?? '未绑定'}`}>
              配方：{play.agent_config?.name ?? '未绑定'}
            </span>
          </div>
        </div>
        <div className="pd-head__actions">
          {renderPrimaryAction()}
          <AssistantEntry play={play} />
          <Tooltip title={canManage ? '编辑作品信息' : '仅短剧属主可编辑作品信息'}>
            <Button
              icon={<SettingOutlined />}
              aria-label="编辑作品信息"
              disabled={!canManage}
              onClick={() => setSettingsSection('info')}
            />
          </Tooltip>
          <Dropdown menu={{ items: moreItems }} trigger={['click']} placement="bottomRight">
            <Button icon={<MoreOutlined />} aria-label="更多操作" />
          </Dropdown>
        </div>
      </header>

      {error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginTop: 12, marginBottom: 16 }}
          title={`刷新失败，显示的可能不是最新数据：${getErrorMessage(error, '网络异常')}`}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      )}

      {importedState.imported && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 12, marginBottom: 16 }}
          title="导入项目从头开始：当前为草稿"
          description="已恢复分集、角色与本地资产；检查项目结构后按需启动生成。助手会话、提案历史、评估指标与凭据不会随项目包导入。"
        />
      )}
      {(importedState.importedRemote ?? 0) > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 12, marginBottom: 16 }}
          title={`${importedState.importedRemote} 个远程资产仅恢复为 PENDING 占位`}
          description="导入不会从外部 URL 拉取文件；请自行下载外部文件并重新挂接，或重新生成后再使用。"
        />
      )}

      <Tabs
        className="pd-tabs"
        activeKey={tab}
        onChange={(key) => setTab(key as 'flow' | 'episodes' | 'assets')}
        items={[
          {
            key: 'flow',
            label: <span className="pd-tab-label">创作流程</span>,
            children: (
              <CreatorFlowPanel
                playId={play.id}
                episodes={play.episodes}
                canWrite={canWrite}
                canManage={canManage}
                isCurrentPlay={isCurrentPlay}
                active={tab === 'flow'}
                refreshToken={flowRefreshToken}
                onOpenEpisode={editorOf}
                onOpenCharacters={() => setTab('assets')}
                onOpenConsole={() => { void navigate(`/console/${play.id}`) }}
                onOpenSettings={() => { if (canManage) setSettingsSection('production') }}
                onOpenQuickConfig={() => setQuickConfigOpen(true)}
                onOpenRecipes={() => { void navigate('/settings?tab=assistant&sub=agent-configs') }}
                onOpenCredentials={() => { void navigate('/settings?tab=providers&sub=credentials') }}
                onOpenRedo={() => setRedoOpen(true)}
                onChanged={() => void refresh(true)}
              />
            ),
          },
          {
            key: 'episodes',
            label: (
              <span className="pd-tab-label">
                剧集列表<span className="pd-tab-count">{play.episodes.length}</span>
              </span>
            ),
            children: (
              <EpisodeCards
                episodes={play.episodes}
                onOpen={editorOf}
                onAdd={canManage ? () => void addEpisode() : undefined}
                adding={busy === 'episode'}
              />
            ),
          },
          {
            key: 'assets',
            label: (
              <span className="pd-tab-label">
                素材库<span className="pd-tab-count">{play.characters.length}</span>
              </span>
            ),
            children: <CharacterList playId={play.id} characters={play.characters} onChanged={() => { void refresh(true) }} canWrite={canWrite} isCurrentPlay={isCurrentPlay} />,
          },
        ]}
      />

      <PlaySettingsDrawer
        play={play}
        section={settingsSection}
        onClose={() => setSettingsSection(null)}
        onSaved={() => {
          void refresh(true)
          if (settingsSection === 'production') setFlowRefreshToken((v) => v + 1)
        }}
        canWrite={canWrite}
        canManage={canManage}
        isCurrentPlay={isCurrentPlay}
      />

      {/* 单镜重做复用控制台同一弹窗：SHOT 粒度走既有 redo，不调用 flow 整步 run */}
      <RedoModal
        open={redoOpen && canWrite}
        play={play}
        canWrite={canWrite}
        isCurrentPlay={isCurrentPlay}
        onClose={() => setRedoOpen(false)}
        onDone={() => { setRedoOpen(false); void refresh(true) }}
      />

      {/* 流程阻塞项一键配置：写入个人默认配方并绑定本剧；保存后刷新短剧与 flow */}
      {quickConfigOpen && (
        <QuickModelConfigModal
          open
          playId={play.id}
          playOwnerId={play.created_by}
          currentConfigId={play.agent_config?.id ?? null}
          currentConfigName={play.agent_config?.name ?? null}
          isCurrentPlay={isCurrentPlay}
          onClose={() => setQuickConfigOpen(false)}
          onSaved={() => {
            setQuickConfigOpen(false)
            void refresh(true)
            setFlowRefreshToken((v) => v + 1)
          }}
        />
      )}

      <ConfirmDialog
        open={confirmCache}
        danger
        title="清理缓存"
        okText="清理缓存"
        content={
          <p style={{ margin: 0 }}>
            仅删除本项目 <span className="sp-mono">cache/</span> 目录，不影响原始资产、剧本版本与导出成片。该操作不可撤销。
          </p>
        }
        onConfirm={clearCache}
        onCancel={() => setConfirmCache(false)}
      />

      <ConfirmDialog
        open={confirmDelete}
        danger
        title="删除短剧"
        okText="删除"
        content={<p style={{ margin: 0 }}>将删除《{play.title}》及其全部分集、分镜与已生成素材。</p>}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />

      <Modal
        open={!!saveResult}
        title="版本与清单已保存"
        width={580}
        destroyOnHidden
        onCancel={() => setSaveResult(undefined)}
        footer={<Button onClick={() => setSaveResult(undefined)}>关闭</Button>}
      >
        {saveResult && (
          <>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'digest', label: '清单摘要', children: <span className="sp-mono">{saveResult.manifest_digest}</span> },
                { key: 'eps', label: '分集版本', children: <span className="sp-num">{saveResult.episode_versions.length} 集</span> },
                {
                  key: 'new',
                  label: '本次新版本',
                  children: <span className="sp-num">{saveResult.episode_versions.filter((v) => v.created).length} 集 · 角色 {saveResult.character_versions} 个</span>,
                },
              ]}
            />
            <div style={{ marginTop: 8 }}>
              {saveResult.episode_versions.map((v) => (
                <Tag key={v.episode_number} color={v.created ? 'purple' : 'default'}>
                  EP{v.episode_number} v{v.version}{v.created ? ' · 新' : ' · 未变化'}
                </Tag>
              ))}
            </div>
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 12 }}
              title="内容摘要判重"
              description="连续保存且内容未变化不会创建重复版本；project.json 已按最新清单原子刷新。"
            />
          </>
        )}
      </Modal>

      <Modal
        open={!!exportInfo}
        title="项目导出摘要"
        width={560}
        destroyOnHidden
        onCancel={() => setExportInfo(undefined)}
        footer={<Button onClick={() => setExportInfo(undefined)}>关闭</Button>}
      >
        {exportInfo && (
          <>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'file', label: '文件', children: <span className="sp-mono">{exportInfo.filename}</span> },
                { key: 'size', label: '大小', children: <span className="sp-num">{formatBytes(exportInfo.size)}</span> },
                { key: 'packed', label: '打包资产', children: <span className="sp-num">{exportInfo.summary.packed_assets} 个</span> },
                {
                  key: 'remote',
                  label: '跳过远程资产',
                  children: (
                    <span className="sp-num">
                      {exportInfo.summary.skipped_remote} 个（仅保存受控元数据）
                    </span>
                  ),
                },
              ]}
            />
            <div style={{ marginTop: 12 }}>
              <strong style={{ fontSize: 13 }}>显式排除（不写入 ZIP）</strong>
              <div style={{ marginTop: 6 }}>
                {exportInfo.summary.excluded.length === 0 ? (
                  <span className="sp-muted">无</span>
                ) : (
                  exportInfo.summary.excluded.map((key) => (
                    <Tag key={key} color="orange" style={{ marginBottom: 4 }}>{EXCLUDED_LABEL[key] ?? key}</Tag>
                  ))
                )}
              </div>
            </div>
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: 12 }}
              title="导出不包含凭据与历史"
              description="助手会话、提案历史、评估指标、缓存、日志与凭据被显式排除；远程资产只保留元数据，导入后需重新生成。"
            />
          </>
        )}
      </Modal>

      <Modal
        open={!!cacheResult}
        title="缓存已清理"
        width={480}
        destroyOnHidden
        onCancel={() => setCacheResult(undefined)}
        footer={<Button onClick={() => setCacheResult(undefined)}>关闭</Button>}
      >
        {cacheResult && (
          <>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'target', label: '清理目录', children: <span className="sp-mono">{cacheResult.cleared}/</span> },
                { key: 'files', label: '移除文件', children: <span className="sp-num">{cacheResult.files_removed} 个</span> },
                { key: 'bytes', label: '释放空间', children: <span className="sp-num">{formatBytes(cacheResult.bytes_freed)}</span> },
              ]}
            />
            <Alert type="info" showIcon style={{ marginTop: 12 }} title="原始资产与剧本版本未受影响" />
          </>
        )}
      </Modal>
    </>
  )
}
