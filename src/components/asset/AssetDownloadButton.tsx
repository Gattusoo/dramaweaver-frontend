import { DownloadOutlined, DownOutlined } from '@ant-design/icons'
import { App, Button, Dropdown, Space } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { assetApi } from '@/api/plays'
import { assetDownloadApi } from '@/api/workbench'
import { useRequest } from '@/hooks/useRequest'
import type { Asset } from '@/types/models'
import { downloadBlob } from '@/utils/media'

export interface AssetDownloadButtonProps {
  asset: Asset
  /** VIDEO 显示历史版本下拉（?version=<n>）；PREVIEW 不显示 */
  showVersions?: boolean
  size?: 'small' | 'middle'
}

/**
 * 鉴权下载：统一走 /assets/{id}/download/，错误 blob 已由 client 解析。
 * 410 = 未就绪 / REMOTE 无受控对象；不静默替换为其他版本。
 */
export function AssetDownloadButton({ asset, showVersions = false, size = 'middle' }: AssetDownloadButtonProps) {
  const { message } = App.useApp()
  const [downloading, setDownloading] = useState<'current' | number>()
  // 版本清单按需加载；失败不影响当前版本下载
  const { data } = useRequest(
    () => (showVersions ? assetApi.compare(asset.id) : Promise.resolve(undefined)),
    [asset.id, showVersions],
  )
  const versions = data && 'versions' in data
    ? data.versions.filter((v) => v.id !== asset.id && (v.status === 'READY' || v.status === 'SUPERSEDED'))
    : []

  const download = async (version?: number) => {
    setDownloading(version ?? 'current')
    try {
      const res = await assetDownloadApi.download(asset.id, version)
      downloadBlob(res.blob, res.filename)
      message.success(
        res.artifactKind === 'preview'
          ? `预览文件已下载：${res.filename}`
          : version != null
            ? `历史版本 v${version} 已下载`
            : '成片已开始下载',
      )
    } catch (e) {
      message.warning(getErrorMessage(e, '该资产没有可下载的受控副本'))
    } finally {
      setDownloading(undefined)
    }
  }

  const main = (
    <Button
      icon={<DownloadOutlined />}
      size={size}
      loading={downloading === 'current'}
      onClick={() => void download()}
    >
      下载
    </Button>
  )

  if (!showVersions || versions.length === 0) return main

  return (
    <Space.Compact>
      {main}
      <Dropdown
        trigger={['click']}
        menu={{
          items: versions.map((v) => ({
            key: String(v.id),
            label: `v${v.version} · ${v.status === 'SUPERSEDED' ? '历史版本' : '版本'}`,
            onClick: () => void download(v.version),
          })),
        }}
      >
        <Button
          icon={<DownOutlined />}
          size={size}
          aria-label="选择历史版本下载"
          loading={typeof downloading === 'number'}
        />
      </Dropdown>
    </Space.Compact>
  )
}

export default AssetDownloadButton
