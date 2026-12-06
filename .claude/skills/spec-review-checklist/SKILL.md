---
name: spec-review-checklist
description: Use when reviewing an OpenSpec change before implementation. Checks grounding evidence, cross-file consistency, permission alignment, route parameter safety, test migration, and phase ordering.
---

# Spec Review Checklist

审查 OpenSpec change 时逐项检查，发现问题直接修改 proposal/design/spec/tasks 后再报告。

## 1. Grounding

- [ ] 每个 task 是否引用了真实文件路径和代码片段作为证据？
- [ ] 是否有“看起来应该有”的字段、页面或 API 参数？
- [ ] 是否声称看过某个平台/文档但无法提供 URL 或截图？
- [ ] 需求是否澄清后写进 change（对象 / 范围 / 结果形态 / 约束 / 边界 / 完成判据）？还是把模糊需求直接翻译成了 spec（「加个搜索」式的猜测实现）？

## 2. 一致性

- [ ] 新路由参数名与现有页面 `useParams` / `useSearchParams` 是否匹配？
- [ ] query 参数消费时是否误删其他参数（如 `stage`、`session`、`episode`）？
- [ ] 阶段/页面切换是否静默丢失未保存草稿或表单状态？
- [ ] 新组件是否会重复渲染现有页头/页签（双层 chrome）？

## 3. 权限

- [ ] 后端权限（`IsAuthenticated` / `IsAdminOnly` / 自定义 permission）是否与前端可见性一致？
- [ ] 普通用户是否会看到必然 403 的按钮或入口？
- [ ] 平台管理员是否被误认为自动获得剧内写权限？
- [ ] 访客/未登录用户是否会被要求发 token 请求？

## 4. 测试与迁移

- [ ] 现有 `tests/*smoke.mjs` 和 `tests/visual_audit.mjs` 中的旧路由是否已随 phase 迁移？
- [ ] 是否只新增测试而让旧套件失效？
- [ ] 重定向是否会导致旧书签 404 或双重跳转？

## 5. 阶段与回滚

- [ ] 每个 phase 是否可独立发布和回滚？
- [ ] 是否存在功能空窗期（例如 `/studio` 在右侧 Agent 可用前就被重定向）？
- [ ] 依赖 change 的槽位是否预留，且未伪造未实现能力？

## 输出格式

按 P0 / P1 / P2 分级列出问题，每类包含：问题、证据（文件/代码/后端事实）、修正动作、影响范围。修复后运行 `openspec validate --all` 并报告结果。
