# frontend/script-export Specification Delta

## ADDED Requirements

### Requirement: 剧本导出菜单

既有剧本页 SHALL 提供导出菜单：格式选择（fountain/txt/pdf）+ 版本选择（当前/历史版本），导出 SHALL 走后端导出端点下载文件流。非读成员不可见入口（后端同样拒绝）。

#### Scenario: 按历史版本导出

- **WHEN** 选择历史剧本版本与 pdf 格式导出
- **THEN** 下载文件为该版本数据渲染的 pdf

#### Scenario: 导出失败提示

- **WHEN** 导出请求返回错误信封
- **THEN** 按业务码统一提示（与既有错误信封消费一致），不静默失败
