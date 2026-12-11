# frontend/error-message-localization Specification

## Purpose
定义后端错误文案在前端展示前的集中本地化：已知英文默认文案翻译为中文，含中文文案原样透传，未知英文回退调用方中文 fallback，避免英文原文泄漏到界面。

## Requirements

### Requirement: 后端错误文案中文化兜底

系统 SHALL 在展示后端错误文案前经过集中式本地化：已知的英文默认文案翻译为中文；含中文的文案原样保留；未知英文不得直出，回退到调用方提供的中文 fallback。

#### Scenario: 登录凭据错误

- **WHEN** 后端返回 `No active account found with the given credentials.`
- **THEN** 界面展示「用户名或密码错误」

#### Scenario: 中文文案透传

- **WHEN** 后端返回的消息含中文字符（如「积分不足」或「TTS 配额不足」）
- **THEN** 原样展示，不改写

#### Scenario: 未知英文回退

- **WHEN** 后端返回未收录的英文消息
- **THEN** 展示调用方的中文 fallback，不展示英文原文

#### Scenario: 业务错误码不受影响

- **WHEN** 响应为 HTTP 2xx + 业务错误码（4001 / 4029 / 4003 等）
- **THEN** 既有错误码分流逻辑不变，仅最终展示文案经过本地化

#### Scenario: flow 冲突详情

- **WHEN** 剧本版本冲突返回英文 `detail`
- **THEN** `ScriptDraftModal` 展示中文文案（本地化结果或中文默认值）
