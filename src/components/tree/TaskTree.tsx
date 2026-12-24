import { Tree, type TreeDataNode } from 'antd'
import { useMemo, useState } from 'react'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { Episode, Play, Scene, Shot } from '@/types/models'
import { shotDisplayStatus } from '@/utils/shotStatus'

export type TaskNodeKind = 'play' | 'episode' | 'scene' | 'shot'

export interface TaskNodeInfo {
  kind: TaskNodeKind
  id: number
  episode?: Episode
  scene?: Scene
  shot?: Shot
}

export interface TaskTreeProps {
  play: Play
  onSelect?: (node: TaskNodeInfo) => void
  /** 是否显示根节点（Play） */
  showRoot?: boolean
  height?: number
}

function NodeTitle({ name, status, meta }: { name: string; status: string; meta?: string }) {
  return (
    <span className="sp-tree-node">
      <span className="sp-tree-node__name">{name}</span>
      {meta && <span className="sp-tree-node__meta">{meta}</span>}
      <StatusBadge status={status} size="small" />
    </span>
  )
}

/** Play → Episode → Scene → Shot 四级生产树，默认展开第一层 */
export function TaskTree({ play, onSelect, showRoot = false, height }: TaskTreeProps) {
  const { treeData, lookup } = useMemo(() => {
    const lookup = new Map<string, TaskNodeInfo>()
    const episodes: TreeDataNode[] = play.episodes.map((ep) => {
      const epKey = `episode-${ep.id}`
      lookup.set(epKey, { kind: 'episode', id: ep.id, episode: ep })
      return {
        key: epKey,
        title: <NodeTitle name={`EP${ep.episode_number} ${ep.title.replace(/^第\d+集\s*·\s*/, '')}`} status={ep.status} meta={`${ep.scenes.length} 场`} />,
        children: ep.scenes.map((sc) => {
          const scKey = `scene-${sc.id}`
          lookup.set(scKey, { kind: 'scene', id: sc.id, episode: ep, scene: sc })
          return {
            key: scKey,
            title: <NodeTitle name={`Scene ${sc.scene_number} · ${sc.location}`} status={sc.status} meta={`${sc.shots.length} 镜`} />,
            children: sc.shots.map((sh) => {
              const shKey = `shot-${sh.id}`
              lookup.set(shKey, { kind: 'shot', id: sh.id, episode: ep, scene: sc, shot: sh })
              return {
                key: shKey,
                isLeaf: true,
                title: <NodeTitle name={`Shot ${sh.shot_number}`} status={shotDisplayStatus(sh, { ttsEnabled: play.gen_params?.tts_enabled, characters: play.characters })} meta={`${sh.duration_estimate}s`} />,
              }
            }),
          }
        }),
      }
    })
    const rootKey = `play-${play.id}`
    lookup.set(rootKey, { kind: 'play', id: play.id })
    const treeData = showRoot
      ? [{ key: rootKey, title: <NodeTitle name={play.title} status={play.status} />, children: episodes }]
      : episodes
    return { treeData, lookup }
  }, [play, showRoot])

  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>(() =>
    showRoot ? [`play-${play.id}`] : play.episodes.slice(0, 1).map((e) => `episode-${e.id}`),
  )

  return (
    <Tree
      className="sp-task-tree"
      treeData={treeData}
      expandedKeys={expandedKeys}
      onExpand={setExpandedKeys}
      blockNode
      showLine={{ showLeafIcon: false }}
      {...(height !== undefined ? { height } : {})}
      onSelect={(keys) => {
        const info = keys[0] !== undefined ? lookup.get(String(keys[0])) : undefined
        if (info) onSelect?.(info)
      }}
    />
  )
}

export default TaskTree
