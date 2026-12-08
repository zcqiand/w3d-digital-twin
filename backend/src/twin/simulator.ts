// tick 模拟器内核——mulberry32 确定性驱动（纯函数于 (seed, tick)）。
// 数值唯一权威纪律：分级判定零字面量——阈值全读 cfg.grading；模拟形状参数
// （漂移周期/尖峰概率与幅度/基线分位）是「builder 实现细节自定面」，落本文件
// 常量并注释，禁动 backend/data/twin.json 值表。
// 确定性硬契约：metrics 路径唯一随机源 = mulberry32（家族先例
// w3d-terrain-generator backend/src/generate/rng.ts 同名同形内核），禁
// Math.random / Date.now 进模拟面——bootAt 墙钟只服务 currentTick 换算。

import type { StationState, TwinConfig } from './types.js';

export type Rng = () => number;

/** mulberry32——32 位整数运算（Math.imul）跨平台逐位一致，输出均匀落在 [0, 1) */
export function mulberry32(seed: number): Rng {
  if (!Number.isInteger(seed) || seed < 0) {
    throw new Error(`mulberry32 seed must be a non-negative integer, got: ${String(seed)}`);
  }
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** (seed, tick, stationIndex) → 32 位流种子：整型雪崩混合，相邻 tick/工位去相关 */
function streamSeed(seed: number, tick: number, index: number): number {
  let h = (seed ^ Math.imul(tick + 1, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b)) | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** 工位稳态参数抽取专用 tick 哨兵（与真实 tick 空间不相交） */
const PARAM_TICK = -1;

// —— 模拟形状参数（实现细节自定面，非钉死面；情节钉不满足时优先调这里）——
/** 缓慢漂移正弦周期（tick）：40 tick = 80s 一轮慢波 */
const DRIFT_PERIOD_TICKS = 40;
/** 每 tick 每工位向上尖峰概率：8 工位 × 201 tick × 5% ≈ 80 次尖峰，喂饱情节钉 */
const SPIKE_PROB = 0.05;
/** 停机下探概率：让 idle 态在演示中可现身（非 brief 必需，属画面完整性） */
const DIP_PROB = 0.02;
/** 稳态基线落在 [idleUnder, warn) 带的 35%–75% 分位（正常态主力，告警靠尖峰） */
const BASE_LOW = 0.35;
const BASE_SPAN = 0.4;
/** 缓慢漂移幅度 = 带（warn 阈 − idleUnder）× 15% */
const DRIFT_FRAC = 0.15;
/** 每 tick 白噪声抖动 = 带 × 4% */
const NOISE_FRAC = 0.04;
/** 尖峰幅度 = (alarm − warn) + r × (alarm − idleUnder) × 80%——读 grading 邻域：
 * 保底跨 warn 线、上探可越 alarm 线，幅度随阈值自动缩放 */
const SPIKE_AMP_FRAC = 0.8;
/** metrics 物理域钳制 [0, 100]（百分占比语义，非分级判定面） */
const METRIC_MAX = 100;
/** 对外发布值保留两位小数 */
const METRIC_DECIMALS = 2;

interface StationParams {
  baseLoad: number;
  driftLoadAmp: number;
  phaseL: number;
  baseTemp: number;
  driftTempAmp: number;
  phaseT: number;
}

/** 每工位稳态参数（基线/漂移幅度/相位）——从 (seed, 工位序号) 流抽取，与 tick 无关 */
function stationParams(cfg: TwinConfig, index: number): StationParams {
  const rng = mulberry32(streamSeed(cfg.sim.seed, PARAM_TICK, index));
  const baseLoadR = rng();
  const phaseL = rng() * Math.PI * 2;
  const baseTempR = rng();
  const phaseT = rng() * Math.PI * 2;
  const { grading } = cfg;
  const loadBand = grading.warn.loadOver - grading.idleUnder;
  const tempBand = grading.warn.tempOver - grading.idleUnder;
  return {
    baseLoad: grading.idleUnder + loadBand * (BASE_LOW + BASE_SPAN * baseLoadR),
    driftLoadAmp: loadBand * DRIFT_FRAC,
    phaseL,
    baseTemp: grading.idleUnder + tempBand * (BASE_LOW + BASE_SPAN * baseTempR),
    driftTempAmp: tempBand * DRIFT_FRAC,
    phaseT,
  };
}

/**
 * 分级判定——纯由 metrics 对 grading 阈值分级，零字面量。
 * 次序钉死：alarm 命中 > warn 命中 > idle（load<idleUnder）> running 默认。
 */
function grade(load: number, temp: number, cfg: TwinConfig): StationState {
  const { grading } = cfg;
  if (load > grading.alarm.loadOver || temp > grading.alarm.tempOver) {
    return 'alarm';
  }
  if (load > grading.warn.loadOver || temp > grading.warn.tempOver) {
    return 'warn';
  }
  if (load < grading.idleUnder) {
    return 'idle';
  }
  return 'running';
}

export interface StationSample {
  id: string;
  name: string;
  state: StationState;
  metrics: { load: number; temp: number };
}

export interface TickState {
  tick: number;
  stations: StationSample[];
}

export interface Simulator {
  /** 指定 tick 的全线快照——纯函数于 (seed, tick)，同入必同出 */
  stateAt(tick: number): TickState;
  /** 墙钟 → 当前 tick：Math.floor((now − bootAt) / tickMs) 钳非负（now<bootAt → 0），
   *  bootAt 为创建时刻；非负保证在源头钳制，消费方（T4 /api/state 路由）零特判 */
  currentTick(now: number): number;
}

export function createSimulator(cfg: TwinConfig): Simulator {
  const bootAt = Date.now();

  const params = cfg.stations.map((_, index) => stationParams(cfg, index));

  return {
    stateAt(tick: number): TickState {
      if (!Number.isInteger(tick) || tick < 0) {
        throw new Error(`stateAt tick must be a non-negative integer, got: ${String(tick)}`);
      }
      const { grading } = cfg;
      const stations = cfg.stations.map((station, index) => {
        const p = params[index]!;
        // 每 (tick, 工位) 一条独立确定性流——抽取次序固定即逐位可复现
        const rng = mulberry32(streamSeed(cfg.sim.seed, tick, index));
        const spikeRoll = rng();
        const dipRoll = rng();
        const noiseL = rng() * 2 - 1;
        const noiseT = rng() * 2 - 1;
        const spikeLoadR = rng();
        const spikeTempR = rng();
        const dipR = rng();

        let load =
          p.baseLoad +
          p.driftLoadAmp * Math.sin((2 * Math.PI * tick) / DRIFT_PERIOD_TICKS + p.phaseL) +
          noiseL * (grading.warn.loadOver - grading.idleUnder) * NOISE_FRAC;
        let temp =
          p.baseTemp +
          p.driftTempAmp * Math.sin((2 * Math.PI * tick) / DRIFT_PERIOD_TICKS + p.phaseT) +
          noiseT * (grading.warn.tempOver - grading.idleUnder) * NOISE_FRAC;

        if (spikeRoll < SPIKE_PROB) {
          load +=
            grading.alarm.loadOver -
            grading.warn.loadOver +
            spikeLoadR * (grading.alarm.loadOver - grading.idleUnder) * SPIKE_AMP_FRAC;
          temp +=
            grading.alarm.tempOver -
            grading.warn.tempOver +
            spikeTempR * (grading.alarm.tempOver - grading.idleUnder) * SPIKE_AMP_FRAC;
        }
        if (dipRoll < DIP_PROB) {
          const dip = grading.idleUnder * (1 + dipR);
          load -= dip;
          temp -= dip;
        }

        const clampRound = (v: number): number =>
          Math.round(Math.min(METRIC_MAX, Math.max(0, v)) * 10 ** METRIC_DECIMALS) /
          10 ** METRIC_DECIMALS;
        const metrics = { load: clampRound(load), temp: clampRound(temp) };
        // 分级读「发布值」——对外 metrics 与 state 永远自洽（性质断言 ⑥ 的根基）
        return { id: station.id, name: station.name, state: grade(metrics.load, metrics.temp, cfg), metrics };
      });
      return { tick, stations };
    },

    currentTick(now: number): number {
      // tick 非负保证在源头钳制（计划 T4 钉死：/api/state 路由零特判）——
      // now 早于 bootAt（时钟回拨/并发竞态）一律归 0，不 throw 不外泄负值
      const tick = Math.floor((now - bootAt) / cfg.sim.tickMs);
      return Math.max(0, tick);
    },
  };
}
