import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, Input, Modal, Select, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { flowErrorOf, flowErrorMessage, localizeBackendMessage, type FlowBlockerInfo } from '@/api/client'
import type {
  ScriptBeat,
  ScriptDraft,
  ScriptDraftResponse,
  ScriptDraftSavePayload,
  ScriptDraftSaveResponse,
  ScriptImportPayload,
  ScriptImportResponse,
  ScriptScene,
} from '@/types/creatorFlow'
import './creator-flow.css'

const TIME_OF_DAY_LABEL: Record<ScriptScene['time_of_day'], string> = {
  DAY: '日', NIGHT: '夜', DUSK: '黄昏', DAWN: '黎明',
}
const TIME_OF_DAY_OPTIONS = (Object.keys(TIME_OF_DAY_LABEL) as ScriptScene['time_of_day'][]).map((v) => ({
  value: v, label: TIME_OF_DAY_LABEL[v],
}))

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

type Conflict =
  | { kind: 'version'; detail: string }
  | { kind: 'removal'; detail: string; scenes: number[] }

function sceneRefNumbers(blockers: FlowBlockerInfo[]): number[] {
  const refs = blockers[0]?.refs as { scenes?: unknown } | undefined
  return Array.isArray(refs?.scenes) ? refs.scenes.filter((n): n is number => typeof n === 'number') : []
}

/** 结构化剧本编辑器：场景分段 + 节拍（dialogue/action）+ 角色名映射。保存携带 expected_version。 */
export function ScriptDraftModal({
  open,
  data,
  episodeId,
  save,
  onReload,
  onClose,
  onSaved,
}: {
  open: boolean
  data?: ScriptDraftResponse | undefined
  episodeId?: number | null
  save: (payload: ScriptDraftSavePayload) => Promise<ScriptDraftSaveResponse>
  onReload: () => void
  onClose: () => void
  onSaved: () => void
}) {
  const { message } = App.useApp()
  const [draft, setDraft] = useState<ScriptDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const [conflict, setConflict] = useState<Conflict>()

  // 打开时从最新草稿初始化；invalid 时 draft 为 null，只读展示原文。
  // 版本冲突后的 reload 不覆盖本地输入（只更新外部 data.version）。
  useEffect(() => {
    if (open && data) {
      // oxlint-disable-next-line react/set-state-in-effect -- 打开弹窗或切换素材时从最新草稿初始化本地输入
      setDraft(data.draft ? clone(data.draft) : null)
      setError(undefined)
      setConflict(undefined)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- 只在打开或切换素材时初始化，版本更新不覆盖本地输入
  }, [open, data?.asset_id])

  if (!open) return null

  const version = data?.version
  const invalidNotice = data?.invalid === true

  const updateScene = (index: number, patch: Partial<ScriptScene>) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = clone(prev)
      const scene = next.scenes[index]
      if (!scene) return prev
      next.scenes[index] = { ...scene, ...patch }
      return next
    })
  }

  const updateBeat = (sceneIndex: number, beatIndex: number, patch: Partial<ScriptBeat>) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = clone(prev)
      const scene = next.scenes[sceneIndex]
      const beat = scene?.beats[beatIndex]
      if (!scene || !beat) return prev
      scene.beats[beatIndex] = { ...beat, ...patch } as ScriptBeat
      return next
    })
  }

  const removeBeat = (sceneIndex: number, beatIndex: number) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = clone(prev)
      const scene = next.scenes[sceneIndex]
      if (!scene) return prev
      scene.beats.splice(beatIndex, 1)
      return next
    })
  }

  const addBeat = (sceneIndex: number) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = clone(prev)
      const scene = next.scenes[sceneIndex]
      if (!scene) return prev
      scene.beats.push({ type: 'action', action: '' })
      return next
    })
  }

  const removeScene = (sceneIndex: number) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = clone(prev)
      next.scenes.splice(sceneIndex, 1)
      next.scenes.forEach((s, i) => { s.scene_number = i + 1 })
      return next
    })
  }

  const submit = async (confirmRemove = false) => {
    if (!draft) return
    if (!draft.scenes.length) {
      setError('至少保留一个场景')
      return
    }
    if (version == null) {
      setError('尚未读取到剧本版本，请重新载入')
      return
    }
    setSaving(true)
    setError(undefined)
    try {
      await save({
        expected_version: version,
        draft,
        episode: episodeId ?? undefined,
        confirm_remove: confirmRemove,
      })
      message.success('剧本已保存，下游步骤将提示过期')
      setConflict(undefined)
      onSaved()
      onClose()
    } catch (e) {
      const info = flowErrorOf(e)
      if (info.reason === 'version_conflict') {
        setConflict({ kind: 'version', detail: localizeBackendMessage(info.detail, '剧本已被其他窗口修改') })
      } else if (info.reason === 'scene_removal_conflict') {
        setConflict({
          kind: 'removal',
          detail: localizeBackendMessage(info.detail, '删除场景将同时删除关联镜头 / 素材'),
          scenes: sceneRefNumbers(info.blockers),
        })
      } else {
        setError(flowErrorMessage(e, '保存失败'))
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      width={860}
      title={`编辑剧本${version != null ? ` · v${version}` : ''}`}
      destroyOnHidden={false}
      mask={{ closable: false }}
      {...(saving ? {} : { onCancel: onClose })}
      footer={
        <div className="cf-modal-footer">
          <span className="cf-modal-footer__hint">
            {invalidNotice || !draft
              ? '当前草稿不可保存；请重新生成剧本或导入合法文本。'
              : '保存后分镜 / 素材 / 合成会显示「上游已更新，产物可能过期」，旧产物不会删除。'}
          </span>
          <Button onClick={onClose} disabled={saving}>取消</Button>
          <Button
            type="primary"
            loading={saving}
            disabled={invalidNotice || !draft}
            onClick={() => void submit(false)}
          >
            保存草稿
          </Button>
        </div>
      }
    >
      {invalidNotice && (
        <Alert
          type="error" showIcon className="cf-alert"
          title="当前草稿结构非法"
          description="后端校验未通过，下方为剧本原文（只读）。请重新生成或导入合法剧本后再编辑保存。"
        />
      )}
      {error && <Alert type="error" showIcon className="cf-alert" title={error} />}
      {conflict?.kind === 'version' && (
        <Alert
          type="warning" showIcon className="cf-alert"
          title="剧本已被其他窗口修改"
          description={conflict.detail}
          action={
            <Button size="small" onClick={onReload}>
              重新载入最新版本
            </Button>
          }
        />
      )}
      {conflict?.kind === 'removal' && (
        <Alert
          type="warning" showIcon className="cf-alert"
          title="删除场景需要确认"
          description={
            <span>
              {conflict.detail}
              {conflict.scenes.length > 0 && (
                <span>（涉及第 {conflict.scenes.join('、')} 场）</span>
              )}
            </span>
          }
          action={
            <Button size="small" danger onClick={() => void submit(true)} loading={saving}>
              确认删除并保存
            </Button>
          }
        />
      )}

      {(invalidNotice || !draft) && (
        <Input.TextArea
          className="cf-draft-raw"
          rows={14}
          value={data?.text ?? ''}
          readOnly
          aria-label="非法草稿原文（只读）"
        />
      )}

      {draft && !invalidNotice && (
        <>
          <div className="cf-draft-chars">
            <span className="cf-draft-chars__label">角色名映射</span>
            {draft.characters.map((c) => (
              <Tag key={c.key} color="blue">{c.key} → {c.name}</Tag>
            ))}
            {!draft.characters.length && <span className="cf-muted">无角色（cast 步骤会提示 no_characters）</span>}
          </div>

          <div className="cf-scenes">
            {draft.scenes.map((scene, sceneIndex) => (
              <div className="cf-scene" key={sceneIndex}>
                <div className="cf-scene__head">
                  <span className="cf-scene__no">第 {scene.scene_number} 场</span>
                  <Input
                    size="small"
                    value={scene.location}
                    onChange={(e) => updateScene(sceneIndex, { location: e.target.value })}
                    placeholder="地点"
                    className="cf-scene__location"
                  />
                  <Select
                    size="small"
                    value={scene.time_of_day}
                    options={TIME_OF_DAY_OPTIONS}
                    onChange={(v) => updateScene(sceneIndex, { time_of_day: v })}
                    className="cf-scene__time"
                  />
                  <Button
                    size="small" type="text" danger icon={<DeleteOutlined />}
                    onClick={() => removeScene(sceneIndex)}
                    disabled={draft.scenes.length <= 1}
                  >删除本场</Button>
                </div>
                <div className="cf-beats">
                  {scene.beats.map((beat, beatIndex) => (
                    <div className={`cf-beat cf-beat--${beat.type}`} key={beatIndex}>
                      {beat.type === 'dialogue' ? (
                        <>
                          <Select
                            size="small"
                            value={beat.character_key}
                            options={draft.characters.map((c) => ({ value: c.key, label: c.name }))}
                            onChange={(v) => updateBeat(sceneIndex, beatIndex, { character_key: v })}
                            className="cf-beat__speaker"
                          />
                          <Input.TextArea
                            autoSize={{ minRows: 1, maxRows: 4 }}
                            value={beat.dialogue}
                            onChange={(e) => updateBeat(sceneIndex, beatIndex, { dialogue: e.target.value })}
                            placeholder="台词"
                          />
                        </>
                      ) : (
                        <Input.TextArea
                          autoSize={{ minRows: 1, maxRows: 4 }}
                          value={beat.action}
                          onChange={(e) => updateBeat(sceneIndex, beatIndex, { action: e.target.value })}
                          placeholder="动作 / 画面描述"
                        />
                      )}
                      <Button
                        size="small" type="text" icon={<DeleteOutlined />}
                        aria-label={`删除第${scene.scene_number}场第${beatIndex + 1}个节拍`}
                        onClick={() => removeBeat(sceneIndex, beatIndex)}
                      />
                    </div>
                  ))}
                </div>
                <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={() => addBeat(sceneIndex)}>
                  添加动作节拍
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  )
}

/** 粘贴导入剧本：invalid_script 逐条展示且保留输入；删除场景需二次确认。 */
export function ScriptImportModal({
  open,
  episodeId,
  importScript,
  onClose,
  onImported,
}: {
  open: boolean
  episodeId?: number | null
  importScript: (payload: ScriptImportPayload) => Promise<ScriptImportResponse>
  onClose: () => void
  onImported: () => void
}) {
  const { message } = App.useApp()
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()
  const [blockers, setBlockers] = useState<FlowBlockerInfo[]>([])
  const [removal, setRemoval] = useState<{ detail: string; scenes: number[] }>()

  useEffect(() => {
    if (open) {
      // oxlint-disable-next-line react/set-state-in-effect -- 打开弹窗时重置上一次的导入错误/阻塞项/移除确认
      setError(undefined)
      setBlockers([])
      setRemoval(undefined)
    }
  }, [open])

  const submit = async (confirmRemove = false) => {
    setSubmitting(true)
    setError(undefined)
    setBlockers([])
    try {
      const res = await importScript({
        text,
        episode: episodeId ?? undefined,
        confirm_remove: confirmRemove,
      })
      message.success(`剧本已导入 · v${res.version} · ${res.draft.scenes.length} 场`)
      setRemoval(undefined)
      setText('')
      onImported()
      onClose()
    } catch (e) {
      const info = flowErrorOf(e)
      if (info.reason === 'scene_removal_conflict') {
        setRemoval({
          detail: localizeBackendMessage(info.detail, '删除场景将同时删除关联镜头 / 素材'),
          scenes: sceneRefNumbers(info.blockers),
        })
      } else {
        setError(flowErrorMessage(e, '导入失败'))
        setBlockers(info.blockers)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      width={640}
      title="导入已有剧本"
      mask={{ closable: false }}
      {...(submitting ? {} : { onCancel: onClose })}
      footer={
        <div className="cf-modal-footer">
          <span className="cf-modal-footer__hint">确定性解析「第1场 / 场景 1 / 1.」标题与「角色：台词」行，不调用 LLM 改写。</span>
          <Button onClick={onClose} disabled={submitting}>取消</Button>
          <Button type="primary" loading={submitting} disabled={!text.trim()} onClick={() => void submit(false)}>
            导入
          </Button>
        </div>
      }
    >
      {error && (
        <Alert
          type="error" showIcon className="cf-alert" title={error}
          description={blockers.length > 0 && (
            <ul className="cf-blocker-list">
              {blockers.map((b, i) => <li key={`${b.code}-${i}`}>{localizeBackendMessage(b.message)}</li>)}
            </ul>
          )}
        />
      )}
      {removal && (
        <Alert
          type="warning" showIcon className="cf-alert"
          title="删除场景需要确认"
          description={
            <span>
              {removal.detail}
              {removal.scenes.length > 0 && <span>（涉及第 {removal.scenes.join('、')} 场）</span>}
            </span>
          }
          action={
            <Button size="small" danger loading={submitting} onClick={() => void submit(true)}>
              确认删除并导入
            </Button>
          }
        />
      )}
      <Input.TextArea
        rows={12}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'第1场 夜 办公室\n林晚：这份合同，你签还是不签？\n顾承泽：你以为你还能逃吗？'}
        disabled={submitting}
      />
    </Modal>
  )
}
