import {
  CustomerServiceOutlined, FileOutlined, FlagOutlined, PictureOutlined, PlaySquareOutlined, SwapOutlined,
} from '@ant-design/icons'
import type { ReactNode } from 'react'
import type { AssetType } from '@/types/models'
import { LIBRARY_TYPE_LABEL } from '@/utils/labels'

/** 素材类型的视觉语义：图标 + 分类色（深底对比度均 ≥ 4.5:1）+ 用途说明。
 *  键用后端完整 AssetType：后端 AssetLibrarySerializer 接受全部类型，
 *  不在表内的类型回落 FALLBACK_META，避免渲染期 undefined 导致整页白屏。 */
const TYPE_META: Partial<Record<AssetType, { icon: ReactNode; color: string; desc: string }>> = {
  BGM: { icon: <CustomerServiceOutlined />, color: '#e2b769', desc: '配乐与音效' },
  SFX: { icon: <CustomerServiceOutlined />, color: '#e2b769', desc: '音效' },
  TRANSITION: { icon: <SwapOutlined />, color: '#e2b769', desc: '镜头之间的转场' },
  INTRO: { icon: <PlaySquareOutlined />, color: '#FBBF24', desc: '每集开头' },
  OUTRO: { icon: <FlagOutlined />, color: '#14b8a6', desc: '每集结尾' },
  BG_IMAGE: { icon: <PictureOutlined />, color: '#4ADE80', desc: '场景背景图' },
  IMAGE: { icon: <PictureOutlined />, color: '#4ADE80', desc: '图片素材' },
}
const FALLBACK_META = { icon: <FileOutlined />, color: '#9aa4b2', desc: '素材文件' } as const
export const typeMetaOf = (t: string) => TYPE_META[t as AssetType] ?? FALLBACK_META
export const typeLabelOf = (t: string) => LIBRARY_TYPE_LABEL[t as keyof typeof LIBRARY_TYPE_LABEL] ?? t
