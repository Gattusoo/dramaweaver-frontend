# 会话交接：frontend-provider-model-management

**日期**：2026-12-07
**Change**：`openspec/changes/frontend-provider-model-management/`
**目标**：把「获取模型 / 管理模型」两个弹窗重做为 Magpie 式统一模型工作台，并消费后端五类协议家族契约。

## 已完成

- 新增 `src/pages/console/ai-providers/ProviderModelDrawer.tsx`：统计卡（已启用/已停用/可添加/冲突）+ 搜索/类型筛选 + 状态分组 + 逐行「+ 添加」+ 分组「全部添加」+ 行内启停/删除 + 可见选中行的批量操作 + 冲突差异/删除旧模型 + 参数摘要 chip；删除 `ModelDiscoveryModal.tsx`，`ProviderCard` 合并为单一「模型管理」入口。
- 五类协议家族（`openai_compat` / `openai_responses` / `anthropic_messages` / `gemini_generate` / `custom`）前端消费：`AdaptersResult` 增加 `families[].protocols[].types`；`ProviderFormModal` 按 `families` 分组、alias 归一提示、按协议 `types` 预校验能力、`protocol_config` 仅 `openai_compat` 显示。
- mock 重写协议注册表与归一/校验；PATCH 不再注入旧 `adapter_type`；引用清单补 `assistant_models.*`；bulk 启停替换对象而非原地修改。
- mock 发现来源与后端 D-034 最终行为对齐（2026-12-08）：按协议家族判定 `source`——openai_compat（含未配置）全部能力 live；responses/anthropic/gemini 仅 LLM live；custom 家族 static。
- 测试迁移：`tests/provider_management_smoke.mjs`（61 检查）、`tests/provider_management_backend_smoke.mjs`（27 检查）、`tests/provider_management_ui_backend_smoke.mjs`（5 检查）、`tests/provider_discovery_smoke.mjs`（15 检查，已注册进 `smoke_backend_runner.mjs`）；badges/index 套件同步到抽屉入口。
- 文档：change 四件套与 badges change 文档移除旧弹窗/旧协议名；`docs/engineering/codebase-index.*` 重新生成。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| mock smoke | `npm run smoke:all` | 18/18 套件 PASS（529.6s） | 含 provider_management 61/61（2026-12-08 复跑） |
| 真实后端 | `npm run smoke:backend -- --test provider_management_backend_smoke.mjs --test provider_management_ui_backend_smoke.mjs --test provider_discovery_smoke` | 27/27 API + 5/5 浏览器 + 15/15 discovery PASS | 隔离 Django :8011、临时 sqlite、stub Celery、无付费生成 |
| 真实后端（D-034 最终） | `npm run smoke:backend -- --test provider_discovery_smoke --test provider_management_ui_backend_smoke` | 2/2 套件 PASS（5/5 + 15/15，1.0min） | 2026-12-08；后端实时拉取放开到 openai_compat 全能力后复验 |
| 视觉 | `npm run visual` + `npm run visual:diff` | 16/16 截图、diff 52/52 | 抽屉截图 `test-results/visual-provider-workbench/{desktop,mobile}__drawer.png` |
| 静态 | `npx tsc -b --force`、`npm run gate:full` | PASS | gate WARN 仅存量色值/归档项 |
| 契约 | `npm run contract:check` | PASS（AIProvider 19/19） | 不替代真实后端 |
| OpenSpec | `npx openspec validate frontend-provider-model-management --type change --strict` | PASS | 四件套齐全 |
| 归档门禁 | `gate --require-complete --require-evidence` + `gate_check.sh` | PASS（45/45；smoke 8/8） | 2026-12-07 |

## 关键决策

- 统一抽屉（用户选定方案 A）：状态分组列表 + 逐行添加/全部添加 + 单一「模型管理」入口；不重做供应商预设卡与 ProviderCard 信息层级（范围外）。
- 导入每行显式提交 `api_protocol`；跨能力导入回退 `openai_compat`，不依赖 provider 默认单能力协议。
- 变更串行化（import/add-all/toggle/bulk 互斥）；批量操作只作用于当前筛选可见的选中行，隐藏选中项在 footer 明示不参与。
- 刷新 = 同时重新拉取父级 provider 与 discovery，任一失败不提示成功。
- 无用户明确批准前不 commit、不归档。

## 下一步

- 已完成：用户批准后提交 `b8c274a`（`feat(provider-model-management)`），归档 `5cff0e1`（`openspec/changes/archive/2026-12-08-frontend-provider-model-management`），tag `frontend-provider-model-management-archived`；未 push（用户未要求）。
- 会话结束状态：工作区 clean；无遗留。

## 阻塞

- custom 属主自助发现/导入/测试：依赖后端 tasks 5.6 另立 change 解除 `IsAdminOnly`，本期按钮置灰（非阻塞）。
- probe 检测入口：第二期 `frontend-provider-probe-consumption`。

## 不要做

- 不要重新引入 `ModelDiscoveryModal` / `ModelManagementModal`，不要恢复旧协议名（`openai_chat` / `openai_images` / `custom_openai`）为一等契约。
- 不要在没有用户批准时 commit / archive；不要触碰常驻 8000/5199 端口。
