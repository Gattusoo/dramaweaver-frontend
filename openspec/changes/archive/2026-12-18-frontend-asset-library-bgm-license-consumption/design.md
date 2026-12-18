# Design — 素材库 BGM 授权字段前端消费（frontend-asset-library-bgm-license-consumption）

> 契约依据（2026-12-18 只读核对后端 `D:\pythonproject\ShortPlayGenerating`）：
> `apps/creation/models/asset.py:207-216`、`apps/creation/serializers/asset.py`（`AssetLibrarySerializer`）、
> `apps/creation/views/asset.py`（`AssetLibraryViewSet`）、`apps/creation/permissions.py`（`AssetLibraryPermission`）、
> `apps/creation/bgm.py`（`missing_license_fields` / `visible_library_queryset`）、
> `apps/creation/tests/test_bgm_library.py`、`docs/API.md`「素材库」章节。
> 后端变更 `2026-12-18-backend-bgm-library-authorization` 已于 2026-12-18 归档。

## 契约矩阵

| 项 | 内容 |
|---|---|
| 端点 | `GET/POST /api/asset-library/`；`GET/PUT/PATCH/DELETE /api/asset-library/{id}/`（DRF `ModelViewSet`） |
| 请求字段 | `name`（必填）、`asset_type`（必填，后端接受全部 `AssetType`）、`file_url`（必填）、`thumbnail_url`、`metadata`、`license`（≤100）、`source`（≤500）、`attribution`（文本）、`is_public`（默认 `true`） |
| 响应字段 | 单条：dvadmin 信封 `{code,msg,data:{id,name,asset_type,file_url,thumbnail_url,metadata,license,source,attribution,is_public,owner,created_at}}`；列表：`{code,msg,page,limit,total,data:[...]}`，由 `src/api/client.ts:unwrapSuccess` 重组为 DRF 形状 `{count,next,previous,results}` 供 `fetchAll` 全量拉取后客户端筛选 |
| 写入归一 | `license/source/attribution` 去首尾空白后保存（`validate_license/source/attribution`）；`owner` 由 `perform_create` 设为请求者 |
| 校验错误 | `asset_type=BGM` 且 `is_public=true`（POST 省略 `is_public` 按模型默认 `true` 判定）时三字段 trim 后均须非空，否则 `400`，`data.errors` 按缺失字段列出 `{"公开 BGM 素材必须填写授权信息。"}`，不落库；PATCH 清空字段或私有改公开缺字段同样 `400`。私有 BGM 与非 BGM 不要求。写入校验在对象权限之后（非 owner 写已授权公开条目返回 `403` 而非 `400`） |
| 权限/可见性 | 匿名 `401`；所有认证用户可读可创建（含 viewer/普通用户）；列表可见 = 公开非 BGM + 已授权公开 BGM + 自己的条目（含自己的私有与未授权公开 BGM）；私有他人与未授权公开 BGM 对非 owner 列表不含、详情/写 `404`；平台管理员无豁免；写/删仅 owner，非 owner 对可见公开条目 `PATCH/DELETE` → `403`「无权操作该素材库条目。」 |
| mock | `src/mock/assetLibrary.ts` 与上述字段/校验/权限/错误同构（`window.__spAssetLibraryMock` 供验收注入 ORM 绕过条目）；seed 中公开 BGM 均带三项授权（满足后端不变量），非 BGM 为空串 |
| 真实后端 smoke | `tests/smoke_bgm_library.py` + `tests/bgm_library_backend_smoke.mjs`（隔离 Django + 临时 sqlite + 真实 HTTP/序列化/权限 + 非 mock Vite） |
| mock smoke | `tests/asset_library_smoke.mjs` |

## 前端实现决策

- **类型/API**：`src/types/models.ts` `LibraryAsset` 补 `license/source/attribution: string`；`LibraryAssetPayload` 同步包含三字段（`src/api/resources.ts`）。
- **校验单一定义**：`src/utils/library.ts` 提供 `isPublicBgm` / `missingBgmLicenseFields`，页面表单校验与 mock 共用，避免两套规则漂移。
- **表单**：新增/编辑弹层增加授权协议、来源、署名文案输入；`asset_type=BGM` 且 `is_public !== false` 时三项 `trim` 后必填，错误定位到首个字段（`scrollToField` + `focus`）；切换类型或可见性通过 `Form.Item dependencies` 重校验；提交前 trim 三字段。
- **后端 400 展示**：`src/api/client.ts` 新增 `getFieldErrors(err)` 解析 `data.errors`（兼容 mock 裸 `errors`）并本地化文案；保存失败时映射到对应表单字段（保留用户输入、不清空），无法映射的字段错误在弹层顶部 `Alert` + toast 展示；不显示成功。
- **展示**：网格卡（BGM 显示授权协议或「缺授权」，长协议单行省略并 `title` 悬停全文）、列表视图新增「授权」列（BGM：已授权显示协议，公开 BGM 缺项显示「缺授权」，其余 BGM 空协议显示「未填写」；非 BGM 显示「—」）、详情抽屉展示三项字段（空值「未填写」）+ BGM 授权状态（已授权/缺授权/私有不要求）+ 公开 BGM 缺授权时 warning Alert；不伪造任何授权值。
- **只读**：非 owner 可见的公开条目 UI 只读（隐藏编辑/删除入口，网格卡与列表操作列显示「只读」提示，抽屉显示「只读（仅属主可编辑）」）；`owner === null` 同样只读；写失败仍走统一错误提示（403 全局 toast + 页面文案）。
- **不涉及**：不改后端；不改发布侧署名渲染 / BGM 匹配 / 合成逻辑；不新增路由。

## 测试计划

1. mock smoke：表单校验（缺字段/纯空白拦截、字段定位、输入保留）、补全保存、编辑回填、私有 BGM 无授权保存、非 BGM 公开无授权保存、私有补全后改公开、列表/抽屉展示与占位、非 owner 只读、未授权公开/他人私有可见性（含平台管理员无豁免）、mock API 400 字段错误形状。
2. 真实后端 smoke：UI 缺字段拦截 + 真实 400 `data.errors` 字段错误展示（路由改写请求触发真实 400，验证输入保留）+ 填全保存/编辑/回显；私有 BGM 无授权创建与仅 owner 可见；普通用户与平台管理员列表/详情/写权限矩阵；未授权公开 BGM 对非 owner 不可见、owner 可见并可改私有；非 owner 公开条目只读。
3. 视觉：`/asset-library` 桌面 + 移动截图（含列表视图、详情抽屉、新建表单弹层场景），跑 `npm run visual:diff` 核对差异后用 `-- --update` 接受基线（基线与截图存在 gitignore 的 `test-results/`，基线文件 `tests/visual-baseline.json` 入库）。
