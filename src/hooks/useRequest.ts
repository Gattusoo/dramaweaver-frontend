import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface UseRequestOptions {
  /** 轮询间隔（ms），不传则不轮询 */
  pollInterval?: number
  /** 返回 false 时停止轮询 */
  shouldPoll?: () => boolean
  /** 首次是否自动请求 */
  manual?: boolean
}

/**
 * 轻量数据请求 hook：loading / error / refresh / 轮询。
 * 轮询刷新不展示 loading，避免页面闪烁；页面隐藏时暂停轮询。
 */
export function useRequest<T>(fetcher: () => Promise<T>, deps: unknown[] = [], options: UseRequestOptions = {}) {
  const { pollInterval, manual } = options
  const [data, setData] = useState<T>()
  const [loading, setLoading] = useState(!manual)
  const [error, setError] = useState<unknown>()
  const fetcherRef = useRef(fetcher)
  const shouldPollRef = useRef(options.shouldPoll)
  // 渲染期不写 ref：在 layout effect 中同步最新 fetcher / shouldPoll（提交时同步更新，早于请求与轮询回调）
  useLayoutEffect(() => {
    fetcherRef.current = fetcher
    shouldPollRef.current = options.shouldPoll
  }, [fetcher, options.shouldPoll])
  // 请求序号：只有最后发起的请求能写入状态，防止慢的旧响应（切换 id、轮询与手动刷新交错）覆盖新数据
  const seqRef = useRef(0)

  const run = useCallback(async (silent = false) => {
    const seq = ++seqRef.current
    // 只比较序号即可丢弃过期响应；React 18 已忽略卸载后的 setState，无需再挂 mountedRef
    const isLatest = () => seq === seqRef.current
    if (!silent) setLoading(true)
    try {
      const res = await fetcherRef.current()
      if (isLatest()) {
        setData(res)
        setError(undefined)
      }
      return res
    } catch (e) {
      if (isLatest()) setError(e)
      return undefined
    } finally {
      // 被更新的请求取代时不动 loading，由最新的请求负责收尾
      if (isLatest()) setLoading(false)
    }
  }, [])

  // 依赖数组由调用方传入（可能随条件变化），刻意不是静态列表；清旧数据 + 重跑是此 hook 的核心语义
  /* oxlint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    if (manual) {
      // 手动模式由调用方控制刷新，但依赖变化（如登出后 token 置空）仍要清掉旧数据，
      // 避免上一个账号的数据残留在下一个访客/账号的视图里
      setData(undefined)
      return
    }
    // 依赖变化时清空旧数据，避免切换条件（题材、id 等）期间短暂显示上一份内容
    setData(undefined)
    setError(undefined)
    void run()
  }, deps)
  /* oxlint-enable react-hooks/exhaustive-deps */

  useEffect(() => {
    // manual 表示调用方自己控制刷新：连轮询也交给调用方，避免静默覆盖它想管理的 data
    if (manual || !pollInterval) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      // shouldPoll 返回 false（终态）只跳过本轮，不销毁定时器：
      // 状态重新活跃（DRAFT 启动生成、COMPLETED 重做）后轮询要能自动恢复
      if (shouldPollRef.current && !shouldPollRef.current()) return
      void run(true)
    }, pollInterval)
    return () => window.clearInterval(timer)
  }, [pollInterval, manual, run])

  return { data, setData, loading, error, refresh: run }
}
