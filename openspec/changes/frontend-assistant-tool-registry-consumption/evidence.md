# Gate 报告：frontend-assistant-tool-registry-consumption

**范围**：关闭任务 5.4 真实后端联调（`ENABLE_TOOL_REGISTRY=true`）——我的工具 REST（列表可见性/创建/五类静态检查/乐观锁/启停/试运行/权限矩阵）、审核流（送审→队列→verify/reject/revoke）、市场（分类/搜索/评分/文档/复制式安装）、对话内调用链路（注册表工具直接调用 + `chain_tools` 审批恢复）、三个页面消费真实数据。本 change 无产品代码改动：联调确认既有 `toolApi` / 页面与真实后端一致；新增隔离 seeder 与真实后端套件并登记 runner。3.3/4.2 的用户可见回显受后端契约缺口阻塞（见下），不随 5.4 关闭。
**验证状态**：真实后端通过（隔离 Django + 临时 sqlite + 临时 MEDIA_ROOT + stub Celery，90/90）；mock 通过（`tool_registry_smoke` 41/41）；静态门禁与 `gate:full` 通过；3.3/4.2 blocked。
**review**：第 1 轮 T-1..T-9、第 2 轮 R2-1/R2-2、第 3 轮文档一致性 findings 均已处理；第 3 轮复验通过，记录于 `test-results/review-frontend-assistant-tool-registry-consumption.md`。

**变更文件**：
- 测试：`tests/smoke_tools.py`（新建；owner/other/平台管理员、剧本与 AgentConfig、2 个 verified OFFICIAL 市场工具、other 私有工具、脚本化 `AIGateway.chat`（direct/chain 两种轮次）、助手轮次内联派发、`GET /__smoke__/db` 状态端点）、`tests/tool_registry_backend_smoke.mjs`（新建；90 项断言，含 3 个真实数据 UI 断言 + 1 个非管理员权限提示 + `no-page-errors`）
- 测试编排：`scripts/smoke_backend_runner.mjs`（SUITES 登记 `tool_registry_backend_smoke`，seeder `smoke_tools.py`，`needsFrontend: true`）
- 文档：`tasks.md`（5.4 勾选、证据行与真实后端确认）、本文件

**契约（真实后端观察，2026-12-17）**：
- 列表/创建/更新：开关开启时 `GET /api/assistant/tools/` 返回 `{tools, enabled:true}`；普通用户=本人条目 + verified OFFICIAL，管理员全量；`GET /{id}/` 无 retrieve 端点（405）。创建默认 `is_active=false`、`version=1`；静态检查 400 覆盖重名/非法名/非白名单 import/缺 run/required 未声明；非管理员建 OFFICIAL 403；PATCH 必须带 `expected_version`（缺失 400、过期 409），作者/管理员可改，他人 403。
- 序列化上下文缺口（真实后端确认）：list / marketplace / create 手工构造序列化器上下文不带 `request`，`mine` 恒 false、`my_rating` 恒 null；管理员列表的 `is_admin=False`，他人条目 `handler_code=null`（本人条目仍回源码）。前端以 `handler_code` 兜底判断作者；评分即时反馈取 rate 响应，刷新后「我的评分」Tag 不显示。
- 试运行：`POST /{id}/try_run/`（不是 proposal 的 `/try/`）；成功 `{ok:true,result}`；沙箱失败 HTTP 200 `{ok:false,error}`（确定性错误、不重试）；`args` 非对象 400；仅作者/管理员可试运行（他人 403）。
- 审核：送审 200 `{detail,target}`；管理员队列含 `submitted_at/submit_note`，非管理员 403；verify 200 → `is_verified=true` 且移出队列；reject 必须 note（缺失 400），成功后停用并在响应回显 `review_action=REJECT`/`review_note`，已验证条目驳回 400；revoke 必须 note，成功后清 verified + 停用且市场消失；作者经 list 读不到驳回原因（list 未传 `show_review_note`，已知契约缺口）。
- 市场/评分/文档/安装：`marketplace` 仅 verified OFFICIAL，`avg_rating` 为两位小数字符串或 null，`rating_count/install_count` 整数，`has_docs` 表示 `input_schema` 为非空对象（后端 `bool(input_schema)`，不要求有 properties）；分类/关键词过滤服务端生效。评分 1–5 upsert（自评 400、不可见 404、非法值/超长评论 400），重复评分覆盖且均分即时更新。docs 返回确定性 Markdown（参数表、示例、边界），不含 handler 源码；市场条目/作者/管理员可读，他人私有 404。安装为复制式：首次 201 `{installed:true}`，副本名 `source__u{user_id}`、`installed_from` 指向源、默认停用；重复安装 200 `{installed:false}` 幂等；副本名被占 409（提示改名）；非市场条目 409；不存在 404。
- 对话内调用：轮次工具面包含活跃注册表工具与 `chain_tools`，模型收到 `description` / `input_schema`（套件断言 spec 字段，不只名字）；单 Agent 路径经 `resilience.ToolExecutor` → `resilience._run_registry` → `registry.run_in_sandbox`（`tools.run_tool` 的注册表回退只用于 multi_agent/proposal_ops），结果以 `tool_result` 回填下一轮模型；`chain_tools` 触发 execution 审批（PENDING），`POST /api/assistant/approvals/{id}/approve/` 后恢复执行并回填 `{completed:[{n:1},{n:2}],steps:2}`。
- 测试夹具说明：seeder 将 `MESSAGE_RPM` 调高到 1000（默认 10/min 会误伤同一用户连续创建/试运行/评分），仅隔离测试进程内生效；模型调用由 seeder 脚本化，不触达真实 LLM、不产生费用；沙箱真实执行。

**测试**：
- 真实后端：`npm run smoke:backend -- --test tool_registry_backend_smoke` → **90/90 passed**（2026-12-17；日志 `test-results/smoke-tools-backend.log`）。分组：seed 1、列表/契约 5、创建与权限 16（含 known-gap list `mine` 哨兵，改用 owner 自建条目）、乐观锁 4、启停/试运行 5、审核 10、市场/评分/文档/安装 25（含 known-gap `my_rating`）、管理员官方生命周期 7（含未验证官方工具不进市场、known-gap marketplace `mine` 哨兵）、链式工具创建 2、对话调用 10（含工具 spec 字段与审批恢复）、UI 5（3 个真实数据 + 1 个非管理员权限提示 + `no-page-errors`）。
- mock：`node scripts/smoke_mock.mjs --test tool_registry_smoke.mjs --verbose` → **41/41 passed**（2026-12-17；日志 `test-results/smoke-tools-mock.log`）。含开关关闭空态（真实后端开关关闭路径由后端单测覆盖，未另起第二套隔离环境）。
- 契约静态对照：`npm run contract:check` → **PASS**（不覆盖 ToolRegistry 序列化器，真实后端套件为准）。
- 门禁：`npm run gate -- --change frontend-assistant-tool-registry-consumption --require-evidence` → **exit 0**；notes 显示任务 13/15（未完成 2，即 3.3/4.2 blocked），warnings 仅存量原始色值（日志 `test-results/gate-tools.log`）。
- `npm run gate:full` → **exit 0**（2026-12-17；tsc / lint / build / 代码索引回归 / `openspec validate --all` 全通过，日志 `test-results/gate-full-tools.log`）。

**同类扫描**：
- `MEDIA_ROOT` 隔离：新 seeder 同 assistant/harness/learning 使用临时 sqlite + locmem + 临时 MEDIA_ROOT；助手会话树 JSONL 不落后端仓库。
- 会话轮次直连：seeder 仅将 `pipeline_dispatcher.send_task` 内联到 `run_assistant_turn`，不改变生产代码；不派发媒体/付费任务。
- 工具名/路径一致性：前端 `toolApi` 全部路径与后端 router（`try_run`/`marketplace/install`/`rate`/`docs`/`reviews`/`submit`/`verify`/`reject`/`revoke`）逐一对照；`/try/` 旧文差异已在 tasks 5.4 记录。

**未完成 / 风险**：
- **3.3 blocked（后端契约缺口）**：`my_rating` 在 list/marketplace 恒 null（序列化上下文缺 `request`），市场「我的评分」Tag 刷新后不显示；评分操作本身有即时反馈。退出条件见 tasks 3.3。套件以 `known-gap-marketplace-my-rating-null` 显式标记，后端修复后应失败并同步更新时间/任务。
- **4.2 blocked（后端契约缺口）**：作者经 REST 读不到历史驳回原因（list 未传 `show_review_note`，且无 retrieve）；真实后端该信息目前只在 reject/revoke 响应中出现。退出条件见 tasks 4.2；套件以 `known-gap-reject-note-hidden-in-author-list` 显式标记。
- `mine` 在 list/create/marketplace 恒 false（序列化上下文缺 `request`）：前端已用 `handler_code` 兜底作者判断；套件以 `known-gap-*` 标记，且 list/marketplace 哨兵使用本人创建的条目（后端补 `request` 后 mine 翻 true，断言随即失败）。
- 真实后端开关关闭路径未重复起第二套隔离环境；由后端单测 + mock 空态覆盖。
- 测试夹具：seeder 将 `MESSAGE_RPM` 调高到 1000（默认 10/min 会误伤同一用户连续创建/试运行/评分），仅隔离进程内生效；真实限流行为不在 5.4 范围。
- 存量风险（pre-existing，非本 change 引入）：runner 用 `taskkill /F` 结束隔离 Django，seeder 的 `TemporaryDirectory` 清理不执行，临时目录会留在系统 temp（所有同类 seeder 共有）；后续可由 runner 统一分配可清理的 temp root。
- UI 断言含部分产品文案（标题/「2 人评分」等）：文案改动可能误报；核心断言仍绑定工具名、均分与安装数。
- 未验证：无（5.4 范围内）。

**下一步**：独立 review 通过后提交本 change（message 含 change 名）；change 保持 open（3.3/4.2 blocked，待后端序列化上下文/驳回原因送达），今日不归档（单日不批量归档）。
