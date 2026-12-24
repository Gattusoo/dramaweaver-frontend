import { ArrowUpOutlined, CloseOutlined, StopOutlined } from '@ant-design/icons'
import { App, Button, Dropdown, Input, type MenuProps } from 'antd'
import type { TextAreaRef } from 'antd/es/input/TextArea'
import { forwardRef, useState, type KeyboardEvent } from 'react'

const MAX_LEN = 2000
const COUNT_FROM = 1800

/** 上下文引用：发送时以「引用：…」前缀告诉助手优先读取哪些内容 */
export interface Mention {
  key: string
  label: string
  /** 划选引用：选中的原文片段，随引用一起发给助手做定向修改 */
  quote?: string
}

export interface ComposerProps {
  running: boolean
  /** 实时通道开启：运行中允许发送补充指令（进入有界队列） */
  canQueue?: boolean
  /** interrupt 已发出，等待 interrupt_ack / cancelled */
  stopping?: boolean
  /** 空会话时显示的快捷提示（按短剧状态生成） */
  quickPrompts: string[]
  disabled?: boolean
  mentions: Mention[]
  /** 「@ 引用」下拉的可选项（分组菜单） */
  mentionMenu: MenuProps['items']
  onAddMention: (key: string) => void
  onRemoveMention: (key: string) => void
  onSend: (text: string) => Promise<'ok' | 'queued' | 'busy' | 'queue_full' | 'budget' | 'approval_pending' | 'error'>
  onStop: () => void
}

/** 输入区：Enter 发送、Shift+Enter 换行；输入法组词时 Enter 不发送；运行中可停止，实时通道开启时还能排队发送 */
export const Composer = forwardRef<TextAreaRef, ComposerProps>(function Composer(
  { running, canQueue, stopping, quickPrompts, disabled, mentions, mentionMenu, onAddMention, onRemoveMention, onSend, onStop },
  ref,
) {
  const { message } = App.useApp()
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

  const submit = async () => {
    const value = text.trim()
    if (!value || sending || disabled) return
    if (running && !canQueue) return
    setSending(true)
    const res = await onSend(value)
    setSending(false)
    if (res === 'ok') setText('')
    else if (res === 'queued') {
      setText('')
      message.success('已排队，将在当前步骤结束后处理')
    } else if (res === 'queue_full') message.warning('运行中指令队列已满（每轮最多 3 条），请等当前轮次结束')
    else if (res === 'busy') message.warning('上一轮还在进行，请稍候或先停止') // 保留输入内容
    else if (res === 'budget') message.warning('本会话已达费用上限，请联系管理员调整') // 保留输入内容
    else if (res === 'approval_pending') message.warning('本轮正在等待审批，请先批准或拒绝') // 保留输入内容，不自动重试
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    void submit()
  }

  const queueing = running && canQueue

  return (
    <div className="sp-composer">
      {quickPrompts.length > 0 && !text && (
        <div className="sp-composer__quick" role="group" aria-label="快捷提示">
          {quickPrompts.map((q) => (
            <button key={q} type="button" className="sp-composer__chip" onClick={() => setText(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      <div className="sp-composer__box">
        {mentions.length > 0 && (
          <ul className="sp-composer__mentions" aria-label="已引用的内容">
            {mentions.map((m) => (
              <li key={m.key} className={`sp-mention${m.quote ? ' has-quote' : ''}`}>
                <span className="sp-mention__body">
                  <span className="sp-mention__label">@{m.label}</span>
                  {m.quote && <span className="sp-mention__quote" title={m.quote}>“{m.quote.length > 40 ? `${m.quote.slice(0, 40)}…` : m.quote}”</span>}
                </span>
                <button type="button" className="sp-mention__remove" aria-label={`移除引用 ${m.label}`} onClick={() => onRemoveMention(m.key)}>
                  <CloseOutlined aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor="sp-composer-input" className="sp-visually-hidden">
          给助手发消息
        </label>
        <Input.TextArea
          id="sp-composer-input"
          ref={ref}
          variant="borderless"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={MAX_LEN}
          autoSize={{ minRows: 2, maxRows: 8 }}
          placeholder={queueing ? '本轮运行中，可发送补充指令（进入队列）' : '描述想要的修改，如“第 3 集结尾反转再狠一点”'}
          disabled={disabled}
          aria-describedby="sp-composer-hint"
        />
        <div className="sp-composer__bar">
          <Dropdown
            trigger={['click']}
            menu={{
              ...(mentionMenu !== undefined ? { items: mentionMenu } : {}),
              onClick: ({ key }) => onAddMention(key),
              style: { maxHeight: 320, overflowY: 'auto' },
            }}
            disabled={disabled ?? false}
          >
            <Button size="small" type="text" className="sp-composer__at" aria-label="引用剧集或角色">
              @ 引用
            </Button>
          </Dropdown>
          <span id="sp-composer-hint" className="sp-composer__hint">
            Enter 发送 · Shift+Enter 换行
            {queueing && ' · 运行中发送会排队'}
            {text.length >= COUNT_FROM && (
              <span className="sp-num" aria-live="polite">
                {' · '}
                {text.length}/{MAX_LEN}
              </span>
            )}
          </span>
          {running && (
            <Button
              className="sp-composer__btn"
              danger
              icon={<StopOutlined />}
              aria-label={stopping ? '停止中' : '停止'}
              loading={stopping ?? false}
              onClick={onStop}
            >
              {stopping ? '停止中' : undefined}
            </Button>
          )}
          {(!running || queueing) && (
            <Button
              className="sp-composer__btn"
              type="primary"
              icon={<ArrowUpOutlined />}
              aria-label={queueing ? '排队发送' : '发送'}
              loading={sending}
              disabled={!text.trim() || (disabled ?? false)}
              onClick={() => void submit()}
            />
          )}
        </div>
      </div>
    </div>
  )
})
