import { CopyOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { Alert, App, Button, Checkbox, Input, List, Modal, Space, Tag, Typography } from 'antd'
import { isAxiosError } from 'axios'
import { useEffect, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { taskActionApi } from '@/api/workbench'
import type { TaskRecord } from '@/types/models'
import { TASK_TYPE_LABEL } from '@/utils/labels'
import type { RecoveryDisclosure, RecoveryTokenResponse } from '@/types/workbench'

export interface TaskRecoveryModalProps {
  open: boolean
  task?: TaskRecord | undefined
  onClose: () => void
  /** 参数为新任务 id，页面可高亮 */
  onDone?: (newTaskId: number) => void
}

/**
 * 崩溃恢复：先签发一次性令牌（明文只回显一次），确认后创建关联新执行。
 * 原任务保留审计；确认操作可能重复计费，必须勾选知情确认。
 */
export function TaskRecoveryModal({ open, task, onClose, onDone }: TaskRecoveryModalProps) {
  const { message } = App.useApp()
  const [issued, setIssued] = useState<RecoveryTokenResponse>()
  const [manualToken, setManualToken] = useState('')
  const [manualMode, setManualMode] = useState(false)
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState<'issue' | 'confirm'>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!open) return
    // oxlint-disable-next-line react/set-state-in-effect -- 打开/切换任务时重置上一次恢复令牌/确认状态/错误
    setIssued(undefined)
    setManualToken('')
    setManualMode(false)
    setAck(false)
    setError(undefined)
    setBusy(undefined)
  }, [open, task?.id])

  const disclosure: RecoveryDisclosure[] = issued?.disclosure ?? [
    { kind: 'paid_request', note: '付费请求已受理但产物未落库；确认重试将创建新执行重新生成' },
  ]

  const issue = async () => {
    if (!task) return
    setBusy('issue')
    setError(undefined)
    try {
      const res = await taskActionApi.issueRecoveryToken(task.id)
      setIssued(res)
      message.success('恢复令牌已签发，请在确认前妥善保存')
    } catch (e) {
      setError(getErrorMessage(e, '签发恢复令牌失败'))
      // 已有未过期令牌时后端拒绝重签：允许粘贴此前保存的令牌继续确认
      setManualMode(isAxiosError(e) && e.response?.status === 400)
    } finally {
      setBusy(undefined)
    }
  }

  const token = issued?.recovery_token ?? manualToken.trim()

  const confirm = async () => {
    if (!task || !token || !ack) return
    setBusy('confirm')
    setError(undefined)
    try {
      const res = await taskActionApi.confirmRecovery(task.id, token)
      message.success(`已确认恢复，新任务 #${res.new_record_id} 已进入队列`)
      onDone?.(res.new_record_id)
      onClose()
    } catch (e) {
      setError(getErrorMessage(e, '确认恢复失败'))
    } finally {
      setBusy(undefined)
    }
  }

  const copy = async () => {
    if (!token) return
    try {
      await navigator.clipboard.writeText(token)
      message.success('令牌已复制')
    } catch {
      message.warning('浏览器不允许自动复制，请手动选中令牌复制')
    }
  }

  return (
    <Modal
      open={open}
      title={task ? `恢复任务 #${task.id} · ${TASK_TYPE_LABEL[task.task_type] ?? task.task_type}` : '恢复任务'}
      onCancel={onClose}
      destroyOnHidden
      width={560}
      footer={
        <Space>
          <Button onClick={onClose}>关闭</Button>
          <Button
            type="primary"
            icon={<SafetyCertificateOutlined />}
            loading={busy === 'confirm'}
            disabled={!token || !ack}
            onClick={() => void confirm()}
          >
            确认恢复并创建新执行
          </Button>
        </Space>
      }
    >
      <Alert
        type="warning"
        showIcon
        title="后台执行中崩溃，原任务的付费请求可能已被受理"
        description="确认恢复不会复用原任务，而是创建一条关联新执行；可能重复产生供应商费用。原记录会进入失败终态并保留审计链。"
        style={{ marginBottom: 16 }}
      />

      {!issued ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <strong style={{ fontSize: 13 }}>中断时已写入 / 可能产生的部分产物</strong>
            <List
              size="small"
              dataSource={disclosure}
              renderItem={(d) => (
                <List.Item style={{ paddingInline: 0 }}>
                  <Space align="start">
                    <Tag color="orange">{d.kind === 'assistant_messages' ? '会话消息' : '付费请求'}</Tag>
                    <span>{d.note}</span>
                  </Space>
                </List.Item>
              )}
            />
          </div>
          {manualMode && (
            <div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                此前签发过未过期令牌；请粘贴该令牌继续确认。
              </Typography.Text>
              <Input.Password
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="粘贴恢复令牌"
                aria-label="已有恢复令牌"
                style={{ marginTop: 4 }}
              />
            </div>
          )}
          {!manualMode && (
            <Button type="primary" loading={busy === 'issue'} onClick={() => void issue()}>
              签发一次性恢复令牌
            </Button>
          )}
        </Space>
      ) : (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              恢复令牌（仅本次显示，有效期至 {issued.expires_at ? new Date(issued.expires_at).toLocaleString() : '24 小时内'}）
            </Typography.Text>
            <Space.Compact style={{ width: '100%', marginTop: 4 }}>
              <Input readOnly value={issued.recovery_token} aria-label="一次性恢复令牌" className="sp-mono" />
              <Button icon={<CopyOutlined />} onClick={() => void copy()}>复制</Button>
            </Space.Compact>
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>恢复将披露</strong>
            <List
              size="small"
              dataSource={disclosure}
              renderItem={(d) => (
                <List.Item style={{ paddingInline: 0 }}>
                  <Space align="start">
                    <Tag color="orange">{d.kind === 'assistant_messages' ? '会话消息' : '付费请求'}</Tag>
                    <span>{d.note}</span>
                  </Space>
                </List.Item>
              )}
            />
          </div>
        </Space>
      )}

      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}

      <Checkbox
        checked={ack}
        onChange={(e) => setAck(e.target.checked)}
        style={{ marginTop: 16 }}
      >
        我已知晓可能重复产生费用，并确认创建关联新执行（原任务保留审计）
      </Checkbox>
    </Modal>
  )
}

export default TaskRecoveryModal
