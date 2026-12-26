# Design: 灵感库前端消费

## 1. 目标与范围

目标：消费后端已归档的灵感库 REST（`/api/inspirations/`），提供 `/inspirations` 管理页（列表/筛选/新建/编辑/删除），权限与后端一致，并以 mock 冒烟 + 隔离真实后端 smoke + 视觉审计验收。

范围外：协作轮反馈、审查反馈与趋势（留在原 change，blocked 于 D-037）；三个 agent 工具（`ENABLE_INSPIRATION_LIBRARY` 默认 false）；后端代码/配置。

## 2. 后端契约核实（2026-12-25，只读）

### 2.1 端点与模型

| 项 | 事实 | 依据 |
|---|---|---|
| 端点 | `GET/POST /api/inspirations/`、`GET/PUT/PATCH/DELETE /api/inspirations/{id}/` | `application/urls.py:185`（`router.register(r"inspirations", assistant_views.InspirationViewSet, basename="inspiration")`） |
| 认证 | `permission_classes=[IsAuthenticated]`；`http_method_names` 含 get/post/put/patch/delete/head/options | `views.py:2533-2603` |
| 字段 | `id/play/user/category/content/source/rating/used_count/created_at/updated_at`；只读 `user/source/used_count/created_at/updated_at` | `serializers.py:458-490` |
| 枚举 | `category`: `plot_twist|dialogue|scene|character|other`（默认 other）；`source`: `manual|agent`（默认 manual） | `models.py:1053-1065` |
| 校验 | `content` strip 后非空、≤2000；`rating` None→3，非 int/bool 或不在 1-5 → `评分须为 1-5 的整数` | `serializers.py:458-490` |
| 排序 | `-rating,-created_at`；索引 `(play, category)` | `models.py:1068-1109` |
| 过滤 | `play`（仅 `str(play).isdigit()` 时 `filter(play_id=play)`，否则空集）；`category` 精确；`q` strip 后匹配 `content__icontains` 或 `category__icontains`（匹配枚举原始值）；**无 `play=null` 过滤器** | `views.py:2533-2603` |
| 分页 | dvadmin 分页信封 `{code,msg,page,limit,total,data:[...]}`；前端 `fetchAll` 翻页 | `src/api/client.ts`、`src/api/list.ts` |

### 2.2 权限矩阵（后端实现为准）

| 操作 | 非成员 | viewer | editor/owner | 平台管理员 | 依据 |
|---|---|---|---|---|---|
| 读 GLOBAL（`play=null`） | 允许 | 允许 | 允许 | 允许 | queryset `Q(play__isnull=True)` 全员 |
| 读 PLAY 级 | `?play=` 返回空数组（非 404） | 允许 | 允许 | 允许 | queryset `Q(play_id__in=get_accessible_play_ids(user))`；管理员全量 |
| 新建 GLOBAL | 403 `仅平台管理员可创建全局灵感` | 403 | 403 | 201 | `perform_create` |
| 新建 PLAY 级 | 403 `对该短剧只有只读权限，不能创建灵感` | 403 | 201（`source=manual`） | 201 | `perform_create`：`can_write_play` 或管理员 |
| 维护（PATCH/DELETE） | 404（queryset 不可见） | 他人条目 403 `对该短剧只有只读权限，不能维护灵感`；本人条目允许 | `can_write_play` 允许；本人记录允许 | GLOBAL 允许；PLAY 级仅本人记录（`_check_write` 对已有 PLAY 级无管理员绕过） | `_check_write` |

要点：
- 管理员在 `perform_create` 可给任意 play 创建，但 `_check_write` 对已有 PLAY 级记录没有管理员绕过（除非是记录创建者）——UI 必须与后端一致，不能“管理员可编辑一切”。
- 写失败文案与后端同源：`仅平台管理员可创建全局灵感`、`仅平台管理员可维护全局灵感`、`对该短剧只有只读权限，不能创建灵感`、`对该短剧只有只读权限，不能维护灵感`。
- 现有后端测试 `test_agent_feedback_inspiration.py:341-425`（`InspirationAPITests`）覆盖上述矩阵：create_play_scoped 201 且 source=manual、viewer create 403、global requires admin（alice 403 / admin 201）、member reads play-scoped、non-member read empty、global readable by all、owner delete own 204、viewer delete others 403。

## 3. 决策

### D1 路由：独立 `/inspirations`（方案 A）

- 采用 `/inspirations?play=<id>&scope=all|play|global`。
- 理由：① ADDED-only，不改 `openspec/specs/frontend/project-shell/spec.md`（该主 spec 枚举了设置 hub 的 assistant tab 与素材 hub 的 tab，挂 hub 需 MODIFIED 并完整复制改写 Requirement）；② 灵感库跨“全局/本剧”，既非设置也非素材，独立路由可深链、可从创作页与项目工作区多处进入；③ 与 Phase 1 的 RAIL 一级导航（创作/作品/素材）不冲突。
- 否决：`/settings?tab=assistant&sub=inspirations` 或 `/assets?tab=inspirations`（需改主 spec，且语义不符）。

### D2 数据获取：`fetchAll` + 客户端组合

- 后端无 `play=null` 过滤且 `q` 只匹配枚举原始值；列表用 `fetchAll` 拉全量后在客户端按 scope/play/category/q 组合过滤并按 `-rating,-created_at` 排序。
- 全局视图（`scope=global`）：拉取无 `play` 参数结果后过滤 `play === null`，不发送后端不存在的 `play=null`。
- 非成员 `?play=` 返回空数组：页面显示空态，不弹错误。

### D3 权限 UI

- 新建入口：普通用户只显示可写 play（owner/editor 或管理员）作为 `play` 选项；「全局灵感」（play 留空）仅 `is_platform_admin` 可见。
- 条目操作：`canMaintain(insp)` = `insp.user === currentUser.id` 或（`insp.play === null` 且 `isAdmin`）或（`insp.play !== null` 且 `canWritePlay(play)`）；管理员对他人 PLAY 级条目无绕过（与 `_check_write` 一致）。
- 禁用/隐藏操作需给出说明（如「只读成员不能维护灵感」），但不替代后端 403。

### D4 Mock 设计

- 新建 `src/mock/inspiration.ts` 导出 `inspirationRoutes`，在 `src/mock/routes.ts` 末尾展开（与 `learningRoutes` 等同构）。
- 复用 `sessionUser()`、`isRecord`、`S.paginate`、`S.nextId`、`S.httpError`；`isAdmin = Boolean(currentUser().is_platform_admin)`；`canView`/`canWrite` 同 `src/mock/learning.ts`。
- 排序 `-rating,-created_at`；`q` 同后端口径；`play` 非数字返回空数组；`play=null` 不实现（与后端一致）。
- 校验与错误文案同后端；只返回 serializer 字段。

### D5 验证设计

- mock 冒烟：`tests/inspiration_smoke.mjs` 登记 `scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS`。
- 隔离真实后端：新增 `tests/smoke_inspiration.py`（参考 `tests/smoke_ia_shell.py`：临时 sqlite、stub Celery、种子输出）与 `tests/inspiration_backend_smoke.mjs`（参考 `tests/ia_shell_backend_smoke.mjs` / `learning_backend_smoke.mjs`），在 `scripts/smoke_backend_runner.mjs` 的 `SUITES` 注册 `{ name: 'inspiration_backend_smoke', seeder: 'smoke_inspiration.py', needsFrontend: true, args: (be, fe) => [be, fe] }`。
- 权限矩阵覆盖：admin / owner / editor / viewer / 非成员；GLOBAL 读/写；PLAY 级读/写；非成员 `?play=` 空数组；信封与分页；校验 400；删除 204。
- 视觉：`tests/visual_audit.mjs` 的 `DEFAULT_ROUTES` 注册 `/inspirations`（含本剧与全局视图），更新 `tests/visual-baseline.json`。

## 4. 风险与边界

- 管理员对他人 PLAY 级条目无编辑权（后端 `_check_write` 现状）：UI 按后端展示，不自行放宽；如需管理员代管，另立后端 change。
- 全局视图需拉全量后过滤，数据量大时性能风险；当前数据规模可接受，后续如需服务端过滤另立后端 change。
- 灵感库 REST 不受 `ENABLE_INSPIRATION_LIBRARY` 影响，但 agent 工具默认关闭——页面不展示“由助手自动沉淀”的实时来源说明之外的推断。
