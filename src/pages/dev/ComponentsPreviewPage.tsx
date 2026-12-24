import { AppstoreOutlined, DollarOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { App, Button, Card, Col, Row, Space } from 'antd'
import { useMemo, useState } from 'react'
import { AssetPreview } from '@/components/asset/AssetPreview'
import { AudioWaveform } from '@/components/asset/AudioWaveform'
import { ShotTimeline } from '@/components/tree/Timeline'
import { TaskTree } from '@/components/tree/TaskTree'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { StatCard } from '@/components/ui/StatCard'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { mkAssets, linkCurrentShotAssets, plays } from '@/mock/seed'
import { colors } from '@/theme/tokens'
import { STATUS_MAP } from '@/utils/statusMap'

// 直接取自 STATUS_MAP，避免与映射表脱节
const keys = Object.keys(STATUS_MAP)
const STATUS_GROUPS: { title: string; statuses: string[] }[] = [
  { title: 'Play', statuses: keys.filter((k) => ['DRAFT', 'OUTLINING', 'SCRIPTING', 'STORYBOARDING', 'ASSET_GEN', 'COMPOSING', 'COMPLETED', 'PUBLISHED'].includes(k)) },
  { title: '审核暂停', statuses: keys.filter((k) => k.startsWith('PAUSED_AT_')) },
  { title: 'Episode / Scene / Shot / Asset / Task', statuses: ['PENDING', 'DONE', 'READY', 'REDO', 'GENERATING', 'FAILED', 'SUPERSEDED', 'RUNNING', 'RETRYING', 'SUCCESS', 'CANCELLED'] },
  { title: '发布 / 熔断器 / 通用', statuses: ['UPLOADING', 'REVIEWING', 'REJECTED', 'CLOSED', 'HALF_OPEN', 'OPEN', 'INACTIVE'] },
]

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card title={title} variant="outlined" style={{ marginBottom: 16 }}>
      {children}
    </Card>
  )
}

export default function ComponentsPreviewPage() {
  const { message } = App.useApp()
  const [dialog, setDialog] = useState<'danger' | 'normal' | null>(null)
  const [selectedShot, setSelectedShot] = useState<number>()
  // seed.plays 是未回填 current_* 的静态快照；预览 TaskTree 前按 mock 运行时同语义回填
  const detail = useMemo(() => {
    const source = plays[1] ?? plays[0]
    if (!source) throw new Error('组件预览需要至少一条种子短剧')
    const play = structuredClone(source)
    linkCurrentShotAssets(play, mkAssets(play))
    // 派生口径夹具：后端不维护 Shot.status，徽章必须按资产派生。
    // EP3 Scene 1 Shot 1 已有 READY 图片，把 raw status 故意置回 PENDING：
    // TaskTree 若误用 raw status 会显示「等待中」，冒烟测试据此判别。
    const shot1 = play.episodes[2]?.scenes[0]?.shots[0]
    if (shot1?.current_image_asset != null) shot1.status = 'PENDING'
    return play
  }, [])
  const firstScene = detail.episodes[0]?.scenes[0]

  return (
    <>
      <PageHeader title="组件预览" subtitle="frontend-common-components 全部通用组件" backTo="/settings" />

      <Section title="StatusBadge 状态徽章">
        {STATUS_GROUPS.map((g) => (
          <div key={g.title} style={{ marginBottom: 12 }}>
            <h2 className="sp-section-title" style={{ fontSize: 13 }}>
              {g.title}
            </h2>
            <Space wrap size={[8, 8]}>
              {g.statuses.map((s) => (
                <StatusBadge key={s} status={s} />
              ))}
            </Space>
          </div>
        ))}
      </Section>

      <Section title="StatCard / ProgressRing">
        <div className="sp-stat-grid" style={{ marginBottom: 16 }}>
          <StatCard title="短剧总数" value={50} suffix="部" icon={<AppstoreOutlined />} trend={12} />
          <StatCard title="本月费用" value="¥320.75" icon={<DollarOutlined />} color={colors.warning} trend={8.5} trendUpIsGood={false} />
          <StatCard title="平均耗时" value={2.5} precision={1} suffix="小时" icon={<ThunderboltOutlined />} color="var(--sp-color-accent)" hint="较上周" trend={-6} />
          <StatCard title="加载中" value={0} loading />
        </div>
        <Space size={24} wrap>
          <ProgressRing percent={30} />
          <ProgressRing percent={60} color={colors.warning} />
          <ProgressRing percent={100} color={colors.success} label="10/10" ariaLabel="已完成 10/10 集" />
        </Space>
      </Section>

      <Row gutter={16}>
        <Col xs={24} lg={12}>
          <Section title="EmptyState">
            <EmptyState title="暂无短剧" description="创建第一部短剧，开始 AI 生产流水线" actionText="新建短剧" onAction={() => { void message.info('点击了新建短剧') }} />
          </Section>
        </Col>
        <Col xs={24} lg={12}>
          <Section title="ConfirmDialog">
            <Space wrap>
              <Button onClick={() => setDialog('normal')}>普通确认</Button>
              <Button danger onClick={() => setDialog('danger')}>
                危险操作确认
              </Button>
            </Space>
            <ConfirmDialog
              open={dialog !== null}
              danger={dialog === 'danger'}
              title={dialog === 'danger' ? '删除短剧「隐婚霸总」？' : '启动生成流水线？'}
              content={dialog === 'danger' ? '删除后其下所有集、分镜与素材将一并移除。' : '将按配方依次执行 7 个步骤。'}
              okText={dialog === 'danger' ? '删除' : '启动'}
              onCancel={() => setDialog(null)}
              onConfirm={async () => {
                await new Promise((r) => setTimeout(r, 600))
                message.success('已确认')
                setDialog(null)
              }}
            />
          </Section>
        </Col>
      </Row>

      <Section title="AssetPreview / AudioWaveform">
        <Row gutter={[16, 16]}>
          <Col xs={12} md={6}>
            <AssetPreview asset_type="IMAGE" title="定妆照（无图）" />
          </Col>
          <Col xs={12} md={6}>
            <AssetPreview asset_type="VIDEO" title="镜头视频（无视频）" />
          </Col>
          <Col xs={24} md={12}>
            <Space orientation="vertical" style={{ width: '100%' }} size={16}>
              <AssetPreview asset_type="AUDIO" title="对白音频" duration={2.1} />
              <AudioWaveform label="BGM 紧张悬疑" duration={92} />
              <AssetPreview asset_type="OUTLINE" title="故事大纲" content={'【主线】落魄赘婿隐忍三年……\n【第1-3集】岳家羞辱，暗中布局。'} />
            </Space>
          </Col>
        </Row>
      </Section>

      <Row gutter={16}>
        <Col xs={24} lg={10}>
          <Section title="TaskTree 生产树">
            <TaskTree play={detail} showRoot height={360} onSelect={(n) => { void message.info(`选中 ${n.kind} #${n.id}`) }} />
          </Section>
        </Col>
        <Col xs={24} lg={14}>
          <Section title="ShotTimeline 镜头时间轴">
            {firstScene && (
              <ShotTimeline shots={firstScene.shots} characters={detail.characters} selectedId={selectedShot} onSelect={(s) => setSelectedShot(s.id)} />
            )}
          </Section>
        </Col>
      </Row>
    </>
  )
}
