import { QuestionCircleOutlined } from '@ant-design/icons'
import { Button, Checkbox, Input, Radio, Space } from 'antd'
import { useId, useState } from 'react'
import type { AssistantQuestion } from '@/types/assistant'

export interface QuestionCardProps {
  questions: AssistantQuestion[]
  disabled?: boolean
  /** 回答拼成一条普通消息发送（后端 ask_user 约定：下一轮模型从历史中看到问题与回答） */
  onSubmit: (text: string) => Promise<'ok' | 'queued' | 'busy' | 'queue_full' | 'budget' | 'approval_pending' | 'error'>
  /** 不回答，改为直接在输入框里说 */
  onSkip: () => void
}

type Answer = string | string[]

const isEmpty = (a: Answer | undefined) => (Array.isArray(a) ? a.length === 0 : !a?.trim())

/** 把回答格式化为对话消息：每题一行「问题：回答」，未答的选填题省略 */
function formatAnswers(questions: AssistantQuestion[], answers: Record<string, Answer>) {
  return questions
    .filter((q) => !isEmpty(answers[q.id]))
    .map((q) => {
      const a = answers[q.id]
      const text = Array.isArray(a) ? a.join('、') : (a ?? '').trim()
      return `${q.prompt}\n→ ${text}`
    })
    .join('\n\n')
}

/**
 * 助手提问卡（ask_user）：本轮已结束，等待回答。
 * 每题用 fieldset + legend 关联题干，必填题未答时提交按钮禁用并说明原因。
 */
export function QuestionCard({ questions, disabled, onSubmit, onSkip }: QuestionCardProps) {
  const baseId = useId()
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [submitting, setSubmitting] = useState(false)
  const missing = questions.filter((q) => q.required && isEmpty(answers[q.id])).length
  const answered = questions.some((q) => !isEmpty(answers[q.id]))
  const set = (id: string, v: Answer) => setAnswers((s) => ({ ...s, [id]: v }))

  const submit = async () => {
    if (missing || !answered || submitting) return
    setSubmitting(true)
    const res = await onSubmit(formatAnswers(questions, answers))
    setSubmitting(false)
    if (res === 'ok') setAnswers({})
  }

  return (
    <section className="sp-question" aria-labelledby={`${baseId}-title`}>
      <header className="sp-question__head">
        <QuestionCircleOutlined aria-hidden="true" />
        <h3 id={`${baseId}-title`}>助手需要你确认 {questions.length} 个问题</h3>
      </header>
      <ol className="sp-question__list">
        {questions.map((q, i) => {
          const id = `${baseId}-${q.id}`
          const v = answers[q.id]
          return (
            <li key={q.id}>
              <fieldset className="sp-question__item">
                <legend>
                  <span className="sp-num">{i + 1}.</span> {q.prompt}
                  {q.required ? <span className="sp-question__req"> 必答</span> : <span className="sp-muted"> 选填</span>}
                </legend>
                {q.type === 'text' ? (
                  <Input.TextArea
                    id={id}
                    aria-label={q.prompt}
                    autoSize={{ minRows: 1, maxRows: 4 }}
                    maxLength={500}
                    value={(v as string) ?? ''}
                    disabled={disabled}
                    onChange={(e) => set(q.id, e.target.value)}
                  />
                ) : q.type === 'single' ? (
                  <Radio.Group value={v} disabled={disabled ?? false} onChange={(e) => set(q.id, e.target.value)}>
                    <Space orientation="vertical" size={4}>
                      {(q.options ?? []).map((o) => (
                        <Radio key={o} value={o}>{o}</Radio>
                      ))}
                    </Space>
                  </Radio.Group>
                ) : (
                  <Checkbox.Group value={(v as string[]) ?? []} disabled={disabled ?? false} onChange={(vals) => set(q.id, vals as string[])}>
                    <Space orientation="vertical" size={4}>
                      {(q.options ?? []).map((o) => (
                        <Checkbox key={o} value={o}>{o}</Checkbox>
                      ))}
                    </Space>
                  </Checkbox.Group>
                )}
              </fieldset>
            </li>
          )
        })}
      </ol>
      <footer className="sp-question__foot">
        <Button type="primary" size="small" loading={submitting} disabled={disabled || !!missing || !answered} onClick={() => void submit()}>
          提交回答
        </Button>
        <Button type="text" size="small" disabled={submitting} onClick={onSkip}>
          直接在输入框回复
        </Button>
        {missing > 0 && <span className="sp-muted sp-question__hint">还有 {missing} 个必答题</span>}
      </footer>
    </section>
  )
}
