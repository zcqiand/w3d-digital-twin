// colorMap——状态→基色纯映射 + tick 快照刷色（Task 6）。
// 判定代码零字面量：色值真源=scenario.stateColors，状态封闭集=STATION_STATES
// （backend types.ts 钉「模拟器产出与前端着色共用」），表外状态 throw 不设第 5 态。
// applyTickState 对快照里的每座工位 fail-fast：rig 缺失即 throw（buildStations 先行），
// 不静默跳过——漏一座 = 孪生面说谎。

import { STATION_STATES } from '../api/twinClient.js';
import type { Scenario, StationState, TickState } from '../api/twinClient.js';
import type { StationRig } from './sceneBuilder.js';

export type StateColors = Scenario['stateColors'];

/** 告警工位清单项（2D 面板/特效消费：warn/alarm 两态才告警） */
export interface AlertedStation {
  id: string;
  state: 'warn' | 'alarm';
}

/** 状态→色值纯映射：只查表，表外 throw */
export function stateToColor(state: StationState, stateColors: StateColors): string {
  if (!(STATION_STATES as readonly string[]).includes(state)) {
    throw new Error(`colorMap: 表外状态 "${String(state)}"——封闭集 STATION_STATES 之外不设第 5 态`);
  }
  return stateColors[state];
}

/**
 * tick 快照刷全线基色：state→setBaseColor；warn/alarm 收进告警清单返回。
 * 返回告警工位清单（快照内无告警=空数组）。
 */
export function applyTickState(
  rigs: Map<string, StationRig>,
  tick: TickState,
  scenario: Scenario,
): AlertedStation[] {
  const alerted: AlertedStation[] = [];
  for (const sample of tick.stations) {
    const rig = rigs.get(sample.id);
    if (!rig) {
      throw new Error(`colorMap: tick 快照含未建组工位 "${sample.id}"——buildStations 须先行覆盖全线`);
    }
    rig.setBaseColor(stateToColor(sample.state, scenario.stateColors));
    if (sample.state === 'warn' || sample.state === 'alarm') {
      alerted.push({ id: sample.id, state: sample.state });
    }
  }
  return alerted;
}
