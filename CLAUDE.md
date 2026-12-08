# CLAUDE.md — w3d-digital-twin

xr-know-023 书配套案例仓（书三 agent 家族形状：不受 suite 门禁，无 `.harness`）。
轻量数字孪生台：tick 模拟器推数据 → 3D 产线实时着色 + 告警联动（三层：数据 / 视觉 / 交互）。

## 铁律

- **版本锁定**：`three@0.187.0` / `typescript@7.0.2` / `vite@8.4.1` / `fastify@5.12.8` /
  `vitest@5.1.2` / `jsdom@31.0.1` / `tsx@4.23.15` / `@types/node@24.19.4` /
  `@types/three@0.187.0` 精确三段、无 `^`/`~`；其余依赖安装后钉精确版；
  `version-lock.json` 为仓内版本真源，改版与 package.json 同 commit；
  仓根 workspaces 单锁（`package-lock.json` 随仓提交，npm ci 仓根一次装，命令经 `-w` 过滤）
- **npm 一律 `--registry=https://registry.npmmirror.com`**（仓 `.npmrc` 已钉死）
- **`APP_PORT` fail-fast 必填禁兜底**：缺失/空串/非正整数在 `resolvePort` 读取处即 throw，
  禁默认端口静默兜底；本仓唯一 env 键（纯确定性模拟，无 LLM 四键、无 secret 依赖）
- **twin.json 数据唯一权威，禁代码二次定义**：seed/tickMs/工位布局/状态四色表/分级阈值/
  fx 参数/相机 padding 只落 `backend/data/twin.json`（每项带 `basis` 注记指向 ch28 交付物）；
  消费方（模拟器/着色/特效/取景）只从 TwinConfig/Scenario 读值——判定代码零字面量，
  表外状态/坏阈值序/参数域外启动期 fail-fast（`loadTwinConfig`：先结构后语义逐条 throw）；
  **模拟形状参数**（漂移周期/尖峰概率/基线分位）是 builder 实现细节自定面，落
  `simulator.ts` 常量，禁写进 twin.json
- **确定性硬契约**：随机数单源 = mulberry32（纯函数于 (seed, tick, stationIndex)，
  双拍逐位一致测试在案）；禁 `Math.random` / `Date.now` 进模拟面——bootAt 墙钟只服务
  currentTick 换算；metrics 与 state 永远自洽由模拟器性质保证
- **分级判定次序钉死**：alarm 命中 > warn 命中 > idle（load<idleUnder）> running 默认；
  状态封闭集四态（running/idle/warn/alarm）表外 throw 不设第 5 态
- **ch21 同构 GLSL 单套**：边缘菲涅尔 + 扫描环两个效果全在 `fx.ts` 一套 GLSL 里，
  warn/alarm 分级差异化只动 uniform（uEdgeColor 读 stateColors 表 / uEdgeBoost 读
  fx 内插）；**禁新写第二套 GLSL**；分级 boost 内插系数 0.6/1.0 是 fx.ts 值表
  （brief 钉死），GLSL 手感常量只调常量不动契约
- **后处理链序运行时断言**：RenderPass→UnrealBloomPass→OutputPass，装配后立刻
  `assertChainOrder()`（ch21 正典：错序即崩，不留假绿链）
- **ch7 五步取景回指**：取景算法 = CameraRig `fitCameraToBox` 正典五步（包围盒中心 →
  最大维度退化钳制 → 半张角换算 → dist×padding → 斜上定值机位）；padding 真源 =
  scenario.camera.padding（>1 才合法）；聚焦幂等（同盒重推不抖动）
- **ch23 性能口径回指**：性能验收 = 面板 FPS 计（1s 窗口均值）读数 ≥30；低于阈值走
  ch23 瓶颈分析口径（后处理链 → draw call），调优只动手感常量与 fx 参数
- **rendererFactory 接缝注记**：全仓唯一 `new THREE.WebGLRenderer` 处收在装配线
  `frontend/src/main.ts`（内联本线）；ch22 WebGPU 双轨回填只动该一处，禁他处新建渲染器
- **API 契约形状由深等（deep-equal）测试钉住**：Fastify 5 的 response schema 只做序列化
  不做校验（多余键静默放行）；`/api/scenario` 全文保真**不挂 schema**
  （fast-json-stringify 裸 object 展平丢字段——asset-qc redlines 同族指纹前置避开）；
  契约漂移的护栏是 routes-*.test.ts 深等断言，勿只信 schema
- **错误形状家族统一 `{error:{code,message}}`**：404 走 setNotFoundHandler、其余走
  setErrorHandler 归一，状态码保真，不泄漏 Fastify 默认 `{"statusCode":...}` 框架面
- **TDD**：API 逻辑 vitest 先红后绿；前端 vitest 只测纯逻辑 + jsdom DOM
  （真 three CPU 对象可测，渲染面不进 jsdom），**WebGL 场景不写 jsdom 假测试**
- **前端不加 React/Vue**；前端验收 = `npm run build`（tsc strict + vite）+ vitest +
  上线验收清单（README 四项正典）
- **轮询双保险**：世代序号守卫（晚到旧响应静默丢弃，判定只看序号不看错误类型）+
  tick 回退守卫（新 tick ≤ 已应用 tick 即丢，同 tick 幂等）；intervalMs 读
  scenario.sim.tickMs，禁硬编码轮询周期
- **清警须全回落**（clearGrade）：uEdgeColor 与 uEdgeBoost 一并归位——扫描项不受
  boost 门控，只清 boost 会残留警色扫描带（面板已清 3D 还在闪=两面说谎）
- **零伪代码**：无 `TODO`/`pass`/`...` 占位
- **git**：分支 `main`；conventional commit + 尾注 `Co-Authored-By: Claude Code <noreply@anthropic.com>`；
  禁 `git add -A`；tag 规约 `v<MAJOR>.<MINOR>.<PATCH>-<YYYYMMDD>`；禁 `git push --tags`
- **过程件进 `_work/`**（整目录 .gitignore）；正式区同名正式件有且仅有一个
- **容器 tsx 直跑 TS**（禁 tsc emit）：`server.ts` 从 `import.meta.url` 推 `backend/data/`
  twin.json 路径，rootDir 折叠到 dist 会把数据解析到 `backend/dist/data` 落空
- 端口：prod web 5317 / api 5417；dev vite 5810 / api 8810；域名 `wtwin.xiangru.uk`

## 探活契约

`GET /api/health` → `{"ok":true,"mode":"digital-twin"}`；web `/` 200。
