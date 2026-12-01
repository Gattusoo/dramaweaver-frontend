# frontend/creation-params Specification

## Purpose
定义创作首页的前端行为：创作参数可选项由选中模型的 `capabilities.gen_params` 决定，端点不可用时优雅降级，创作参数可透传至完整表单并在后端就绪后随创建 payload 落库。

## Requirements

### Requirement: 模型驱动的创作参数选择

创作首页 SHALL 从 `GET /api/ai-models/creation/` 获取可创作模型列表，并只将 `is_active` 且 `capabilities.gen_params` 非空的生成类模型作为模型选项（label 使用 `display_name`）。选中模型后，创作类型 / 画面风格 / 画面比例 / 时长 / 数量的可选项 SHALL 由该模型的 `capabilities.gen_params`（`create_types` / `styles` / `aspects` / `durations` / `count`）决定；键缺省时 SHALL 回退到前端默认集合，`count` SHALL 收敛到模型声明的上限。

#### Scenario: 按模型渲染选项

- **WHEN** 用户选择模型 A，其 `gen_params = {create_types:["文生短剧","图生短剧"], styles:["电影感","写实"], aspects:["16:9","9:16"], durations:["1-2 分钟"], count:4}`
- **THEN** 参数行展示上述选项，数量可选 1–4

#### Scenario: 切换模型收敛当前值

- **WHEN** 用户从模型 A 切到模型 B，且当前已选风格不在 B 的 `styles` 中
- **THEN** 风格回落为 B 的首个可用风格，其它参数同理收敛，不报错

#### Scenario: 模型未声明 gen_params

- **WHEN** 选中模型缺少 `capabilities.gen_params` 或某键缺省
- **THEN** 该模型不出现在模型选项列表（完全无 gen_params 时）；缺省键回退默认选项集合，创作流程不受阻

### Requirement: 端点不可用时降级

当 `GET /api/ai-models/creation/` 未实现（404）、用户未认证或返回空列表时，创作首页 SHALL NOT 报错、SHALL NOT 渲染空参数胶囊，模型选择区域 SHALL 显示占位提示（如「登录后可选」）。创作主流程（输入梗概 → 创建短剧 → 启动流水线）SHALL 不依赖模型列表。

#### Scenario: 访客打开创作首页

- **WHEN** 未登录访客打开 `/create`，模型端点返回 401/404 或空数据
- **THEN** 页面正常渲染，模型选择显示占位，无错误提示与空胶囊

#### Scenario: 登录后端点就绪

- **WHEN** 已登录用户打开 `/create`，端点返回带 `gen_params` 的模型
- **THEN** 模型选择默认选中首个模型，参数行按该模型选项渲染

### Requirement: 创作参数透传与创建 payload

「更多设置」SHALL 将当前创作参数（`model` / `createType` / `style` / `aspect` / `duration` / `count`）以 query 透传到 `/plays/new` 供完整表单预填。后端 `Play.gen_params` 字段就绪后，从创作首页创建短剧的 payload SHALL 携带 `gen_params`（`create_type` / `style` / `aspect_ratio` / `duration` / `count`），创建后 SHALL 可读回；未携带时后端缺省 `{}`，既有流程行为不变。

#### Scenario: 透传到完整表单

- **WHEN** 用户在创作首页选择参数后点击「更多设置」
- **THEN** `/plays/new` 按 query 预填模型与各项创作参数

#### Scenario: 创建 payload 携带 gen_params（后端就绪后）

- **WHEN** 后端已支持 `Play.gen_params`，用户点击「开始生成」
- **THEN** 创建请求 payload 含 `gen_params`，详情页可读回一致值
