import type { Character, Shot, ShotStatus } from '@/types/models'

export type TtsEnabledInput = boolean | string | number | null | undefined

/**
 * 与后端 `dispatcher.tts_enabled` 同语义：缺失 / null 视为开启；
 * 显式 `false` 或 `"false"` / `0` / `"0"` / `"no"` / `"off"`（忽略大小写）视为关闭。
 */
export function isTtsEnabled(value: TtsEnabledInput): boolean {
  if (value === false) return false
  if (value == null) return true
  return !['false', '0', 'no', 'off'].includes(String(value).trim().toLowerCase())
}

export interface ShotDisplayContext {
  /** 剧级配音开关原始值（`PlayGenParams.tts_enabled`；归一化规则见 `isTtsEnabled`） */
  ttsEnabled?: TtsEnabledInput
  /** 剧内角色：按 `dialogue_character` 查对白角色声线 */
  characters?: Pick<Character, 'id' | 'voice_profile'>[]
}

/**
 * 该镜头是否按后端语义需要配音：剧开启配音、对白非空、对白角色有有效 voice_id。
 * 对齐 `apps/creation/pipeline/creator_flow.py:voiced_shot_requires_audio`
 * + `pipeline/dispatcher.py:tts_enabled`——关闭配音或未绑定声线的对白镜头由流程有意静音。
 */
export function shotRequiresAudio(
  shot: Pick<Shot, 'dialogue' | 'dialogue_character'>,
  { ttsEnabled, characters = [] }: ShotDisplayContext = {},
): boolean {
  if (!isTtsEnabled(ttsEnabled) || !shot.dialogue.trim() || shot.dialogue_character == null) return false
  const character = characters.find((c) => c.id === shot.dialogue_character)
  return Boolean(character?.voice_profile?.voice_id?.trim())
}

/**
 * 分镜展示状态：后端 `Shot.status` 只读且当前流水线不维护（真实后端恒为 PENDING），
 * 展示口径按资产派生：显式 REDO 优先；图片就绪，且（不需要配音或配音就绪）为 READY。
 * 2026-12-08 核实：apps/creation 无 ShotStatus 写入；Asset.save 仅同步 current_* FK。
 * 2026-12-09 补齐配音语义：tts_enabled=false / 未绑定声线的对白镜头不要求音轨
 * （与后端 voiced_shot_requires_audio / shots_missing_voiced_audio 一致）。
 */
export function shotDisplayStatus(
  shot: Pick<Shot, 'status' | 'dialogue' | 'dialogue_character' | 'current_image_asset' | 'current_audio_asset'>,
  context: ShotDisplayContext = {},
): ShotStatus {
  if (shot.status === 'REDO') return 'REDO'
  if (shot.current_image_asset == null) return 'PENDING'
  if (shotRequiresAudio(shot, context) && shot.current_audio_asset == null) return 'PENDING'
  return 'READY'
}
