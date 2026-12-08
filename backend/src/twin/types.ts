// twin.json 类型面 + StationState 封闭集常量。
// 数值唯一权威纪律：全部数值只落 backend/data/twin.json（ch28 交付物），
// 本文件零硬编码数值——模拟器/着色/特效全消费 TwinConfig，禁回写字面量。

/** 工位状态封闭集：模拟器产出与前端着色共用，表外值不设第 5 态 */
export const STATION_STATES = ['running', 'idle', 'warn', 'alarm'] as const;
export type StationState = (typeof STATION_STATES)[number];

export interface Station {
  id: string;
  name: string;
  position: { x: number; z: number };
}

export interface MetricThresholds {
  loadOver: number;
  tempOver: number;
}

export interface FxParams {
  scanSpeed: number;
  edgeBoost: number;
  bloom: { strength: number; radius: number; threshold: number };
}

export interface TwinConfig {
  source: string;
  sim: { seed: number; tickMs: number };
  stations: Station[];
  stateColors: Record<StationState, string>;
  grading: { idleUnder: number; warn: MetricThresholds; alarm: MetricThresholds };
  fx: FxParams;
  camera: { padding: number };
}
