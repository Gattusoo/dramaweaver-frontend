# Design

## Context

见 proposal.md。三项能力迁入时后端尚未实现；2026-11/12 后端前置均已交付（`2026-11-14-backend-multi-agent`、`2026-11-14-backend-proposal-tree-versions`、`2026-11-20-backend-realtime-events` 已归档）。2026-12-16 后端 D-036 将多 Agent 后置为待证/包袱项，多方案对比待产品裁决；实时协作 UI 的消费细化由 `frontend-assistant-realtime-trust-consumption` 承接，其 3.4 已于 2026-12-18 随后端路径 A 修复闭环（真实后端 49/49），任务 3.1 已勾选；仅 1.1/2.1 待产品裁决。本变更（p1-p2）当前保持规划态，重新裁决前不开工。

## Goals / Non-Goals

- **Goals**：把三项前端任务从后端 openspec 迁到前端根，保持可追踪、可验证的验收条件，明确产品裁决门控
- **Non-Goals**：不在本变更中实现 UI（多 Agent D-036 后置、多方案待产品裁决；实时协作细化归 realtime-trust）；不新增主 spec delta（能力主 spec 尚未建立，保持 `skip_specs`，避免把未裁决 UI 写成规范）；不与 `frontend-assistant-p0-consumption` 重叠

## Decisions

### D1: 门控策略——产品裁决前只保留任务，不实现

三条任务原标注「待后端 X 就绪后启用」，后端前置现已满足；当前门控改为产品裁决：多 Agent（任务 1.1）D-036 后置，多方案对比（任务 2.1）待产品裁决，重新裁决前不开工；实时协作（任务 3.1）以 `frontend-assistant-realtime-trust-consumption` 为实现载体，已于 2026-12-18 随其 3.4 收口并勾选（见 `docs/engineering/reference/backend-frontend-alignment.md`）。

### D2: 规格处理——skip_specs

本变更仍未落代码、能力主 spec 尚未建立，无法写出可验证的 delta。按既有惯例（后端主升级变更同样 skip_specs），本变更保持 `skip_specs: true`；重新立项实现时再补 ADDED Requirements。

### D3: 与 P0 变更的边界

`frontend-assistant-p0-consumption`（已归档）承接后端已就绪的提案预览端点与 plan/tot 事件消费；本变更只承接多 Agent / 多方案 / 实时协作介入的验收。二者无重叠。
