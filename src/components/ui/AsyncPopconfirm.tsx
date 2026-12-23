import { Popconfirm, type PopconfirmProps } from 'antd'
import { useRef, useState } from 'react'

export type AsyncPopconfirmProps = Omit<PopconfirmProps, 'defaultOpen' | 'open' | 'onConfirm' | 'onOpenChange'> & {
  /**
   * 同步或异步确认处理器；异步期间展示确认按钮 loading，resolve 后关闭弹层，reject 时保持打开。
   * 调用方负责在处理器内部捕获并提示错误（本组件 catch rejection 仅用于避免 unhandled rejection）。
   */
  onConfirm: (e?: React.MouseEvent<HTMLElement>) => Promise<unknown> | void
}

/**
 * antd Popconfirm 只在 onConfirm 返回 thenable 时展示 loading 并等待 resolve 后关闭；
 * 在事件边界包装成返回 void 会命中 quitOnNullishReturnValue 分支而立即关闭。
 * 这里受控管理 open 与 loading，保留异步等待语义，同时允许调用方直接传 Promise 返回函数。
 */
export function AsyncPopconfirm({ onConfirm, onCancel, okButtonProps, children, ...rest }: AsyncPopconfirmProps) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  // 同步置位再 await：ActionButton 对返回 void 的 onConfirm 会立刻触发 onOpenChange(false)，用于防重复确认
  const runningRef = useRef(false)
  // 仅忽略 ActionButton 在同一同步调用栈内触发的内部关闭；之后的外部点击 / Esc / 取消仍可关闭弹层
  const ignoreSyncCloseRef = useRef(false)

  const handleConfirm = async (e?: React.MouseEvent<HTMLElement>) => {
    if (runningRef.current) return
    runningRef.current = true
    setLoading(true)
    try {
      await onConfirm(e)
      setOpen(false)
    } catch {
      // 保持打开；错误提示由调用方的 onConfirm 处理器负责，不在这里吞掉提示
    } finally {
      runningRef.current = false
      setLoading(false)
    }
  }

  return (
    <Popconfirm
      {...rest}
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && ignoreSyncCloseRef.current) {
          ignoreSyncCloseRef.current = false
          return
        }
        setOpen(nextOpen)
      }}
      onConfirm={(e) => {
        ignoreSyncCloseRef.current = true
        // ActionButton 的 onInternalClose 在 actionFn 返回后的同一同步栈内执行，微任务清标记不会误伤后续关闭
        queueMicrotask(() => { ignoreSyncCloseRef.current = false })
        void handleConfirm(e)
      }}
      onCancel={(e) => {
        ignoreSyncCloseRef.current = false
        setOpen(false)
        onCancel?.(e)
      }}
      okButtonProps={{ ...okButtonProps, loading }}
    >
      {children}
    </Popconfirm>
  )
}

export default AsyncPopconfirm
