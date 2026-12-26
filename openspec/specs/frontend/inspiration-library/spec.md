# frontend/inspiration-library Specification

## Purpose
TBD - created by archiving change frontend-inspiration-library-consumption. Update Purpose after archive.

## Requirements

### Requirement: 灵感库页面与筛选

系统 SHALL 提供 `/inspirations` 独立路由，支持 `/inspirations?play=<id>&scope=all|play|global` 深链；页面 SHALL 按 scope（全部 / 本剧 / 全局）、play 选择、category（`plot_twist|dialogue|scene|character|other`）与关键词 `q` 筛选灵感条目。系统 SHALL 通过 `GET /api/inspirations/`、`POST /api/inspirations/`、`GET|PATCH|DELETE /api/inspirations/{id}/` 完成列表与增删改；列表 SHALL 使用 `fetchAll` 拉取全量分页后在客户端组合过滤与按 `-rating,-created_at` 排序。每条 SHALL 展示 `content`、`category` 中文标签、`source`（manual=手动 / agent=助手沉淀）、`rating`、`used_count` 只读、`created_at` 与 `updated_at`；`source`、`used_count`、`created_at`、`updated_at` SHALL NOT 作为可编辑字段提交。`content` SHALL 在 strip 后非空且不超过 2000 字符，`rating` SHALL 为 1-5 的整数。删除 SHALL 经 `@/components/ui/AsyncPopconfirm` 确认，禁止直接使用 antd `Popconfirm`。

#### Scenario: 深链与筛选

- **WHEN** 用户打开 `/inspirations?play=12&scope=play` 并选择 category 或输入关键词
- **THEN** 页面展示第 12 部剧的灵感条目并应用筛选
- **AND** 关键词与后端同口径（匹配 `content` 或 `category` 原始值），无结果时显示筛选空态

#### Scenario: 新建与编辑

- **WHEN** 用户为可写短剧新建灵感（content 非空 ≤2000、rating 1-5、category 五类之一）或编辑既有条目
- **THEN** 调用 `POST /api/inspirations/` 或 `PATCH /api/inspirations/{id}/` 成功并刷新列表
- **AND** 校验失败时展示服务端 `detail` / `errors`，不伪造成功态

#### Scenario: 删除确认

- **WHEN** 用户对可维护条目点击删除并确认
- **THEN** 调用 `DELETE /api/inspirations/{id}/`，成功后条目从列表移除
- **AND** 403/404 显示错误提示且不移除条目

### Requirement: 灵感库权限与全局视图

系统 SHALL 按后端权限语义控制写操作：GLOBAL 条目（`play === null`）新建 SHALL 仅平台管理员可执行；PLAY 级新建 SHALL 仅 `canWritePlay`（owner/editor）或管理员可执行；条目维护 SHALL 按创建者本人直接允许、GLOBAL 仅管理员、PLAY 级按 `canWritePlay`（管理员对他人 PLAY 级记录无绕过）。后端无 `play=null` 过滤，全局视图 SHALL 拉取无 `play` 参数结果后客户端过滤 `play === null`；非成员携带 `?play=<id>` 时后端返回空数组，页面 SHALL 显示空态而非报错。UI SHALL 与后端一致地隐藏或禁用无权操作，不依赖前端拦截替代后端 403。

#### Scenario: 全局灵感仅管理员可建

- **WHEN** 普通用户（`is_platform_admin=false`）打开新建入口
- **THEN** 不显示「全局灵感」选项，仅可选择自己可写的短剧
- **AND** 管理员可选择全局（play 留空）并创建成功

#### Scenario: 全局视图下的新建入口

- **WHEN** 用户处于全局视图（`scope=global`，即使 URL 仍带 `play=<id>`）点击新建
- **THEN** 平台管理员的新建表单默认所属为「全局灵感（全员可读）」，直接保存提交的 `play` 为 `null`
- **AND** 非平台管理员在全局视图的新建入口被禁用并说明仅平台管理员可创建全局灵感（可切换到全部或本剧视图新建短剧灵感）
- **AND** 在指定短剧视图（`scope=play` 或带 `play` 的 `scope=all`）对不可写短剧、或 `scope=play` 未选短剧时，新建入口同样禁用并说明原因，不把新条目建到当前视图看不到的短剧

#### Scenario: 全局视图客户端过滤

- **WHEN** 用户切换到全局视图（`scope=global`）
- **THEN** 页面仅展示 `play === null` 的条目
- **AND** 不向 `GET /api/inspirations/` 发送后端不支持的 `play=null` 参数

#### Scenario: 全部视图合并

- **WHEN** 用户选择 `scope=all`
- **THEN** 页面合并本剧条目与全局条目并按 `-rating,-created_at` 排序

#### Scenario: 非成员空结果

- **WHEN** 非成员访问 `/inspirations?play=<不可见剧 id>&scope=play`
- **THEN** 页面展示空态并说明无可访问条目，不出现错误弹窗或白屏
