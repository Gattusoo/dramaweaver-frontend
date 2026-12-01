import { Input } from 'antd'
import { useId, useState } from 'react'

export interface JSONEditorProps {
  value?: Record<string, unknown>
  onChange?: (value: Record<string, unknown>) => void
  /** 解析失败时通知父级（用于阻止保存） */
  onValidityChange?: (valid: boolean) => void
  /** 由 Form.Item 注入，用于把 label 与错误提示关联到输入框；独立使用时自动生成 */
  id?: string
}

const stringify = (v?: Record<string, unknown>) => JSON.stringify(v ?? {}, null, 2)

/** JSON 配置编辑器：文本编辑，合法 JSON 对象才回写，非法时就地提示错误 */
export function JSONEditor({ value, onChange, onValidityChange, id: idProp }: JSONEditorProps) {
  const autoId = useId()
  const id = idProp ?? autoId
  const [text, setText] = useState(() => stringify(value))
  const [error, setError] = useState<string>()
  const [lastValue, setLastValue] = useState(value)

  // 外部值变化（重置表单/切换配方）时同步文本并清掉错误。
  // 输入非法 JSON 时不会回写 onChange，所以 value 变化只可能来自外部，不会覆盖用户正在编辑的内容
  if (value !== lastValue) {
    setLastValue(value)
    setText(stringify(value))
    setError(undefined) // 父级的有效性标记由父级在重置时自行复位（渲染期间不能更新父组件状态）
  }

  const handle = (next: string) => {
    setText(next)
    try {
      const parsed: unknown = JSON.parse(next || '{}')
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('必须是 JSON 对象，如 {"key": "value"}')
      setError(undefined)
      onValidityChange?.(true)
      setLastValue(parsed as Record<string, unknown>)
      onChange?.(parsed as Record<string, unknown>)
    } catch (e) {
      setError(e instanceof SyntaxError ? `JSON 语法错误：${e.message}` : (e as Error).message)
      onValidityChange?.(false)
    }
  }

  const errorId = `${id}-error`
  return (
    <div>
      <Input.TextArea
        id={id}
        value={text}
        onChange={(e) => handle(e.target.value)}
        status={error ? 'error' : undefined}
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        autoSize={{ minRows: 6, maxRows: 18 }}
        className="sp-mono"
        spellCheck={false}
      />
      {error && (
        <div id={errorId} role="alert" style={{ color: 'var(--sp-color-error)', fontSize: 13, marginTop: 4 }}>
          {error}
        </div>
      )}
    </div>
  )
}

export default JSONEditor
