# Design

## Context

见 proposal.md - Why。三处修复已在代码中落地（`openspec/PROGRESS.md` 第 2 节有逐条记录），本设计记录为什么选当前写法、放弃了哪些替代方案，便于后续回归时判断能否改动。

现状约束：

- 后端 dvadmin `CustomJSONRenderer` 同时存在「HTTP 状态码」与「业务码」两条通道；主流错误走非 2xx，但业务码在 2xx 下也出现过。
- axios 的响应拦截器按「同一拦截器 fulfilled → 同一拦截器 rejected → 下一个拦截器」顺序执行，fulfilled 里抛出的拒绝**不会**回到本拦截器的 rejected 分支。
- 控制台路由 `console/:playId` 只改参数时 React 不会重挂载组件。
- antd Modal 的 `footer` 传 `undefined` 会渲染默认「确定/取消」，传 `null` 才不渲染。

## Goals / Non-Goals

**Goals**

- 2xx 业务错误与 4xx/5xx 错误在调用方看来结构一致（`detail` + 展开字段）。
- 控制台视图状态以短剧为作用域，切换短剧即重建。
- 审核弹窗在无检查点时不可提交、无默认页脚。

**Non-Goals**

- 不改后端信封格式、不新增业务码。
- 不为「预览重试」「发布渠道删除」「供应商删除」补 spec（这些能力尚无主 spec，另行处理）。
- 不重构 `useRequest` / 路由结构。

## Decisions

### 1. 在 fulfilled 分支就地规整，而不是把拒绝重新派发到错误分支

**选择**：`envelopeFulfilled` 在 `code !== CODE_OK` 时调用 `normalizeEnvelopeError`，把结果写回 `response.data`，再用 `new AxiosError(msg, …, response)` reject。

**替代方案**：让 fulfilled 分支返回 `Promise.reject(err)` 并指望同一拦截器的 rejected 分支接手——不可行，axios 不会回调同一拦截器的 rejected；或者把规整逻辑抽到拦截器外面由每个调用方各调一次——会重复且容易漏。

**理由**：规整规则只有一份（`normalizeEnvelopeError`），两条分支都走它；错误对象携带 `response`，`getErrorMessage` 无需改动。

### 2. 用 `key={playId}` 重建控制台，而不是在 effect 里逐个重置状态

**选择**：`GenerationConsolePage` 只读 `:playId` 并渲染 `<GenerationConsoleWorkspace key={playId} playId={playId} />`。

**替代方案**：`useEffect` 监听 `playId` 变化，逐个 `setPromptedStatus(undefined)` / `setReviewOpen(false)` / `setRedoOpen(false)`。

**理由**：控制台的状态不止这三个（`updatedAt`、`busy`、`statusRef` 轮询游标、`useRequest` 内部数据），逐个重置容易漏；key 重建一次性覆盖全部，且与项目里 `ChannelPage` / `PublicationPage` / `SubtitlePage` 已有的「工作区按身份或 id 重建」写法一致。

**代价**：切换短剧时整棵子树重建，会重新拉一次数据——这本来就是期望行为（不同短剧的数据必须重拉）。

### 3. 审核弹窗无检查点时显式传 `null` 页脚

**选择**：`const footer = !reviewPoint ? null : (<Space>…)`。

**替代方案**：用 `footer={reviewPoint ? … : null}` 的三元表达式在 JSX 里内联——等价，但会与已有的 `footer` 变量重复求值，故统一在变量处表达。

**保留的守卫**：`submit` 开头仍有 `if (!reviewPoint) return`，即便将来页脚回归也不会误写。

## Risks / Trade-offs

- [2xx 业务错误分支在真实后端极少触发，缺少现成用例] → 规整函数与 4xx 分支共用，改动面收敛在一处；补测时可用 mock 路由直接返回 `{code: 4001, msg}` 验证。
- [`key={playId}` 重建会让进行中的审核草稿在切剧后丢失] → 草稿本就属于某一部短剧，跨剧保留反而会写错目标，属期望行为。
- [`footer=null` 后，若将来给审核弹窗加「查看历史」类按钮需另置位置] → 无检查点分支本就只应可关闭，按钮可放在 Alert 的 `action` 里。

## Migration Plan

纯前端行为修正，无数据迁移、无接口变更。回滚即还原上述三处文件改动。上线后需手测：提案预览失败重试、渠道删除、审核弹窗被外部推进、`/console/3 → /console/5` 切换。
