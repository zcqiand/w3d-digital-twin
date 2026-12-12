# w3d-digital-twin 輕量數字孿生臺

[English](README.md) | [简体中文](README.zh-CN.md) | 繁體中文 | [日本語](README.ja.md)

xr-know-023 書配套案例倉（書四 ch28）：產線輕量數字孿生臺——後端 tick 模擬器推資料，
前端 3D 產線檢視實時著色 + 告警聯動。
前端 vanilla TS + Vite + Three.js（ch1 模板底座），後端 Node 22 + Fastify
（mulberry32 確定性 tick 模擬器，純無 AI 面——區別於兄弟倉 asset-qc 的雙引擎形狀）。

## 值表

- 前端：dev vite 5810 / prod web 5317，`https://wtwin.xiangru.uk`
- 後端：dev api 8810 / prod api 5417（`APP_PORT` 環境變數，fail-fast 必填，唯一 env 鍵）
- dev 代理：vite `server.proxy` 把 `/api` 轉發到 `http://127.0.0.1:8810`，前端只寫同源相對路徑

## 三層架構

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

## 確定性模擬（資料層契約）

- 隨機數單源 = mulberry32（純函式於 `(seed, tick, stationIndex)`，Math.imul 32 位整型
  跨平臺逐位一致）；禁 `Math.random` / `Date.now` 進模擬面（bootAt 牆鍾只服務
  currentTick 換算）。
- **同 seed 同 tick 必同快照**：metrics 與 state 自洽由模擬器性質釘死（測試在案）。
- 情節釘 seed=20428：前 201 tick（≈7 分鐘）內 warn/alarm 必現（spike 機率餵飽），
  演示不用等。
- 分級判定零字面量：閾值全讀 `twin.json.grading`（idleUnder=20 / warn loadOver=80
  tempOver=70 / alarm loadOver=95 tempOver=85）；判定次序釘死
  alarm > warn > idle（load<idleUnder）> running。
- 模擬形狀引數（漂移週期/尖峰機率與幅度/基線分位）是「builder 實現細節自定面」，
  落 `simulator.ts` 常量並註釋；情節釘不滿足時優先調這裡，**禁動 twin.json 值表**。

## API（錯誤形狀家族統一 `{error:{code,message}}`）

| 端點 | 說明 |
| --- | --- |
| `GET /api/health` | `{"ok":true,"mode":"digital-twin"}`（家族探活契約） |
| `GET /api/state` | 實時快照 `{tick, stations:[{id,name,state,metrics:{load,temp}}]}`，`no-store`（輪詢面禁快取） |
| `GET /api/scenario` | twin.json 校驗後全文（不掛 response schema——fast-json-stringify 裸 object 展平丟欄位，無 schema 即原樣序列化全文保真） |

未知路由 404 與框架預設錯誤一律歸一家族形狀（狀態碼保真）；契約漂移的真正護欄是
routes-twin.test.ts / health.test.ts 的深等斷言，勿只信 schema。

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

## 部署（prod：tag push → 雙容器）

- 部署五件套：`backend/Dockerfile`、`frontend/Dockerfile`、`.github/workflows/ci.yml`、
  `deploy/w3d-digital-twin.sh`、`deploy/nginx-vps.conf.example`
- tag push（規約 `v<MAJOR>.<MINOR>.<PATCH>-<YYYYMMDD>`，禁 `git push --tags`）→ CI build & push 雙映象
  `w3d-digital-twin-api` / `w3d-digital-twin-web` → VPS 拉起容器 → 探活各 120s
- prod 形態：web 靜態容器（容器內 :80 → host 5317）+ api 容器（tsx 直跑 TS，`APP_PORT`=5417，
  host=container 單層），nginx vhost `wtwin.xiangru.uk` 一域雙 upstream
  （`/` → web，`/api/` → api）
- env-file **單鍵**：`APP_PORT=5417`（本倉純確定性模擬，無 LLM 四鍵——區別於 asset-qc
  的五鍵）；無 secret 依賴，GitHub Secrets 五件（家族五件同源，無 `LLM_API_KEY`）
- 無資料卷（孿生權威資料 twin.json 已烘焙進 api 映象）

## 上線驗收清單（聯調，dev api 8810 + vite 5810 同起）

1. **資料接入**（輪詢快照比對 seed 重放）：起服後前端狀態行顯示 `tick N · 轮询中`
   且每 2s 遞進；`curl http://127.0.0.1:8810/api/state` 記下 tick T 的各工位
   metrics，停服重啟（bootAt 重置 tick 歸零）後再記同序號 tick 的快照——同 seed
   同 tick 兩次快照逐工位 metrics 完全一致（純函式於 (seed, tick) 重放性質）。
   情節釘核驗：連續觀察 ≤201 tick（≈7 分鐘），告警列表必現非空（warn 或 alarm 行）。
2. **著色正確性**（四態著色目檢 + scenario 表對照）：開啟頁面對照
   `backend/data/twin.json` 的 `stateColors` 四色表目檢 3D 工位基色——running
   `#2e7d32`（綠）/ idle `#9e9e9e`（灰）/ warn `#f9a825`（暖黃）/ alarm `#c62828`
   （紅）；面板告警行集合與 3D 亮色工位一一對應（alarm 行在上 warn 行在下）。
3. **告警聯動**（告警行點選 + 自動推鏡 + 高亮分級）：①點面板告警行 → 相機阻尼推至
   該工位；②新 alarm 工位首次出現自動推鏡，且冪等——清警復警不二次推鏡；③高亮
   分級目檢：warn 暖黃低亮（uEdgeBoost=edgeBoost×0.6）、alarm 紅高亮（×1.0），
   掃描環隨 `fx.scanSpeed` 上移；④告警消退後工位回落中性基色，無警色掃描帶殘留
   （clearGrade 全回落——面板已清 3D 還在閃=兩面說謊）。
4. **效能**（FPS 計讀數閾值，ch23 瓶頸分析口徑）：面板 FPS 計（1s 視窗均值）連續
   操作（總覽⇄聚焦推鏡 + 輪詢刷色同跑）讀數 ≥30 FPS；低於閾值按 ch23 瓶頸分析
   口徑定位（先查後處理鏈解析度/pixelRatio，再查 draw call 合批），調優只動
   GLSL 手感常量與 fx 引數，不動契約面。

## 書稿回寫口徑

書稿 ch28 稱孿生資料「由確定性種子驅動，可重放」——本倉 `backend/src/twin/simulator.ts`
即該模擬器的案例倉先行版：mulberry32 單源、純函式於 (seed, tick)、雙拍逐位一致
（迴歸測試在案）。書稿付印前如模擬器形態調整，以本倉實現為準回寫。

## 紀律

確定性硬契約（模擬面禁 `Math.random()`/`Date.now()`，同 seed 同 tick 同快照）、
數值唯一權威歸 `backend/data/twin.json`（程式碼零二次定義，判定鏈路零字面量）、
版本鎖定（`version-lock.json` 為倉內真源，精確三段無 `^`/`~`）、npm 一律 npmmirror、
`APP_PORT` fail-fast 禁兜底（唯一 env 鍵）、TDD、零虛擬碼——全量鐵律見 `CLAUDE.md`。
