# w3d-digital-twin 軽量デジタルツイン台

[English](README.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | 日本語

xr-know-023 書籍付属のケースリポジトリ（書籍4 ch28）：生産ライン向けの軽量デジタルツイン台 — バックエンドの tick シミュレータがデータを送り、
フロントエンドの 3D 生産ラインビューがリアルタイム着色＋アラート連動を行う。
フロントエンドは vanilla TS + Vite + Three.js（ch1 テンプレート土台）、バックエンドは Node 22 + Fastify
（mulberry32 の決定論 tick シミュレータ、AI 面を一切持たない — 兄弟リポジトリ asset-qc のデュアルエンジン形態と異なる）。

## ポート値一覧

- フロントエンド：dev vite 5810／prod web 5317、`https://wtwin.xiangru.uk`
- バックエンド：dev api 8810／prod api 5417（`APP_PORT` 環境変数、必須・fail-fast。唯一の env キー）
- dev プロキシ：vite の `server.proxy` が `/api` を `http://127.0.0.1:8810` に転送。フロントエンドは同源相対パスのみを書く

## 3 層アーキテクチャ

```text
データ層    backend/  Fastify API + tick シミュレータ（mulberry32 の決定論的グレーディング。(seed, tick) の純関数）；
           数値の唯一の権威 = backend/data/twin.json（seed/tickMs/ワークステーションレイアウト/状態色表/グレーディング閾値/
           fx パラメータ/カメラ padding はすべてここにあり、コード側の再定義はゼロ。起動時に fail-fast 検証して読み込む）
ビジュアル層 frontend/src/scene + render
           ワークステーションのプログラム的で決定論的な組み立て（sceneBuilder、乱数源ゼロ）→ 状態 4 色のベースカラー（colorMap）；
           ch21 §21.1 同型エフェクト：エッジフレスネル + スキャンリングの一式 GLSL。warn/alarm の段階分けは uniform のみを動かす
           （uEdgeColor は色表を読む／uEdgeBoost は段階内補間）；ポストプロセスチェーン
           RenderPass→UnrealBloomPass→OutputPass の鎖順はランタイムでアサート（ch21 §21.2）；
           ch7 §7.3 定番の 5 ステップフレーミング CameraRig + ダンプ付きカメラプッシュ
インタラクション層 frontend/src/ui + api
           twinClient（3 エンドポイントクライアント、エラー正規化）→ twinGuard のポーリング二重保険
           （世代番号ガード + tick 逆行ガード。間隔 = sim.tickMs = 2000）→ twinPanel の 2D パネル
           （アラート一覧は alarm が上・warn が下／状態行／FPS 計は 1 秒窓の平均／全体ビューボタン）；
           raycast でのワークステーションクリックフォーカス + アラート行クリックは同じフォーカス関数を再利用 + alarm 初出現で自動カメラプッシュ
           （フォーカス済みセットで重複防止、冪等）
```

## 決定論シミュレーション（データ層の契約）

- 乱数の単一ソース = mulberry32（`(seed, tick, stationIndex)` の純関数。Math.imul の 32 ビット整数でプラットフォーム横断の
  ビット単位一致）；シミュレーション面への `Math.random` / `Date.now` は禁止（bootAt の壁時計は currentTick の換算にのみ使用）。
- **同 seed 同 tick は必ず同スナップショット**：metrics と state の自己整合はシミュレータの性質により釘付け（テストあり）。
- シナリオの釘付けは seed=20428：最初の 201 tick（約 7 分）以内に warn/alarm が必ず出現（spike 確率は余裕あり）。
  デモで待つ必要がない。
- グレーディング判定はリテラルゼロ：閾値はすべて `twin.json.grading` を読む（idleUnder=20／warn loadOver=80、
  tempOver=70／alarm loadOver=95、tempOver=85）。判定順序は alarm > warn > idle（load<idleUnder）> running で釘付け。
- シミュレーション形状パラメータ（ドリフト周期／スパイク確率と振幅／ベースライン分位）は「builder が実装詳細として
  自ら決める面」で、`simulator.ts` の定数＋コメントに置く。釘付けシナリオを満たさない場合はまずここを調整する。
  **twin.json の値テーブルは動かさないこと。**

## API（エラー形状ファミリーは `{error:{code,message}}` に統一）

| エンドポイント | 説明 |
| --- | --- |
| `GET /api/health` | `{"ok":true,"mode":"digital-twin"}`（ファミリーの存活確認契約） |
| `GET /api/state` | リアルタイムスナップショット `{tick, stations:[{id,name,state,metrics:{load,temp}}]}`。`no-store`（ポーリング面でのキャッシュ禁止） |
| `GET /api/scenario` | twin.json を検証して全文（response schema を付けない — fast-json-stringify が素の object を平たん化してフィールドを落とすため。schema なしでそのまま全文をシリアライズして保持） |

未知ルートの 404 とフレームワーク既定エラーはすべてファミリー形状に正規化（ステータスコードは保持）。契約ドリフトの
真のガードは routes-twin.test.ts / health.test.ts の深い等価アサートであり、schema だけを信用しないこと。

## よく使うコマンド

```bash
# リポジトリルートの workspaces 単一ロック（npm ci はルートで 1 回だけ実行。各面は -w フィルタでコマンド実行）
npm ci

# フロントエンド（frontend/）
npm run dev        # vite dev server、ポート 5810
npm run build      # tsc && vite build
npm test           # vitest run（純粋ロジック + jsdom DOM のみテスト。WebGL シーンの偽テストは書かない）

# バックエンド（backend/）
npm run typecheck  # tsc --noEmit
npm test           # vitest run

# dev 同時起動（バックエンド api 8810 + フロントエンド vite 5810、ターミナル 2 つで各 1 つ）
# バックエンド起動（APP_PORT 必須、fail-fast でフォールバック禁止）——PowerShell：
$env:APP_PORT='8810'; npm run dev   # tsx watch src/server.ts
# bash の 2 形式（backend/ 内で直接実行、またはリポジトリルートの workspace 形式）：
APP_PORT=8810 npm run dev
APP_PORT=8810 npm run dev:api
# フロントエンド（frontend/、またはリポジトリルートで npm run dev:web）：
npm run dev
```

## 存活確認コマンド

```bash
# dev（api 8810 起動後）
curl http://127.0.0.1:8810/api/health
# → {"ok":true,"mode":"digital-twin"}

# prod（tag push で公開後）
curl https://wtwin.xiangru.uk/api/health
# → {"ok":true,"mode":"digital-twin"}。web の存活確認 = https://wtwin.xiangru.uk/ が 200 を返す
```

## デプロイ（prod：tag push → 2 コンテナ）

- デプロイ 5 点セット：`backend/Dockerfile`、`frontend/Dockerfile`、`.github/workflows/ci.yml`、
  `deploy/w3d-digital-twin.sh`、`deploy/nginx-vps.conf.example`
- tag push（規約 `v<MAJOR>.<MINOR>.<PATCH>-<YYYYMMDD>`、`git push --tags` 禁止）→ CI が 2 イメージを build & push
  `w3d-digital-twin-api` / `w3d-digital-twin-web` → VPS がコンテナを起動 → 存活確認は各 120 秒
- prod 形態：web 静的コンテナ（コンテナ内 :80 → ホスト 5317）+ api コンテナ（tsx で TS を直接実行、`APP_PORT`=5417、
  host=container の 1 層）。nginx vhost `wtwin.xiangru.uk` は 1 ドメインでデュアル upstream
  （`/` → web、`/api/` → api）
- env-file は**単一キー**：`APP_PORT=5417`（本リポジトリは純決定論シミュレーションで LLM 4 キーなし — asset-qc の
  5 キーと異なる）。secret 依存なし。GitHub Secrets は 5 点（ファミリー 5 点と同源、`LLM_API_KEY` なし）
- データボリュームなし（ツインの権威データ twin.json は api イメージに焼き込み済み）

## 公開受け入れチェックリスト（結合試験。dev api 8810 + vite 5810 を同時起動）

1. **データ取り込み**（ポーリングスナップショット比較で seed をリプレイ）：起動後、フロントエンドの状態行に
   `tick N · ポーリング中` が表示され 2 秒ごとに進む；`curl http://127.0.0.1:8810/api/state` で tick T 時点の各ワークステーションの
   metrics を記録し、サーバを再起動（bootAt がリセットされ tick はゼロに戻る）してから同じ番号の tick のスナップショットを
   再記録 — 同 seed 同 tick の 2 つのスナップショットは工位ごとの metrics が完全に一致（(seed, tick) の純関数の
   リプレイ性質）。シナリオ釘付けの検証：連続観察 ≤201 tick（約 7 分）でアラート一覧に必ず非空が出現（warn または alarm 行）。
2. **着色の正しさ**（4 状態着色の目視 + scenario 表との突合）：ページを開き、`backend/data/twin.json` の `stateColors`
   4 色表と照らして 3D ワークステーションのベースカラーを目視確認 — running `#2e7d32`（緑）／idle `#9e9e9e`（灰）／warn `#f9a825`
   （暖黄）／alarm `#c62828`（赤）。パネルのアラート行の集合は 3D の点灯中ワークステーションと一対一対応（alarm 行が上、warn 行が下）。
3. **アラート連動**（アラート行クリック + 自動カメラプッシュ + ハイライト段階分け）：①パネルのアラート行をクリック →
   カメラが当該ワークステーションへダンプ付きでプッシュ；②新しい alarm ワークステーションは初出現時に自動カメラプッシュ、かつ冪等 —
   警報解除後の再発警では 2 回目のプッシュをしない；③ハイライト段階分けの目視：warn は暖黄の低輝度
   （uEdgeBoost=edgeBoost×0.6）、alarm は赤の高輝度（×1.0）、スキャンリングは `fx.scanSpeed` に従って上昇；
   ④アラート消退後、ワークステーションは中性ベースカラーに戻り、警報色のスキャン帯の残留なし（clearGrade で完全に戻る —
   パネルは消えたのに 3D が点滅し続ける＝両面が嘘をついている状態）。
4. **性能**（FPS 計の読み取り閾値。ch23 のボトルネック分析口径）：連続操作（全体ビュー⇄フォーカスカメラプッシュ +
   ポーリング再着色の同時実行）で、パネルの FPS 計（1 秒窓平均）が ≥30 FPS を読み取る。閾値を下回った場合は ch23 の
   ボトルネック分析口径で位置特定（まずポストプロセスチェーンの解像度/pixelRatio、次に draw call のバッチ化）。
   チューニングで動かすのは GLSL の手触り定数と fx パラメータのみで、契約面は動かさない。

## 原稿への書き戻し基準

原稿 ch28 はツインデータについて「決定論的シードで駆動され、リプレイ可能」と述べている — 本リポジトリの
`backend/src/twin/simulator.ts` がそのシミュレータのケースリポジトリ先行版である：mulberry32 単一ソース、(seed, tick) の
純関数、ダブルランでビット単位一致（回帰テストあり）。原稿の印刷前にシミュレータの形態が変わった場合は、
本リポジトリの実装を正として書き戻す。

## 規律

決定論ハード契約（シミュレーション面で `Math.random()`/`Date.now()` 禁止。同 seed 同 tick で同スナップショット）、
数値の唯一の権威は `backend/data/twin.json`（コード側の再定義ゼロ、判定チェーンのリテラルゼロ）、
バージョン固定（`version-lock.json` がリポジトリ内の真の情報源。正確な 3 段で `^`/`~` なし）、npm は常に npmmirror、
`APP_PORT` は fail-fast でフォールバック禁止（唯一の env キー）、TDD、疑似コードゼロ — 全量の鉄律は `CLAUDE.md` 参照。
