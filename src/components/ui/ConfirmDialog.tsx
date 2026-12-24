import { ExclamationCircleFilled } from '@ant-design/icons'
import { Alert, Modal } from 'antd'
import { useState } from 'react'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  content?: React.ReactNode
  /** 危险操作：红色确认按钮 + 警示条 */
  danger?: boolean
  okText?: string
  onConfirm: () => Promise<unknown> | void
  onCancel: () => void
}

export function ConfirmDialog({ open, title, content, danger, okText = '确认', onConfirm, onCancel }: ConfirmDialogProps) {
  const [loading, setLoading] = useState(false)

  const handleOk = async () => {
    setLoading(true)
    try {
      await onConfirm()
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      open={open}
      title={
        <span>
          {danger && <ExclamationCircleFilled style={{ color: 'var(--sp-color-error)', marginRight: 8 }} aria-hidden="true" />}
          {title}
        </span>
      }
      okText={okText}
      cancelText="取消"
      okButtonProps={{ loading, ...(danger !== undefined ? { danger } : {}) }}
      onOk={() => { void handleOk() }}
      onCancel={onCancel}
      destroyOnHidden
      width={440}
    >
      {danger && <Alert type="error" showIcon title="此操作不可撤销，请谨慎确认" style={{ marginBottom: 12 }} />}
      {content}
    </Modal>
  )
}

export default ConfirmDialog
