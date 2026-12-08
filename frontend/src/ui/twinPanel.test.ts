// twinPanel 钉（Task 9，TDD）：骨架锚直读 index.html 正本注入 jsdom——
// 不持第二份 markup 防漂移（骨架唯一真源=index.html）。钉七个面：
// ①骨架锚齐备 + 缺锚 fail-fast；②告警列表 alarm 行在 warn 行前、行含工位名+徽标、
// 空清单落空态；③全部插值文本经 escapeHtml——注入 <img onerror> 样串断言无标签存活；
// ④告警行点击（子元素冒泡）事件委托触发 focus spy；⑤总览按钮触发 onOverview；
// ⑥setStatus 文案/错误配色 + 文本注入不经 innerHTML；⑦FPS 计：注入帧时间序列 →
// 1s 窗口均值、窗口外旧帧剪除、escapeHtml 四件套。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFpsMeter, createTwinPanel, escapeHtml } from './twinPanel.js';
import type { TwinPanelHooks } from './twinPanel.js';

/** index.html body 内 HTML 正本直读（骨架唯一真源，测试不持第二份 markup）。
 *  路径锚=进程 cwd（npm -w frontend 使 vitest 落在 frontend/）——vitest 变换后
 *  import.meta.url 非 file:// scheme，不可作路径锚。 */
const BODY_HTML = (() => {
  const raw = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
  const start = raw.indexOf('<body>');
  const end = raw.lastIndexOf('</body>');
  if (start < 0 || end < 0) {
    throw new Error('index.html 缺 <body>——骨架正本不可读');
  }
  return raw.slice(start + '<body>'.length, end);
})();

function mount(): void {
  document.body.innerHTML = BODY_HTML;
}

/** hooks spy：focus 记工位 ID、overview 记次数 */
function makeHooks(): TwinPanelHooks & { focused: string[]; overviews: number[] } {
  const focused: string[] = [];
  const overviews: number[] = [];
  return {
    focused,
    overviews,
    onFocusStation(id: string): void {
      focused.push(id);
    },
    onOverview(): void {
      overviews.push(1);
    },
  };
}

describe('twinPanel 面板 DOM', () => {
  beforeEach(mount);

  it('① 骨架五锚齐备，createTwinPanel 可建', () => {
    expect(() => createTwinPanel(document, makeHooks())).not.toThrow();
    for (const fn of ['twin-alerts', 'twin-status', 'twin-fps', 'twin-overview', 'twin-scene']) {
      expect(document.querySelector(`[data-fn="${fn}"]`)).not.toBeNull();
    }
  });

  it('①b 缺锚 fail-fast（骨架被破坏即显性崩，不留半瘫面板）', () => {
    document.querySelector('[data-fn="twin-fps"]')?.remove();
    expect(() => createTwinPanel(document, makeHooks())).toThrow(/锚缺失/);
  });

  it('② 告警列表：alarm 行在 warn 行前（同秩保序），行含工位名+状态徽标', () => {
    const panel = createTwinPanel(document, makeHooks());
    panel.setAlerts(
      [
        { id: 'st-05', state: 'warn' },
        { id: 'st-01', state: 'alarm' },
        { id: 'st-03', state: 'warn' },
      ],
      (id) => ({ 'st-01': '工位01-贴片', 'st-03': '工位03-检测', 'st-05': '工位05-组装' })[id] ?? id,
    );
    const rows = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-fn="twin-alerts"] [data-station-id]'),
    ];
    expect(rows.map((r) => r.dataset.stationId)).toEqual(['st-01', 'st-05', 'st-03']);
    expect(rows[0]!.textContent).toContain('工位01-贴片');
    expect(rows[0]!.querySelector('.twin-alert-badge')!.textContent).toBe('告警');
    expect(rows[1]!.querySelector('.twin-alert-badge')!.textContent).toBe('预警');
  });

  it('②b 空告警清单落空态文案（无行）', () => {
    const panel = createTwinPanel(document, makeHooks());
    panel.setAlerts([], () => 'x');
    const box = document.querySelector('[data-fn="twin-alerts"]')!;
    expect(box.textContent).toContain('全线正常');
    expect(box.querySelector('[data-station-id]')).toBeNull();
  });

  it('③ 注入样串不存活：工位名/ID 含 <img onerror> 经 escapeHtml 后无标签落地', () => {
    const panel = createTwinPanel(document, makeHooks());
    panel.setAlerts(
      [{ id: '"><img src=x onerror=alert(1)>', state: 'alarm' }],
      () => '<img src=x onerror=alert(1)>',
    );
    const box = document.querySelector('[data-fn="twin-alerts"]')!;
    expect(box.querySelectorAll('img,script')).toHaveLength(0); // 无标签存活
    expect(box.textContent).toContain('<img src=x onerror=alert(1)>'); // 字面文本可读（转义后解码）
    // data-station-id 属性不被样串截断（引号已转义）
    const row = box.querySelector('[data-station-id]');
    expect(row?.getAttribute('data-station-id')).toBe('"><img src=x onerror=alert(1)>');
  });

  it('④ 告警行点击（子元素冒泡）经事件委托触发 onFocusStation', () => {
    const hooks = makeHooks();
    const panel = createTwinPanel(document, hooks);
    panel.setAlerts([{ id: 'st-01', state: 'alarm' }], () => '工位01-贴片');
    const nameSpan = document.querySelector('[data-station-id="st-01"] .twin-alert-name')!;
    nameSpan.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(hooks.focused).toEqual(['st-01']);
  });

  it('⑤ 总览按钮点击触发 onOverview', () => {
    const hooks = makeHooks();
    createTwinPanel(document, hooks);
    const button = document.querySelector<HTMLButtonElement>('[data-fn="twin-overview"]')!;
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(hooks.overviews).toHaveLength(1);
  });

  it('⑥ setStatus 文案落位 + isError 配色切换；文本注入不经 innerHTML', () => {
    const panel = createTwinPanel(document, makeHooks());
    const status = document.querySelector('[data-fn="twin-status"]')!;
    panel.setStatus('tick 3 · 轮询中');
    expect(status.textContent).toBe('tick 3 · 轮询中');
    expect(status.classList.contains('is-error')).toBe(false);
    panel.setStatus('轮询异常：boom', true);
    expect(status.textContent).toBe('轮询异常：boom');
    expect(status.classList.contains('is-error')).toBe(true);

    panel.setStatus('<img src=x onerror=alert(1)>');
    expect(document.querySelector('[data-fn="twin-status"] img')).toBeNull();
  });
});

describe('createFpsMeter 1s 窗口均值', () => {
  it('⑦ 60fps 帧序列注入 → 1s 窗口均值 60', () => {
    const meter = createFpsMeter();
    let last = 0;
    let now = 0;
    for (let i = 0; i < 60; i++) {
      last = meter.frame(now);
      now += 16.7;
    }
    expect(last).toBe(60);
  });

  it('⑦b 窗口外旧帧剪除：1s 前的帧不计入均值', () => {
    const meter = createFpsMeter();
    meter.frame(0);
    meter.frame(10);
    expect(meter.frame(1500)).toBe(1); // 前两帧已出窗
  });

  it('⑦b-2 窗口恰在边界：帧时刻 > now-1s 才保留', () => {
    const meter = createFpsMeter();
    meter.frame(0);
    meter.frame(999);
    expect(meter.frame(1001)).toBe(2); // cutoff=1：t=0 出窗，t=999/t=1001 保留
  });
});

describe('escapeHtml 转义四件套', () => {
  it('⑦c & < > " 全转义', () => {
    expect(escapeHtml('<a href="x">&')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;');
  });
});
