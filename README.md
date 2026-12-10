# w3d-digital-twin 轻量数字孪生台

简体中文 | [繁體中文](README.zh-TW.md) | [English](README.en.md) | [日本語](README.ja.md)

xr-know-023 书配套案例仓（书四 ch28）：产线轻量数字孪生台——后端 tick 模拟器推数据，
前端 3D 产线视图实时着色 + 告警联动。
前端 vanilla TS + Vite + Three.js（ch1 模板底座），后端 Node 22 + Fastify
（mulberry32 确定性 tick 模拟器，纯无 AI 面——区别于兄弟仓 asset-qc 的双引擎形状）。

## 值表

- 前端：dev vite 5810 / prod web 5317，`https://wtwin.xiangru.uk`
- 后端：dev api 8810 / prod api 5417（`APP_PORT` 环境变量，fail-fast 必填，唯一 env 键）
- dev 代理：vite `server.proxy` 把 `/api` 转发到 `http://127.0.0.1:8810`，前端只写同源相对路径

## 三层架构

```text
数据层    backend/  Fastify API + tick 模拟器（mulberry32 确定性分级，纯函数于 (seed, tick)）；
          数值唯一权威 = backend/data/twin.json（seed/tickMs/工位布局/状态色表/分级阈值/
          fx 参数/相机 padding 全在此，代码零二次定义，启动期 fail-fast 校验装载）
视觉层    frontend/src/scene + render
          程序化工位确定性拼装（sceneBuilder，零随机源）→ 状态四色基色（colorMap）；
          ch21 §21.1 同构特效：边缘菲涅尔 + 扫描环一套 GLSL，warn/alarm 分级只动
          uniform（uEdgeColor 读色表 / uEdgeBoost 分级内插）；后处理链
          RenderPass→UnrealBloomPass→OutputPass 链序运行时断言（ch21 §21.2）；
          ch7 §7.3 正典五步取景 CameraRig + 阻尼推镜
交互层    frontend/src/ui + api
          twinClient（三端点客户端，错误归一）→ twinGuard 轮询双保险
          （世代序号守卫 + tick 回退守卫，间隔=sim.tickMs=2000）→ twinPanel 2D 面板
          （告警列表 alarm 在上 warn 在下 / 状态行 / FPS 计 1s 窗口均值 / 总览按钮）；
          raycast 点选工位聚焦 + 告警行点击复用同聚焦函数 + alarm 首现自动推镜
          （已聚焦集合防重复，幂等）
```

## 确定性模拟（数据层契约）

- 随机数单源 = mulberry32（纯函数于 `(seed, tick, stationIndex)`，Math.imul 32 位整型
  跨平台逐位一致）；禁 `Math.random` / `Date.now` 进模拟面（bootAt 墙钟只服务
  currentTick 换算）。
- **同 seed 同 tick 必同快照**：metrics 与 state 自洽由模拟器性质钉死（测试在案）。
- 情节钉 seed=20428：前 201 tick（≈7 分钟）内 warn/alarm 必现（spike 概率喂饱），
  演示不用等。
- 分级判定零字面量：阈值全读 `twin.json.grading`（idleUnder=20 / warn loadOver=80
  tempOver=70 / alarm loadOver=95 tempOver=85）；判定次序钉死
  alarm > warn > idle（load<idleUnder）> running。
- 模拟形状参数（漂移周期/尖峰概率与幅度/基线分位）是「builder 实现细节自定面」，
  落 `simulator.ts` 常量并注释；情节钉不满足时优先调这里，**禁动 twin.json 值表**。

## API（错误形状家族统一 `{error:{code,message}}`）

| 端点 | 说明 |
| --- | --- |
| `GET /api/health` | `{"ok":true,"mode":"digital-twin"}`（家族探活契约） |
| `GET /api/state` | 实时快照 `{tick, stations:[{id,name,state,metrics:{load,temp}}]}`，`no-store`（轮询面禁缓存） |
| `GET /api/scenario` | twin.json 校验后全文（不挂 response schema——fast-json-stringify 裸 object 展平丢字段，无 schema 即原样序列化全文保真） |

未知路由 404 与框架默认错误一律归一家族形状（状态码保真）；契约漂移的真正护栏是
routes-twin.test.ts / health.test.ts 的深等断言，勿只信 schema。

## 常用命令

```bash
# 仓根 workspaces 单锁（npm ci 在仓根一次装，各面经 -w 过滤跑命令）
npm ci

# 前端（frontend/）
npm run dev        # vite dev server，端口 5810
npm run build      # tsc && vite build
npm test           # vitest run（只测纯逻辑 + jsdom DOM，WebGL 场景不写假测试）

# 后端（backend/）
npm run typecheck  # tsc --noEmit
npm test           # vitest run

# dev 双起（后端 api 8810 + 前端 vite 5810，两个终端各一）
# 后端起服（APP_PORT 必填，fail-fast 禁兜底）——PowerShell：
$env:APP_PORT='8810'; npm run dev   # tsx watch src/server.ts
# bash 两形（backend/ 内直跑，或仓根 workspace 形）：
APP_PORT=8810 npm run dev
APP_PORT=8810 npm run dev:api
# 前端（frontend/，或仓根 npm run dev:web）：
npm run dev
```

## 探活命令

```bash
# dev（api 8810 起后）
curl http://127.0.0.1:8810/api/health
# → {"ok":true,"mode":"digital-twin"}

# prod（tag push 上线后）
curl https://wtwin.xiangru.uk/api/health
# → {"ok":true,"mode":"digital-twin"}；web 探活 = https://wtwin.xiangru.uk/ 返回 200
```

## 部署（prod：tag push → 双容器）

- 部署五件套：`backend/Dockerfile`、`frontend/Dockerfile`、`.github/workflows/ci.yml`、
  `deploy/w3d-digital-twin.sh`、`deploy/nginx-vps.conf.example`
- tag push（规约 `v<MAJOR>.<MINOR>.<PATCH>-<YYYYMMDD>`，禁 `git push --tags`）→ CI build & push 双镜像
  `w3d-digital-twin-api` / `w3d-digital-twin-web` → VPS 拉起容器 → 探活各 120s
- prod 形态：web 静态容器（容器内 :80 → host 5317）+ api 容器（tsx 直跑 TS，`APP_PORT`=5417，
  host=container 单层），nginx vhost `wtwin.xiangru.uk` 一域双 upstream
  （`/` → web，`/api/` → api）
- env-file **单键**：`APP_PORT=5417`（本仓纯确定性模拟，无 LLM 四键——区别于 asset-qc
  的五键）；无 secret 依赖，GitHub Secrets 五件（家族五件同源，无 `LLM_API_KEY`）
- 无数据卷（孪生权威数据 twin.json 已烘焙进 api 镜像）

## 上线验收清单（联调，dev api 8810 + vite 5810 同起）

1. **数据接入**（轮询快照比对 seed 重放）：起服后前端状态行显示 `tick N · 轮询中`
   且每 2s 递进；`curl http://127.0.0.1:8810/api/state` 记下 tick T 的各工位
   metrics，停服重启（bootAt 重置 tick 归零）后再记同序号 tick 的快照——同 seed
   同 tick 两次快照逐工位 metrics 完全一致（纯函数于 (seed, tick) 重放性质）。
   情节钉核验：连续观察 ≤201 tick（≈7 分钟），告警列表必现非空（warn 或 alarm 行）。
2. **着色正确性**（四态着色目检 + scenario 表对照）：打开页面对照
   `backend/data/twin.json` 的 `stateColors` 四色表目检 3D 工位基色——running
   `#2e7d32`（绿）/ idle `#9e9e9e`（灰）/ warn `#f9a825`（暖黄）/ alarm `#c62828`
   （红）；面板告警行集合与 3D 亮色工位一一对应（alarm 行在上 warn 行在下）。
3. **告警联动**（告警行点击 + 自动推镜 + 高亮分级）：①点面板告警行 → 相机阻尼推至
   该工位；②新 alarm 工位首次出现自动推镜，且幂等——清警复警不二次推镜；③高亮
   分级目检：warn 暖黄低亮（uEdgeBoost=edgeBoost×0.6）、alarm 红高亮（×1.0），
   扫描环随 `fx.scanSpeed` 上移；④告警消退后工位回落中性基色，无警色扫描带残留
   （clearGrade 全回落——面板已清 3D 还在闪=两面说谎）。
4. **性能**（FPS 计读数阈值，ch23 瓶颈分析口径）：面板 FPS 计（1s 窗口均值）连续
   操作（总览⇄聚焦推镜 + 轮询刷色同跑）读数 ≥30 FPS；低于阈值按 ch23 瓶颈分析
   口径定位（先查后处理链分辨率/pixelRatio，再查 draw call 合批），调优只动
   GLSL 手感常量与 fx 参数，不动契约面。

## 书稿回写口径

书稿 ch28 称孪生数据「由确定性种子驱动，可重放」——本仓 `backend/src/twin/simulator.ts`
即该模拟器的案例仓先行版：mulberry32 单源、纯函数于 (seed, tick)、双拍逐位一致
（回归测试在案）。书稿付印前如模拟器形态调整，以本仓实现为准回写。

## 纪律

确定性硬契约（模拟面禁 `Math.random()`/`Date.now()`，同 seed 同 tick 同快照）、
数值唯一权威归 `backend/data/twin.json`（代码零二次定义，判定链路零字面量）、
版本锁定（`version-lock.json` 为仓内真源，精确三段无 `^`/`~`）、npm 一律 npmmirror、
`APP_PORT` fail-fast 禁兜底（唯一 env 键）、TDD、零伪代码——全量铁律见 `CLAUDE.md`。

## 配套书籍及章节映射

> 同一案例仓后续接入其他书籍时，在此节下新增书籍小节。

### 书一《Web 3D 资产工程：Three.js × Blender 全链管线》（卷五）

- 书稿定位：xr-know-023，第 28 章正文代码块挂本仓 `source=` 锚点
- 配套版本：`v0.1.1-20261210`（registry 冻结 tag，代码以此为准）

| 章 | 章题 | 对应源文件 |
| :--- | :--- | :--- |
| 28 | 案例四 轻量数字孪生台 | `backend/src/twin/types.ts` + `backend/src/twin/config.ts` + `backend/src/twin/simulator.ts` + `backend/src/routes/twin.ts` + `frontend/src/api/twinClient.ts` + `frontend/src/scene/sceneBuilder.ts` + `frontend/src/scene/colorMap.ts` + `frontend/src/render/cameraRig.ts` + `frontend/src/render/fx.ts` + `frontend/src/render/composer.ts` + `frontend/src/ui/twinGuard.ts` + `frontend/src/ui/twinPanel.ts` + `frontend/src/main.ts` + `frontend/src/style.css` |

