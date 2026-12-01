import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 真实后端联调时可用 VITE_PROXY_TARGET 指向隔离的 Django（默认本机 8000）
const proxyTarget = process.env.VITE_PROXY_TARGET ?? 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      // 开发时 /api 请求代理到后端 Django；ws=true 让助手实时通道（/api/assistant/sessions/{id}/ws/）可用
      '/api': {
        target: proxyTarget,
        changeOrigin: true,
        ws: true,
      },
      // 本地媒体（成片/图片/音频）返回 /media/... 相对地址，同样要代理到 Django，
      // 否则素材与预览取不到（后端 DEBUG 下由 Django 静态服务；生产由 nginx/对象存储直接服务）
      '/media': {
        target: proxyTarget,
        changeOrigin: true,
      },
    },
  },
})
