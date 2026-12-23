import { ImportOutlined, InboxOutlined } from '@ant-design/icons'
import { Alert, App, Button, Descriptions, Modal, Space, Steps, Tag, Upload, type UploadFile } from 'antd'
import { isAxiosError } from 'axios'
import { useEffect, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { workbenchApi } from '@/api/workbench'
import type { ImportConfirmResult, ImportPrecheckResult } from '@/types/workbench'

export interface ImportPlayModalProps {
  open: boolean
  onClose: () => void
  onImported: (result: ImportConfirmResult) => void
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i += 1
  }
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

/**
 * 项目导入：先预检（零写入），确认后才创建新 DRAFT。
 * 同 project_uuid 已存在 → 409，不覆盖既有项目；远程资产只恢复为占位元数据。
 */
export function ImportPlayModal({ open, onClose, onImported }: ImportPlayModalProps) {
  const { message } = App.useApp()
  const [file, setFile] = useState<File>()
  const [fileList, setFileList] = useState<UploadFile[]>([])
  const [report, setReport] = useState<ImportPrecheckResult>()
  const [busy, setBusy] = useState<'precheck' | 'confirm'>()
  const [error, setError] = useState<string>()
  const [conflict, setConflict] = useState(false)

  useEffect(() => {
    if (!open) return
    // oxlint-disable-next-line react/set-state-in-effect -- 每次打开弹窗重置上一次导入文件/预检/错误状态
    setFile(undefined)
    setFileList([])
    setReport(undefined)
    setBusy(undefined)
    setError(undefined)
    setConflict(false)
  }, [open])

  const reset = () => {
    setFile(undefined)
    setFileList([])
    setReport(undefined)
    setError(undefined)
    setConflict(false)
  }

  const precheck = async () => {
    if (!file) return
    setBusy('precheck')
    setError(undefined)
    setConflict(false)
    try {
      const res = await workbenchApi.importPrecheck(file)
      setReport(res)
    } catch (e) {
      setError(getErrorMessage(e, '项目包预检失败'))
    } finally {
      setBusy(undefined)
    }
  }

  const confirm = async () => {
    if (!file || !report) return
    setBusy('confirm')
    setError(undefined)
    try {
      const res = await workbenchApi.importConfirm(file)
      message.success(
        res.assets_remote > 0
          ? `项目已导入为新草稿；${res.assets_remote} 个远程资产仅恢复为占位，需后续重新生成`
          : '项目已导入为新草稿',
      )
      onImported(res)
    } catch (e) {
      setConflict(isAxiosError(e) && e.response?.status === 409)
      setError(getErrorMessage(e, '项目导入失败'))
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <Modal
      open={open}
      title="导入项目包"
      onCancel={onClose}
      width={620}
      destroyOnHidden
      footer={
        report ? (
          <Space>
            <Button onClick={onClose} disabled={busy === 'confirm'}>取消</Button>
            <Button onClick={reset} disabled={busy === 'confirm'}>重新选择</Button>
            <Button type="primary" icon={<ImportOutlined />} loading={busy === 'confirm'} disabled={conflict} onClick={() => void confirm()}>
              确认导入为新项目
            </Button>
          </Space>
        ) : (
          <Space>
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" loading={busy === 'precheck'} disabled={!file} onClick={() => void precheck()}>
              预检
            </Button>
          </Space>
        )
      }
    >
      <Steps
        size="small"
        current={report ? 1 : 0}
        items={[{ title: '选择项目包' }, { title: '确认导入' }]}
        style={{ marginBottom: 16 }}
      />

      {!report ? (
        <>
          <Upload.Dragger
            accept=".zip,application/zip"
            maxCount={1}
            fileList={fileList}
            beforeUpload={(f) => {
              setFile(f)
              setFileList([{ uid: f.uid, name: f.name, size: f.size, status: 'done' }])
              setError(undefined)
              return false
            }}
            onRemove={() => {
              reset()
              return true
            }}
          >
            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
            <p className="ant-upload-text">点击或拖拽项目 ZIP 到此处</p>
            <p className="ant-upload-hint">预检只读，不会写入任何数据；确认后才创建新项目。</p>
          </Upload.Dragger>
          <p className="sp-muted" style={{ fontSize: 12, marginTop: 8 }}>
            仅接受项目导出生成的 ZIP；包内路径穿越、缺失清单或依赖版本不兼容会在预检阶段被拒绝。
          </p>
        </>
      ) : (
        <>
          <Descriptions
            size="small"
            column={2}
            bordered
            items={[
              { key: 'title', label: '标题', children: report.title },
              { key: 'uuid', label: '项目 UUID', children: <span className="sp-mono" style={{ fontSize: 12 }}>{report.project_uuid}</span> },
              { key: 'schema', label: 'Schema 版本', children: <span className="sp-num">{report.schema_version}</span> },
              { key: 'size', label: '包大小', children: formatBytes(report.bytes_total) },
              { key: 'eps', label: '分集', children: <span className="sp-num">{report.episodes}</span> },
              { key: 'chars', label: '角色', children: <span className="sp-num">{report.characters}</span> },
              { key: 'assets', label: '资产', children: <span className="sp-num">{report.assets}</span> },
              { key: 'deps', label: '依赖', children: <span className="sp-num">{report.dependencies}</span> },
              { key: 'files', label: '已校验文件', children: <span className="sp-num">{report.files_verified}</span> },
            ]}
          />
          <Alert
            type="info"
            showIcon
            style={{ marginTop: 12 }}
            title="将创建新的草稿项目"
            description="不会覆盖已有项目；远程资产只恢复为 PENDING 占位元数据，不会从外部 URL 拉取文件。"
          />
          <Space wrap style={{ marginTop: 8 }}>
            <Tag color="purple">导入后为 DRAFT</Tag>
            <Tag>属主：当前账号</Tag>
          </Space>
        </>
      )}

      {error && (
        <Alert
          type={conflict ? 'warning' : 'error'}
          showIcon
          style={{ marginTop: 12 }}
          title={conflict ? '该项目已存在，不会覆盖既有项目' : error}
          description={conflict ? '如需创建副本，请先在原项目中修改项目 UUID 后重新导出。' : undefined}
        />
      )}
    </Modal>
  )
}

export default ImportPlayModal
