// colorMap 钉（Task 6，TDD）：①四状态逐色深等（表值真源=scenario.stateColors，判定零字面量——
// 断言值全从 fixture 表读）；②表外状态 throw；③applyTickState 着色+告警清单；④未建组工位 throw。

import { describe, expect, it } from 'vitest';
import type { Group, Mesh } from 'three';
import { STATION_STATES, type Scenario, type StationState, type TickState } from '../api/twinClient.js';
import type { StationRig } from './sceneBuilder.js';
import { applyTickState, stateToColor } from './colorMap.js';

/** 表值真源镜像（=twin.json，running/idle/warn/alarm 四态） */
const STATE_COLORS = { running: '#2e7d32', idle: '#9e9e9e', warn: '#f9a825', alarm: '#c62828' };

function scenarioFixture(): Scenario {
  return {
    source: 'backend/data/twin.json',
    sim: { seed: 20480, tickMs: 2000 },
    stations: [
      { id: 'st-01', name: '下料机', position: { x: -6, z: -4 } },
      { id: 'st-02', name: '装配臂', position: { x: 0, z: -4 } },
    ],
    stateColors: STATE_COLORS,
    grading: {
      idleUnder: 15,
      warn: { loadOver: 70, tempOver: 68 },
      alarm: { loadOver: 90, tempOver: 86 },
    },
    fx: {
      scanSpeed: 1.2,
      edgeBoost: 0.6,
      bloom: { strength: 0.8, radius: 0.4, threshold: 0.85 },
    },
    camera: { padding: 1.15 },
  };
}

describe('stateToColor', () => {
  for (const state of STATION_STATES) {
    it(`封闭集内 ${state} → 表值真源`, () => {
      expect(stateToColor(state, STATE_COLORS)).toBe(STATE_COLORS[state]);
    });
  }

  it('表外状态 throw（封闭集外不设第 5 态）', () => {
    expect(() => stateToColor('expired' as StationState, STATE_COLORS)).toThrow(/表外/);
    expect(() => stateToColor('' as StationState, STATE_COLORS)).toThrow(/表外/);
  });
});

/** 最小 rig 假体：colorMap 只触 setBaseColor，着色落 painted 登记簿 */
function makeRigs(painted: Map<string, string>, ids: string[]): Map<string, StationRig> {
  const rigs = new Map<string, StationRig>();
  for (const id of ids) {
    rigs.set(id, {
      id,
      group: {} as Group,
      device: {} as Mesh,
      setBaseColor: (hex) => {
        painted.set(id, hex);
      },
    });
  }
  return rigs;
}

describe('applyTickState', () => {
  it('alarm 工位基色→alarm 表值且 alerted 清单含之', () => {
    const painted = new Map<string, string>();
    const rigs = makeRigs(painted, ['st-01', 'st-02']);
    const tick: TickState = {
      tick: 7,
      stations: [
        { id: 'st-01', name: '下料机', state: 'running', metrics: { load: 40, temp: 40 } },
        { id: 'st-02', name: '装配臂', state: 'alarm', metrics: { load: 95, temp: 90 } },
      ],
    };
    const alerted = applyTickState(rigs, tick, scenarioFixture());
    expect(painted.get('st-02')).toBe(STATE_COLORS.alarm);
    expect(alerted).toEqual([{ id: 'st-02', state: 'alarm' }]);
  });

  it('warn 入清单；running/idle 只着色不入清单', () => {
    const painted = new Map<string, string>();
    const rigs = makeRigs(painted, ['st-01', 'st-02']);
    const tick: TickState = {
      tick: 8,
      stations: [
        { id: 'st-01', name: '下料机', state: 'warn', metrics: { load: 75, temp: 70 } },
        { id: 'st-02', name: '装配臂', state: 'idle', metrics: { load: 5, temp: 30 } },
      ],
    };
    const alerted = applyTickState(rigs, tick, scenarioFixture());
    expect(painted.get('st-01')).toBe(STATE_COLORS.warn);
    expect(painted.get('st-02')).toBe(STATE_COLORS.idle);
    expect(alerted).toEqual([{ id: 'st-01', state: 'warn' }]);
  });

  it('tick 快照含未建组工位 throw（fail-fast，不静默跳过）', () => {
    const painted = new Map<string, string>();
    const rigs = makeRigs(painted, ['st-01']);
    const tick: TickState = {
      tick: 9,
      stations: [{ id: 'st-99', name: '幽灵工位', state: 'alarm', metrics: { load: 99, temp: 99 } }],
    };
    expect(() => applyTickState(rigs, tick, scenarioFixture())).toThrow(/未建组/);
  });
});
