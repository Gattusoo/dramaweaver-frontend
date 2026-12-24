import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Descriptions, Skeleton, Space, Tag, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import type { SystemHealth } from '@/types/workbench'

export interface HealthCardProps {
  health?: SystemHealth | undefined
  loading?: boolean
  error?: unknown
  onRefresh: () => void
  /** 队列有 recovery_records 时跳转到本剧待恢复任务筛选（local 令牌入口） */
  onShowRecovery?: () => void
}

const okTag = (ok: boolean, okText = '正常', badText = '异常') => (
  <Tag color={ok ? 'green' : 'red'}>{ok ? okText : badText}</Tag>
)

/**
 * 本地工作台健康卡：部署模式 / worker 租约 / 队列 / 媒体目录 / ffmpeg。
 * 每 60s 轮询由页面持有请求，这里只负责展示与手动刷新。
 */
export function HealthCard({ health, loading, error, onRefresh, onShowRecovery }: HealthCardProps) {
  // 用户可见口径按任务记录数（recovery_records）；recovery_required 是执行级计数，
  // 确认恢复后执行行不会回退（后端现状），直接展示会让告警永不消失。
  const recoveryCount = health?.queue.recovery_records ?? 0
  return (
    <Card
      variant="outlined"
      title="工作台健康"
      style={{ marginBottom: 16 }}
      extra={
        <Space size={8}>
          {health && (
            <span className="sp-muted" style={{ fontSize: 12 }}>
              检查于 {dayjs(health.checked_at).format('HH:mm:ss')} · 每 60 秒刷新
            </span>
          )}
          <Button size="small" icon={<ReloadOutlined />} aria-label="重新检查工作台健康" loading={loading ?? false} onClick={onRefresh} />
        </Space>
      }
    >
      {!health && loading ? (
        <Skeleton active paragraph={{ rows: 2 }} title={false} />
      ) : !health ? (
        <Alert
          type="warning"
          showIcon
          title="健康检查不可用"
          description="后端未返回健康信息，任务与队列状态仍以任务表为准。"
          action={<Button size="small" onClick={onRefresh}>重试</Button>}
        />
      ) : (
        <>
          {recoveryCount > 0 && (
            <Alert
              type={health.deployment_mode === 'local' ? 'error' : 'warning'}
              showIcon
              style={{ marginBottom: 12 }}
              title={health.deployment_mode === 'local'
                ? `全站有 ${recoveryCount} 个任务等待恢复确认`
                : `全站有 ${recoveryCount} 个任务处于待恢复状态`}
              description={health.deployment_mode === 'local'
                ? '后台工作进程可能在付费请求后中断；确认恢复会创建关联新执行（可能重复计费），原任务保留审计。此计数为全站范围，「查看本剧待恢复任务」只筛选当前短剧。'
                : 'shared 后端任务没有本地执行记录，不支持本地恢复令牌；记录保留在任务列表中供审计，恢复入口以后端 shared 恢复能力为准。'}
              action={
                health.deployment_mode === 'local' && onShowRecovery ? (
                  <Button size="small" danger onClick={onShowRecovery}>
                    查看本剧待恢复任务
                  </Button>
                ) : undefined
              }
            />
          )}
          {health.deployment_mode === 'local' && !health.worker.alive && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              title="后台工作进程未运行"
              description="队列中的任务会显示「排队中」，不会自行推进；请在本机启动 worker 后再刷新。"
            />
          )}
          <Descriptions
            size="small"
            column={{ xs: 1, sm: 2, lg: 4 }}
            items={[
              {
                key: 'mode',
                label: '部署模式',
                children: <Tag color={health.deployment_mode === 'local' ? 'purple' : 'blue'}>{health.deployment_mode}</Tag>,
              },
              { key: 'backend', label: '任务后端', children: <span className="sp-mono">{health.task_backend}</span> },
              { key: 'db', label: '数据库', children: okTag(health.database.ok) },
              {
                key: 'worker',
                label: 'Worker',
                children: health.deployment_mode === 'local' ? (
                  <Space size={4} wrap>
                    {okTag(health.worker.alive, '运行中', '未运行')}
                    <span className="sp-muted" style={{ fontSize: 12 }}>
                      活跃租约 {health.worker.active_leases} / 过期 {health.worker.stale_leases}
                    </span>
                  </Space>
                ) : (
                  // shared 模式下租约是 local 执行行口径，这里无意义；由 Celery 托管
                  <span className="sp-muted" style={{ fontSize: 12 }}>由 Celery 托管</span>
                ),
              },
              {
                key: 'queue',
                label: '队列',
                children: (
                  <span className="sp-num">
                    排队 {health.queue.queued} · 可执行 {health.queue.ready_now} · 待恢复任务 {health.queue.recovery_records}
                  </span>
                ),
              },
              {
                key: 'media',
                label: '媒体目录',
                children: (
                  <Space size={4} wrap>
                    {okTag(health.media.available, '可用', '不可用')}
                    {okTag(health.media.writable, '可写', '只读')}
                  </Space>
                ),
              },
              {
                key: 'ffmpeg',
                label: 'ffmpeg',
                children: health.ffmpeg.available ? (
                  <Tooltip title={health.ffmpeg.version ?? undefined}>
                    <Tag color="green">可用{health.ffmpeg.version ? ` · ${health.ffmpeg.version}` : ''}</Tag>
                  </Tooltip>
                ) : (
                  <Tag color="red">不可用</Tag>
                ),
              },
              {
                key: 'ffprobe',
                label: 'ffprobe',
                children: health.ffprobe.available ? <Tag color="green">可用</Tag> : <Tag color="red">不可用</Tag>,
              },
            ]}
          />
          {error !== undefined && (
            <Typography.Text type="warning" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
              最近一次刷新失败，以上为上次成功结果。
            </Typography.Text>
          )}
        </>
      )}
    </Card>
  )
}

export default HealthCard
