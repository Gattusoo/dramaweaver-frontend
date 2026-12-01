import { Input } from 'antd'

export interface PromptEditorProps {
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  /** 由 Form.Item 注入，用于把 label 关联到输入框 */
  id?: string
  maxLength?: number
}

/** Prompt 模板编辑器：等宽字体 + 字数统计 */
export function PromptEditor({ value = '', onChange, placeholder, id, maxLength = 4000 }: PromptEditorProps) {
  return (
    <Input.TextArea
      id={id}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      placeholder={placeholder}
      autoSize={{ minRows: 6, maxRows: 16 }}
      showCount
      maxLength={maxLength}
      className="sp-mono"
      spellCheck={false}
    />
  )
}

export default PromptEditor
