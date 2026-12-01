# frontend/auth-integration Specification Delta

## ADDED Requirements

### Requirement: 手机号验证码登录

系统 SHALL 在登录浮层提供手机号验证码登录，默认展示手机号与 6 位验证码输入，并在发送成功后显示重新发送倒计时。系统 SHALL 通过 `POST /api/auth/sms/send/` 发送验证码，通过 `POST /api/auth/sms/login/` 完成登录，成功后按现有认证响应保存 token 和用户信息。

#### Scenario: 发送验证码

- **WHEN** 用户输入合法的 11 位手机号并点击获取验证码
- **THEN** 系统调用短信发送接口，成功后禁用获取按钮并显示倒计时；失败时显示服务端错误

#### Scenario: 手机登录成功

- **WHEN** 用户提交手机号与有效验证码
- **THEN** 系统调用手机登录接口，保存 access、refresh 和 user，并执行既有登录成功回跳

#### Scenario: 手机登录失败

- **WHEN** 验证码错误、过期或服务端拒绝请求
- **THEN** 系统在卡片内显示错误，不清空手机号，不伪造登录状态

#### Scenario: 首次手机验证自动注册

- **WHEN** 未注册手机号通过验证码校验
- **THEN** 系统完成自动注册并登录；账号密码表单不提供独立注册入口

## MODIFIED Requirements

### Requirement: 登录页

系统 SHALL 实现登录浮层，支持手机号验证码和 username/password 两种方式，并允许在原卡片内切换。账号密码方式 SHALL 调用后端 POST /api/auth/login/，成功后将 access token 和 refresh token 存入 authStore 和 localStorage，跳转回来源路由或首页。

#### Scenario: 登录成功

- **WHEN** 用户输入正确的 username 和 password 并提交
- **THEN** 调用 /api/auth/login/，存储 token，跳转到首页或来源路由

#### Scenario: 登录失败

- **WHEN** 用户输入错误的 password
- **THEN** 表单显示"用户名或密码错误"

## REMOVED Requirements

### Requirement: 注册页

**Reason**: 新用户统一通过手机号验证码注册，账号密码仅用于已有账号登录。
**Migration**: 原免费注册入口改为「手机号验证后自动注册」，打开手机号登录卡片。