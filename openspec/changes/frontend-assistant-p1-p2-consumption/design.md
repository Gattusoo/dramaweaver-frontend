# Design

## Context

见 proposal.md。三项能力都依赖后端尚未实现（且未细化接口）的 Phase 2/3 功能，前端现在只能落规划、不能落代码。

## Goals / Non-Goals

- **Goals**：把三项前端任务从后端 openspec 迁到前端根，保持可追踪、可验证的验收条件，明确后端依赖门控
- **Non-Goals**：不在本变更中实现 UI（后端未就绪）；不新增主 spec delta（后端接口契约未定，避免把猜测写成规范）；不与 `frontend-assistant-p0-consumption` 重叠

## Decisions

### D1: 门控策略——后端就绪前只保留任务，不实现

三条任务均标注「待后端 X 就绪后启用」。理由：后端 Phase 2/3 尚无实现与接口契约，提前写 UI 会基于猜测接口返工；后端落地后以实际契约为准补 tasks 细节。

### D2: 规格处理——skip_specs

后端 Phase 2/3 的能力 spec 尚未存在（属未实现能力），前端对应 UI 行为无法写出可验证的 delta。按既有惯例（后端主升级变更同样 skip_specs），本变更声明 `skip_specs: true`；待后端能力落地、接口确定后，在实现变更中补 ADDED Requirements。

### D3: 与 P0 变更的边界

`frontend-assistant-p0-consumption` 承接后端**已就绪**的提案预览端点与 plan/tot 事件消费；本变更只承接依赖**未来**后端能力的 UI。二者无重叠。
