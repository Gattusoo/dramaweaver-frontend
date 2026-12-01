# Design

## Overview

搭建 React SPA 的完整基础设施：路由 + 鉴权 + API Client + 状态管理 + Layout。

## 目录结构

    src/
    ├── api/              # API 请求层
    │   ├── client.ts     # axios 实例 + 拦截器
    │   └── auth.ts       # 认证相关 API
    ├── stores/           # Zustand 全局状态
    │   └── authStore.ts  # 用户信息 + token
    ├── router/           # 路由配置
    │   └── index.tsx     # 路由定义 + 守卫
    ├── layouts/          # 布局组件
    │   └── MainLayout.tsx
    ├── pages/            # 页面
    │   ├── auth/         # 登录、注册
    │   ├── admin/        # 后台管理（后续 change）
    │   ├── console/      # 生成控制台（后续 change）
    │   └── dashboard/    # 数据看板（后续 change）
    ├── components/       # 通用组件（后续 change）
    ├── hooks/            # 自定义 hooks
    └── types/            # TypeScript 类型定义

## 路由结构

    /login                # 公开：登录页
    /register             # 公开：注册页
    /                     # 受保护：主布局
      ├── /plays          # 作品管理
      ├── /plays/:id      # 作品详情
      ├── /agent-configs  # 智能体配置
      ├── /ai-providers   # AI 供应商管理
      ├── /console        # 生成控制台
      ├── /dashboard      # 数据看板
      └── /settings       # 设置

## 鉴权流程

    用户访问受保护路由
         |
         v
    路由守卫检查 authStore.token
         |
    有 token ──────────> 正常渲染
         |
    无 token ──────────> 跳转 /login
         |
    登录成功 ──────────> 存储 token 到 authStore + localStorage
                       ─> 跳转回原路由

## API Client 拦截器

    请求拦截器:
      从 authStore 读取 token
      附加 Authorization: Bearer <token>

    响应拦截器:
      200 -> 正常返回 data
      401 -> 清除 token, 跳转 /login
      403 -> 提示无权限
      500 -> 提示服务器错误
      网络错误 -> 提示网络异常

## Vite Proxy

    vite.config.ts:
      server.proxy['/api'] -> http://localhost:8000
      开发时前端 /api/ 请求代理到后端 Django

## 技术选型

- React 19（已有）
- react-router-dom v7（路由）
- axios（HTTP 客户端）
- zustand（状态管理，轻量）
- antd v5（UI 组件库，B 端标准选择）
