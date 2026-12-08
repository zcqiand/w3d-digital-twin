import { defineConfig } from 'vite';

// 本仓两处显式值：dev 端口固定 5810；/api 同源相对路径转发到本地 Fastify（8810），
// 前端代码因此不感知后端地址，无 VITE_* 烘焙环节。
export default defineConfig({
  server: {
    port: 5810,
    proxy: {
      '/api': 'http://127.0.0.1:8810',
    },
  },
});
