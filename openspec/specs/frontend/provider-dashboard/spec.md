# frontend/provider-dashboard Specification

## Purpose
定义前端供应商健康看板——provider 状态列表、熔断器三态展示、降级事件日志。

## Requirements

### Requirement: Provider 健康状态列表

系统 SHALL 实现供应商健康看板（/dashboard/provider），调用 GET /api/ai-gateway/status/ 获取数据，以列表展示每个 provider 的名称、类型、熔断器状态（CLOSED 绿/OPEN 红/HALF_OPEN 橙）、24h 成功率、平均延迟、当前 RPM/max_rPM、当前并发/max_concurrent、24h 费用。

#### Scenario: 查看供应商状态

- **WHEN** admin 访问 /dashboard/provider
- **THEN** 列表展示所有 active provider 的健康状态和统计数据

#### Scenario: 熔断中的供应商

- **WHEN** SD provider 熔断器状态为 OPEN
- **THEN** 列表中 SD 行显示红色 OPEN 标签，提示"熔断中 - 等待恢复探测"

### Requirement: 降级事件日志

系统 SHALL 在供应商看板下方展示降级事件日志（antd Timeline），列出过去 24h 的降级事件：时间、从哪个 provider 降级到哪个、原因。

#### Scenario: 查看降级事件

- **WHEN** 供应商看板加载完成
- **THEN** Timeline 展示 [{time: 10:23, from: SD, to: Flux, reason: circuit_breaker_open}, ...]

### Requirement: 自动刷新

系统 SHALL 每 10 秒自动轮询 GET /api/ai-gateway/status/ 刷新看板数据。

#### Scenario: 自动刷新

- **WHEN** 看板页面保持打开
- **THEN** 每 10s 刷新供应商状态数据
