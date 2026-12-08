# ===== w3d-digital-twin — Web 静态容器（agent 家族 web 段 5317；容器内 :80，host 双层）=====
# 多阶段：node 构建 Vite/Three.js 产物 → nginx:alpine 静态服务。
# 前端代码只写同源相对 /api，prod 由 VPS vhost 把 /api/ 反代到 api 容器（5417），
# 无 VITE_* 烘焙环节（vite.config.ts 的 proxy 只服务 dev server，不进构建产物）。
# npm 依赖一律走 npmmirror（suite 硬约束；根 .npmrc 已钉，这里再显式 set 一道）。
#
# 本仓 root workspaces 单锁：build context=仓根（ci.yml context: .——区别于
# asset-qc 的 context: frontend per-package 锁形状），COPY 根锁 + 双 workspace
# package.json，根执行 npm ci -w frontend；vite 默认 outDir 产物落 frontend/dist。
FROM node:24-alpine AS builder
WORKDIR /app

# 硬约束：npm 依赖一律走 npmmirror（suite root CLAUDE.md §2）
RUN npm config set registry https://registry.npmmirror.com

COPY .npmrc package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci -w frontend --no-audit --no-fund

COPY frontend ./frontend
RUN npm run build -w frontend

# ---------- Stage 2: runtime ----------
FROM nginx:alpine AS runtime

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/frontend/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
