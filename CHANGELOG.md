# Changelog

本仓所有显著变更记录于此。
格式遵 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；版本号遵 semver
`v<MAJOR>.<MINOR>.<PATCH>-<YYYYMMDD>`（tag 规约见 `CLAUDE.md`）。

## [Unreleased]

## v0.1.0-20261209（2026-12-09）

本批 = SDD 11 任务实现批次（2026-12-09，书四 ch28 案例仓全量实现收口）；
版本 heading 首航 tag push 后补推（不重打 tag，家族先例）。

### Added

- **脚手架**（T1）：frontend（vanilla TS + Vite + Three.js，ch1 模板底座）+ backend
  （Node 22 + Fastify）workspaces 双包结构；`version-lock.json` 仓内版本真源
  （three@0.187.0 / typescript@7.0.2 / vite@8.4.1 / fastify@5.12.8 等全量精确三段）；
  health 门（mode="digital-twin" 家族探活契约）。
- **twin.json 数据权威 + fail-fast loader**（T2）：`backend/data/twin.json` 唯一数值权威
  （seed=20428 / tickMs=2000 / 4×2 工位布局 / 状态四色表 / 分级阈值 / fx 三键 /
  相机 padding，逐项带 basis 注记指向 ch28 交付物）；`twin/config.ts` 启动期校验装载
  （先结构后语义：缺项/类型错/封闭集外键/阈值序/参数域，逐条 throw 带字段名文案），
  代码零二次定义。
- **tick 模拟器**（T3）：`twin/simulator.ts` mulberry32 确定性分级内核——随机数单源
  纯函数于 (seed, tick, stationIndex)，整型雪崩混合流种子去相关；分级判定零字面量
  （阈值全读 grading，次序钉死 alarm > warn > idle > running）；情节钉 seed=20428
  前 201 tick 必现告警；模拟形状参数落 builder 自定面常量（漂移周期/尖峰概率/基线分位）；
  currentTick 墙钟换算源头钳非负；同 seed 同 tick 双拍逐位一致测试在案。
- **三端点总装 + 错误形状归一**（T4）：`GET /api/state` 实时快照（no-store 轮询面禁缓存）/
  `GET /api/scenario` twin.json 全文保真（不挂 response schema——fast-json-stringify
  裸 object 展平丢字段，asset-qc 同族指纹前置避开）/ `GET /api/health`；
  setNotFoundHandler + setErrorHandler 家族形状 `{error:{code,message}}` 归一
  （状态码保真，不泄漏 Fastify 默认框架面）；APP_PORT fail-fast 单点解析
  （resolvePort 缺失/空串/非正整数即 throw）；buildServer 测试注入接缝（port/sim 覆盖）。
- **twinClient**（T5）：三端点客户端（fetchScenario / fetchState），三层错误归一
  （网络/HTTP/契约面统一 TwinError）+ AbortSignal 透传 + Scenario 类型镜像单源。
- **程序化工位场景 + 状态着色**（T6）：`scene/sceneBuilder.ts` 确定性拼装（零随机源）
  + `scene/colorMap.ts` 状态→基色纯映射（色值真源=scenario.stateColors，表外 throw）；
  applyTickState 快照刷全线、warn/alarm 收告警清单，rig 缺失 fail-fast 不静默跳过
  （漏一座=孪生面说谎）。
- **CameraRig 五步取景 + 阻尼推镜**（T7）：ch7 §7.3 正典五步纯数学
  （不 import three，可 jsdom 纯测）；退化盒钳制 0.5 下限、padding>1 才合法、
  同盒重推幂等（到位阈值 0.01 判停）。
- **ch21 同构特效 + 后处理链**（T8）：`render/fx.ts` 边缘菲涅尔+扫描环一套 GLSL
  （两效果共用五 uniform，分级只动 uEdgeColor/uEdgeBoost——warn 暖黄 ×0.6 /
  alarm 红 ×1.0 值表钉死，色值零字面量）；`render/composer.ts`
  RenderPass→UnrealBloomPass→OutputPass 链序运行时断言 assertChainOrder（错序即崩）。
- **孪生面板 + 轮询双守卫 + FPS**（T9）：`ui/twinPanel.ts` 告警列表（alarm 在上 warn
  在下，行含工位名+徽标+点击聚焦）/ 状态行 / FPS 计（1s 窗口均值）/ 总览按钮，
  服务端字符串 innerHTML 前统一 escapeHtml；`ui/twinGuard.ts` 世代序号守卫
  （晚到旧响应静默丢弃，判定只看序号）+ tick 回退守卫（同 tick 幂等）双保险，
  intervalMs 读 scenario.sim.tickMs；`main.ts` 总装接线——raycast 点选聚焦 + 告警行
  复用同聚焦函数 + alarm 首现自动推镜（已聚焦集合防重复幂等）+ clearGrade 清警全回落
  （uEdgeColor/uEdgeBoost 一并归位，警色扫描带零残留）+ boot 失败全页错误态可重试
  （dispose 契约，重试不留孤儿轮询/渲染循环）；data-fn 锚全挂
  （twin-alerts / twin-status / twin-fps / twin-overview / twin-scene /
  twin-boot / twin-boot-message / twin-boot-retry）。
- **部署链**（T10）：双容器部署五件套（`backend/Dockerfile` + `frontend/Dockerfile` +
  `.github/workflows/ci.yml` + `deploy/w3d-digital-twin.sh` +
  `deploy/nginx-vps.conf.example`）；tag push → 双镜像
  `w3d-digital-twin-{api,web}` → `https://wtwin.xiangru.uk`（web 5317 / api 5417，
  api 容器 tsx 直跑 TS、APP_PORT fail-fast 无镜像内兜底）；env-file **单键**
  APP_PORT（无 LLM 四键——本仓无 AI 面，无数据卷，twin.json 烘焙进 api 镜像）；
  GitHub Secrets 五件（家族五件同源，无 LLM_API_KEY）；CI test job 双面
  （backend vitest+tsc / frontend vitest+tsc+vite build）。
- **文档三件**（T11）：`README.md` 值表 / 三层架构图式 / 确定性模拟契约 / API /
  常用命令 / 探活 / 部署 / 上线验收清单四项正典（数据接入 seed 重放比对 /
  着色四色表对照 / 告警联动推镜分级 / FPS ≥30 ch23 口径）各给可执行核验法 /
  书稿回写口径；`backend/.env.example` env 契约单键（APP_PORT fail-fast 注记）；
  本文件。
