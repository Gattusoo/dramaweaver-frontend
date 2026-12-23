import { ArrowRightOutlined } from '@ant-design/icons'
import { App, AutoComplete, Button, Drawer, Input, InputNumber, Radio, Select, Switch } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { ensureEpisodes, playsApi, type PlayPayload } from '@/api/plays'
import { agentConfigApi } from '@/api/resources'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import {
  AUDIT_MODE_LABEL,
  AUDIT_MODE_OPTIONS,
  CONSISTENCY_MODE_OPTIONS,
  GENRES,
  REDO_GRANULARITY_OPTIONS,
} from '@/utils/labels'
import type { AuditMode, ConsistencyMode, Play, RedoGranularity } from '@/types/models'
import './play-form.css'

export type PlaySettingsSection = 'info' | 'production'

/** 表单值：分组内所有字段（未分组字段不会提交） */
interface SettingsValues {
  title: string
  genre: string
  synopsis: string
  total_episodes: number
  agent_config_id: number | null
  audit_mode: AuditMode
  redo_granularity: RedoGranularity
  consistency_mode: ConsistencyMode
  tts_enabled: boolean
}

function diffSummary(play: Play, values: SettingsValues, section: PlaySettingsSection): string[] {
  const out: string[] = []
  if (section === 'info') {
    if (values.title !== play.title) out.push('标题')
    if (values.genre !== play.genre) out.push('类型')
    if (values.synopsis !== play.synopsis) out.push('简介')
  } else {
    if (values.total_episodes !== play.total_episodes) out.push(`总集数 ${play.total_episodes} → ${values.total_episodes}`)
    if ((values.agent_config_id ?? null) !== (play.agent_config?.id ?? null)) out.push('智能体配方')
    if (values.audit_mode !== play.audit_mode) out.push(`审核模式 → ${AUDIT_MODE_LABEL[values.audit_mode]}`)
    if (values.redo_granularity !== play.redo_granularity) out.push('重做粒度')
    if (values.consistency_mode !== play.consistency_mode) out.push('一致性方案')
    if (values.tts_enabled !== (play.gen_params?.tts_enabled !== false)) out.push('配音开关')
  }
  return out
}

interface Props {
  play: Play
  section: PlaySettingsSection | null
  onClose: () => void
  onSaved: () => void
  /** 当前用户是否可写；只读成员仍可查看设置，但不能切换配音开关。 */
  canWrite?: boolean
  /** manage 层（owner）：剧设置保存走 PATCH /plays/，editor/viewer 保存必 403。 */
  canManage?: boolean
  /** 切剧后旧请求返回的守卫（父级 playIdRef）：晚到结果不得写到新剧 */
  isCurrentPlay?: (id: number) => boolean
}

/**
 * 短剧设置抽屉（详情页内编辑，不再有独立编辑页）。
 * - 分组编辑：作品信息（标题/类型/简介）与生产规则（配方/审核/重做/一致性/集数）
 * - 底部变更摘要：只显示真实变化的字段
 * - 创作后续动作由用户显式选择（保存并重新生成 / 仅修改），不静默触发流水线
 */
export function PlaySettingsDrawer({ play, section, onClose, onSaved, canWrite = true, canManage = false, isCurrentPlay = () => true }: Props) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const token = useAuthStore((s) => s.token)
  const [saving, setSaving] = useState(false)
  const saveSeqRef = useRef(0)
  const [advancedOpen, setAdvancedOpen] = useState(true)
  const [outlineAction, setOutlineAction] = useState<'keep' | 'regenerate'>('keep')
  const [values, setValues] = useState<SettingsValues>(() => initialValues(play))
  const set = <K extends keyof SettingsValues>(key: K, value: SettingsValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }))

  // 切换 section 或换剧时重置表单
  useEffect(() => {
    if (section) {
      // oxlint-disable-next-line react/set-state-in-effect -- 切换 section 或换剧时把表单重置为该剧当前设置
      setValues(initialValues(play))
      setOutlineAction('keep')
    }
  }, [section, play])

  // deps 必须含 section/token：manual 只在依赖变化时重新判定，否则抽屉打开后列表永远不拉取（配方下拉「暂无数据」）
  const configsReq = useRequest(() => agentConfigApi.list(), [section, token], { manual: section !== 'production' || !token })
  const configs = configsReq.data ?? []

  const { data: allPlays } = useRequest(() => playsApi.list(), [section, token], { manual: section !== 'info' || !token })
  const genreSuggestions = useMemo(() => {
    const fromData = (allPlays ?? []).map((p) => p.genre).filter(Boolean) as string[]
    return Array.from(new Set([...GENRES, ...fromData])).map((g) => ({ value: g, label: g }))
  }, [allPlays])

  const open = section !== null
  const changes = section ? diffSummary(play, values, section) : []
  const dirty = changes.length > 0
  const episodesDelta = values.total_episodes - play.total_episodes
  const synopsisChanged = section === 'info' && values.synopsis !== play.synopsis
  const hasOutline = play.status !== 'DRAFT'
  const ttsChanged = values.tts_enabled !== (play.gen_params?.tts_enabled !== false)
  // 保存并重新生成大纲：仅当改了简介且已有大纲时出现
  const showOutlineAction = synopsisChanged && hasOutline

  const save = async () => {
    if (!dirty) return
    if (!canManage) return message.warning('仅短剧属主可修改设置')
    if (!values.title.trim()) return message.warning('标题不能为空')
    if (!values.synopsis.trim()) return message.warning('简介不能为空')
    const seq = ++saveSeqRef.current
    setSaving(true)
    try {
      const payload: Partial<PlayPayload> = section === 'info'
        ? {
            title: values.title.trim(),
            genre: values.genre,
            synopsis: values.synopsis.trim(),
            ...(showOutlineAction && outlineAction === 'regenerate' ? { regenerate_outline: true } : {}),
          }
        : {
            total_episodes: values.total_episodes,
            // allowClear 清空时 antd 给 undefined，JSON 会丢键导致「提示已保存但未解绑」；
            // 后端 agent_config_id allow_null（serializers/play.py），显式传 null 才真正解绑
            agent_config_id: values.agent_config_id ?? null,
            audit_mode: values.audit_mode,
            redo_granularity: values.redo_granularity,
            consistency_mode: values.consistency_mode,
            // gen_params 是整体替换：只在开关变化时发送，且必须保留 auto_advance 等已有键。
            ...(ttsChanged
              ? { gen_params: { ...(play.gen_params ?? {}), tts_enabled: values.tts_enabled } }
              : {}),
          }
      const saved = await playsApi.update(play.id, payload)
      // 集数增加：补齐缺失分集
      if (section === 'production' && episodesDelta > 0) {
        const created = await ensureEpisodes(saved)
        if (!isCurrentPlay(play.id)) return
        if (created > 0) message.success(`已保存，并新增 ${created} 集`)
        else message.success('已保存')
      } else {
        if (!isCurrentPlay(play.id)) return
        message.success('已保存')
      }
      onSaved()
      onClose()
      // 选择了重新生成：跳到控制台让用户看到流水线状态
      if (showOutlineAction && outlineAction === 'regenerate') {
        void navigate(`/console/${play.id}`)
      }
    } catch (e) {
      if (!isCurrentPlay(play.id)) return
      message.error(getErrorMessage(e, '保存失败'))
    } finally {
      if (seq === saveSeqRef.current) setSaving(false)
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={480}
      title={section === 'info' ? '编辑作品信息' : '编辑生产规则'}
      destroyOnHidden
      rootClassName="ps-drawer"
      footer={
        <div className="ps-drawer__footer">
          <div className="ps-drawer__summary">
            {dirty ? `将修改：${changes.join('、')}` : '尚未修改任何内容'}
          </div>
          <div className="ps-drawer__actions">
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" loading={saving} disabled={!dirty || !canManage} onClick={() => void save()}>
              保存
            </Button>
          </div>
        </div>
      }
    >
      {section === 'info' && (
        <div className="ps-fields">
          <label className="ps-field">
            <span className="ps-field__label">标题</span>
            <Input value={values.title} onChange={(e) => set('title', e.target.value)} maxLength={50} showCount />
          </label>
          <label className="ps-field">
            <span className="ps-field__label">类型</span>
            <AutoComplete
              value={values.genre}
              onChange={(v) => set('genre', v)}
              options={genreSuggestions}
              placeholder="选择或输入类型"
              filterOption={(input, option) => (option?.label as string)?.toLowerCase().includes(input.toLowerCase())}
            />
          </label>
          <label className="ps-field">
            <span className="ps-field__label">简介</span>
            <Input.TextArea rows={5} value={values.synopsis} onChange={(e) => set('synopsis', e.target.value)} maxLength={500} showCount />
            <span className="ps-field__hint">智能体以此为核心创作依据</span>
          </label>
          {showOutlineAction && (
            <div className="ps-choice">
              <div className="ps-choice__title">这部短剧已有大纲</div>
              <Radio.Group value={outlineAction} onChange={(e) => setOutlineAction(e.target.value)}>
                <Radio value="keep">仅修改简介，保留当前大纲</Radio>
                <Radio value="regenerate">保存并重新生成大纲</Radio>
              </Radio.Group>
              {outlineAction === 'regenerate' && (
                <div className="ps-choice__note">将基于新简介重新生成大纲；已审核的大纲内容会被替换。</div>
              )}
            </div>
          )}
        </div>
      )}

      {section === 'production' && (
        <div className="ps-fields">
          <label className="ps-field">
            <span className="ps-field__label">智能体配方</span>
            <Select
              value={values.agent_config_id}
              onChange={(id) => {
                set('agent_config_id', id)
                const cfg = configs.find((c) => c.id === id)
                if (cfg) {
                  setValues((v) => ({
                    ...v,
                    agent_config_id: id,
                    audit_mode: cfg.default_audit_mode,
                    redo_granularity: cfg.default_redo_granularity,
                    consistency_mode: cfg.consistency_mode,
                  }))
                }
              }}
              loading={configsReq.loading}
              placeholder="选择配方"
              allowClear
              disabled={!canManage}
              options={configs.map((c) => ({ value: c.id, label: c.is_template ? `${c.name}（模板）` : c.name }))}
              showSearch={{ optionFilterProp: 'label' }}
            />
            <span className="ps-field__hint">选择配方会带入它的默认审核 / 重做 / 一致性</span>
          </label>
          <label className="ps-field">
            <span className="ps-field__label">总集数</span>
            <InputNumber min={1} max={100} precision={0} value={values.total_episodes} onChange={(v) => set('total_episodes', v ?? play.total_episodes)} style={{ width: '100%' }} suffix="集" />
            {episodesDelta > 0 && <span className="ps-field__hint">保存后将自动新增第 {play.total_episodes + 1}–{values.total_episodes} 集</span>}
            {episodesDelta < 0 && <span className="ps-field__hint ps-field__hint--warn">减少集数将移除末尾 {Math.abs(episodesDelta)} 集及其内容</span>}
          </label>

          <label className="ps-field">
            <span className="ps-field__label">启用配音</span>
            <span className="ps-switch-row">
              <Switch
                checked={values.tts_enabled}
                onChange={(v) => set('tts_enabled', v)}
                disabled={!canWrite || !canManage || saving}
              />
              <span className="ps-field__hint">
                关闭后不派发配音任务，素材与合成输出静音视频；缺声线 / 缺 TTS 模型只提醒，不影响出片。
              </span>
            </span>
          </label>

          <button type="button" className="ps-subtoggle" onClick={() => setAdvancedOpen((v) => !v)} aria-expanded={advancedOpen}>
            审核与重做 <span>{advancedOpen ? '−' : '+'}</span>
          </button>
          {advancedOpen && (
            <>
              <label className="ps-field">
                <span className="ps-field__label">审核模式</span>
                <Select value={values.audit_mode} onChange={(v) => set('audit_mode', v)} options={AUDIT_MODE_OPTIONS} />
              </label>
              <label className="ps-field">
                <span className="ps-field__label">重做粒度</span>
                <Select value={values.redo_granularity} onChange={(v) => set('redo_granularity', v)} options={REDO_GRANULARITY_OPTIONS} />
              </label>
              <label className="ps-field">
                <span className="ps-field__label">一致性方案</span>
                <Select value={values.consistency_mode} onChange={(v) => set('consistency_mode', v)} options={CONSISTENCY_MODE_OPTIONS} />
              </label>
            </>
          )}

          <button type="button" className="ps-link" onClick={() => { onClose(); void navigate(`/console/${play.id}`) }}>
            去控制台管理生成内容 <ArrowRightOutlined />
          </button>
        </div>
      )}
    </Drawer>
  )
}

function initialValues(play: Play): SettingsValues {
  return {
    title: play.title,
    genre: play.genre,
    synopsis: play.synopsis,
    total_episodes: play.total_episodes,
    agent_config_id: play.agent_config?.id ?? null,
    audit_mode: play.audit_mode,
    redo_granularity: play.redo_granularity,
    consistency_mode: play.consistency_mode,
    tts_enabled: play.gen_params?.tts_enabled !== false,
  }
}
