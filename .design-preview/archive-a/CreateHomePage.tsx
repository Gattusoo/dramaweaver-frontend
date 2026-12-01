import {
  CloseOutlined,
  PlusOutlined,
  SettingOutlined,
  UpOutlined,
} from '@ant-design/icons'
import { App, Button, Select } from 'antd'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { ensureEpisodes, PLAY_DEFAULTS, playsApi, type PlayPayload } from '@/api/plays'
import { aiModelApi } from '@/api/resources'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import { useAuthModalStore } from '@/stores/authModalStore'
import type { CreationModel, Play } from '@/types/models'
import { GENRES } from '@/utils/labels'
import { INSPIRE_EXAMPLES, type InspireExample } from '@/utils/ideaSuggestions'
import { isPausedStatus } from '@/utils/statusMap'
import { IdeaArchiveItem, WorkArchiveItem } from './ArchiveItem'
import './create.css'

// 即梦式创作参数：选项不是写死的静态数组，而是**由选中的模型决定**（即梦范式——选不同模型，可选项不同）。
// 模型来自后端 aiModelsApi.list()，其 capabilities.gen_params 承载该模型支持哪些创作类型/风格/比例/时长/数量。
// 这些是分镜级/单次生成参数，后端 PlayPayload 暂无对应字段——先作 UI 态，透传给完整表单（/plays/new）待后端接。
type GenParams = {
  create_types: string[]
  styles: string[]
  aspects: string[]
  durations: string[]
  count: number
}
/** 从模型 capabilities 里取 gen_params，缺省给一套兜底（模型未声明时前端不至于无选项） */
const FALLBACK_GEN: GenParams = {
  create_types: ['文生短剧'],
  styles: ['写实'],
  aspects: ['9:16'],
  durations: ['1-2 分钟'],
  count: 1,
}
const readGenParams = (m: CreationModel): GenParams => {
  const gp = m.capabilities?.gen_params as Partial<GenParams> | undefined
  return gp && typeof gp === 'object' ? { ...FALLBACK_GEN, ...gp } : FALLBACK_GEN
}
/**
 * 只列**自身声明了** gen_params 的模型作为创作模型选项；label 用 display_name。
 * 后端创作端点是轻量序列化（只返 id/display_name/model_type/capabilities，**无 is_active**），
 * 且服务端已按 is_active=True 过滤，前端无需也不能再判活。
 */
const isGenModel = (m: CreationModel) => {
  const gp = m.capabilities?.gen_params
  return !!gp && typeof gp === 'object' && Object.keys(gp).length > 0
}

/**
 * 创作首页（参照可灵 / 即梦 / 海螺）：输入框即主操作。
 * 「开始生成」= 创建短剧 → 补齐分集 → 启动流水线 → 跳到生成进度页；「更多设置」带着内容去完整表单。
 */
export default function CreateHomePage() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const token = useAuthStore((s) => s.token)
  const openAuth = useAuthModalStore((s) => s.openModal)
  const [idea, setIdea] = useState('')
  // 即梦式创作参数：**选项由选中的模型决定**（即梦范式）。模型来自 aiModelsApi.list()，
  // 其 capabilities.gen_params 承载该模型支持哪些创作类型/风格/比例/时长/数量。
  // 这些是分镜级参数，后端 PlayPayload 暂无对应字段——先作 UI 态，透传给完整表单。
  const [modelId, setModelId] = useState<number | null>(null)
  const [createType, setCreateType] = useState<string>()
  const [style, setStyle] = useState<string>()
  const [aspect, setAspect] = useState<string>()
  const [duration, setDuration] = useState<string>()
  const [count, setCount] = useState(1)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [filter, setFilter] = useState<'all' | 'works' | 'ideas' | 'review'>('all')
  const [busy, setBusy] = useState<string>()
  const ideaRef = useRef<HTMLTextAreaElement>(null)

  // 生成类模型列表（创作者可读端点，带 capabilities.gen_params）。进页面就拉——它决定参数行可选项，访客也要看到
  const modelsReq = useRequest(() => aiModelApi.creationList(), [])
  const genModels = useMemo(() => (modelsReq.data ?? []).filter(isGenModel), [modelsReq.data])
  // 当前选中模型：缺省取第一个；其 gen_params 决定各参数可选项
  const model = genModels.find((m) => m.id === modelId) ?? genModels[0]
  const gp = model ? readGenParams(model) : FALLBACK_GEN
  // 各参数当前值缺省落到该模型支持的首项（模型未加载完时为 undefined，渲染占位）
  const curCreateType = createType && gp.create_types.includes(createType) ? createType : gp.create_types[0]
  const curStyle = style && gp.styles.includes(style) ? style : gp.styles[0]
  const curAspect = aspect && gp.aspects.includes(aspect) ? aspect : gp.aspects[0]
  const curDuration = duration && gp.durations.includes(duration) ? duration : gp.durations[0]
  const curCount = Math.min(count, gp.count)

  /** 切模型：换 modelId 即可，各参数当前值在渲染时按新模型 gen_params 自动收敛（不在其列表就回落首项） */
  const pickModel = (id: number) => setModelId(id)

  // 未登录访客可浏览本页（参照可灵：未登录能进工作台看内容），但个人数据列表不拉取、创作动作弹登录。
  // deps 跟随 token：登录（弹窗原地登录不重挂载）后自动拉取最近作品，退出后自动清空上一个账号的数据
  const plays = useRequest(() => playsApi.list(), [token], { manual: !token })

  const recent = useMemo(() => [...(plays.data ?? [])].sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at)), [plays.data])
  const pending = recent.filter((p) => isPausedStatus(p.status))
  const visibleWorks = filter === 'review' ? pending : recent
  const showWorks = filter !== 'ideas'
  const showIdeas = filter === 'all' || filter === 'ideas'
  const text = idea.trim()

  const generate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text) return message.warning('先写一句梗概')
    // 未登录：弹登录框（按需，参照可灵/即梦——要用功能才登录），登录后回来到此页再点
    if (!token) return openAuth('scan', '/create')
    // 即梦式创作参数随创建 payload 落库到 Play.gen_params（后端已支持，缺省 {}）：
    // 只带当前模型实际声明的键，模型未就绪时不传，保持既有流程不变
    const payload: PlayPayload = {
      // 剧名先取梗概前 16 字，之后可在详情页修改
      title: text.replace(/[，。,.!！?？\s].*$/, '').slice(0, 16) || text.slice(0, 16),
      synopsis: text,
      genre: GENRES[0],
      ...PLAY_DEFAULTS,
      gen_params: model
        ? {
            create_type: curCreateType,
            style: curStyle,
            aspect_ratio: curAspect,
            duration: curDuration,
            count: curCount,
          }
        : undefined,
    }
    let created: Play | null = null
    try {
      setBusy('正在创建…')
      created = await playsApi.create(payload)
      setBusy('正在建立分集…')
      await ensureEpisodes(created)
      setBusy('正在启动流水线…')
      await playsApi.start(created.id)
      message.success('短剧已创建，正在生成大纲')
      navigate(`/console/${created.id}`)
    } catch (err) {
      // 创建成功但后续步骤失败：删除半成品，避免重试时产生重复短剧
      if (created) {
        try {
          await playsApi.remove(created.id)
        } catch {
          // 删除失败不阻断主流程：残留的 DRAFT 会在作品列表中可见，可手动处理
        }
      }
      message.error(getErrorMessage(err, '创建失败'))
      setBusy(undefined)
    }
  }

  const pickInspire = (ex: InspireExample) => {
    setIdea(ex.prompt)
    setComposerOpen(true)
    window.requestAnimationFrame(() => {
      ideaRef.current?.focus()
      ideaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  const moreSettings = () => {
    if (!token) return openAuth('scan', '/create')
    const q = new URLSearchParams()
    if (text) q.set('idea', text)
    if (model) q.set('model', String(model.id))
    q.set('createType', curCreateType)
    q.set('style', curStyle)
    q.set('aspect', curAspect)
    q.set('duration', curDuration)
    q.set('count', String(curCount))
    navigate(`/plays/new?${q}`)
  }

  return (
    <div className="cr">
      <header className="cr-library-head">
        <div>
          <h1>创作资料库</h1>
          <p>收集故事与画面，也在这里继续完成你的短剧。</p>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { setComposerOpen(true); window.requestAnimationFrame(() => ideaRef.current?.focus()) }}>
          添加短剧
        </Button>
      </header>

      {composerOpen && (
        <section className="cr-drawer" aria-labelledby="cr-new-title">
          <div className="cr-drawer__head">
            <h2 id="cr-new-title">从一个故事开始</h2>
            <Button type="text" icon={<CloseOutlined />} aria-label="关闭创建面板" onClick={() => setComposerOpen(false)} disabled={!!busy} />
          </div>
          <form className="cr-composer" onSubmit={generate} aria-busy={!!busy}>
            <label htmlFor="cr-idea">故事梗概</label>
            <textarea
              id="cr-idea"
              ref={ideaRef}
              rows={3}
              maxLength={300}
              value={idea}
              disabled={!!busy}
              onChange={(e) => setIdea(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) generate(e) }}
              placeholder="谁，遇到了什么，想要什么……"
            />
            <div className="cr-composer__bar">
              <div className="cr-composer__params">
                <Select aria-label="模型" prefix="模型" value={model?.id} onChange={pickModel} options={genModels.map((m) => ({ value: m.id, label: m.display_name }))} variant="filled" popupMatchSelectWidth={false} disabled={!!busy || !genModels.length} loading={modelsReq.loading} placeholder={genModels.length ? undefined : '登录后可选'} className="cr-param" />
                {model && (
                  <>
                    <Select aria-label="画面比例" prefix="比例" value={curAspect} onChange={setAspect} options={gp.aspects.map((v) => ({ value: v, label: v }))} variant="filled" popupMatchSelectWidth={false} disabled={!!busy} className="cr-param" />
                    {advancedOpen && (
                      <>
                        <Select aria-label="创作类型" prefix="类型" value={curCreateType} onChange={setCreateType} options={gp.create_types.map((v) => ({ value: v, label: v }))} variant="filled" popupMatchSelectWidth={false} disabled={!!busy} className="cr-param" />
                        <Select aria-label="画面风格" prefix="风格" value={curStyle} onChange={setStyle} options={gp.styles.map((v) => ({ value: v, label: v }))} variant="filled" popupMatchSelectWidth={false} disabled={!!busy} className="cr-param" />
                        <Select aria-label="时长" prefix="时长" value={curDuration} onChange={setDuration} options={gp.durations.map((v) => ({ value: v, label: v }))} variant="filled" popupMatchSelectWidth={false} disabled={!!busy} className="cr-param" />
                        <Select aria-label="数量" prefix="数量" value={String(curCount)} onChange={(v) => setCount(Number(v))} options={Array.from({ length: gp.count }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} variant="filled" popupMatchSelectWidth={false} disabled={!!busy} className="cr-param" />
                      </>
                    )}
                  </>
                )}
              </div>
              <div className="cr-composer__actions">
                <Button type="text" icon={advancedOpen ? <UpOutlined /> : <SettingOutlined />} onClick={() => setAdvancedOpen((open) => !open)} disabled={!!busy} aria-expanded={advancedOpen}>{advancedOpen ? '收起' : '设置'}</Button>
                {advancedOpen && <Button type="text" onClick={moreSettings} disabled={!!busy}>完整表单</Button>}
                <Button type="primary" htmlType="submit" loading={!!busy} disabled={!text}>{busy ?? '创建短剧'}</Button>
              </div>
            </div>
          </form>
        </section>
      )}

      <nav className="cr-filters" aria-label="筛选资料">
        {([
          ['all', '全部'],
          ['works', '我的作品'],
          ['ideas', '故事灵感'],
          ['review', '待处理'],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}{key === 'review' && pending.length > 0 && <span>{pending.length}</span>}
          </button>
        ))}
      </nav>

      <section className="cr-archive" aria-live="polite">
        <div className="cr-archive__meta">
          <span>{filter === 'ideas' ? '故事灵感' : filter === 'review' ? '等待你处理的作品' : filter === 'works' ? '最近更新的作品' : '最近添加'}</span>
          <span>{showWorks ? visibleWorks.length + (showIdeas ? INSPIRE_EXAMPLES.length : 0) : INSPIRE_EXAMPLES.length} 项</span>
        </div>
        {plays.loading && !plays.data ? (
          <p className="cr-empty">正在整理资料……</p>
        ) : (
          <div className="cr-grid">
            {showWorks && visibleWorks.map((play) => <WorkArchiveItem key={play.id} play={play} />)}
            {showIdeas && INSPIRE_EXAMPLES.map((example) => <IdeaArchiveItem key={example.title} example={example} onUse={pickInspire} />)}
            {!showWorks && <Link to="/plays/new" className="cr-block cr-text-block"><span className="cr-block__kind">剧本</span><strong>已经有完整的故事？</strong><p>从完整表单设置题材、集数和制作方式。</p><span>直接填写剧本信息</span></Link>}
            {filter === 'review' && pending.length === 0 && <p className="cr-empty">没有等待处理的审核。</p>}
            {filter === 'works' && recent.length === 0 && <p className="cr-empty">这里还没有作品。点击“添加短剧”，保存你的第一个故事。</p>}
          </div>
        )}
      </section>
    </div>
  )
}
