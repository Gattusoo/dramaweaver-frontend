import { useCallback, useEffect, useRef, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { localizeBackendMessage } from '@/api/client'
import { useAuthStore } from '@/stores/authStore'
import type { AssistantEvent, RealtimeConfig } from '@/types/assistant'

/**
 * 实时事件通道（ENABLE_REALTIME_EVENTS）。
 *
 * 后端契约（docs/API.md「实时事件通道」）：
 * - GET /assistant/realtime/config/ → {enabled, mode}，开关关闭时仍可探测
 * - WS /api/assistant/sessions/{id}/ws/?token=<JWT>&cursor=<事件id>
 *   事件 `{id, type, data, ts}` 与长轮询同构；断线用最后事件 id 续订（不丢不重）
 * - 客户端 `{type: "interrupt"}` → `interrupt_ack` 或 `error {code: 409}`
 *
 * 降级策略：config.enabled=false → 调用方直接长轮询；WS 首次连接失败、鉴权/开关
 * 关闭（4403/4404）或退避耗尽 → onFallback，由调用方从最后 cursor 接长轮询。
 * mock 模式没有真实 WS：用短轮询仿真，interrupt 走既有 cancel 端点。
 */
export type RealtimeStatus = 'idle' | 'connecting' | 'open' | 'polling'

/** 同一会话只探测一次；关闭开关正是要探测的场景，失败按长轮询处理 */
let configPromise: Promise<RealtimeConfig> | null = null

export function probeRealtimeConfig(): Promise<RealtimeConfig> {
  configPromise ??= assistantApi
    .getRealtimeConfig()
    .catch(() => ({ enabled: false, mode: 'polling' as const }))
  return configPromise
}

/** 测试 / 切换账号后强制重新探测 */
export function resetRealtimeConfigCache() {
  configPromise = null
}

const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000]
const CONNECT_TIMEOUT_MS = 8000
const MOCK = import.meta.env.VITE_USE_MOCK === 'true'

type WsServerMessage =
  | ({ id: string } & AssistantEvent)
  | { type: 'interrupt_ack'; task_record_id: number; status: string }
  | { type: 'error'; detail: string; code?: number }

const isEventMessage = (msg: WsServerMessage): msg is { id: string } & AssistantEvent =>
  typeof (msg as { id?: unknown }).id === 'string'

export interface AssistantRealtimeOptions {
  /** 事件处理复用长轮询的 applyEvent；返回 true 表示轮次终态 */
  onEvent: (ev: AssistantEvent) => boolean
  /** WS 收到终态事件（socket 已关闭） */
  onTerminal: (sessionId: number) => void
  /** 无法继续使用 WS：调用方应从 cursor 接长轮询 */
  onFallback: (sessionId: number, cursor: string | null) => void
  /** interrupt 被后端拒绝（如 409 没有运行中的轮次） */
  onInterruptError: (detail: string) => void
}

export interface AssistantRealtimeController {
  status: RealtimeStatus
  /** interrupt 已发出、等待 interrupt_ack / cancelled / done */
  interrupting: boolean
  /** 当前是 mock 仿真传输（无真实 WS） */
  mock: boolean
  /** 建立连接；true = WS 已打开，false = 调用方应回退长轮询 */
  connect: (sessionId: number, cursor: string | null) => Promise<boolean>
  disconnect: () => void
  /** true = 已通过 WS 发出中断；false = 调用方应走 HTTP cancel */
  interrupt: () => boolean
}

export function useAssistantRealtime(options: AssistantRealtimeOptions): AssistantRealtimeController {
  const cbRef = useRef(options)
  useEffect(() => {
    cbRef.current = options
  })

  const [status, setStatus] = useState<RealtimeStatus>('idle')
  const [interrupting, setInterrupting] = useState(false)
  const interruptingRef = useRef(false)
  const wsRef = useRef<WebSocket | null>(null)
  const sessionRef = useRef<number | null>(null)
  const cursorRef = useRef<string | null>(null)
  const stoppedRef = useRef(true)
  const attemptsRef = useRef(0)
  const retryTimerRef = useRef<number | null>(null)
  const mockControllerRef = useRef<AbortController | null>(null)

  const setInterruptingSafe = useCallback((value: boolean) => {
    interruptingRef.current = value
    setInterrupting(value)
  }, [])

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current != null) {
      window.clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  /** 关闭 socket / 仿真轮询并停用回调；不触发 onFallback */
  const disconnect = useCallback(() => {
    stoppedRef.current = true
    clearRetryTimer()
    mockControllerRef.current?.abort()
    mockControllerRef.current = null
    const ws = wsRef.current
    wsRef.current = null
    if (ws) {
      ws.onopen = null
      ws.onmessage = null
      ws.onerror = null
      ws.onclose = null
      try {
        ws.close()
      } catch {
        // 已关闭的 socket 再次 close 可能抛错，忽略
      }
    }
    sessionRef.current = null
    setStatus('idle')
    setInterruptingSafe(false)
  }, [clearRetryTimer, setInterruptingSafe])

  /** mock 仿真：用短轮询消费同一事件流（mock 适配器无 WS），仅用于开发/验收 */
  const runMockLoop = useCallback(
    async (sessionId: number, startCursor: string | null) => {
      const controller = new AbortController()
      mockControllerRef.current = controller
      let cursor = startCursor
      while (!stoppedRef.current && sessionRef.current === sessionId) {
        try {
          const res = await assistantApi.pollEvents(sessionId, cursor, controller.signal)
          if (stoppedRef.current || sessionRef.current !== sessionId) return
          cursor = res.cursor
          cursorRef.current = cursor
          let terminal = false
          for (const ev of res.events) terminal = cbRef.current.onEvent(ev) || terminal
          if (terminal) {
            const sid = sessionId
            disconnect()
            cbRef.current.onTerminal(sid)
            return
          }
        } catch {
          if (stoppedRef.current || sessionRef.current !== sessionId) return
          await new Promise((r) => window.setTimeout(r, 1000))
        }
      }
    },
    [disconnect],
  )

  const openSocket = useCallback(
    function openSocketFn(sessionId: number, cursor: string | null, retry: boolean): Promise<boolean> {
      return new Promise((resolve) => {
        const token = useAuthStore.getState().token
        if (!token) {
          resolve(false)
          return
        }
        /** 已打开过的连接断开后按退避重连；耗尽后退回长轮询 */
        const handleDrop = () => {
          if (stoppedRef.current) return
          if (attemptsRef.current >= BACKOFF_MS.length) {
            const cur = cursorRef.current
            disconnect()
            setStatus('polling')
            cbRef.current.onFallback(sessionId, cur)
            return
          }
          const delay = BACKOFF_MS[attemptsRef.current++]
          setStatus('connecting')
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null
            if (stoppedRef.current || sessionRef.current !== sessionId) return
            void openSocketFn(sessionId, cursorRef.current, true)
          }, delay)
        }
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
        const query = new URLSearchParams({ token })
        if (cursor) query.set('cursor', cursor)
        let settled = false
        let opened = false
        const settle = (ok: boolean) => {
          if (settled) return
          settled = true
          resolve(ok)
        }
        let ws: WebSocket
        try {
          ws = new WebSocket(`${proto}://${window.location.host}/api/assistant/sessions/${sessionId}/ws/?${query.toString()}`)
        } catch {
          settle(false)
          return
        }
        wsRef.current = ws
        const timer = window.setTimeout(() => {
          if (!opened) {
            try {
              ws.close()
            } catch {
              // ignore
            }
            settle(false)
          }
        }, CONNECT_TIMEOUT_MS)

        ws.onopen = () => {
          window.clearTimeout(timer)
          if (stoppedRef.current || wsRef.current !== ws) {
            try {
              ws.close()
            } catch {
              // ignore
            }
            settle(false)
            return
          }
          opened = true
          attemptsRef.current = 0
          setStatus('open')
          settle(true)
        }

        ws.onmessage = (e) => {
          if (stoppedRef.current || wsRef.current !== ws) return
          let msg: WsServerMessage
          try {
            msg = JSON.parse(String(e.data)) as WsServerMessage
          } catch {
            return
          }
          if (isEventMessage(msg)) {
            cursorRef.current = msg.id
            const ev = { ...msg, seq: msg.id } as AssistantEvent
            const terminal = cbRef.current.onEvent(ev)
            if (
              ev.type === 'cancelled' ||
              ev.type === 'done' ||
              ev.type === 'error' ||
              ev.type === 'budget_exceeded' ||
              ev.type === 'approval_required'
            ) {
              setInterruptingSafe(false)
            }
            if (terminal) {
              const sid = sessionId
              disconnect()
              cbRef.current.onTerminal(sid)
            }
            return
          }
          if (msg.type === 'interrupt_ack') return // 保持「停止中」，等 cancelled/done 收尾
          if (msg.type === 'error') {
            setInterruptingSafe(false)
            cbRef.current.onInterruptError(localizeBackendMessage(msg.detail, '中断失败'))
          }
        }

        ws.onerror = () => {
          // 浏览器随后会触发 close，由 onclose 统一处理
        }

        ws.onclose = (event) => {
          window.clearTimeout(timer)
          if (wsRef.current === ws) wsRef.current = null
          if (stoppedRef.current) {
            settle(false)
            return
          }
          if (!opened) {
            // 首次连接失败：resolve(false) 由调用方回退长轮询；重连尝试失败：继续退避
            settle(false)
            if (retry) handleDrop()
            else {
              disconnect()
              setStatus('polling')
            }
            return
          }
          settle(true)
          if (event.code === 4403 || event.code === 4404) {
            const sid = sessionId
            const cur = cursorRef.current
            disconnect()
            setStatus('polling')
            cbRef.current.onFallback(sid, cur)
            return
          }
          handleDrop()
        }
      })
    },
    [disconnect, setInterruptingSafe],
  )

  const connect = useCallback(
    async (sessionId: number, cursor: string | null) => {
      disconnect()
      stoppedRef.current = false
      sessionRef.current = sessionId
      cursorRef.current = cursor
      attemptsRef.current = 0
      setStatus('connecting')
      if (MOCK) {
        // mock 无 WS 服务：直接视为连接成功，用短轮询仿真推送
        setStatus('open')
        void runMockLoop(sessionId, cursor)
        return true
      }
      return openSocket(sessionId, cursor, false)
    },
    [disconnect, openSocket, runMockLoop],
  )

  const interrupt = useCallback(() => {
    const sessionId = sessionRef.current
    if (sessionId == null) return false
    if (MOCK) {
      setInterruptingSafe(true)
      assistantApi.cancel(sessionId).catch(() => setInterruptingSafe(false))
      return true
    }
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    setInterruptingSafe(true)
    try {
      ws.send(JSON.stringify({ type: 'interrupt' }))
      return true
    } catch {
      setInterruptingSafe(false)
      return false
    }
  }, [setInterruptingSafe])

  useEffect(() => () => disconnect(), [disconnect])

  return { status, interrupting, mock: MOCK, connect, disconnect, interrupt }
}
