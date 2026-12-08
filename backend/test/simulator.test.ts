import { describe, expect, it } from 'vitest';
import { loadTwinConfig } from '../src/twin/config.js';
import { createSimulator, type TickState } from '../src/twin/simulator.js';
import type { TwinConfig } from '../src/twin/types.js';

// tick 模拟器确定性契约（brief 钉死面）：stateAt 纯函数于 (seed, tick)——双拍深等、
// 全序列重放深等、异 seed 序列不同、情节钉（ticks 0..200 必现 warn+alarm）、
// tick<0 throw、分级正确性 spy（判定全读 cfg.grading，测试侧零阈值字面量副本）。

const cfg: TwinConfig = loadTwinConfig();
const REPLAY_TICKS = 50; // ②重放窗口 0..50
const PLOT_TICKS = 200; // ④情节钉扫描窗口 0..200（brief 钉死值）

describe('simulator 确定性', () => {
  it('① stateAt(42) 双拍深等：同 seed 同 tick 必同', () => {
    const a = createSimulator(cfg);
    const b = createSimulator(cfg);
    expect(a.stateAt(42)).toEqual(b.stateAt(42));
  });

  it('② stateAt(0..50) 全序列重放深等：逐 tick 重算 vs 首次缓存', () => {
    const first = createSimulator(cfg);
    const cache: TickState[] = [];
    for (let t = 0; t <= REPLAY_TICKS; t++) cache.push(first.stateAt(t));
    const replay = createSimulator(cfg);
    for (let t = 0; t <= REPLAY_TICKS; t++) {
      expect(replay.stateAt(t)).toEqual(cache[t]);
    }
  });

  it('③ 不同 seed → 序列不同：0..50 内至少一 tick 任一工位 metrics 不等', () => {
    const cfgB: TwinConfig = { ...cfg, sim: { ...cfg.sim, seed: cfg.sim.seed + 1 } };
    const a = createSimulator(cfg);
    const b = createSimulator(cfgB);
    let diverged = false;
    for (let t = 0; t <= REPLAY_TICKS && !diverged; t++) {
      const sa = a.stateAt(t);
      const sb = b.stateAt(t);
      for (let i = 0; i < sa.stations.length; i++) {
        const ma = sa.stations[i]!.metrics;
        const mb = sb.stations[i]!.metrics;
        if (ma.load !== mb.load || ma.temp !== mb.temp) {
          diverged = true;
          break;
        }
      }
    }
    expect(diverged).toBe(true);
  });
});

describe('simulator 情节钉', () => {
  it('④ seed=20428 ticks 0..200 必现 ≥1 alarm 与 ≥1 warn 工位', () => {
    const sim = createSimulator(cfg);
    let alarm = 0;
    let warn = 0;
    for (let t = 0; t <= PLOT_TICKS; t++) {
      for (const st of sim.stateAt(t).stations) {
        if (st.state === 'alarm') alarm++;
        if (st.state === 'warn') warn++;
      }
    }
    expect(alarm).toBeGreaterThanOrEqual(1);
    expect(warn).toBeGreaterThanOrEqual(1);
  });
});

describe('simulator 边界与分级', () => {
  it('⑤ stateAt(-1) throw', () => {
    const sim = createSimulator(cfg);
    expect(() => sim.stateAt(-1)).toThrow();
  });

  it('⑥ 分级正确性 spy：load/temp 超 alarm 阈值 ⇒ state=alarm（全序列性质断言）', () => {
    const sim = createSimulator(cfg);
    for (let t = 0; t <= PLOT_TICKS; t++) {
      for (const st of sim.stateAt(t).stations) {
        const { load, temp } = st.metrics;
        const { grading } = cfg;
        // 阈值零字面量：全读 cfg.grading（与实现同源，漂移即红）
        if (load > grading.alarm.loadOver || temp > grading.alarm.tempOver) {
          expect(st.state).toBe('alarm');
        } else if (load > grading.warn.loadOver || temp > grading.warn.tempOver) {
          expect(st.state).toBe('warn');
        } else if (load < grading.idleUnder) {
          expect(st.state).toBe('idle');
        } else {
          expect(st.state).toBe('running');
        }
      }
    }
  });

  it('⑦ currentTick 语义：floor((now-bootAt)/tickMs)，now 早于 bootAt 钳 0（计划 T4 非负保证）', () => {
    const sim = createSimulator(cfg);
    const now = Date.now();
    expect(sim.currentTick(now)).toBe(0);
    expect(sim.currentTick(now + 2 * cfg.sim.tickMs + 1)).toBe(2);
    expect(sim.currentTick(now - 60_000)).toBe(0);
  });
});
