import type { ProviderModelOption } from '@/types/api'
import type { AIProvider, ProviderType } from '@/types/models'

/** 五类协议家族（与后端 protocols.py PROTOCOLS / PROTOCOL_FAMILIES 对齐，2026-12-07 核实）。
 *  普通用户不能读管理员 adapters 端点，用这份内置清单兜底。 */
export const FALLBACK_PROTOCOLS: { family: string; value: string; label: string; types: ProviderType[] }[] = [
  { family: 'OpenAI 兼容', value: 'openai_compat', label: 'openai_compat · OpenAI 兼容（Chat/Images/Audio/Videos）', types: ['LLM', 'IMAGE', 'TTS', 'VIDEO'] },
  { family: 'OpenAI Responses', value: 'openai_responses', label: 'openai_responses · OpenAI Responses', types: ['LLM'] },
  { family: 'Anthropic 兼容', value: 'anthropic_messages', label: 'anthropic_messages · Anthropic 兼容（Messages）', types: ['LLM'] },
  { family: 'Gemini 兼容', value: 'gemini_generate', label: 'gemini_generate · Gemini 兼容（generateContent）', types: ['LLM'] },
  { family: '自定义协议', value: 'comfyui_workflow', label: 'comfyui_workflow · ComfyUI Workflow', types: ['IMAGE'] },
  { family: '自定义协议', value: 'bfl_async', label: 'bfl_async · BFL Async', types: ['IMAGE'] },
  { family: '自定义协议', value: 'azure_speech', label: 'azure_speech · Azure Speech', types: ['TTS'] },
  { family: '自定义协议', value: 'cosyvoice_http', label: 'cosyvoice_http · CosyVoice HTTP', types: ['TTS'] },
  { family: '自定义协议', value: 'edge_speech', label: 'edge_speech · Edge Speech', types: ['TTS'] },
  { family: '自定义协议', value: 'minimax_t2a', label: 'minimax_t2a · MiniMax T2A', types: ['TTS'] },
  { family: '自定义协议', value: 'kling_async', label: 'kling_async · Kling Async', types: ['VIDEO'] },
  { family: '自定义协议', value: 'hailuo_async', label: 'hailuo_async · Hailuo Async', types: ['VIDEO'] },
]

/** 旧 adapter_type / 旧按能力拆分协议名 → 五类协议（后端 protocols.py PROTOCOL_ALIASES）：
 *  原 openai_chat/openai_images/custom_openai 等统一归一为 openai_compat。 */
export const PROTOCOL_ALIASES: Record<string, string> = {
  openai_chat: 'openai_compat', openai_completions: 'openai_compat', openai_images: 'openai_compat',
  openai_audio_speech: 'openai_compat', openai_videos: 'openai_compat', custom_openai: 'openai_compat',
  custom: 'openai_compat', openai: 'openai_compat', deepseek: 'openai_compat', qwen: 'openai_compat',
  sensenova: 'openai_compat', zhipu: 'openai_compat', kimi: 'openai_compat', moonshot: 'openai_compat',
  wenxin: 'openai_compat', doubao: 'openai_compat', hunyuan: 'openai_compat', minimax: 'openai_compat',
  gemini: 'openai_compat', ollama: 'openai_compat', siliconflow: 'openai_compat',
  openrouter: 'openai_compat', groq: 'openai_compat', dall_e: 'openai_compat', seedream: 'openai_compat',
  jimeng: 'openai_compat', custom_openai_image: 'openai_compat', openai_tts: 'openai_compat',
  volcengine_doubao: 'openai_compat', custom_openai_tts: 'openai_compat',
  claude: 'anthropic_messages',
  sd_comfyui: 'comfyui_workflow', comfyui: 'comfyui_workflow', flux: 'bfl_async',
  azure_tts: 'azure_speech', cosyvoice: 'cosyvoice_http', edge_tts: 'edge_speech', edge: 'edge_speech',
  minimax_tts: 'minimax_t2a', kling: 'kling_async', hailuo: 'hailuo_async',
}

const KNOWN_PROTOCOLS = new Set(FALLBACK_PROTOCOLS.map((p) => p.value))

/** 归一 adapter_type / 旧协议名到五类协议；已知协议原样，未知返回 undefined。
 *  不再把未知原值透传（避免把后端不认识的协议提交上去）。 */
export function normalizeProtocol(adapterType: string | null | undefined): string | undefined {
  if (!adapterType) return undefined
  const value = adapterType.trim().toLowerCase()
  if (KNOWN_PROTOCOLS.has(value)) return value
  return PROTOCOL_ALIASES[value]
}

/** 协议是否支持某模型能力。导入回退时用它校验 provider 默认协议，
 *  避免历史脏数据（如 LLM provider 存了仅 IMAGE 的 bfl_async）被原样提交。 */
function protocolSupportsType(protocol: string | undefined, type: ProviderType): boolean {
  if (!protocol) return false
  return FALLBACK_PROTOCOLS.some((p) => p.value === protocol && p.types.includes(type))
}

/** 特殊供应商的填写约定：键为归一后的协议值（legacy alias 经 normalizeProtocol 后再查）。 */
const ADAPTER_FIELD_EXTRA: Record<string, Partial<Record<'base_url' | 'api_key', string>>> = {
  kling_async: { api_key: '填 access_key:secret_key（冒号分隔），用于签 JWT' },
  hailuo_async: { base_url: '需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123' },
  minimax_t2a: { base_url: '需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123' },
  openai_compat: { base_url: '任意 OpenAI 兼容端点，填 base_url + api_key 即可' },
  gemini_generate: { base_url: '模型名会插入 URL 路径：model_name 仅限字母/数字/._-，长度 ≤128' },
}

/** 按当前协议（兼容 legacy adapter_type 展示值）返回某字段的填写提示；未命中特殊适配器时返回 undefined，走 Form.Item 默认 extra。 */
export function fieldExtra(adapterType: string | undefined, field: 'base_url' | 'api_key'): string | undefined {
  if (!adapterType) return undefined
  return ADAPTER_FIELD_EXTRA[normalizeProtocol(adapterType) ?? adapterType]?.[field]
}

/** 导入时必须显式带 api_protocol：后端用 explicit || provider 默认协议做能力族校验。
 *  五类协议模型（2026-12-07 后端）：openai_compat 覆盖 LLM/IMAGE/TTS/VIDEO，用户改类型后的通用兜底；
 *  其余协议按其 types 只服务单一能力。 */
export function importProtocolFor(provider: AIProvider, model: ProviderModelOption, type: ProviderType): string {
  if (model.suggested_model_type === type && model.suggested_protocol) return model.suggested_protocol
  const providerProtocol = normalizeProtocol(provider.api_protocol ?? provider.adapter_type)
  // 历史脏数据可能让 provider 默认协议不支持当前能力（如 LLM provider 存了 bfl_async），
  // 此时必须回退 openai_compat，否则逐行/全部添加会被后端判 protocol_capability_mismatch。
  if (provider.provider_type === type && providerProtocol && protocolSupportsType(providerProtocol, type)) return providerProtocol
  return 'openai_compat'
}
