# 功能清单（Function Tree）— w3d-digital-twin

> **本仓唯一锚点。** 需求、设计、测试都引用这里的 ID。
> 不在这里的 ID 是悬空引用。**改功能，先改这份表。**
> 本仓已冻结交付，全部条目状态 = 已上线；后续变更先改本表再动代码。

## 编号规则

| 层级 | 名称 | 格式 | 含义 |
|---|---|---|---|
| 一级 | 功能模块 | `M0x` | 业务域边界 |
| 二级 | 功能 | `M0x.F0y` | 一个完整闭环能力 |
| 三级 | 功能子项 | `M0x.F0y.I0z` | 技术交付单元（一个接口 / 一个页面 / 一个引擎件） |

**硬规则**

1. 编号单调递增，永不复用。废弃改状态，不删行。
2. 子项编号必须以父级为前缀。
3. 拆不出子项的功能 → 它其实是子项，往上并。子项超 20 个 → 它其实是模块，往下拆。

**状态**：`规划` | `开发中` | `已上线` | `已废弃`
**子项类型**：`接口` | `组件` | `引擎` | `服务层` | `页面`

## 本仓定位

数字孪生面板案例（书稿 ch28 交付物配套仓）：前端 Three.js 孪生场景（工位 3D 拼装 + 状态着色 + 告警特效 + 相机推镜）+ 后端数据面（twin.json 唯一数值权威 + mulberry32 确定性 tick 模拟器）。
架构：frontend（vanilla TS + Vite + Three.js）+ backend（Node22 + Fastify）+ deploy（nginx vhost /api/ upstream 双层映射）。
数据纪律：全部业务数值只落 `backend/data/twin.json`，前后端代码零字面量（着色/阈值/特效/取景参数全从 Scenario 读）；metrics 唯一随机源 = mulberry32（同 (seed, tick) 逐位可复现），禁 Math.random 进模拟面。

## 模块总览

| 模块 ID | 模块名称 | 说明 | 状态 |
|---|---|---|---|
| M00 | 服务壳与探活 | Fastify 启动壳（端口 fail-fast / 错误形状家族归一）+ 探活契约 | 已上线 |
| M01 | 孪生数据面 | twin.json 装载校验（唯一数值权威）+ 确定性 tick 模拟器 + 孪生读面两接口 | 已上线 |
| M02 | 前端数据接入 | 孪生读面唯一客户端：类型镜像 + 三层错误归一 | 已上线 |
| M03 | 3D 孪生场景 | 工位程序化确定性拼装 + 状态→基色映射与快照刷色 | 已上线 |
| M04 | 相机推镜 | 五步取景纯函数 + 帧率无关阻尼推镜台 | 已上线 |
| M05 | 告警特效与后处理 | 边缘高亮/扫描环 shader 分级特效 + Render→Bloom→Output 正典链 | 已上线 |
| M06 | 轮询守卫与面板总装 | 世代+tick 双守卫轮询、2D 告警面板、WebGL 总装线与交互 | 已上线 |

---

## M00 服务壳与探活

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M00.F01 | 服务装配与启动壳 | buildServer 路由注册工厂（不监听可注入）+ main 起服 | 已上线 |
| M00.F02 | 健康探活接口 | GET /api/health 家族契约形状 | 已上线 |

### M00.F01 服务装配与启动壳

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M00.F01.I01 | 端口 fail-fast 解析 | 服务层 | 后端 | resolvePort：APP_PORT 缺失/空串/非正整数读取处即 throw，禁默认端口兜底；decorate 到 app.port | 已上线 |
| M00.F01.I02 | 错误形状归一 | 服务层 | 后端 | setNotFoundHandler + setErrorHandler：一切错误归一家族形状 {error:{code,message}}，4xx→BAD_REQUEST / 5xx→INTERNAL_ERROR，状态码与信息保真 | 已上线 |
| M00.F01.I03 | 数据启动期装配 | 服务层 | 后端 | buildServer 内 loadTwinConfig 一次装载 + createSimulator（bootAt=创建时刻）；测试可注入 port/sim 覆盖 | 已上线 |
| M00.F01.I04 | 启动入口 | 服务层 | 后端 | main：0.0.0.0 全接口监听（容器 vhost 双层映射依赖）；仅 tsx 直跑本文件才起服，被 import 不自动监听 | 已上线 |

### M00.F02 健康探活接口

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M00.F02.I01 | 探活端点 | 接口 | 后端 | GET /api/health → {"ok":true,"mode":"digital-twin"}，response schema 声明形状；契约漂移护栏在 health.test.ts 深等断言 | 已上线 |

---

## M01 孪生数据面

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M01.F01 | 孪生配置装载与校验 | twin.json 唯一数值权威：结构+语义 fail-fast 校验，类型面与封闭集 | 已上线 |
| M01.F02 | tick 模拟器 | mulberry32 确定性驱动：稳态参数抽取 + 尖峰/停机情节 + 阈值分级 | 已上线 |
| M01.F03 | 孪生读面接口 | GET /api/state 实时快照 + GET /api/scenario 数据全文 | 已上线 |

### M01.F01 孪生配置装载与校验

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M01.F01.I01 | 类型面与封闭集 | 引擎 | 后端 | types.ts：TwinConfig/Station/MetricThresholds/FxParams 类型 + STATION_STATES 四态封闭集（running/idle/warn/alarm，模拟器产出与前端着色共用）；本文件零硬编码数值 | 已上线 |
| M01.F01.I02 | 结构校验 | 引擎 | 后端 | loadTwinConfig 结构面：缺项/类型错/封闭集外键/工位 id 重复逐条独立 throw 带字段名；basis 注记字段校验存在后剥离 | 已上线 |
| M01.F01.I03 | 语义校验 | 引擎 | 后端 | 阈值序（idleUnder<warn≤alarm 两轴）+ 参数域（bloom.threshold∈(0,1]、padding>1）；坏数据启动即失败，不带病运行 | 已上线 |

### M01.F02 tick 模拟器

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M01.F02.I01 | 确定性随机内核 | 引擎 | 后端 | mulberry32：32 位整数运算跨平台逐位一致；(seed,tick,工位) 流种子雪崩混合去相关；禁 Math.random/Date.now 进模拟面 | 已上线 |
| M01.F02.I02 | 工位稳态参数抽取 | 引擎 | 后端 | stationParams：每工位基线/漂移幅度/相位从 (seed, 序号) 流抽取，与 tick 无关；基线落 [idleUnder, warn) 带 35%–75% 分位 | 已上线 |
| M01.F02.I03 | tick 状态产出与分级 | 引擎 | 后端 | stateAt(tick) 纯函数：慢漂正弦+白噪声+5% 尖峰+2% 停机下探，钳 [0,100] 留两位；grade 按发布值分级（alarm>warn>idle>running 次序钉死）——metrics 与 state 永远自洽 | 已上线 |
| M01.F02.I04 | 墙钟 tick 换算 | 引擎 | 后端 | currentTick(now)：Math.floor((now−bootAt)/tickMs) 钳非负（时钟回拨归 0 不外泄负值），路由零特判 | 已上线 |

### M01.F03 孪生读面接口

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M01.F03.I01 | 实时快照接口 | 接口 | 后端 | GET /api/state → {tick, stations:[{id,name,state,metrics}]}，响应 no-store（演示台轮询面禁缓存）；tick 唯一来源 sim.currentTick | 已上线 |
| M01.F03.I02 | 场景全文接口 | 接口 | 后端 | GET /api/scenario → twin.json 校验后全文；不挂 response schema（fast-json-stringify 裸 object 展平丢字段），原样序列化全文保真 | 已上线 |

---

## M02 前端数据接入

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M02.F01 | 孪生读面客户端 | /api 前端唯一入口：backend 类型镜像 + 三层错误归一 | 已上线 |

### M02.F01 孪生读面客户端

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M02.F01.I01 | 类型镜像与端点 | 服务层 | 前端 | Scenario=TwinConfig / TickState 逐字段镜像（不发明字段）；fetchScenario/fetchState 相对路径同源直连，AbortSignal 全端点透传 | 已上线 |
| M02.F01.I02 | 错误三层归一 | 服务层 | 前端 | getJson：①网络层 fail 原样 throw；②非 2xx JSON 错误体→TwinError 透出后端 code/message；③坏体（HTML 等）fallback code=HTTP_<status> | 已上线 |

---

## M03 3D 孪生场景

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M03.F01 | 工位程序化拼装 | desk+device 两图元确定性建全线工位，零随机源 | 已上线 |
| M03.F02 | 状态着色 | 状态→基色纯映射 + tick 快照刷色与告警清单 | 已上线 |

### M03.F01 工位程序化拼装

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M03.F01.I01 | NodeFactory 抽象 | 组件 | 前端 | 渲染面最小抽象：three 真实现（不建 WebGL 上下文）/ jsdom 假对象工厂同接口——渲染面不进测试铁律的落点 | 已上线 |
| M03.F01.I02 | buildStations 建组 | 组件 | 前端 | 每工位一 group（position=scenario 坐标）挂 desk+device 两 mesh（固定布局常量）；device userData.stationId 为 raycast 锚；返回 id→rig 有序 Map | 已上线 |

### M03.F02 状态着色

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M03.F02.I01 | 状态色纯映射 | 引擎 | 前端 | stateToColor：只查 scenario.stateColors 色表（零字面量），封闭集外 throw 不设第 5 态 | 已上线 |
| M03.F02.I02 | 快照刷色 | 引擎 | 前端 | applyTickState：全线 setBaseColor + warn/alarm 收进告警清单返回；快照含未建组工位 fail-fast 不静默跳过 | 已上线 |

---

## M04 相机推镜

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M04.F01 | 取景与阻尼推镜 | 五步取景纯数学 + 帧率无关指数阻尼推镜台 | 已上线 |

### M04.F01 取景与阻尼推镜

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M04.F01.I01 | 五步取景纯函数 | 引擎 | 前端 | fitCameraToBox：包围盒中心→最大维（退化钳 0.5）→半张角（fov 竖直×aspect 取大）→dist×padding→斜上定值机位；纯数值不 import three | 已上线 |
| M04.F01.I02 | 阻尼推镜台 | 引擎 | 前端 | CameraRig：focusBox/focusOverview 只算目标机位，update(dt) 按 1−0.001^dt 指数趋近，到位 <0.01 停推（幂等）；padding 真源=scenario.camera.padding | 已上线 |

---

## M05 告警特效与后处理

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M05.F01 | 边缘高亮分级特效 | GLSL 一套两效果（菲涅尔边缘+扫描环），warn/alarm 只动 uniform | 已上线 |
| M05.F02 | 后处理链装配 | Render→UnrealBloom→Output 正典链 + 运行时链序断言 | 已上线 |

### M05.F01 边缘高亮分级特效

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M05.F01.I01 | 边缘高亮材质 | 组件 | 前端 | makeEdgeHighlightMaterial：五 uniform（uBaseColor/uEdgeColor/uEdgeBoost/uScanSpeed/uTime）+ 一套 GLSL；初始全中性，分级/时钟全由外部推 | 已上线 |
| M05.F01.I02 | 分级落色与清警回落 | 引擎 | 前端 | applyGrade（封闭集 {warn,alarm} 表外 throw；uEdgeColor←色表、uEdgeBoost←edgeBoost×0.6/1.0）/ clearGrade（色归 idle 基色+boost=0，防警色扫描带残留）；uScanSpeed=fx 进材质唯一通道 | 已上线 |
| M05.F01.I03 | 扫描时钟 | 引擎 | 前端 | tickTime：uTime += dt 渲染循环每帧推，正 dt 下单调 | 已上线 |

### M05.F02 后处理链装配

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M05.F02.I01 | 正典链装配 | 组件 | 前端 | createComposer：RenderPass→UnrealBloomPass→OutputPass，bloom 三键全读 fx.bloom（零字面量）；dispose 归还 bloom 自持资源 | 已上线 |
| M05.F02.I02 | 链序运行时断言 | 引擎 | 前端 | assertChainOrder：passes 逐位比对期望类名序列，链长/任一位错位即 throw——错序即崩不留假绿链，不靠肉眼验收 | 已上线 |

---

## M06 轮询守卫与面板总装

| 功能 ID | 功能名称 | 说明 | 状态 |
|---|---|---|---|
| M06.F01 | 轮询双守卫 | 世代序号守卫 + tick 回退守卫的 2s 轮询台 | 已上线 |
| M06.F02 | 2D 告警面板 | 告警列表/状态行/FPS 显示 DOM 层 + 布局面 | 已上线 |
| M06.F03 | 总装与交互 | bootOnce 装配线：数据→场景→特效→轮询→渲染循环全接线 | 已上线 |

### M06.F01 轮询双守卫

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M06.F01.I01 | 世代序号守卫 | 引擎 | 前端 | createGuard：请求前 next() 领号，响应到 isCurrent 验号——晚到旧响应静默丢弃；判定只看序号不看错误类型 | 已上线 |
| M06.F01.I02 | 轮询台 | 引擎 | 前端 | startPolling：首轮立即发起按 tickMs 循环；双保险①世代验号②tick 回退（同 tick 幂等丢弃、回退视服务端重启走 resync 重置基线落地）；单轮失败不终止循环，onError 上报 | 已上线 |

### M06.F02 2D 告警面板

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M06.F02.I01 | 面板 DOM 层 | 组件 | 前端 | createTwinPanel：告警列表（alarm 上 warn 下，escapeHtml 统一转义，事件委托整行点击聚焦）+ 状态行（textContent）/FPS 写入；data-fn 锚缺失 fail-fast | 已上线 |
| M06.F02.I02 | FPS 计 | 引擎 | 前端 | createFpsMeter：frame(nowMs) 剪 1s 滑窗返回帧数即均值；时刻由调用方注入，确定性可测 | 已上线 |
| M06.F02.I03 | 面板布局面 | 页面 | 前端 | style.css：左 300px 侧栏+右 3D 撑满、整页无滚动条；告警红黄徽标对位 stateColors 同族色（色值真源仍在 twin.json） | 已上线 |

### M06.F03 总装与交互

| 子项 ID | 名称 | 类型 | 交付 | 说明 | 状态 |
|---|---|---|---|---|---|
| M06.F03.I01 | bootOnce 装配线 | 组件 | 前端 | main.ts：scenario 先行→全仓唯一 WebGLRenderer→场景/特效/composer（装配后即断言链序）→轮询接线→首帧总览；失败全页错误态可重试，重试先 dispose 上一会话不留孤儿轮询/循环 | 已上线 |
| M06.F03.I02 | 点选与告警推镜 | 组件 | 前端 | raycast 命中 device 聚焦工位（面板点击复用同函数）；alarm 工位首次出现自动推镜（已聚焦集合防重复）；清警 clearGrade 全回落防两面说谎 | 已上线 |
| M06.F03.I03 | 渲染循环与自适应 | 组件 | 前端 | rAF 循环：CameraRig 阻尼推镜 + 扫描时钟 + FPS 计 + composer.render()，dt 钳 0.1 防后台切回跳位；resize 同步 camera/renderer/composer 三方尺寸 | 已上线 |
