import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  LockOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import { Alert, App, Button, Descriptions, Select, Space, Spin, Tag, Tooltip } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { assetApi } from '@/api/plays'
import { flowApi } from '@/api/flow'
import {
  billingErrorOf, billingErrorMessage, flowErrorOf, flowErrorMessage, getErrorMessage, isFrozenError,
  localizeBackendMessage,
} from '@/api/client'
import { useRequest } from '@/hooks/useRequest'
import { useCreatorFlow } from '@/hooks/useCreatorFlow'
import type { Episode } from '@/types/models'
import type {
  AssetsArtifacts,
  CastArtifacts,
  ComposeArtifacts as ComposeArtifactsData,
  FlowBlocker, FlowEstimate, FlowNextAction, FlowStep, FlowStepId, ScriptArtifacts,
  ScriptDraftResponse, StoryboardArtifacts,
} from '@/types/creatorFlow'
import { AssetDownloadButton } from '@/components/asset/AssetDownloadButton'
import { CHARACTER_ROLE_LABEL } from '@/utils/labels'
import { formatScalar, formatText } from '@/utils/text'
import { ScriptDraftModal, ScriptImportModal } from './ScriptDraftModal'
import './creator-flow.css'

const STEP_LABEL: Record<FlowStepId, string> = {
  script: '剧本', cast: '角色', storyboard: '分镜', assets: '素材', compose: '合成',
}

const STATUS_META: Record<FlowStep['status'], { label: string; icon: React.ReactNode; className: string }> = {
  ready: { label: '待运行', icon: <ClockCircleOutlined />, className: 'is-ready' },
  running: { label: '运行中', icon: <ReloadOutlined spin />, className: 'is-running' },
  failed: { label: '失败', icon: <CloseCircleOutlined />, className: 'is-failed' },
  done: { label: '完成', icon: <CheckCircleOutlined />, className: 'is-done' },
  locked: { label: '阻塞', icon: <LockOutlined />, className: 'is-locked' },
}

const CTA_LABEL: Record<FlowNextAction, string> = {
  generate_outline: '生成大纲',
  generate_script: '生成剧本',
  cast_characters: '生成角色',
  generate_storyboard: '生成分镜',
  generate_assets: '生成素材',
  compose: '合成成片',
  wait: '运行中…',
  retry: '重试',
  resolve_blockers: '先解决阻塞项',
  rerun: '重新运行',
  none: '已完成',
}

export interface EpisodeTarget {
  scene?: number
  shot?: number
}

interface RefChip {
  label: string
  target?: EpisodeTarget
}

function itemLabel(item: unknown): string {
  if (typeof item === 'object' && item !== null) {
    const rec = item as Record<string, unknown>
    if ('dialogue' in rec) {
      const text = formatScalar(rec.dialogue, '')
      return `SC${formatScalar(rec.scene_number, '?')}「${text.length > 10 ? `${text.slice(0, 10)}…` : text}」`
    }
    return formatScalar(rec.name, '') || formatScalar(rec.id, '') || formatText(rec, '—')
  }
  return formatScalar(item, '—')
}

/** 把后端 blockers/warnings 的 refs（形状随 code 变化）转成可读 chip；镜头 refs 可深链到分集编辑器。 */
function refChips(blocker: FlowBlocker, shotNumbers: Map<number, number>): RefChip[] {
  const shotLabel = (id: number) => `镜头 #${shotNumbers.get(id) ?? id}`
  const refs = blocker.refs
  if (Array.isArray(refs)) {
    return refs.map((item) => ({ label: itemLabel(item) }))
  }
  if (refs && typeof refs === 'object') {
    return Object.entries(refs as Record<string, unknown>).flatMap(([key, value]) => {
      if (key === 'shots' && Array.isArray(value)) {
        return value.map((id) => ({ label: shotLabel(Number(id)), target: { shot: Number(id) } }))
      }
      if (key === 'shot') {
        return [{ label: shotLabel(Number(value)), target: { shot: Number(value) } }]
      }
      if (key === 'scenes' && Array.isArray(value)) {
        return value.map((n) => ({ label: `第 ${formatScalar(n, '?')} 场` }))
      }
      if (key === 'scene') {
        return [{ label: `场景 ${formatScalar(value, '?')}` }]
      }
      if (key === 'episode') {
        return [{ label: '本集', target: {} }]
      }
      if (Array.isArray(value)) {
        return value.map((item) => ({ label: itemLabel(item) }))
      }
      return [{ label: formatText(value, '—') }]
    })
  }
  return []
}

function ChipList({ chips, onOpen }: { chips: RefChip[]; onOpen: (target: EpisodeTarget) => void }) {
  if (!chips.length) return null
  return (
    <span className="cf-blocker__chips">
      {chips.slice(0, 8).map((chip, j) => (
        chip.target ? (
          <button key={j} type="button" className="cf-refchip is-link" onClick={() => onOpen(chip.target!)}>
            {chip.label}
          </button>
        ) : <Tag key={j}>{chip.label}</Tag>
      ))}
      {chips.length > 8 && <Tag>+{chips.length - 8}</Tag>}
    </span>
  )
}

function CostEstimate({ estimate }: { estimate: FlowEstimate }) {
  const priced = estimate.cost_min != null
  const single = estimate.cost_min === estimate.cost_max
  return (
    <div className="cf-estimate">
      <div className="cf-estimate__row">
        <span className="cf-estimate__label">预计成本</span>
        <span className="cf-estimate__cost">
          {priced
            ? `约 ¥${single ? estimate.cost_min : `${estimate.cost_min}–${estimate.cost_max}`} ${estimate.currency}`
            : '暂无定价'}
        </span>
      </div>
      <div className="cf-estimate__meta">
        {estimate.llm_calls > 0 && <span>LLM {estimate.llm_calls} 次</span>}
        {estimate.image_calls > 0 && <span>图片 {estimate.image_calls} 张</span>}
        {estimate.tts_seconds > 0 && <span>配音 {estimate.tts_seconds}s</span>}
        <Tag className="cf-estimate__conf">{estimate.confidence === 'none' ? '未定价' : `置信度 ${estimate.confidence}`}</Tag>
      </div>
    </div>
  )
}

function ComposeResult({ videoAssetId, version }: { videoAssetId: number | null; version: number | null }) {
  const { data: asset } = useRequest(
    () => (videoAssetId ? assetApi.get(videoAssetId) : Promise.resolve(undefined)),
    [videoAssetId],
  )
  if (!videoAssetId) return <p className="cf-muted">尚无成片</p>
  return (
    <div className="cf-compose">
      <span className="cf-mono">成片 #{videoAssetId}{version != null ? ` · v${version}` : ''}</span>
      {asset ? <AssetDownloadButton asset={asset} size="small" showVersions /> : <Spin size="small" />}
    </div>
  )
}

export interface CreatorFlowPanelProps {
  playId: number
  episodes: Episode[]
  canWrite: boolean
  /** manage 层（后端 owner）：绑定配方走 PATCH /plays/（manage_actions），editor/admin 均不可 */
  canManage: boolean
  /** Tab 是否处于激活状态；重新激活时刷新，接住角色/分镜页的修改 */
  active?: boolean
  /** 外部设置的版本号：设置抽屉保存后触发 flow 重拉（TTS 开关等） */
  refreshToken?: number
  /** 晚到结果守卫（父级 playIdRef）：切剧/离页后不再 toast 或写编辑器数据 */
  isCurrentPlay?: (id: number) => boolean
  /** 深链分集编辑器；target 用于定位到具体镜头 */
  onOpenEpisode: (episodeId: number, target?: EpisodeTarget) => void
  onOpenCharacters: () => void
  onOpenConsole: () => void
  /** 打开现有 PlaySettingsDrawer 的生产规则区（配方选择 / TTS 开关） */
  onOpenSettings: () => void
  /** 流程内一键配置模型：选择 LLM / 图像 / TTS，写入个人默认配方并绑定本剧 */
  onOpenQuickConfig: () => void
  /** 打开智能体配方管理（绑定 LLM / 图像 / TTS 模型） */
  onOpenRecipes: () => void
  /** 打开凭证配置（custom 供应商属主 Key） */
  onOpenCredentials: () => void
  /** 打开既有重做弹窗（redo/单镜），不在流程内新增派发路径 */
  onOpenRedo: () => void
  onChanged: () => void
}

/**
 * 创作流程 Tab（方案 A）：五步步骤条 + 当前步骤面板。
 * 状态唯一来源是 GET flow；run/import/save 成功后用响应内 flow 更新并轮询。
 */
export function CreatorFlowPanel({
  playId, episodes, canWrite, canManage, active = true, refreshToken = 0, isCurrentPlay = () => true, onOpenEpisode, onOpenCharacters, onOpenConsole, onOpenSettings, onOpenQuickConfig, onOpenRecipes, onOpenCredentials, onOpenRedo, onChanged,
}: CreatorFlowPanelProps) {
  const { message } = App.useApp()
  const {
    flow, loading, busy, error, setEpisodeId, refresh, run, importScript, saveDraft, isStepRunning,
  } = useCreatorFlow(playId)
  const [selected, setSelected] = useState<FlowStepId>('script')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorData, setEditorData] = useState<ScriptDraftResponse>()
  const [importOpen, setImportOpen] = useState(false)
  const selectionKeyRef = useRef<string>('')

  const step = flow?.steps.find((s) => s.id === selected) ?? flow?.steps[0]
  const autoAdvance = flow?.auto_advance === true
  const readonly = !canWrite || autoAdvance
  // 冻结由后端作为每个步骤的 blocker 下发（不改变投影状态），写操作需在 UI 层一并禁用
  const frozenBlocker = flow?.steps.flatMap((s) => s.blockers).find((b) => b.code === 'frozen')
  const frozen = Boolean(frozenBlocker)
  const writeLocked = readonly || frozen
  // blocker refs 是镜头主键 id；界面展示分集里的实际镜头号
  const shotNumbers = useMemo(() => {
    const map = new Map<number, number>()
    for (const ep of episodes) {
      for (const scene of ep.scenes ?? []) {
        for (const shot of scene.shots ?? []) map.set(shot.id, shot.shot_number)
      }
    }
    return map
  }, [episodes])

  // 切剧/切集后默认选中第一个未完成步骤；同一集内保留用户选择
  useEffect(() => {
    if (!flow) return
    const key = `${flow.play}:${flow.episode}`
    if (selectionKeyRef.current === key) return
    selectionKeyRef.current = key
    const firstOpen = flow.steps.find((s) => s.status !== 'done')
    setSelected(firstOpen?.id ?? 'compose')
  }, [flow])

  // 从素材库 / 分集编辑器切回流程 Tab 时拉一次最新投影（角色可能已补建）
  const wasActiveRef = useRef(active)
  useEffect(() => {
    if (active && !wasActiveRef.current) void refresh(true)
    wasActiveRef.current = active
  }, [active, refresh])

  // 设置抽屉保存（如 TTS 开关）后强制重拉 flow；刷新令牌变化不重建组件，保留当前步骤选择。
  const lastRefreshTokenRef = useRef(refreshToken)
  useEffect(() => {
    if (lastRefreshTokenRef.current === refreshToken) return
    lastRefreshTokenRef.current = refreshToken
    void refresh(true)
  }, [refreshToken, refresh])

  // 轮询到步骤完成后刷新短剧数据（角色/分集状态等），每轮过渡只触发一次
  const lastSignatureRef = useRef('')
  useEffect(() => {
    if (!flow) return
    const signature = flow.steps.map((s) => s.status).join(',')
    const hadRunning = lastSignatureRef.current.split(',').includes('running')
    const hasRunning = signature.split(',').includes('running')
    lastSignatureRef.current = signature
    if (hadRunning && !hasRunning) onChanged()
  }, [flow, onChanged])

  const handleError = (e: unknown) => {
    if (isFrozenError(e)) return // 全局拦截器已提示冻结原因
    const billing = billingErrorOf(e)
    if (billing) {
      message.warning(billingErrorMessage(billing))
      return
    }
    const info = flowErrorOf(e)
    if (info.reason === 'active_task') {
      message.info('当前步骤已有任务在运行，稍候自动刷新')
      void refresh(true)
      return
    }
    message.error(flowErrorMessage(e))
  }

  const runStep = async (target: FlowStep, force = false) => {
    if (frozen) return message.warning(frozenBlocker?.message ?? '短剧已被平台管理员冻结')
    if (readonly) return message.warning(autoAdvance ? '自动推进模式下流程只读' : '只读成员不能运行流程')
    try {
      const res = await run(target.id, { force })
      if (!isCurrentPlay(playId)) return
      if (res.noop) message.info(res.message ?? '没有需要派发的任务')
      else message.success(`已派发${STEP_LABEL[target.id]}任务，正在运行`)
    } catch (e) {
      if (!isCurrentPlay(playId)) return
      handleError(e)
    }
  }

  const openEditor = async () => {
    try {
      const data = await flowApi.getDraft(playId, flow?.episode)
      if (!isCurrentPlay(playId)) return
      setEditorData(data)
      setEditorOpen(true)
    } catch (e) {
      if (!isCurrentPlay(playId)) return
      const info = flowErrorOf(e)
      if (info.reason === 'no_script') message.warning('当前集尚无剧本，请先生成或导入')
      else handleError(e)
    }
  }

  const reloadDraft = async () => {
    try {
      const data = await flowApi.getDraft(playId, flow?.episode)
      if (!isCurrentPlay(playId)) return
      setEditorData(data)
      message.success('已载入最新版本，请确认后再次保存')
    } catch (e) {
      if (!isCurrentPlay(playId)) return
      handleError(e)
    }
  }

  if (error && !flow) {
    return (
      <Alert
        type="error" showIcon title="流程加载失败"
        description={getErrorMessage(error, '网络异常，请稍后重试')}
        action={<Button size="small" onClick={() => void refresh()}>重试</Button>}
      />
    )
  }
  if (!flow || !step) {
    return <div className="cf-loading"><Spin /> 正在加载创作流程…</div>
  }

  const meta = STATUS_META[step.status]
  const canRun = !writeLocked && step.status !== 'running' && step.status !== 'locked' && step.status !== 'done'
  const forceRerun = step.status === 'done' && step.stale
  const cta = step.status === 'done' && !step.stale ? 'none' : step.next_action
  const silentCompose = step.id === 'compose'
    && (flow.tts_enabled === false || step.warnings.some((w) => w.code === 'missing_audio'))
  // artifacts 是各步 union，按当前步骤读取已知键；不按 step.id 做类型级收窄（运行时键固定）
  const artifacts = step.artifacts as Partial<
    ScriptArtifacts & CastArtifacts & StoryboardArtifacts & AssetsArtifacts & ComposeArtifactsData
  >

  return (
    <div className="cf" aria-busy={loading || busy}>
      <div className="cf-head">
        <Space size={10} wrap>
          <span className="cf-head__label">当前分集</span>
          <Select
            size="small"
            value={flow.episode}
            onChange={(v) => setEpisodeId(v)}
            options={episodes.map((ep) => ({ value: ep.id, label: `第${ep.episode_number}集` }))}
            className="cf-head__episode"
            aria-label="选择分集"
          />
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void refresh()} aria-label="刷新流程">刷新</Button>
          {autoAdvance && <Tag color="gold">自动推进</Tag>}
          {flow.tts_enabled === false
            ? <Tag color="default">配音已关闭 · 静音合成</Tag>
            : <Tag color="blue">配音开启</Tag>}
        </Space>
      </div>

      {frozen && (
        <Alert
          type="error" showIcon className="cf-alert"
          title="短剧已被平台管理员冻结"
          description={frozenBlocker?.message ?? '生成、运行与保存均已禁用，请联系平台管理员解冻。'}
        />
      )}
      {autoAdvance && (
        <Alert
          type="info" showIcon className="cf-alert"
          title="自动推进模式，流程状态仅供参考"
          description="该作品由旧自动流水线推进，逐步运行已禁用，避免与自动链重复派发。"
        />
      )}
      {readonly && !autoAdvance && !frozen && (
        <Alert type="info" showIcon className="cf-alert" title="只读成员：可查看流程状态，不能运行步骤或修改剧本" />
      )}

      <div className="cf-steps" role="tablist" aria-label="创作流程步骤">
        {flow.steps.map((s, index) => {
          const sm = STATUS_META[s.status]
          const active = s.id === step.id
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`cf-step ${sm.className}${active ? ' is-active' : ''}`}
              onClick={() => setSelected(s.id)}
            >
              <span className="cf-step__index">{index + 1}</span>
              <span className="cf-step__body">
                <span className="cf-step__name">{STEP_LABEL[s.id]}</span>
                <span className="cf-step__status">{sm.icon}{sm.label}{s.stale ? ' · 过期' : ''}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="cf-panel">
        <div className="cf-panel__head">
          <Space size={8} wrap>
            <h3 className="cf-panel__title">{STEP_LABEL[step.id]}</h3>
            <Tag className={`cf-status ${meta.className}`}>{meta.icon}{meta.label}</Tag>
            {step.stale && <Tag color="orange">上游已更新，产物可能过期</Tag>}
          </Space>
          <Space size={8} wrap>
            {step.id === 'script' && (
              <>
                <Button size="small" onClick={() => setImportOpen(true)} disabled={writeLocked || isStepRunning('script')}>
                  导入剧本
                </Button>
                <Button
                  size="small"
                  onClick={() => void openEditor()}
                  disabled={writeLocked || step.status === 'running' || step.status === 'locked' || artifacts.script_asset == null}
                >
                  编辑剧本
                </Button>
              </>
            )}
            {step.id === 'cast' && (
              <Button size="small" onClick={onOpenCharacters} disabled={frozen || (readonly && !autoAdvance)}>
                管理角色
              </Button>
            )}
            {step.id === 'storyboard' && (
              <Button size="small" onClick={() => onOpenEpisode(flow.episode)}>
                打开分集编辑器
              </Button>
            )}
            {(step.id === 'storyboard' || step.id === 'assets' || step.id === 'compose') && (
              <>
                <Button size="small" disabled={writeLocked} onClick={onOpenRedo}>
                  单镜重做
                </Button>
                <Button size="small" onClick={onOpenConsole}>
                  任务记录
                </Button>
              </>
            )}
            <Tooltip title={frozen ? '短剧已冻结，不能运行' : autoAdvance ? '自动推进模式下逐步运行已禁用' : step.status === 'locked' ? '先解决阻塞项' : undefined}>
              <Button
                type="primary"
                size="small"
                icon={<PlayCircleOutlined />}
                loading={busy}
                disabled={!canRun && !forceRerun}
                onClick={() => void runStep(step, forceRerun)}
              >
                {forceRerun ? '重新运行' : silentCompose && cta === 'compose' ? '静音合成' : CTA_LABEL[cta]}
              </Button>
            </Tooltip>
          </Space>
        </div>

        {step.blockers.length > 0 && (
          <div className="cf-blockers">
            <span className="cf-section-title"><ExclamationCircleOutlined /> 阻塞项</span>
            <ul className="cf-blocker-list">
              {step.blockers.map((b, i) => {
                const chips = refChips(b, shotNumbers)
                const needCharacters = b.code === 'no_characters' || b.code === 'no_voice'
                const needEpisode = ['unassigned_dialogue', 'missing_dialogue_beats', 'missing_image', 'missing_audio', 'missing_subtitle'].includes(b.code)
                // 模型缺失要先去「智能体配方」绑定模型，再在本剧「编辑制作规则」选择配方；
                // 凭证缺失是 custom 供应商属主 Key 问题。控制台只有任务表/健康卡，不是配置入口。
                const needModel = ['no_llm_model', 'no_image_model', 'no_tts_model'].includes(b.code)
                const needCredential = b.code === 'no_credential'
                return (
                  <li key={`${b.code}-${i}`} className="cf-blocker">
                    <span className="cf-blocker__code">{b.code}</span>
                    <span className="cf-blocker__msg">{localizeBackendMessage(b.message)}</span>
                    <ChipList chips={chips} onOpen={(target) => onOpenEpisode(flow.episode, target)} />
                    {needCharacters && <Button size="small" type="link" disabled={frozen} onClick={onOpenCharacters}>管理角色</Button>}
                    {needEpisode && <Button size="small" type="link" onClick={() => onOpenEpisode(flow.episode)}>打开分集</Button>}
                    {needModel && (
                      <>
                        <Button size="small" type="primary" disabled={writeLocked || !canManage} onClick={onOpenQuickConfig}>配置模型</Button>
                        <Button size="small" type="link" disabled={writeLocked || !canManage} onClick={onOpenSettings}>选择配方</Button>
                        <Button size="small" type="link" onClick={onOpenRecipes}>管理配方</Button>
                        {!canManage && <span className="cf-warning__note">仅短剧属主可绑定配方</span>}
                      </>
                    )}
                    {needCredential && <Button size="small" type="link" onClick={onOpenCredentials}>配置凭证</Button>}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {step.warnings.length > 0 && (
          <div className="cf-warnings">
            <span className="cf-section-title">提醒</span>
            <ul className="cf-warning-list">
              {step.warnings.map((w, i) => {
                const warningNeedCharacters = w.code === 'no_voice'
                const warningNeedEpisode = ['unassigned_dialogue', 'missing_audio'].includes(w.code)
                // TTS/图像模型不可用只进 warnings（后端 _LOCKING_CODES），同样给一键配置入口
                const warningNeedModel = ['no_tts_model', 'reference_not_supported'].includes(w.code)
                const warningNeedRecipes = w.code === 'no_tts_model'
                const warningNeedSettings = ['no_tts_model', 'tts_failed'].includes(w.code)
                const ttsWarning = ['no_voice', 'no_tts_model', 'unassigned_dialogue', 'missing_audio', 'tts_failed'].includes(w.code)
                return (
                  <li key={`${w.code}-${i}`} className="cf-warning">
                    <span className="cf-warning__code">{w.code}</span>
                    <span>{w.message}</span>
                    <ChipList chips={refChips(w, shotNumbers)} onOpen={(target) => onOpenEpisode(flow.episode, target)} />
                    {warningNeedCharacters && <Button size="small" type="link" disabled={frozen} onClick={onOpenCharacters}>管理角色</Button>}
                    {warningNeedEpisode && <Button size="small" type="link" onClick={() => onOpenEpisode(flow.episode)}>打开分集</Button>}
                    {warningNeedModel && <Button size="small" type="primary" disabled={writeLocked || !canManage} onClick={onOpenQuickConfig}>配置模型</Button>}
                    {warningNeedRecipes && <Button size="small" type="link" onClick={onOpenRecipes}>管理配方</Button>}
                    {warningNeedSettings && <Button size="small" type="link" disabled={writeLocked || !canManage} onClick={onOpenSettings}>去设置</Button>}
                    {!canManage && warningNeedModel && <span className="cf-warning__note">仅短剧属主可绑定配方</span>}
                    {!canManage && !warningNeedModel && warningNeedSettings && <span className="cf-warning__note">仅短剧属主可修改设置</span>}
                    {w.code === 'tts_failed' && (
                      <Button size="small" type="link" disabled={writeLocked || !canRun} onClick={() => void runStep(step)}>
                        重试
                      </Button>
                    )}
                    {ttsWarning && <span className="cf-warning__note">不影响出片</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="cf-artifacts">
          {step.id === 'script' && (
            <Descriptions
              size="small" column={{ xs: 1, sm: 2, md: 5 }}
              items={[
                { key: 'v', label: '版本', children: artifacts.version != null ? `v${artifacts.version}` : '—' },
                { key: 'o', label: '来源', children: artifacts.source === 'imported' ? '导入' : artifacts.source === 'generated' ? '生成' : '—' },
                { key: 's', label: '场景', children: String(artifacts.scene_count ?? 0) },
                { key: 'c', label: '角色', children: String(artifacts.character_count ?? 0) },
                { key: 't', label: '字数', children: String(artifacts.text_length ?? 0) },
              ]}
            />
          )}
          {step.id === 'cast' && (
            <>
              <div className="cf-cast-list">
                {(artifacts.characters ?? []).map((c) => (
                  <div className="cf-cast" key={c.id}>
                    <span className="cf-cast__name">{c.name}</span>
                    <Tag>{CHARACTER_ROLE_LABEL[c.role as keyof typeof CHARACTER_ROLE_LABEL] ?? c.role}</Tag>
                    <span className={`cf-cast__voice${c.voice_profile ? '' : ' is-missing'}`}>
                      {c.voice_profile ? `声线：${c.voice_name ?? `#${c.voice_profile}`}` : '未分配声线'}
                    </span>
                    <span className={`cf-cast__ref${c.reference_image ? '' : ' is-missing'}`}>
                      {c.reference_image ? `定妆图 #${c.reference_image}` : '待定妆'}
                    </span>
                  </div>
                ))}
                {!(artifacts.characters ?? []).length && <p className="cf-muted">尚无角色，cast 完成后自动创建；也可手动补角色。</p>}
              </div>
              <p className="cf-note">MALE / FEMALE 角色在 cast 时会自动分配同性别默认声线，可在「管理角色」中修改；UNKNOWN 不自动匹配。</p>
            </>
          )}
          {step.id === 'storyboard' && (
            <div className="cf-storyboard">
              <span className="cf-mono">共 {artifacts.shot_count ?? 0} 镜</span>
              <div className="cf-scene-counts">
                {(artifacts.scenes ?? []).map((s) => (
                  <Tag key={s.id}>第{s.scene_number}场 · {s.shot_count} 镜</Tag>
                ))}
              </div>
            </div>
          )}
          {step.id === 'assets' && (
            <Descriptions
              size="small" column={{ xs: 1, sm: 2, md: 4 }}
              items={[
                { key: 'img', label: '图片', children: String(artifacts.image_count ?? 0) },
                { key: 'aud', label: '配音', children: String(artifacts.audio_count ?? 0) },
                { key: 'sub', label: '字幕', children: artifacts.subtitle_ready ? '就绪' : '缺失' },
                { key: 'bgm', label: 'BGM', children: artifacts.bgm_ready ? '就绪' : '缺失（仅提醒）' },
              ]}
            />
          )}
          {step.id === 'compose' && (
            <ComposeResult videoAssetId={artifacts.video_asset_id ?? null} version={artifacts.version ?? null} />
          )}
        </div>

        <CostEstimate estimate={step.estimate} />
      </div>

      <ScriptDraftModal
        open={editorOpen}
        data={editorData}
        episodeId={flow.episode}
        save={saveDraft}
        onReload={() => void reloadDraft()}
        onClose={() => setEditorOpen(false)}
        onSaved={() => { void refresh(true); onChanged() }}
      />
      <ScriptImportModal
        open={importOpen}
        episodeId={flow.episode}
        importScript={importScript}
        onClose={() => setImportOpen(false)}
        onImported={() => { void refresh(true); onChanged() }}
      />
    </div>
  )
}
