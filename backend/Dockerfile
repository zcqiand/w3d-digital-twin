# =============================================================================
# w3d-digital-twin — API 生产镜像（Fastify + tsx 直跑 TS）
#
#   harness-textrpg / w3d-asset-qc / w3d-terrain-generator 同款接线：CI build
#   context=仓根（ci.yml context: . + file: backend/Dockerfile），故 COPY 路径
#   相对仓根，容器布局镜像仓库布局（/app 根 + backend/ workspace）。
#   单段 node:22-alpine（lab-rules 同款运行形态）：tsx 在 devDependencies，
#   生产跑 TS 必需——npm ci 装全量依赖，不 prune。
#
#   本仓 root workspaces 单锁（仓根 package-lock.json；backend/、frontend/ 无
#   各自锁——区别于 asset-qc 的 per-package 锁形状，照抄其 COPY 锁面必红）：
#   COPY 根 .npmrc + 根 package.json + 根 package-lock.json + 双 workspace
#   package.json，根目录执行 npm ci -w backend（只装 api 侧依赖树）。
#
# 端口：容器内监听 APP_PORT=5417（host=container 单层映射，agent 家族 api 段）。
#       APP_PORT 不在镜像内 ENV 兜底——server 启动 fail-fast 读 env（resolvePort
#       缺失/空/非正整数即 throw），键由 deploy 脚本的 --env-file 保证（suite
#       硬规则 §1：禁 env 默认值兜底，禁镜像内兜底同理）。
#
# 改端口三处同步：本文件 HEALTHCHECK / deploy/w3d-digital-twin.sh /
# deploy/nginx-vps.conf.example（5417 出现在三处，漏一处=探针 connection refused）。
#
# 探针（deploy-chain-fingerprints 总账两条在案）：
#   - wget -q -O /dev/null 真拉 GET（--spider 发 HEAD 会 405 假红，ktor 首航指纹）
#   - 地址用 127.0.0.1 字面量（busybox wget localhost→::1 指纹，2026-10-06 在案）
#   - HEALTHCHECK 不能读 env-file 键，端口写死字面量
# =============================================================================

FROM node:22-alpine

# build context=仓根：root workspaces 单锁面。双 workspace package.json 都要
# COPY——npm ci 按锁面校验 workspaces 成员清单，缺 frontend/package.json 即红。
WORKDIR /app

COPY .npmrc package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci -w backend

# 业务件：src（服务代码）+ data（启动期一次加载：twin.json 孪生权威数据，
# 路径按 src/twin/config.ts 的 import.meta.url 相对解析，落点 /app/backend/data）
COPY backend/src ./backend/src
COPY backend/data ./backend/data

# node:22-alpine 自带 uid 1000 的 node 用户
USER node
ENV TZ=UTC

EXPOSE 5417

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:5417/api/health || exit 1

# tsx 直跑 src/server.ts（禁 tsc emit：data 路径从 import.meta.url 推，dist 折叠
# 会把 twin.json 解析到 backend/dist/data——asset-qc 案例二 Task 3 minor ④ 同款）。
# workspaces hoisting：tsx 落根 node_modules/.bin，cwd=/app 下运行；
# data 路径按源文件自身位置解析，不受 cwd 影响。
CMD ["./node_modules/.bin/tsx", "backend/src/server.ts"]
