import './style.css';

import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import type { ShaderMaterial } from 'three';
import { fetchScenario, fetchState } from './api/twinClient.js';
import { applyTickState } from './scene/colorMap.js';
import { buildStations } from './scene/sceneBuilder.js';
import type { StationRig } from './scene/sceneBuilder.js';
import { CameraRig } from './render/cameraRig.js';
import { createComposer } from './render/composer.js';
import { applyGrade, clearGrade, makeEdgeHighlightMaterial, tickTime } from './render/fx.js';
import { startPolling } from './ui/twinGuard.js';
import { createFpsMeter, createTwinPanel } from './ui/twinPanel.js';
import type { TwinPanel } from './ui/twinPanel.js';

// 总装线（Task 9）——T5-T8 全接线：twinClient 数据面 → sceneBuilder+colorMap 视觉地基
// → CameraRig 推镜 → fx+composer 后处理 → twinGuard 轮询双守卫 → twinPanel 2D 面。
// 装配顺序（ch21 正典）：rendererFactory（全仓唯一 new THREE.WebGLRenderer，内联本线）
// → composer → 装配后立刻 assertChainOrder() → 渲染循环 composer.render()。
// boot 失败全页错误态可重试（bootOnce 全 catch；重试先 dispose 上一会话不留孤儿轮询/循环）。
// 本文件是浏览器装配面（真 WebGL），不进 jsdom——可测纯逻辑全在 ui/ twinGuard/twinPanel。

const appOrNull = document.querySelector<HTMLDivElement>('#app');
if (appOrNull === null) {
  throw new Error('初始化失败：index.html 缺少 #app 挂载点');
}

function requireElement<T extends Element>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (el === null) {
    throw new Error(`初始化失败：index.html 缺少锚 ${selector}`);
  }
  return el;
}

/** 一次成功 boot 的会话面：交互入口 + 资源归还（重试/卸载全走 dispose） */
interface TwinSession {
  focusStation(stationId: string): void;
  focusOverview(): void;
  dispose(): void;
}

let session: TwinSession | null = null;

const bootOverlay = requireElement<HTMLDivElement>('[data-fn="twin-boot"]');
const bootMessage = requireElement<HTMLParagraphElement>('[data-fn="twin-boot-message"]');
const bootRetry = requireElement<HTMLButtonElement>('[data-fn="twin-boot-retry"]');

// 面板骨架锚在 index.html（静态），面板会话前建一次；hooks 经 session 间接层转发，
// boot 重试换会话不需要重挂面板监听
const panel: TwinPanel = createTwinPanel(document, {
  onFocusStation: (stationId) => session?.focusStation(stationId),
  onOverview: () => session?.focusOverview(),
});

async function startSession(): Promise<TwinSession> {
  // 数据面先行：scenario 拿不到（断链/坏配置）直接抛——bootOnce 全页错误态可重试
  const scenario = await fetchScenario();
  const sceneHost = requireElement<HTMLDivElement>('[data-fn="twin-scene"]');
  const nameById = new Map(scenario.stations.map((st) => [st.id, st.name]));

  const width = sceneHost.clientWidth > 0 ? sceneHost.clientWidth : window.innerWidth;
  const height = sceneHost.clientHeight > 0 ? sceneHost.clientHeight : window.innerHeight;

  // 全仓唯一 new THREE.WebGLRenderer（rendererFactory 归本装配线内联）
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(width, height);
  sceneHost.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#14141f');
  scene.add(new AmbientLight(0xffffff, 0.7));
  const sun = new DirectionalLight(0xffffff, 1.4);
  sun.position.set(12, 22, 10);
  scene.add(sun);

  const camera = new PerspectiveCamera(60, width / height, 0.1, 300);
  camera.position.set(16, 14, 16);
  camera.lookAt(0, 0.9, 0);

  const rigs = buildStations(scene, scenario);
  const rig = new CameraRig(camera, scenario.camera.padding); // padding 真值从 scenario 读入

  // ch21 同构特效接线：每工位独立边缘高亮材质，sceneBuilder 的 MeshStandardMaterial
  // 整体替换为 shader 材质——uBaseColor 跟随状态基色（ShaderMaterial 无 .color，
  // 原 paint 路径不可再走，setBaseColor 改道 uniform）；warn/alarm 由 applyGrade 点亮
  const materials = new Map<string, ShaderMaterial>();
  const shaderRigs = new Map<string, StationRig>();
  for (const station of rigs.values()) {
    const mat = makeEdgeHighlightMaterial({ baseColor: scenario.stateColors.idle });
    // 五 uniform 由 makeEdgeHighlightMaterial 齐备产出（fx.ts requireUniform 同锚），非空断言安全
    mat.uniforms.uScanSpeed!.value = scenario.fx.scanSpeed;
    station.device.material = mat;
    materials.set(station.id, mat);
    shaderRigs.set(station.id, {
      ...station,
      setBaseColor: (hex: string) => {
        (mat.uniforms.uBaseColor!.value as { set(hex: string): void }).set(hex);
      },
    });
  }

  const composer = createComposer(renderer, scene, camera, scenario.fx);
  composer.composer.setPixelRatio(renderer.getPixelRatio());
  composer.assertChainOrder(); // 装配后立刻链序断言（ch21 正典：错序即崩，不留假绿链）

  function focusStation(stationId: string): void {
    const station = rigs.get(stationId);
    if (station === undefined) return;
    rig.focusBox(new Box3().setFromObject(station.group));
  }

  // T7 裁定：union 归装配侧——全场景盒在此合成单盒再交 focusOverview
  function focusOverview(): void {
    const box = new Box3();
    for (const station of rigs.values()) {
      box.union(new Box3().setFromObject(station.group));
    }
    rig.focusOverview(box);
  }

  // raycast 命中 device mesh → 聚焦该工位（告警行点击经 panel hooks 复用同函数）
  const raycaster = new Raycaster();
  const pointerNdc = new Vector2();
  function onScenePointer(event: PointerEvent): void {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(
      [...shaderRigs.values()].map((st) => st.device),
      false,
    );
    const hit = hits.find((h) => typeof h.object.userData.stationId === 'string');
    if (hit !== undefined) {
      focusStation(hit.object.userData.stationId as string);
    }
  }
  renderer.domElement.addEventListener('pointerdown', onScenePointer);

  function onResize(): void {
    const w = sceneHost.clientWidth > 0 ? sceneHost.clientWidth : window.innerWidth;
    const h = sceneHost.clientHeight > 0 ? sceneHost.clientHeight : window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.composer.setSize(w, h);
  }
  window.addEventListener('resize', onResize);

  // 轮询双守卫接线 + 告警面：基色刷全线 → 告警工位点亮边缘特效（清警回落 boost=0）
  // → 面板清单/状态行 → 首帧总览一次 → alarm 工位首次出现自动推镜
  // （已聚焦集合防重复——幂等纪律；会话期不除名：清警复警不二次打扰取景）
  const autoFocused = new Set<string>();
  const litStations = new Set<string>();
  let overviewOnce = false;
  panel.setStatus('连接中…');
  const polling = startPolling(
    () => fetchState(),
    (tick) => {
      const alerted = applyTickState(shaderRigs, tick, scenario);
      const alertedIds = new Set(alerted.map((a) => a.id));
      for (const alert of alerted) {
        const mat = materials.get(alert.id);
        if (mat !== undefined) {
          applyGrade(mat, alert.state, scenario.fx, scenario.stateColors);
          litStations.add(alert.id);
        }
      }
      for (const id of [...litStations]) {
        if (!alertedIds.has(id)) {
          const mat = materials.get(id);
          if (mat !== undefined) {
            // 清警须全回落（clearGrade）：scan 项 uEdgeColor*scan*SCAN_TINT 不受 boost
            // 门控，只清 boost 会残留警色扫描带——面板已清、3D 还在闪=两面说谎
            clearGrade(mat, scenario.fx, scenario.stateColors);
          }
          litStations.delete(id);
        }
      }
      panel.setAlerts(alerted, (id) => nameById.get(id) ?? id);
      panel.setStatus(`tick ${tick.tick} · 轮询中`);
      if (!overviewOnce) {
        overviewOnce = true;
        focusOverview(); // 首帧总览定场，此后告警/点击各自推镜
      }
      for (const alert of alerted) {
        if (alert.state === 'alarm' && !autoFocused.has(alert.id)) {
          autoFocused.add(alert.id);
          focusStation(alert.id);
        }
      }
    },
    scenario.sim.tickMs,
    (err) => panel.setStatus(`轮询异常：${err instanceof Error ? err.message : String(err)}`, true),
  );

  // 渲染循环：CameraRig 阻尼推镜 + 扫描时钟 + FPS 计 + composer.render()
  const fpsMeter = createFpsMeter();
  let rafId = 0;
  let lastMs = performance.now();
  const loop = (nowMs: number): void => {
    const dt = Math.min((nowMs - lastMs) / 1000, 0.1); // dt 钳制：后台切回大 dt 不跳位
    lastMs = nowMs;
    rig.update(dt);
    for (const mat of materials.values()) {
      tickTime(mat, dt);
    }
    panel.setFps(fpsMeter.frame(nowMs));
    composer.composer.render();
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  return {
    focusStation,
    focusOverview,
    dispose(): void {
      polling.stop();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onScenePointer);
      composer.dispose();
      scene.traverse((obj) => {
        const mesh = obj as { geometry?: { dispose(): void } };
        mesh.geometry?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

function showBootError(err: unknown): void {
  bootMessage.textContent = err instanceof Error ? err.message : String(err);
  bootOverlay.hidden = false;
}

/** bootOnce 全 catch：任何失败落全页错误态（覆盖层），重试按钮重跑整条装配线 */
async function bootOnce(): Promise<void> {
  session?.dispose();
  session = null;
  bootOverlay.hidden = true;
  try {
    session = await startSession();
  } catch (err) {
    showBootError(err);
  }
}

bootRetry.addEventListener('click', () => {
  void bootOnce();
});

void bootOnce();
