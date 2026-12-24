// Mock 种子数据（结构与后端序列化器一致），仅在 VITE_USE_MOCK=true 时使用
import type {
  AgentConfig,
  AIModel,
  AIProvider,
  Asset,
  Character,
  DistributionChannel,
  Episode,
  EpisodeStatus,
  LibraryAsset,
  Play,
  PlayGenParams,
  PlayStatus,
  Scene,
  Shot,
  TaskRecord,
  VoiceProfile,
} from '@/types/models'
import { mockNow } from './deterministic'

const now = mockNow()
export const ago = (min: number) => new Date(now - min * 60_000).toISOString()

// ---- AI 供应商 / 模型 ----
function mkModel(id: number, provider: number, name: string, type: AIModel['model_type']): AIModel {
  return { id, provider, model_name: name.toLowerCase(), display_name: name, model_type: type, api_protocol: null, capabilities: {}, cost_config: {}, is_active: true, created_at: ago(9000) }
}
export const aiModels: AIModel[] = [
  { ...mkModel(1, 1, 'DeepSeek-V3', 'LLM'), capabilities: { supports_tools: true, context_window: 128000 } },
  { ...mkModel(2, 2, 'GPT-4o', 'LLM'), capabilities: { supports_tools: true, supports_vision: true, context_window: 128000 } },
  { ...mkModel(3, 3, 'Qwen-Max', 'LLM'), capabilities: { context_window: 32768 } },
  // 启用平台供应商上的无工具 LLM：多级助手模型 small 档（摘要/压缩）示例与校验用
  { ...mkModel(8, 2, 'GPT-4.1-mini', 'LLM'), capabilities: { context_window: 128000 } },
  // TTS 带 capabilities.parameters 契约：模型工作台的参数 chip 据此渲染（model_catalog.py 参数契约形状）
  {
    ...mkModel(4, 4, 'CosyVoice-2', 'TTS'),
    capabilities: {
      parameters: {
        schema_version: 1,
        source: 'static',
        strict: true,
        fields: {
          voice_id: { type: 'string' },
          speed: { type: 'number', min: 0.5, max: 2, default: 1 },
          response_format: { type: 'enum', values: ['mp3', 'wav'], default: 'mp3' },
        },
      },
    },
  },
  // IMAGE / VIDEO 模型带 capabilities.gen_params：前端创作首页据此渲染可选项（选项由模型决定）
  {
    ...mkModel(5, 5, 'SD-XL', 'IMAGE'),
    capabilities: {
      is_free: true,
      gen_params: {
        create_types: ['文生短剧', '图生短剧'],
        styles: ['写实', '3D'],
        aspects: ['16:9', '9:16', '1:1'],
        durations: ['1-2 分钟', '3-5 分钟', '5-10 分钟'],
        count: 4,
      },
    },
  },
  {
    ...mkModel(6, 6, 'Flux.1-dev', 'IMAGE'),
    cost_config: { cost_per_image: 0.03 },
    capabilities: {
      parameters: {
        schema_version: 1,
        source: 'static',
        strict: true,
        fields: {
          size: { type: 'enum', values: ['1024x1024', '1024x1792', '1792x1024'], default: '1024x1024' },
          steps: { type: 'integer', min: 1, max: 50, default: 20 },
        },
      },
      gen_params: {
        create_types: ['文生短剧', '图生短剧', '小说转短剧'],
        styles: ['电影感', '写实', '动漫', '国风'],
        aspects: ['16:9', '9:16', '1:1', '4:3'],
        durations: ['1-2 分钟', '3-5 分钟', '5-10 分钟'],
        count: 4,
        // 高级参数（schema 驱动）：Flux 特有 steps / seed / guidance
        advanced: [
          { key: 'steps', label: '采样步数', type: 'range', min: 10, max: 50, step: 5, default: 25 },
          { key: 'guidance', label: '提示词遵循度', type: 'range', min: 1, max: 10, step: 0.5, default: 3.5 },
          { key: 'seed', label: '随机种子', type: 'range', min: 0, max: 999999, step: 1, default: 0 },
        ],
      },
    },
  },
  {
    ...mkModel(7, 7, 'Kling-1.6', 'VIDEO'),
    cost_config: { cost_per_second: 0.1 },
    capabilities: {
      gen_params: {
        create_types: ['文生短剧', '图生短剧'],
        styles: ['电影感', '写实'],
        aspects: ['16:9', '9:16'],
        durations: ['1-2 分钟', '3-5 分钟'],
        count: 3,
        // Kling 特有：运镜 / CFG / 生成模式
        advanced: [
          { key: 'camera', label: '运镜', type: 'enum', options: ['无', '推进', '拉远', '摇镜', '环绕'], default: '无' },
          { key: 'cfg_scale', label: 'CFG Scale', type: 'range', min: 0, max: 1, step: 0.1, default: 0.5 },
          { key: 'mode', label: '生成模式', type: 'enum', options: ['标准', '高品质', '大师'], default: '标准' },
        ],
      },
    },
  },
]

function mkProvider(
  id: number,
  name: string,
  adapter: string,
  type: AIProvider['provider_type'],
  priority: number,
  active: boolean,
  visibility: 'platform' | 'custom' = 'platform',
  createdBy: number | null = null,
): AIProvider {
  return {
    id, name, provider_type: type, adapter_type: adapter,
    // 与 AIProviderSerializer 读侧字段一致：未配置归一协议时为 null，protocol_config 默认空对象
    api_protocol: null, protocol_config: {},
    base_url: `https://api.${adapter}.example.com/v1`,
    api_key_encrypted: '', has_key: visibility === 'platform', visibility, created_by: createdBy,
    is_active: active, priority,
    rate_limit: { max_rpm: 60, max_concurrent: 5 },
    timeout_seconds: 60, retry_count: 3,
    // 与后端 AIProviderSerializer 一致：平台行 null，custom 行收取固定服务费（分）
    service_fee_per_call: visibility === 'custom' ? 5 : null,
    models: aiModels.filter((m) => m.provider === id),
    created_at: ago(9000),
  }
}
export const aiProviders: AIProvider[] = [
  mkProvider(1, 'DeepSeek', 'deepseek', 'LLM', 1, true),
  mkProvider(2, 'OpenAI', 'openai', 'LLM', 2, true),
  // 用户自建（演示「我的渠道」计价标注）；admin 与普通访客各有一条，供凭证页选择
  mkProvider(3, 'Qwen', 'qwen', 'LLM', 3, false, 'custom', 1),
  mkProvider(4, 'CosyVoice', 'cosyvoice', 'TTS', 1, true),
  mkProvider(5, 'SD-XL', 'sd_comfyui', 'IMAGE', 1, true),
  mkProvider(6, 'Flux', 'flux', 'IMAGE', 2, true),
  mkProvider(7, 'Kling', 'kling', 'VIDEO', 1, true),
  mkProvider(8, '我的通义千问', 'qwen', 'LLM', 4, true, 'custom', 7),
  mkProvider(9, 'SiliconFlow', 'custom_openai', 'LLM', 5, true, 'custom', 1),
]

// openai_compat 行演示归一协议与 protocol_config 回显（仅 openai_compat 允许路径覆盖，serializers.py:256-277）
const siliconflow = aiProviders.find((p) => p.id === 9)!
siliconflow.api_protocol = 'openai_compat'
siliconflow.protocol_config = { chat_path: '/v1/chat/completions' }

// 协议分组由 mock 路由按后端 protocols.py 注册表提供（GET /ai-gateway/adapters/），种子不再保留适配器数组

const model = (id: number | null) => aiModels.find((m) => m.id === id) ?? null

export const agentConfigs: AgentConfig[] = [
  {
    id: 1, name: '霸总短剧生产配方 v1', description: '适用于霸总/甜宠题材，强冲突、快节奏。',
    llm_model: model(1), tts_model: model(4), image_model: model(5), video_model: null,
    llm_failover: [1, 2, 3], tts_failover: [4], image_failover: [5, 6], video_failover: [],
    retry_count: 3, retry_backoff: {}, fallback_on_limit: true,
    default_audit_mode: 'KEY_CHECKPOINTS', default_redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
    prompt_templates: {
      outline_system: '你是资深短剧编剧，为竖屏短剧输出分集大纲，每集需有一个强反转，格式为 JSON。',
      episode_script_system: '你是短剧编剧，单集时长 60-90 秒，台词口语化，输出 JSON {"scenes": [...]}。',
      storyboard_system: '你是分镜师，每个镜头给出景别、画面描述、对白与时长，输出 JSON {"shots": [...]}。',
      // 表单未注册的键（如助手 prompt）保存时必须原样保留
      assistant_system: '你是短剧创作助手。',
    },
    style_params: { aspect_ratio: '9:16', color_grade: 'cinematic', seed: 42 },
    assistant_models: {},
    is_template: true, created_by: 1, created_at: ago(9000),
  },
  {
    id: 2, name: '古装穿越配方', description: '古风场景与服化道一致性优先。',
    llm_model: model(2), tts_model: model(4), image_model: model(6), video_model: model(7),
    llm_failover: [2, 1], tts_failover: [4], image_failover: [6, 5], video_failover: [7],
    retry_count: 2, retry_backoff: {}, fallback_on_limit: true,
    default_audit_mode: 'EVERY_STEP', default_redo_granularity: 'SCENE', consistency_mode: 'LORA',
    prompt_templates: {}, style_params: { aspect_ratio: '9:16', era: 'tang' },
    // 三档示例：small 选用无工具 LLM（GPT-4.1-mini，后端允许摘要/压缩档无工具），medium/large 用工具模型
    assistant_models: { small: 8, medium: 2, large: 2 },
    is_template: false, created_by: 1, created_at: ago(1600),
  },
]

export const voiceProfiles: VoiceProfile[] = [
  { id: 1, name: '成熟男声-霸总', gender: 'MALE', provider: 4, voice_id: 'cv_male_ceo_01', parameters: {}, preview_url: '', created_at: ago(8000) },
  { id: 2, name: '清甜女声-女主', gender: 'FEMALE', provider: 4, voice_id: 'cv_female_sweet_02', parameters: {}, preview_url: '', created_at: ago(8000) },
  { id: 3, name: '沧桑老年男声', gender: 'MALE', provider: 4, voice_id: 'cv_male_old_03', parameters: {}, preview_url: '', created_at: ago(8000) },
  { id: 4, name: '御姐女声-反派', gender: 'FEMALE', provider: 4, voice_id: 'cv_female_queen_04', parameters: { speed: 0.95 }, preview_url: '', created_at: ago(6000) },
  { id: 5, name: '少年感男声', gender: 'MALE', provider: 4, voice_id: 'cv_male_young_05', parameters: { speed: 1.05 }, preview_url: '', created_at: ago(5000) },
  { id: 6, name: '温柔妈妈音', gender: 'FEMALE', provider: 4, voice_id: 'cv_female_mom_06', parameters: {}, preview_url: '', created_at: ago(3000) },
  { id: 7, name: '旁白-沉稳解说', gender: 'MALE', provider: 4, voice_id: 'cv_male_narrator_07', parameters: { pitch: -1 }, preview_url: '', created_at: ago(2000) },
  { id: 8, name: '元气少女音', gender: 'FEMALE', provider: 4, voice_id: 'cv_female_cute_08', parameters: {}, preview_url: '', created_at: ago(1000) },
]

const lib = (
  id: number, name: string, asset_type: LibraryAsset['asset_type'], duration?: number, tags: string[] = [],
  license = '', source = '', attribution = '',
): LibraryAsset => ({
  id, name, asset_type, file_url: '', thumbnail_url: '', metadata: { duration, tags },
  license, source, attribution, is_public: true, owner: 1, created_at: ago(3000 - id * 100),
})
// 公开 BGM 必须带三项授权（与后端公开 BGM 必填不变量一致；非 BGM 可为空串）
const MOCK_BGM_SOURCE = '内置素材库（Mock 示例）'
export const libraryAssets: LibraryAsset[] = [
  lib(1, '紧张悬疑 BGM', 'BGM', 92, ['悬疑', '紧张'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '紧张悬疑 BGM · 示例署名'),
  lib(2, '甜蜜心动 BGM', 'BGM', 75, ['甜宠'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '甜蜜心动 BGM · 示例署名'),
  lib(3, '闪白转场', 'TRANSITION', 1, ['通用']),
  lib(4, '品牌片头 5s', 'INTRO', 5),
  lib(5, '下集预告片尾', 'OUTRO', 4),
  lib(6, '都市夜景背景', 'BG_IMAGE', undefined, ['都市']),
  lib(7, '复仇逆袭燃曲', 'BGM', 128, ['逆袭', '燃'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '复仇逆袭燃曲 · 示例署名'),
  lib(8, '古风琵琶独奏', 'BGM', 104, ['古风', '抒情'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '古风琵琶独奏 · 示例署名'),
  lib(9, '雨夜钢琴', 'BGM', 86, ['虐恋', '抒情'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '雨夜钢琴 · 示例署名'),
  lib(10, '豪门宴会圆舞曲', 'BGM', 140, ['豪门', '轻快'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '豪门宴会圆舞曲 · 示例署名'),
  lib(11, '反转鼓点 Hit', 'BGM', 8, ['反转', '紧张'], 'CC-BY-4.0', MOCK_BGM_SOURCE, '反转鼓点 Hit · 示例署名'),
  lib(12, '黑场淡入', 'TRANSITION', 0.8, ['通用']),
  lib(13, '故障风闪切', 'TRANSITION', 0.6, ['悬疑', '反转']),
  lib(14, '水墨晕染', 'TRANSITION', 1.2, ['古风']),
  lib(15, '竖屏品牌片头 3s', 'INTRO', 3, ['品牌']),
  lib(16, '关注引导片尾', 'OUTRO', 3, ['引流']),
  lib(17, '豪门客厅', 'BG_IMAGE', undefined, ['豪门', '室内']),
  lib(18, '古镇长街', 'BG_IMAGE', undefined, ['古风', '外景']),
  lib(19, '写字楼天台', 'BG_IMAGE', undefined, ['都市', '外景']),
  lib(20, '医院走廊', 'BG_IMAGE', undefined, ['都市', '室内']),
]

export const channels: DistributionChannel[] = [
  { id: 1, name: '抖音官方号', platform: 'douyin', api_config: {}, format_requirements: {}, is_active: true, created_at: ago(100) },
  { id: 2, name: '快手剧场', platform: 'kuaishou', api_config: {}, format_requirements: {}, is_active: true, created_at: ago(100) },
]

// ---- 短剧 + 生产树 ----
let seq = 100
const nextId = () => ++seq
const SHOT_TYPES: Shot['shot_type'][] = ['WIDE', 'MEDIUM', 'CLOSE_UP', 'EXTREME_CLOSEUP']
const LINES = ['你以为你还能逃吗', '', '这份合同，你签还是不签？', '我凭什么相信你', '', '三年之约，今天到期了']

function epStatusOf(status: PlayStatus, ep: number, done: number): EpisodeStatus {
  if (status === 'COMPLETED' || status === 'PUBLISHED') return 'COMPLETED'
  if (['DRAFT', 'OUTLINING', 'PAUSED_AT_OUTLINE'].includes(status)) return 'PENDING'
  if (ep <= done) return 'COMPLETED'
  if (status === 'SCRIPTING' || status === 'PAUSED_AT_SCRIPT') return 'SCRIPTING'
  if (status === 'STORYBOARDING') return ep === done + 1 ? 'STORYBOARDING' : 'SCRIPTING'
  if (status === 'ASSET_GEN' || status === 'PAUSED_AT_ASSETS') return ep <= done + 2 ? 'ASSET_GEN' : 'STORYBOARDING'
  if (status === 'COMPOSING') return 'COMPOSING'
  return 'PENDING'
}

export function mkCharacters(playId: number): Character[] {
  const vp = (id: number) => voiceProfiles.find((v) => v.id === id) ?? null
  return [
    { id: nextId(), play: playId, name: '顾承泽', role: 'PROTAGONIST', description: '冷面总裁，外冷内热', appearance_prompt: '28岁男性，剑眉星目，黑色西装', reference_image: null, voice_profile: vp(1), lora_model_id: '', created_at: ago(5000), updated_at: ago(5000) },
    { id: nextId(), play: playId, name: '林晚', role: 'PROTAGONIST', description: '倔强独立的设计师', appearance_prompt: '25岁女性，长发，白色衬衫', reference_image: null, voice_profile: vp(2), lora_model_id: '', created_at: ago(5000), updated_at: ago(5000) },
    { id: nextId(), play: playId, name: '陈叔', role: 'SUPPORTING', description: '忠心老管家', appearance_prompt: '60岁男性，灰发，管家制服', reference_image: null, voice_profile: vp(3), lora_model_id: '', created_at: ago(5000), updated_at: ago(5000) },
  ]
}

export function mkEpisodes(playId: number, total: number, status: PlayStatus, done: number, chars: Character[]): Episode[] {
  return Array.from({ length: total }, (_, i) => {
    const epNo = i + 1
    const epStatus = epStatusOf(status, epNo, done)
    const epId = nextId()
    const hasScenes = !['PENDING', 'SCRIPTING'].includes(epStatus)
    const scenes: Scene[] = !hasScenes ? [] : Array.from({ length: 2 }, (_, s) => {
      const scId = nextId()
      const shots: Shot[] = Array.from({ length: 3 + ((i + s) % 2) }, (_, k) => {
        const line = LINES[(k + i) % LINES.length] ?? ''
        const speaker = chars[k % 2]
        return {
          id: nextId(), scene: scId, shot_number: k + 1, shot_type: SHOT_TYPES[(k + s) % SHOT_TYPES.length] ?? 'WIDE',
          visual_prompt: `竖屏 9:16，${s === 0 ? '总裁办公室，落地窗外城市夜景' : '雨夜街头，霓虹倒影'}，电影感光影`,
          dialogue: line, dialogue_character: line && speaker ? speaker.id : null,
          action_note: k === 0 ? '镜头缓慢推近' : '', emotion_tag: s === 0 ? '紧张' : '悲伤',
          duration_estimate: [2, 2, 3, 3][k % 4] ?? 2,
          status: epStatus === 'COMPLETED' || epStatus === 'COMPOSING' || (epStatus === 'ASSET_GEN' && k === 0) ? 'READY' : 'PENDING',
          current_image_asset: null, current_audio_asset: null, created_at: ago(3000), updated_at: ago(30),
        }
      })
      return {
        id: scId, episode: epId, scene_number: s + 1,
        location: s === 0 ? '顾氏集团·总裁办公室' : '城中村街头', time_of_day: s === 0 ? 'DAY' : 'NIGHT',
        description: s === 0 ? '女主前来解约，男主步步紧逼' : '女主雨中离开，男主驱车追赶',
        mood: s === 0 ? '紧张对峙' : '压抑悲伤', status: shots.every((x) => x.status === 'READY') ? 'DONE' : 'PENDING',
        shots, created_at: ago(3000), updated_at: ago(30),
      }
    })
    return {
      id: epId, play: playId, episode_number: epNo,
      title: `第${epNo}集 · ${['契约', '交锋', '心动', '误会', '真相', '反转'][i % 6] ?? ''}`,
      synopsis: '女主发现契约背后另有隐情，男主身份即将曝光。', status: epStatus,
      duration_seconds: epStatus === 'COMPLETED' ? 75 : 0, video_url: '', current_video_asset: null,
      scenes, subtitle_tracks: [], created_at: ago(5000), updated_at: ago(20),
    }
  })
}

function mkPlay(id: number, title: string, genre: string, total: number, done: number, status: PlayStatus, cfg = 1, genParams: PlayGenParams = {}): Play {
  const characters = status === 'DRAFT' ? [] : mkCharacters(id)
  const agentConfig = agentConfigs[cfg - 1]
  if (!agentConfig) throw new Error(`agentConfigs 缺少序号 ${cfg}`)
  return {
    id, title, genre, total_episodes: total, status,
    synopsis: `${title}——一部${genre}题材的竖屏短剧，节奏紧凑、反转密集，每集 60-90 秒。`,
    audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
    // 种子作品默认没有创作参数（后端缺省 {}），创作首页新建的才会带
    gen_params: genParams,
    agent_config: { id: cfg, name: agentConfig.name, description: agentConfig.description },
    created_by: 1,
    // 剧内 active 成员（后端 PlaySerializer.get_members）：owner 行是 created_by 的镜像
    members: [{ user: 1, username: 'admin', role: 'owner', accepted_at: ago(60 * 24 * (8 - id)) }],
    thumbnail_url: '',
    episodes: mkEpisodes(id, total, status, done, characters), characters,
    created_at: ago(60 * 24 * (8 - id)), updated_at: ago(id * 7),
  }
}

export const plays: Play[] = [
  mkPlay(1, '隐婚霸总：契约到期', '霸总', 10, 10, 'COMPLETED'),
  mkPlay(2, '穿越成王府弃妃', '穿越', 8, 2, 'ASSET_GEN', 2),
  // 模拟通过五步向导创建的草稿：auto_advance=false，流程 Tab 可逐步运行
  mkPlay(3, '重生之千金归来', '重生', 12, 0, 'DRAFT', 1, { auto_advance: false }),
  mkPlay(4, '战神赘婿', '逆袭', 10, 0, 'PAUSED_AT_OUTLINE'),
  mkPlay(5, '闪婚后被大佬宠上天', '甜宠', 6, 6, 'PUBLISHED'),
  mkPlay(6, '真假千金：豪门风云', '豪门', 6, 0, 'PAUSED_AT_SCRIPT'),
  mkPlay(7, '我在古代开超市', '穿越', 8, 1, 'STORYBOARDING', 2, { auto_advance: false }),
]

// ---- 资产与任务（按短剧生成） ----
const OUTLINE_TEXT = '【主线】落魄赘婿隐忍三年，真实身份是北境战神。\n【第1-3集】岳家羞辱，暗中布局。\n【第4-6集】身份半露，商战反击。\n【第7-10集】真相大白，众人跪服。'

function mkAsset(play: Play, asset_type: Asset['asset_type'], extra: Partial<Asset>): Asset {
  return {
    id: nextId(), play: play.id, episode: null, scene: null, shot: null, character: null,
    asset_type, version: 1, status: 'READY', artifact_url: '', thumbnail_url: '', metadata: {},
    ai_provider: null, ai_model: '', parameters: {}, prompt: '', cost: '0.050000', depends_on: [],
    created_at: ago(40), updated_at: ago(40), ...extra,
  }
}

const qualityNeedsRegen = {
  skipped: false,
  needs_regeneration: true,
  analysis: {
    scene: '总裁办公室',
    composition: '中景',
    mood: '紧张',
    text: '画面整体清晰，但人物关系与剧本冲突。',
    issues: ['人物站位偏离画面中心', '窗外夜景过曝'],
  },
  comparison: {
    consistency: 0.42,
    consistent: false,
    reason: '剧本要求顾承泽逼近林晚，画面中两人距离过远。',
    mismatches: ['两人距离过远', '解约书不在画面中'],
  },
  suggestions: {
    suggestions: ['让男主向女主方向前倾半步', '收低窗外高光，保留霓虹层次'],
    prompt_patch: '两人近距离对峙，男主前倾逼近，解约书置于桌面中央',
  },
}

const qualityPassed = {
  skipped: false,
  needs_regeneration: false,
  analysis: { text: '构图、人物与剧本要求一致。', issues: [] },
  comparison: { consistency: 0.91, consistent: true, reason: '主要元素均已出现。', matches: ['两人对峙', '办公室夜景'], mismatches: [] },
}

const qualitySkipped = { skipped: true, needs_regeneration: false, reason: '视觉分析预算为 0' }

const qualityBudgetStopped = {
  skipped: false,
  needs_regeneration: true,
  budget_stopped: true,
  analysis: { text: '画面偏暗。', issues: ['画面偏暗'] },
  comparison: { consistency: 0.38, consistent: false, reason: '一致性低于阈值。', mismatches: ['缺少雨夜氛围'] },
}

export function mkAssets(play: Play): Asset[] {
  if (play.status === 'DRAFT') return []
  const list: Asset[] = [mkAsset(play, 'OUTLINE', { metadata: { text: OUTLINE_TEXT } })]
  let imageIndex = 0
  for (const ep of play.episodes) {
    if (ep.status === 'PENDING') continue
    list.push(mkAsset(play, 'EPISODE_SCRIPT', { episode: ep.id, metadata: { text: `${ep.title}\n\n【场1】总裁办公室，日。\n林晚推门而入，将解约书拍在桌上。\n顾承泽：这份合同，你签还是不签？\n\n【场2】城中村街头，夜。\n大雨，林晚独自离开，身后车灯亮起。` } }))
    for (const sc of ep.scenes) {
      for (const sh of sc.shots) {
        if (sh.status !== 'READY') continue
        imageIndex += 1
        const quality =
          imageIndex === 1
            ? qualityNeedsRegen
            : imageIndex === 2
              ? qualityPassed
              : imageIndex === 3
                ? qualitySkipped
                : imageIndex === 4
                  ? qualityBudgetStopped
                  : undefined
        const base = { episode: ep.id, scene: sc.id, shot: sh.id, ai_provider: 6 }
        if (imageIndex === 1) {
          // 版本演示：同位置保留一条 SUPERSEDED 历史版本（compare 版本清单 + 字段 diff）
          list.push(mkAsset(play, 'IMAGE', {
            ...base, version: 1, status: 'SUPERSEDED',
            prompt: '旧版本：总裁办公室，远景构图',
            cost: '0.120000', created_at: ago(240), updated_at: ago(240),
          }))
          list.push(mkAsset(play, 'IMAGE', {
            ...base, version: 2,
            prompt: '当前版本：总裁办公室，中景对峙',
            cost: '0.180000', created_at: ago(30), updated_at: ago(30),
            metadata: quality ? { quality } : {},
          }))
        } else {
          list.push(mkAsset(play, 'IMAGE', { ...base, metadata: quality ? { quality } : {} }))
        }
        if (sh.dialogue) list.push(mkAsset(play, 'AUDIO', { episode: ep.id, scene: sc.id, shot: sh.id, ai_provider: 4, metadata: { duration_seconds: sh.duration_estimate } }))
      }
    }
    if (ep.status === 'COMPLETED') {
      list.push(mkAsset(play, 'PREVIEW', { episode: ep.id, ai_provider: 7, cost: '0.100000' }))
      if (play.id === 1 && ep.episode_number === 1) {
        // 历史成片版本：下载入口的版本下拉（?version=<n> 仅 VIDEO 支持）
        list.push(mkAsset(play, 'VIDEO', { episode: ep.id, version: 1, status: 'SUPERSEDED', ai_provider: 7, cost: '1.200000', created_at: ago(300), updated_at: ago(300) }))
        list.push(mkAsset(play, 'VIDEO', { episode: ep.id, version: 2, ai_provider: 7, cost: '1.500000', created_at: ago(40), updated_at: ago(40) }))
      } else {
        list.push(mkAsset(play, 'VIDEO', { episode: ep.id, ai_provider: 7 }))
      }
    }
  }
  return list
}

/** 按最终资产列表回填镜头当前资产指针（与后端 Asset.save 同步 current_* FK 同语义）。 */
export function linkCurrentShotAssets(play: Play, assets: Asset[]) {
  const latest = (shotId: number, type: Asset['asset_type']) =>
    assets
      .filter((a) => a.shot === shotId && a.asset_type === type && a.status === 'READY')
      .reduce<Asset | null>((best, a) => (!best || a.version > best.version ? a : best), null)
  for (const episode of play.episodes) {
    for (const scene of episode.scenes) {
      for (const shot of scene.shots) {
        shot.current_image_asset = latest(shot.id, 'IMAGE')?.id ?? null
        shot.current_audio_asset = latest(shot.id, 'AUDIO')?.id ?? null
      }
    }
  }
}

export function mkTasks(play: Play): TaskRecord[] {
  if (play.status === 'DRAFT') return []
  const t = (task_type: string, status: TaskRecord['status'], min: number, ai_provider: number | null, error = ''): TaskRecord => ({
    id: nextId(), play: play.id, episode: play.episodes[2]?.id ?? null, scene: null, shot: null, asset: null,
    task_type, status, ai_provider, ai_model: '', celery_task_id: '',
    input_summary: {}, output_summary: {},
    error_message: error, retry_count: status === 'RETRYING' ? 1 : 0,
    cost: '0.020000', started_at: ago(min), completed_at: status === 'SUCCESS' || status === 'FAILED' ? ago(min - 0.1) : null,
    created_at: ago(min), updated_at: ago(min),
  })
  return [
    t('IMAGE_GEN', 'RUNNING', 0.2, 6),
    t('TTS_GEN', 'SUCCESS', 0.3, 4),
    t('IMAGE_GEN', 'RETRYING', 0.8, 5, 'circuit breaker open, failover to Flux'),
    t('IMAGE_GEN', 'SUCCESS', 1, 6),
    t('VIDEO_COMPOSE', 'FAILED', 3, 7, 'ffmpeg exited with code 1'),
    t('VIDEO_COMPOSE', 'PENDING', 0.1, 7),
    t('IMAGE_GEN', 'RECOVERY_REQUIRED', 0.4, 6, '工作进程中断，任务停留在执行租约中'),
    t('EPISODE_SCRIPT', 'SUCCESS', 12, 1),
    t('OUTLINE', 'SUCCESS', 30, 1),
  ]
}
