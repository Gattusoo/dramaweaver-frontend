import { ArrowLeftOutlined, BranchesOutlined, EditOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { App, Button, Form, Input, Modal, Result, Skeleton, Tooltip } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { episodeApi, playsApi } from '@/api/plays'
import { ShotTimeline } from '@/components/tree/Timeline'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { Episode, Scene, Shot } from '@/types/models'
import { canWritePlay } from '@/utils/permissions'
import { TIME_OF_DAY_LABEL } from '@/utils/labels'
import { BatchGenerateModal } from './BatchGenerateModal'
import { SceneEditModal } from './SceneEditModal'
import { ScriptVersionsDrawer } from './ScriptVersionsDrawer'
import { ShotEditDrawer } from './ShotEditDrawer'
import { SceneChips, ShotCards } from './ShotCards'
import './episode-editor.css'

/**
 * 分集编辑页（方案 A：场景分段 + 分镜卡网格）
 * - 页头 = 返回 + 面包屑 + 标题/状态 + 高频出口（批量生成/版本/字幕/产出）
 * - 分集信息收窄为一行（弹窗编辑，不再常驻表单）
 * - 场景按分段平铺：chip 导航锚点跳转，一场一组分镜卡
 * - 底部保留全集镜头时间轴作为节奏预览（点击镜头直接打开编辑抽屉）
 */
export default function EpisodeEditorPage() {
  const params = useParams()
  const playId = Number(params.id)
  const episodeId = Number(params.episodeId)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { message } = App.useApp()
  const { data: play, setData, loading } = useRequest(() => playsApi.get(playId), [playId])
  const [infoOpen, setInfoOpen] = useState(false)
  const [editingScene, setEditingScene] = useState<Scene | null>(null)
  const [editingShot, setEditingShot] = useState<Shot | null>(null)
  const [savingEp, setSavingEp] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [batchTarget, setBatchTarget] = useState<{ scope: 'scene' | 'episode'; targetId: number; label: string } | null>(null)
  const [activeSceneId, setActiveSceneId] = useState<number>()
  // 流程 blocker / warning 深链定位：?shot=<shotId> 或 ?scene=<sceneId>，每个目标只滚一次
  const focusDoneRef = useRef('')
  const user = useAuthStore((s) => s.user)

  const episode = play?.episodes.find((e) => e.id === episodeId)
  const characters = useMemo(() => play?.characters ?? [], [play])
  const allShots = useMemo(() => episode?.scenes.flatMap((s) => s.shots) ?? [], [episode])

  /** 不可变地替换当前集，保持本地状态与服务端一致 */
  const patchEpisode = (fn: (ep: Episode) => Episode) =>
    setData((p) => p && { ...p, episodes: p.episodes.map((e) => (e.id === episodeId ? fn(e) : e)) })

  const patchScene = (next: Scene) =>
    patchEpisode((ep) => ({ ...ep, scenes: ep.scenes.map((s) => (s.id === next.id ? next : s)) }))

  const patchShot = (next: Shot) =>
    patchEpisode((ep) => ({
      ...ep,
      scenes: ep.scenes.map((s) => (s.id === next.scene ? { ...s, shots: s.shots.map((x) => (x.id === next.id ? next : x)) } : s)),
    }))

  // 滚动联动：顶部固定第一段、到底固定最后一段，中间按激活线取最后一段已越线的场景。
  // 不能用「可见面积最大」——页面在顶部时更高的第二段会抢走高亮。
  useEffect(() => {
    if (!episode || episode.scenes.length === 0) return
    const sections = episode.scenes
      .map((s) => document.getElementById(`ee-scene-${s.id}`))
      .filter((el): el is HTMLElement => el !== null)
    if (sections.length === 0) return
    const ACTIVE_LINE = 140 // 顶栏 56 + 场景导航 46 + 约 38px 余量
    const onScroll = () => {
      const atTop = window.scrollY <= 4
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      const firstSection = sections[0]
      if (firstSection === undefined) return
      let current = firstSection
      // 页面一屏装下时 atTop 与 atBottom 同时为真，必须让顶部优先，否则会高亮最后一段
      if (!atTop) {
        if (atBottom) {
          current = sections[sections.length - 1] ?? firstSection
        } else {
          const passed = sections.filter((el) => el.getBoundingClientRect().top <= ACTIVE_LINE)
          current = passed[passed.length - 1] ?? firstSection
        }
      }
      setActiveSceneId(Number(current.dataset.sceneId))
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [episode])

  // 从创作流程的 blocker / warning 深链进入：定位镜头或场景并短暂高亮。
  // 必须放在条件 return 之前，保持 hook 调用顺序稳定。
  const focusShotId = Number(searchParams.get('shot')) || undefined
  const focusSceneId = Number(searchParams.get('scene')) || undefined
  useEffect(() => {
    if (!episode) return
    const targetId = focusShotId ? `ee-shot-${focusShotId}` : focusSceneId ? `ee-scene-${focusSceneId}` : ''
    if (!targetId) return
    const key = `${episode.id}:${targetId}`
    if (focusDoneRef.current === key) return
    const el = document.getElementById(targetId)
    if (!el) return
    focusDoneRef.current = key
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('is-deep-linked')
    window.setTimeout(() => el.classList.remove('is-deep-linked'), 1600)
  }, [episode, focusShotId, focusSceneId])

  if (loading && !play) return <Skeleton active paragraph={{ rows: 12 }} />
  if (!play || !episode) {
    return <Result status="404" title="分集不存在" extra={<Button onClick={() => { void navigate(`/plays/${playId}`) }}>返回短剧详情</Button>} />
  }

  const canWrite = canWritePlay(user, play)

  const saveEpisode = async (values: Pick<Episode, 'title' | 'synopsis'>) => {
    setSavingEp(true)
    try {
      await episodeApi.update(episode.id, values)
      patchEpisode((ep) => ({ ...ep, ...values }))
      message.success('分集信息已保存')
      setInfoOpen(false)
    } catch (e) {
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      setSavingEp(false)
    }
  }

  const jumpToScene = (sceneId: number) => {
    setActiveSceneId(sceneId)
    document.getElementById(`ee-scene-${sceneId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const epTitle = episode.title.replace(/^第\d+集\s*·?\s*/, '') || episode.title
  const totalDuration = allShots.reduce((s, x) => s + x.duration_estimate, 0)

  return (
    <>
      <header className="ee-head" aria-labelledby="ee-head-title">
        <Tooltip title={`返回《${play.title}》`}>
          <Button
            type="text"
            className="ee-head__back"
            icon={<ArrowLeftOutlined />}
            aria-label="返回作品详情"
            onClick={() => { void navigate(`/plays/${playId}`) }}
          />
        </Tooltip>
        <div className="ee-head__id">
          <div className="ee-head__crumb">{play.title}</div>
          <div className="ee-head__title-row">
            <h1 id="ee-head-title" className="ee-head__title">
              EP{episode.episode_number} · {epTitle}
            </h1>
            <StatusBadge status={episode.status} size="small" />
          </div>
        </div>
        <div className="ee-head__actions">
          {canWrite && (
            <Button
              icon={<ThunderboltOutlined />}
              onClick={() => setBatchTarget({ scope: 'episode', targetId: episode.id, label: `EP${episode.episode_number} · ${episode.title}` })}
            >
              批量生成
            </Button>
          )}
          <Button icon={<BranchesOutlined />} onClick={() => setVersionsOpen(true)}>
            版本
          </Button>
          <Button onClick={() => { void navigate(`/plays/${playId}/episodes/${episodeId}/subtitles`) }}>字幕</Button>
          <Button onClick={() => { void navigate(`/plays/${playId}/episodes/${episodeId}/outputs`) }}>产出</Button>
        </div>
      </header>

      <div className="ee-info">
        <span className="ee-info__label">本集简介</span>
        <p className={`ee-info__synopsis${episode.synopsis ? '' : ' is-empty'}`} title={episode.synopsis}>
          {episode.synopsis || '剧本生成后自动填充，点右侧编辑可手动填写'}
        </p>
        {canWrite && (
          <Button type="text" size="small" icon={<EditOutlined />} aria-label="编辑分集信息" onClick={() => setInfoOpen(true)} />
        )}
      </div>

      {episode.scenes.length > 1 && (
        <SceneChips
          scenes={episode.scenes.map((s) => ({
            id: s.id,
            scene_number: s.scene_number,
            location: s.location,
            timeLabel: TIME_OF_DAY_LABEL[s.time_of_day],
            shots: s.shots.length,
          }))}
          activeId={activeSceneId}
          onJump={jumpToScene}
        />
      )}

      {episode.scenes.length === 0 ? (
        <p className="ee-shots__empty">本集还没有场景，待分镜生成后自动填充。</p>
      ) : (
        episode.scenes.map((scene) => {
          const sceneDuration = scene.shots.reduce((s, x) => s + x.duration_estimate, 0)
          return (
            <section key={scene.id} id={`ee-scene-${scene.id}`} data-scene-id={scene.id} className="ee-scene" aria-label={`场景 ${scene.scene_number}`}>
              <div className="ee-scene__head">
                <span className="ee-scene__no sp-num">SC{scene.scene_number}</span>
                <span className="ee-scene__loc">{scene.location || '未命名场景'}</span>
                <span className="ee-scene__meta">{TIME_OF_DAY_LABEL[scene.time_of_day]}</span>
                {scene.mood && <span className="ee-scene__meta">{scene.mood}</span>}
                <span className="ee-scene__meta">
                  <b className="sp-num">{scene.shots.length}</b> 镜 · <span className="sp-num">{sceneDuration.toFixed(1)}s</span>
                </span>
                <span className="ee-scene__actions">
                  {canWrite && (
                    <Button
                      size="small"
                      icon={<ThunderboltOutlined />}
                      onClick={() =>
                        setBatchTarget({ scope: 'scene', targetId: scene.id, label: `EP${episode.episode_number} · SC${scene.scene_number} · ${scene.location}` })
                      }
                    >
                      批量生成素材
                    </Button>
                  )}
                  {canWrite && (
                    <Button size="small" icon={<EditOutlined />} onClick={() => setEditingScene(scene)}>
                      编辑场景
                    </Button>
                  )}
                </span>
              </div>
              {scene.description && (
                <p className="ee-scene__desc" title={scene.description}>
                  {scene.description}
                </p>
              )}
              <ShotCards
                shots={scene.shots}
                characters={characters}
                ttsEnabled={play.gen_params?.tts_enabled}
                onEdit={setEditingShot}
              />
            </section>
          )
        })
      )}

      {allShots.length > 0 && (
        <section className="ee-rhythm" aria-label="全集节奏预览">
          <h2 className="ee-rhythm__title">
            节奏预览 · <span className="sp-num">{allShots.length}</span> 镜 / <span className="sp-num">{totalDuration.toFixed(1)}s</span>
          </h2>
          <ShotTimeline shots={allShots} characters={characters} selectedId={editingShot?.id} onSelect={setEditingShot} />
        </section>
      )}

      <Modal open={infoOpen} title={`编辑 EP${episode.episode_number} 信息`} footer={null} onCancel={() => setInfoOpen(false)} destroyOnHidden>
        <Form key={episode.id} layout="vertical" initialValues={episode} onFinish={(values: Pick<Episode, 'title' | 'synopsis'>) => { void saveEpisode(values) }}>
          <Form.Item label="标题" name="title" rules={[{ required: true, message: '请填写标题' }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item label="摘要" name="synopsis">
            <Input.TextArea autoSize={{ minRows: 4, maxRows: 8 }} showCount maxLength={500} />
          </Form.Item>
          <Form.Item label="状态" extra="状态由流水线维护，不可手动修改">
            <StatusBadge status={episode.status} />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
            <Button style={{ marginRight: 8 }} onClick={() => setInfoOpen(false)}>
              取消
            </Button>
            <Button type="primary" htmlType="submit" loading={savingEp}>
              保存分集
            </Button>
          </Form.Item>
        </Form>
      </Modal>

      <SceneEditModal
        scene={editingScene}
        onClose={() => setEditingScene(null)}
        onSaved={(s) => {
          patchScene(s)
          setEditingScene(null)
        }}
      />
      <ShotEditDrawer
        shot={editingShot}
        playId={play.id}
        canWrite={canWrite}
        characters={characters}
        ttsEnabled={play.gen_params?.tts_enabled}
        onClose={() => setEditingShot(null)}
        onSaved={(s) => {
          patchShot(s)
          setEditingShot(null)
        }}
        onRedo={() => {
          setEditingShot(null)
          void navigate(`/console/${play.id}?action=redo`)
        }}
      />
      <ScriptVersionsDrawer
        open={versionsOpen}
        playId={play.id}
        episodeNumber={episode.episode_number}
        canWrite={canWrite}
        onClose={() => setVersionsOpen(false)}
      />
      <BatchGenerateModal
        open={batchTarget != null}
        playId={play.id}
        scope={batchTarget?.scope ?? 'scene'}
        targetId={batchTarget?.targetId}
        targetLabel={batchTarget?.label ?? ''}
        onClose={() => setBatchTarget(null)}
      />
    </>
  )
}
