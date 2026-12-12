# w3d-digital-twin Lightweight Digital Twin Console

English | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md)

Companion case repo for the xr-know-023 book (Book 4, ch28): a lightweight production-line digital twin console — the backend tick simulator pushes data,
the frontend 3D production-line view colors it in real time with alarm linkage.
Frontend: vanilla TS + Vite + Three.js (ch1 template base). Backend: Node 22 + Fastify
(mulberry32 deterministic tick simulator, a pure non-AI surface — unlike the dual-engine shape of sibling repo asset-qc).

## Port Values

- Frontend: dev vite 5810 / prod web 5317, `https://wtwin.xiangru.uk`
- Backend: dev api 8810 / prod api 5417 (`APP_PORT` env var, required, fail-fast; the only env key)
- dev proxy: the vite `server.proxy` forwards `/api` to `http://127.0.0.1:8810`; the frontend only writes same-origin relative paths

## Three-Layer Architecture

```text
Data layer   backend/  Fastify API + tick simulator (mulberry32 deterministic grading, pure function of (seed, tick));
             the single numeric authority = backend/data/twin.json (seed/tickMs/station layout/state color table/grading thresholds/
             fx parameters/camera padding all live here; zero redefinition in code, fail-fast validation at load time)
Visual layer frontend/src/scene + render
             procedural station assembly, deterministic (sceneBuilder, zero randomness) → four-state base colors (colorMap);
             ch21 §21.1 isomorphic effects: edge fresnel + scan ring in one GLSL set; warn/alarm grading only moves
             uniforms (uEdgeColor reads the color table / uEdgeBoost interpolates within grade); post-processing chain
             RenderPass→UnrealBloomPass→OutputPass with runtime assertion on chain order (ch21 §21.2);
             ch7 §7.3 canonical five-step framing CameraRig + damped camera push
Interaction layer frontend/src/ui + api
             twinClient (three-endpoint client, normalized errors) → twinGuard polling double insurance
             (generation-number guard + tick regression guard, interval = sim.tickMs = 2000) → twinPanel 2D panel
             (alarm list with alarm above and warn below / status line / FPS meter with 1s window average / overview button);
             raycast station click to focus + alarm-row click reuses the same focus function + automatic camera push on first alarm
             (focused-set dedup, idempotent)
```

## Deterministic Simulation (data-layer contract)

- Single randomness source = mulberry32 (pure function of `(seed, tick, stationIndex)`, Math.imul 32-bit integer,
  bit-identical across platforms); `Math.random` / `Date.now` are banned from the simulation surface
  (the bootAt wall clock only serves the currentTick conversion).
- **Same seed + same tick always yields the same snapshot**: the self-consistency of metrics and state is pinned by the
  simulator's nature (covered by tests).
- Scenario pinned at seed=20428: within the first 201 ticks (about 7 minutes) a warn/alarm must appear (spike probability well fed),
  so demos require no waiting.
- Zero literals in grading: thresholds are all read from `twin.json.grading` (idleUnder=20 / warn loadOver=80
  tempOver=70 / alarm loadOver=95 tempOver=85); the grading order is pinned as
  alarm > warn > idle (load<idleUnder) > running.
- Simulation shape parameters (drift period / spike probability and amplitude / baseline quantile) belong to the
  "builder implementation-detail, self-decided surface"; they live as commented constants in `simulator.ts`.
  When the pinned scenario is not met, adjust here first — **never touch the twin.json value table**.

## API (unified error-shape family `{error:{code,message}}`)

| Endpoint | Description |
| --- | --- |
| `GET /api/health` | `{"ok":true,"mode":"digital-twin"}` (family liveness contract) |
| `GET /api/state` | Live snapshot `{tick, stations:[{id,name,state,metrics:{load,temp}}]}`, `no-store` (no caching on the polling surface) |
| `GET /api/scenario` | Full twin.json after validation (no response schema attached — fast-json-stringify flattens bare objects and drops fields; without a schema the full text is serialized as-is for fidelity) |

Unknown-route 404s and framework default errors are all normalized to the family shape (status codes preserved); the real guard
against contract drift is the deep-equality assertions in routes-twin.test.ts / health.test.ts — do not rely on schemas alone.

## Common Commands

```bash
# Repo-root workspaces single lock (npm ci installs once at the repo root; each surface runs commands via -w filters)
npm ci

# Frontend (frontend/)
npm run dev        # vite dev server, port 5810
npm run build      # tsc && vite build
npm test           # vitest run (pure logic + jsdom DOM only; no fake tests for WebGL scenes)

# Backend (backend/)
npm run typecheck  # tsc --noEmit
npm test           # vitest run

# dev dual launch (backend api 8810 + frontend vite 5810, one per terminal)
# backend server start (APP_PORT required, fail-fast, no fallback) — PowerShell:
$env:APP_PORT='8810'; npm run dev   # tsx watch src/server.ts
# bash, two forms (run inside backend/, or the repo-root workspace form):
APP_PORT=8810 npm run dev
APP_PORT=8810 npm run dev:api
# frontend (frontend/, or repo-root npm run dev:web):
npm run dev
```

## Liveness Checks

```bash
# dev (after api 8810 is up)
curl http://127.0.0.1:8810/api/health
# → {"ok":true,"mode":"digital-twin"}

# prod (after going live on tag push)
curl https://wtwin.xiangru.uk/api/health
# → {"ok":true,"mode":"digital-twin"}; web liveness = https://wtwin.xiangru.uk/ returns 200
```

## Deployment (prod: tag push → dual containers)

- Deployment five-piece set: `backend/Dockerfile`, `frontend/Dockerfile`, `.github/workflows/ci.yml`,
  `deploy/w3d-digital-twin.sh`, `deploy/nginx-vps.conf.example`
- tag push (convention `v<MAJOR>.<MINOR>.<PATCH>-<YYYYMMDD>`, no `git push --tags`) → CI builds and pushes dual images
  `w3d-digital-twin-api` / `w3d-digital-twin-web` → the VPS pulls up the containers → liveness checks, 120s each
- prod shape: web static container (container :80 → host 5317) + api container (TS run directly via tsx, `APP_PORT`=5417,
  host=container single layer); nginx vhost `wtwin.xiangru.uk` with one domain and dual upstreams
  (`/` → web, `/api/` → api)
- env-file **single key**: `APP_PORT=5417` (this repo is pure deterministic simulation, no LLM four keys — unlike asset-qc's
  five keys); no secret dependencies, GitHub Secrets five items (family five shared as-is, no `LLM_API_KEY`)
- No data volume (the twin's authoritative data twin.json is baked into the api image)

## Launch Acceptance Checklist (joint debugging: dev api 8810 + vite 5810 running together)

1. **Data ingestion** (polling snapshot comparison, seed replay): after startup the frontend status line shows `tick N · polling`
   and advances every 2s; `curl http://127.0.0.1:8810/api/state` to note each station's metrics at tick T, restart the server
   (bootAt resets, tick returns to zero), then note the snapshot at the same tick number again — with the same seed and the same
   tick, the two snapshots match station by station exactly (replay property of a pure function of (seed, tick)).
   Scenario-pin verification: continuous observation for ≤201 ticks (about 7 minutes) — the alarm list must show non-empty
   (a warn or alarm row).
2. **Coloring correctness** (four-state coloring visual check + scenario table cross-check): open the page and visually check the
   3D stations' base colors against the `stateColors` four-color table in `backend/data/twin.json` — running `#2e7d32` (green) /
   idle `#9e9e9e` (gray) / warn `#f9a825` (warm yellow) / alarm `#c62828` (red); the panel's alarm-row set corresponds one-to-one
   with the 3D lit stations (alarm rows above, warn rows below).
3. **Alarm linkage** (alarm-row click + automatic camera push + highlight grading): (1) click a panel alarm row → the camera damps
   toward that station; (2) a new alarm station automatically pushes the camera on first appearance, idempotently — clear-then-re-alarm
   does not push again; (3) highlight grading visual check: warn warm-yellow low glow (uEdgeBoost=edgeBoost×0.6), alarm red high glow
   (×1.0), scan ring moves upward per `fx.scanSpeed`; (4) after an alarm fades the station falls back to its neutral base color,
   with no leftover alarm-colored scan band (clearGrade falls back fully — the panel cleared but the 3D still flashing = the two
   surfaces are lying).
4. **Performance** (FPS meter threshold, per ch23 bottleneck analysis): with continuous operation (overview⇄focus camera pushes +
   polling recoloring running together), the panel's FPS meter (1s window average) reads ≥30 FPS; below the threshold, locate the
   bottleneck per the ch23 analysis (post-processing chain resolution/pixelRatio first, then draw-call batching), and tune only
   GLSL feel constants and fx parameters — never contract surfaces.

## Manuscript Write-Back Policy

The manuscript's ch28 says the twin data is "driven by a deterministic seed and replayable" — this repo's `backend/src/twin/simulator.ts`
is the case-repo forerunner of that simulator: single-source mulberry32, pure function of (seed, tick), double runs bit-identical
(regression test on record). If the simulator's shape changes before the manuscript goes to print, write back based on this repo's implementation.

## Discipline

Hard determinism contract (no `Math.random()`/`Date.now()` on the simulation surface; same seed + same tick = same snapshot),
the single numeric authority belongs to `backend/data/twin.json` (zero redefinition in code, zero literals in the grading chain),
version locking (`version-lock.json` is the in-repo source of truth, exact three segments, no `^`/`~`), npm always via npmmirror,
`APP_PORT` fail-fast with no fallback (the only env key), TDD, zero pseudocode — the full iron rules are in `CLAUDE.md`.
