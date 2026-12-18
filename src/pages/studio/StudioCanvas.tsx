import { FileSearchOutlined } from '@ant-design/icons'
import { Empty, Skeleton, Tabs } from 'antd'
import { useState, type ReactNode, type Ref } from 'react'
import { ApprovalInbox } from '@/components/assistant/ApprovalInbox'
import { IMPACT_TYPE_LABEL, PROPOSAL_STATUS_META, proposalShape } from '@/components/assistant/labels'
import { MemoryPanel } from '@/components/assistant/MemoryPanel'
import type { AssistantApproval, AssistantProposal } from '@/types/assistant'
import type { Asset, Play } from '@/types/models'
import { latestReadyAsset } from '@/utils/assets'
import type { CanvasFocus } from './StudioNavigator'

export type CanvasTab = 'content' | 'proposals' | 'approvals' | 'impact' | 'memory'

export interface StudioCanvasProps {
  play: Play
  assets: Asset[]
  assetsLoading: boolean
  focus: CanvasFocus
  tab: CanvasTab
  onTab: (t: CanvasTab) => void
  proposals: AssistantProposal[]
  activeId: number | null
  /** 当前会话执行审批（工作区「审批」页签） */
  approvals: AssistantApproval[]
  currentUserId: number | null
  onOpenApproval: (approvalId: number) => void
  /** 渲染完整提案卡（含 diff 与应用/丢弃） */
  renderFull: (p: AssistantProposal) => ReactNode
  /** 渲染紧凑提案卡（列表里未选中的项） */
  renderCompact: (p: AssistantProposal) => ReactNode
  canWrite: boolean
  /** 内容面板容器：供划选引用定位选区 */
  contentRef?: Ref<HTMLDivElement>
}

/** 同一内容的全部版本（含 SUPERSEDED）：版本条数据源，点击旧版本只读回看 */
function versionsOf(assets: Asset[], focus: CanvasFocus) {
  const same = focus.type === 'outline'
    ? assets.filter((a) => a.asset_type === 'OUTLINE')
    : assets.filter((a) => a.asset_type === 'EPISODE_SCRIPT' && a.episode === focus.id)
  return same.sort((a, b) => b.version - a.version)
}

/** 右栏工作区：内容（原文，挂着待处理提案时就地显示 diff）/ 提案 / 审批 / 影响范围 / 记忆 */
export function StudioCanvas(props: StudioCanvasProps) {
  const {
    play, assets, assetsLoading, focus, tab, onTab, proposals, activeId, approvals, currentUserId,
    onOpenApproval, renderFull, renderCompact, canWrite, contentRef,
  } = props
  // 记忆面板首次切到该页签才挂载（避免进工作台就多发一个请求），之后保持挂载：
  // 切走再切回不能卸载组件，否则未保存的草稿、版本基线与冲突状态会被静默丢弃
  const [memoryMounted, setMemoryMounted] = useState(false)
  if (tab === 'memory' && !memoryMounted) setMemoryMounted(true)
  // 版本条：切到旧版本只读回看，选中当前版本恢复默认视图
  const versions = versionsOf(assets, focus)
  const [viewVersion, setViewVersion] = useState<number | null>(null)
  // 切换焦点（大纲/某集）后旧版本号不再有意义，回到当前版本（渲染期同步，避免 effect 内 setState）
  const focusKey = focus.type === 'outline' ? 'outline' : `ep-${focus.id}`
  const [versionFocus, setVersionFocus] = useState(focusKey)
  if (versionFocus !== focusKey) {
    setVersionFocus(focusKey)
    setViewVersion(null)
  }
  const episode = focus.type === 'episode' ? play.episodes.find((e) => e.id === focus.id) : undefined
  const asset =
    focus.type === 'outline'
      ? latestReadyAsset(assets.filter((a) => a.asset_type === 'OUTLINE'))
      : latestReadyAsset(assets.filter((a) => a.asset_type === 'EPISODE_SCRIPT' && a.episode === focus.id))
  const viewing = viewVersion != null ? versions.find((v) => v.version === viewVersion) : undefined
  const title = focus.type === 'outline' ? '分集大纲' : `第 ${episode?.episode_number ?? '?'} 集剧本`
  // 当前打开的内容上若挂着待应用提案，直接在原文位置展示 diff（类似 Cursor 的就地审阅）
  const inline = asset ? proposals.find((p) => p.status === 'PENDING' && p.target_asset === asset.id) : undefined
  const pending = proposals.filter((p) => p.status === 'PENDING').length
  const pendingApprovals = approvals.filter((a) => a.status === 'PENDING').length
  const active = proposals.find((p) => p.id === activeId) ?? proposals.find((p) => p.status === 'PENDING') ?? proposals.at(-1)

  const content = (
    <div className="sp-canvas__pane" ref={contentRef}>
      <header className="sp-canvas__head">
        <h2 className="sp-canvas__title">{title}</h2>
        {versions.length > 1 && (
          <div className="sp-canvas__versions" role="group" aria-label="版本历史">
            {versions.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`sp-canvas__ver${(viewing ?? asset)?.id === v.id ? ' is-current' : ''}`}
                aria-pressed={(viewing ?? asset)?.id === v.id}
                title={v.status === 'SUPERSEDED' ? `历史版本（已被 v${v.version + 1} 替换）` : '当前版本'}
                onClick={() => setViewVersion(v.version === asset?.version ? null : v.version)}
              >
                v{v.version}
              </button>
            ))}
          </div>
        )}
      </header>
      {assetsLoading && !asset ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : viewing && viewing.status === 'SUPERSEDED' ? (
        <>
          <p className="sp-canvas__hint">历史版本只读回看；点上方版本号回到当前版本。</p>
          <article className="sp-canvas__doc is-archived">{viewing.metadata.text || '（该版本无正文）'}</article>
        </>
      ) : inline ? (
        <>
          <p className="sp-canvas__hint">助手对这部分提出了修改，确认后才会生效：</p>
          {renderFull(inline)}
        </>
      ) : asset?.metadata.text ? (
        <article className="sp-canvas__doc">{asset.metadata.text}</article>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`${title}尚未生成`} />
      )}
      {episode && episode.scenes.length > 0 && (
        <section className="sp-canvas__scenes" aria-label="场景结构">
          <h3 className="sp-canvas__subtitle">场景 {episode.scenes.length}</h3>
          <ol>
            {[...episode.scenes]
              .sort((a, b) => a.scene_number - b.scene_number)
              .map((s) => (
                <li key={s.id}>
                  <span className="sp-num">场 {s.scene_number}</span>
                  <span>{[s.location, s.mood].filter(Boolean).join(' · ') || '未填写'}</span>
                  <span className="sp-muted sp-num">{s.shots.length} 镜</span>
                </li>
              ))}
          </ol>
        </section>
      )}
    </div>
  )

  const proposalPane = (
    <div className="sp-canvas__pane">
      {proposals.length === 0 ? (
        <Empty
          image={<FileSearchOutlined className="sp-canvas__empty-icon" aria-hidden="true" />}
          description="本会话还没有修改提案。告诉助手你想改什么，它会先读取内容再给出提案。"
        />
      ) : (
        <>
          {active && renderFull(active)}
          {proposals.length > 1 && (
            <section aria-label="本会话的其他提案" className="sp-canvas__others">
              <h3 className="sp-canvas__subtitle">本会话的其他提案</h3>
              {[...proposals]
                .reverse()
                .filter((p) => p.id !== active?.id)
                .map((p) => (
                  <div key={p.id}>{renderCompact(p)}</div>
                ))}
            </section>
          )}
        </>
      )}
    </div>
  )

  const impactRows = Object.entries(active?.impacted_summary ?? {}).filter(([, n]) => n)
  const impactPane = (
    <div className="sp-canvas__pane">
      {!active ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择一个提案查看影响范围" />
      ) : (
        <>
          <header className="sp-canvas__head">
            <h2 className="sp-canvas__title">{active.target_label}</h2>
            <span className="sp-muted">{PROPOSAL_STATUS_META[active.status].label}</span>
          </header>
          {impactRows.length === 0 ? (
            <p className="sp-muted">这项修改不影响已生成的下游资产。</p>
          ) : (
            <table className="sp-impact">
              <caption className="sp-visually-hidden">受影响的下游资产</caption>
              <thead>
                <tr>
                  <th scope="col">资产类型</th>
                  <th scope="col">数量</th>
                </tr>
              </thead>
              <tbody>
                {impactRows.map(([t, n]) => (
                  <tr key={t}>
                    <td>{IMPACT_TYPE_LABEL[t] ?? t}</td>
                    <td className="sp-num">{n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <ul className="sp-canvas__notes">
            {proposalShape(active.kind) === 'action' ? (
              <li>生成请求在应用时立即派发任务，会产生生成费用；同一集已有进行中的预览时不能再派发。</li>
            ) : (
              <>
                <li>「应用」只写入新内容，不会自动重新生成下游资产，也不会自动通过审核。</li>
                <li>「应用并重做」会按最小粒度重新生成上面列出的资产，产生生成费用；大纲、删除镜头不支持重做。</li>
              </>
            )}
            {(active.kind === 'SHOT_CREATE' || active.kind === 'SHOT_DELETE') && (
              <li>插入或删除镜头会改变后续镜头编号，已合成的视频需要重新合成。</li>
            )}
            {active.kind === 'SHOT_DELETE' && <li>被删除镜头的素材会标记为失效，历史记录仍保留。</li>}
            {play.status.startsWith('PAUSED_AT_') && <li>当前处于审核暂停，应用后仍需在生成控制台点击「通过」才会继续流水线。</li>}
          </ul>
        </>
      )}
    </div>
  )

  return (
    <Tabs
      className="sp-canvas"
      activeKey={tab}
      onChange={(k) => onTab(k as CanvasTab)}
      items={[
        { key: 'content', label: '内容', children: content },
        { key: 'proposals', label: pending ? `提案 · ${pending}` : '提案', children: proposalPane },
        {
          key: 'approvals',
          label: pendingApprovals ? `审批 · ${pendingApprovals}` : '审批',
          children: (
            <ApprovalInbox
              approvals={approvals}
              currentUserId={currentUserId}
              onOpen={onOpenApproval}
            />
          ),
        },
        { key: 'impact', label: '影响范围', children: impactPane },
        {
          key: 'memory',
          label: '记忆',
          // 首次访问后保持挂载（见上方 memoryMounted）：切走不卸载，保住未保存草稿
          children: memoryMounted ? <div className="sp-canvas__pane"><MemoryPanel playId={play.id} canWrite={canWrite} /></div> : null,
        },
      ]}
    />
  )
}
