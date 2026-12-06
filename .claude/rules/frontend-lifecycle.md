---
paths:
  - "src/hooks/**/*.ts"
  - "src/pages/**/*.tsx"
  - "src/components/**/*.tsx"
  - "src/router/**/*.tsx"
---

# 前端生命周期与同类扫描（触达 hooks / 页面 / 组件 / 路由时加载）

- 路由参数变化：用 `key` 重挂载，或确保 effect 依赖包含 id；禁止状态跨剧/跨会话泄漏（典型：`GenerationConsolePage` 的 `:playId`）。
- `useRequest(..., { manual: true })`：id/prop 变化时必须清数据并重发；重复提交要显式 `refresh()`。
- 空状态：`reviewPoint` 等为空时 footer 必须 `null`，不能落 antd 默认按钮；空态布局不能退化成默认样式。
- 权限 UI：owner / editor / viewer / 非成员 / 平台管理员分别检查；可选端点 403 静默降级，不被全局拦截器放大成 toast。
- 信封与错误码：2xx 业务错误、内层 `{data:[]}`、mock 裸 `{detail}`、4001/4029/4003 都按真实后端处理。
- 表单 payload：antd `onFinish` 只返回已注册字段；额外字段用独立 state 并入。
- 修完一个缺陷必须扫同类，并至少补一条类级回归测试；偶发失败按缺陷处理，禁止“重跑就过”或 skip。
- **react-router v7 `setSearchParams` 函数式更新是闭包陈旧**：`useSearchParams` 的 setter 是 `useCallback(..., [navigate, searchParams])`，函数式 `setParams(prev => ...)` 在延迟回调（防抖定时器）里拿到的是闭包捕获的旧 `searchParams`，会覆盖期间其他改动。在「延迟回调里读 URL 参数」的场景（如 ExplorePage 搜索防抖），保持 `paramsRef.current = params` 的 ref 模式，不要「简化」成函数式 setParams。只有回调同步执行、无陈旧闭包风险时才用函数式更新。
