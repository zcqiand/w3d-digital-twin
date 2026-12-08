// twinPanel——2D 面板 DOM 层（Task 9）：告警列表（alarm 在上 warn 在下）+ 状态行 +
// FPS 显示 + 总览按钮接线。骨架正本在 index.html（测试直读同文件注入 jsdom，
// 不持第二份 markup 防漂移）；本件只做锚点查询（缺失 fail-fast）+ 事件委托 + DOM 写入
// （qcPanel 同分工）。告警列表 innerHTML 内插服务端字符串（工位名/ID 来自 twin.json/
// 后端快照）前统一 escapeHtml——注入样串不得有标签存活；状态行/FPS 走 textContent
// （天然免转义）。交互锚 data-fn：twin-alerts / twin-status / twin-fps / twin-overview
// / twin-scene——测试与回归锚，勿改字符串。

import type { AlertedStation } from '../scene/colorMap.js';

/** HTML 转义：告警行 innerHTML 内插服务端字符串前的统一防线（asset-qc 同款单一实现） */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** 告警行排序秩：alarm 在上 warn 在下（同秩保持原序——Array.prototype.sort 稳定） */
function alertRank(state: AlertedStation['state']): number {
  return state === 'alarm' ? 0 : 1;
}

/** 徽标文案值表（面板呈现面，非数据面） */
const BADGE_TEXT: Record<AlertedStation['state'], string> = { alarm: '告警', warn: '预警' };

export interface TwinPanelHooks {
  /** 告警行点击（事件委托）：上报工位 ID，聚焦推镜归编排层（main.ts，与 raycast 复用同函数）。 */
  onFocusStation(stationId: string): void;
  /** 总览按钮点击。 */
  onOverview(): void;
}

export interface TwinPanel {
  /** 告警清单落盘：alarm 行在前 warn 行在后，行含工位名+状态徽标，整行可点击聚焦。 */
  setAlerts(alerts: readonly AlertedStation[], nameOf: (id: string) => string): void;
  /** 状态行文案（tick/轮询态）；isError=true 加错误配色。textContent 写入天然免转义。 */
  setStatus(message: string, isError?: boolean): void;
  /** FPS 显示（1s 窗口均值，由 createFpsMeter 产出）。 */
  setFps(fps: number): void;
}

/**
 * FPS 计（纯逻辑可测面）：frame(nowMs) 记一帧并剪出 1s 窗口外旧帧，返回窗口内帧数
 * ——窗口恰 1s，帧数即 FPS 均值（60fps → 窗口内 ~60 帧）。时刻由调用方注入
 * （rAF 时间戳/performance.now），本件不触 Date.now——确定性可测。
 */
export interface FpsMeter {
  frame(nowMs: number): number;
}

export function createFpsMeter(windowMs: number = 1000): FpsMeter {
  let stamps: number[] = [];
  return {
    frame(nowMs: number): number {
      stamps.push(nowMs);
      const cutoff = nowMs - windowMs;
      stamps = stamps.filter((t) => t > cutoff);
      return stamps.length;
    },
  };
}

export function createTwinPanel(root: ParentNode, hooks: TwinPanelHooks): TwinPanel {
  // data-fn 锚是交互契约，勿改字符串
  const alertsBoxOrNull = root.querySelector<HTMLDivElement>('[data-fn="twin-alerts"]');
  const statusOrNull = root.querySelector<HTMLElement>('[data-fn="twin-status"]');
  const fpsOrNull = root.querySelector<HTMLElement>('[data-fn="twin-fps"]');
  const overviewOrNull = root.querySelector<HTMLButtonElement>('[data-fn="twin-overview"]');
  if (
    alertsBoxOrNull === null ||
    statusOrNull === null ||
    fpsOrNull === null ||
    overviewOrNull === null
  ) {
    throw new Error('面板构建失败：index.html 骨架锚缺失（twin-alerts/twin-status/twin-fps/twin-overview）');
  }
  // 起别名钉死非空型供闭包使用（main.ts #app 判空同手法，不用非空断言）
  const alertsBox: HTMLDivElement = alertsBoxOrNull;
  const statusField: HTMLElement = statusOrNull;
  const fpsField: HTMLElement = fpsOrNull;
  const overviewButton: HTMLButtonElement = overviewOrNull;

  overviewButton.addEventListener('click', () => hooks.onOverview());
  // 告警列表事件委托：容器固定、行集随快照重建，委托一处挂接（qcPanel 同款）
  alertsBox.addEventListener('click', (event) => {
    const row = (event.target as Element).closest<HTMLElement>('[data-station-id]');
    if (row !== null) {
      hooks.onFocusStation(row.dataset.stationId ?? '');
    }
  });

  return {
    setAlerts(alerts, nameOf) {
      if (alerts.length === 0) {
        alertsBox.innerHTML = '<p class="twin-alerts-empty">全线正常——无告警工位</p>';
        return;
      }
      const sorted = [...alerts].sort((a, b) => alertRank(a.state) - alertRank(b.state));
      alertsBox.innerHTML = sorted
        .map((alert) => {
          // 工位名/ID 全部经 escapeHtml（服务端字符串不直插 innerHTML）
          const name = escapeHtml(nameOf(alert.id));
          const badge = BADGE_TEXT[alert.state];
          const cls = alert.state === 'alarm' ? 'is-alarm' : 'is-warn';
          return (
            `<button type="button" class="twin-alert-row ${cls}"` +
            ` data-station-id="${escapeHtml(alert.id)}" title="聚焦工位 ${name}">` +
            `<span class="twin-alert-name">${name}</span>` +
            `<span class="twin-alert-badge">${badge}</span>` +
            '</button>'
          );
        })
        .join('');
    },
    setStatus(message, isError = false) {
      statusField.textContent = message;
      statusField.classList.toggle('is-error', isError);
    },
    setFps(fps) {
      fpsField.textContent = `${fps} FPS`;
    },
  };
}
