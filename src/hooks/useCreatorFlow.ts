import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flowApi } from '@/api/flow'
import type {
  FlowResponse,
  FlowRunPayload,
  FlowRunResponse,
  FlowStepId,
  ScriptDraftSavePayload,
  ScriptDraftSaveResponse,
  ScriptImportPayload,
  ScriptImportResponse,
} from '@/types/creatorFlow'

/** 轮询间隔：设计 2–3s；有 running 才轮询，终态停止 */
const POLL_INTERVAL = 2500

interface FlowRequestState {
  playId: number
  /** null/undefined = 后端缺省第一集 */
  episodeId: number | null
}

/**
 * 创作者五步流程状态 hook（creator-mvp-flow）。
 *
 * 契约要点（design.md D3）：
 * - GET flow 是唯一状态源；run/import/save 成功后用响应内 flow 立即更新，再交给轮询。
 * - 存在 running 步骤时轮询，没有则停止；202 只表示已派发，不得本地乐观置 done。
 * - 切换 play/episode 取消旧请求并清空旧状态，旧响应不得写入新视图（R10 identity/effect）。
 * - 卸载清理定时器；页面隐藏时跳过本轮，回前台自动恢复。
 * - 错误不吞：run/import/save 的异常原样抛给调用方（调用方用 flowErrorOf 分流）。
 */
export function useCreatorFlow(playId: number, initialEpisodeId?: number | null) {
  const [episodeId, setEpisodeIdState] = useState<number | null>(initialEpisodeId ?? null)
  const [flow, setFlow] = useState<FlowResponse>()
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()

  // 请求序号 + AbortController：只有最新一次 load 能写状态；旧请求被 abort
  const seqRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const flowRef = useRef<FlowResponse | undefined>(undefined)
  // 当前请求上下文，用于回调里判断是否仍对应当前视图
  const ctxRef = useRef<FlowRequestState>({ playId, episodeId })
  // 渲染期不写 ref：在 layout effect 中同步最新 flow 与请求上下文（提交时同步更新，早于轮询/异步回调）
  useLayoutEffect(() => {
    flowRef.current = flow
    ctxRef.current = { playId, episodeId }
  }, [flow, playId, episodeId])

  const isCurrent = (seq: number) => seq === seqRef.current

  /** 使在途请求失效并中止（切集/切剧/卸载） */
  const cancelInFlight = useCallback(() => {
    seqRef.current++
    abortRef.current?.abort()
  }, [])

  const load = useCallback(async (silent = false) => {
    const seq = ++seqRef.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    if (!silent) setLoading(true)
    try {
      const res = await flowApi.get(ctxRef.current.playId, ctxRef.current.episodeId, controller.signal)
      if (isCurrent(seq)) {
        setFlow(res)
        setError(undefined)
      }
      return res
    } catch (e) {
      // 主动 abort（切集/卸载）不算错误
      if (!isCurrent(seq) || controller.signal.aborted) return undefined
      setError(e)
      return undefined
    } finally {
      if (isCurrent(seq)) setLoading(false)
    }
  }, [])

  // play/episode 变化：清空旧状态并重新加载；卸载时取消请求
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- play/episode 变化时清空旧状态并重新加载（外部数据同步）
    setFlow(undefined)
    setError(undefined)
    void load()
    return cancelInFlight
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- playId/episodeId 驱动重载；load/cancelInFlight 为稳定回调
  }, [playId, episodeId])

  // 有 running 步骤才轮询；终态自动停止。定时器与生命周期绑定，卸载即清理。
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return
      const active = flowRef.current?.steps.some(
        (s) => s.status === 'running' || (s.ready && s.next_action === 'wait'),
      )
      if (active) void load(true)
    }, POLL_INTERVAL)
    return () => window.clearInterval(timer)
  }, [load])

  const setEpisodeId = useCallback((id: number | null) => {
    setEpisodeIdState(id)
  }, [])

  const run = useCallback(
    async (step: FlowStepId, payload: FlowRunPayload = {}) => {
      const seq = seqRef.current // 捕获调用时刻的序号：await 后判旧响应不得写入新视图
      setBusy(true)
      try {
        const res = await flowApi.run(ctxRef.current.playId, step, {
          ...payload,
          episode: payload.episode ?? ctxRef.current.episodeId ?? undefined,
        })
        // 202 派发后响应内已带最新 flow，立即更新；轮询会继续到终态
        if (isCurrent(seq) && res.flow) setFlow(res.flow)
        return res as FlowRunResponse
      } finally {
        // busy 只表达"有请求在途"：即使请求被切集/卸载 abort，也必须复位，
        // 否则运行按钮永久 loading（R10 identity 类缺陷）。
        setBusy(false)
      }
    },
    [],
  )

  const importScript = useCallback(async (payload: ScriptImportPayload) => {
    const seq = seqRef.current // 捕获调用时刻的序号：await 后判旧响应不得写入新视图
    setBusy(true)
    try {
      const res = await flowApi.importScript(ctxRef.current.playId, {
        ...payload,
        episode: payload.episode ?? ctxRef.current.episodeId ?? undefined,
      })
      // 导入改变剧本与下游投影：重新拉 flow（不依赖本地推断）
      if (isCurrent(seq)) await load(true)
      return res as ScriptImportResponse
    } finally {
      setBusy(false) // 同 run：abort 也复位
    }
  }, [load])

  const saveDraft = useCallback(async (payload: ScriptDraftSavePayload) => {
    const seq = seqRef.current // 捕获调用时刻的序号：await 后判旧响应不得写入新视图
    setBusy(true)
    try {
      const res = await flowApi.saveDraft(ctxRef.current.playId, {
        ...payload,
        episode: payload.episode ?? ctxRef.current.episodeId ?? undefined,
      })
      // 保存后 storyboard/assets/compose 可能变 stale：刷新投影
      if (isCurrent(seq)) await load(true)
      return res as ScriptDraftSaveResponse
    } finally {
      setBusy(false) // 同 run：abort 也复位
    }
  }, [load])

  /** 目标步骤当前是否运行中（用于按钮禁用/运行中提示） */
  const isStepRunning = useCallback(
    (step: FlowStepId) => flow?.steps.find((s) => s.id === step)?.status === 'running',
    [flow],
  )

  return {
    flow,
    loading,
    busy,
    error,
    episodeId,
    setEpisodeId,
    refresh: load,
    run,
    importScript,
    saveDraft,
    isStepRunning,
  }
}
