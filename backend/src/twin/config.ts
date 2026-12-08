import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STATION_STATES } from './types.js';
import type { MetricThresholds, Station, StationState, TwinConfig } from './types.js';

// twin.json 数据唯一权威纪律：数值/坐标/色表/阈值/fx 参数只落 backend/data/twin.json
// （ch28 交付物），本文件只持校验与装载，零硬编码数值——业务消费方（模拟器/着色/
// 特效/取景）必须从 TwinConfig 读值，禁回写字面量。
// loadTwinConfig 在启动期做校验（fail-fast，镜像 asset-qc 的 loadRedlines）：
// 先结构（缺项/类型错/封闭集外键）后语义（阈值序/参数域），每条独立 throw 带字段名
// 文案——坏数据宁可启动失败，不许带病运行。basis 注记字段指向 ch28 交付物，
// 校验存在但不进 TwinConfig（注释面，非数值面）。

/** 默认读盘路径：backend 包根下 data/twin.json（相对本文件 src/twin/ 上两级） */
export const DEFAULT_TWIN_PATH = fileURLToPath(new URL('../../data/twin.json', import.meta.url));

function fail(message: string): never {
  throw new Error(`twin.json invalid: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(obj: Record<string, unknown>, key: string, ctx: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || value === '') {
    fail(`${ctx}.${key} must be a non-empty string, got: ${String(value)}`);
  }
  return value;
}

function requireBasis(obj: Record<string, unknown>, ctx: string): void {
  const value = obj.basis;
  if (typeof value !== 'string' || value === '') {
    fail(`${ctx}.basis must be a non-empty string (ch28 交付物注记), got: ${String(value)}`);
  }
}

function requireFiniteNumber(obj: Record<string, unknown>, key: string, ctx: string): number {
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${ctx}.${key} must be a finite number, got: ${String(value)}`);
  }
  return value;
}

function requirePositiveNumber(obj: Record<string, unknown>, key: string, ctx: string): number {
  const value = requireFiniteNumber(obj, key, ctx);
  if (value <= 0) {
    fail(`${ctx}.${key} must be > 0, got: ${String(value)}`);
  }
  return value;
}

function requirePositiveInt(obj: Record<string, unknown>, key: string, ctx: string): number {
  const value = requireFiniteNumber(obj, key, ctx);
  if (!Number.isInteger(value) || value <= 0) {
    fail(`${ctx}.${key} must be a positive integer, got: ${String(value)}`);
  }
  return value;
}

function requireRecord(obj: Record<string, unknown>, key: string, ctx: string): Record<string, unknown> {
  const value = obj[key];
  if (!isRecord(value)) {
    fail(`${ctx}.${key} must be an object, got: ${String(value)}`);
  }
  return value;
}

function requireMetricThresholds(
  obj: Record<string, unknown>,
  key: string,
  ctx: string,
): MetricThresholds {
  const node = requireRecord(obj, key, ctx);
  const sub = `${ctx}.${key}`;
  return {
    loadOver: requireFiniteNumber(node, 'loadOver', sub),
    tempOver: requireFiniteNumber(node, 'tempOver', sub),
  };
}

function validateStations(obj: Record<string, unknown>): Station[] {
  const raw = obj.stations;
  if (!Array.isArray(raw) || raw.length === 0) {
    fail('stations must be a non-empty array');
  }
  const seen = new Set<string>();
  const stations: Station[] = [];
  for (const [index, entry] of raw.entries()) {
    const ctx = `stations[${index}]`;
    if (!isRecord(entry)) {
      fail(`${ctx} must be an object`);
    }
    const id = requireString(entry, 'id', ctx);
    requireString(entry, 'name', ctx);
    const position = requireRecord(entry, 'position', ctx);
    requireFiniteNumber(position, 'x', `${ctx}.position`);
    requireFiniteNumber(position, 'z', `${ctx}.position`);
    requireBasis(entry, ctx);
    if (seen.has(id)) {
      fail(`stations duplicate id: ${id}`);
    }
    seen.add(id);
    stations.push({
      id,
      name: entry.name as string,
      position: { x: position.x as number, z: position.z as number },
    });
  }
  return stations;
}

function validateStateColors(obj: Record<string, unknown>): Record<StationState, string> {
  const node = requireRecord(obj, 'stateColors', 'root');
  const result = {} as Record<StationState, string>;
  for (const key of Object.keys(node)) {
    // basis 是注记字段（ch28 交付物指向），与其他节同权：校验存在、剥离不进类型
    if (key === 'basis') {
      requireBasis(node, 'stateColors');
      continue;
    }
    if (!(STATION_STATES as readonly string[]).includes(key)) {
      fail(`stateColors has unknown key: ${key} (closed set: ${STATION_STATES.join('/')})`);
    }
    result[key as StationState] = requireString(node, key, 'stateColors');
  }
  for (const key of STATION_STATES) {
    if (result[key] === undefined) {
      fail(`stateColors missing key: ${key} (closed set: ${STATION_STATES.join('/')})`);
    }
  }
  return result;
}

/**
 * 从 JSON 文件加载并校验孪生配置。结构非法/语义越界即 throw（fail-fast at
 * startup），返回类型化 TwinConfig 供模拟器/着色/特效/取景消费；basis 注记
 * 剥离不进类型。校验顺序：先结构后语义。
 */
export function loadTwinConfig(filePath: string = DEFAULT_TWIN_PATH): TwinConfig {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    fail(`cannot read ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (err) {
    fail(`cannot parse ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!isRecord(parsed)) {
    fail('top level must be an object');
  }

  // —— 结构校验 ——
  const source = requireString(parsed, 'source', 'root');

  const sim = requireRecord(parsed, 'sim', 'root');
  const seed = requirePositiveInt(sim, 'seed', 'sim');
  const tickMs = requirePositiveInt(sim, 'tickMs', 'sim');
  requireBasis(sim, 'sim');

  const stations = validateStations(parsed);

  const stateColors = validateStateColors(parsed);

  const gradingNode = requireRecord(parsed, 'grading', 'root');
  const idleUnder = requireFiniteNumber(gradingNode, 'idleUnder', 'grading');
  const warn = requireMetricThresholds(gradingNode, 'warn', 'grading');
  const alarm = requireMetricThresholds(gradingNode, 'alarm', 'grading');
  requireBasis(gradingNode, 'grading');

  const fxNode = requireRecord(parsed, 'fx', 'root');
  const scanSpeed = requirePositiveNumber(fxNode, 'scanSpeed', 'fx');
  const edgeBoost = requirePositiveNumber(fxNode, 'edgeBoost', 'fx');
  const bloomNode = requireRecord(fxNode, 'bloom', 'fx');
  const bloomStrength = requirePositiveNumber(bloomNode, 'strength', 'fx.bloom');
  const bloomRadius = requirePositiveNumber(bloomNode, 'radius', 'fx.bloom');
  const bloomThreshold = requireFiniteNumber(bloomNode, 'threshold', 'fx.bloom');
  requireBasis(fxNode, 'fx');

  const cameraNode = requireRecord(parsed, 'camera', 'root');
  const padding = requireFiniteNumber(cameraNode, 'padding', 'camera');
  requireBasis(cameraNode, 'camera');

  // —— 语义校验（序约束 + 参数域）——
  if (idleUnder >= warn.loadOver) {
    fail(`grading.idleUnder must be < grading.warn.loadOver (got ${idleUnder} >= ${warn.loadOver})`);
  }
  if (warn.loadOver > alarm.loadOver) {
    fail(`grading.warn.loadOver must be ≤ grading.alarm.loadOver (got warn ${warn.loadOver} > alarm ${alarm.loadOver})`);
  }
  if (warn.tempOver > alarm.tempOver) {
    fail(`grading.warn.tempOver must be ≤ grading.alarm.tempOver (got warn ${warn.tempOver} > alarm ${alarm.tempOver})`);
  }
  if (bloomThreshold <= 0 || bloomThreshold > 1) {
    fail(`fx.bloom.threshold must be in (0, 1], got: ${String(bloomThreshold)}`);
  }
  if (padding <= 1) {
    fail(`camera.padding must be > 1 (1 = 贴脸无留白), got: ${String(padding)}`);
  }

  return {
    source,
    sim: { seed, tickMs },
    stations,
    stateColors,
    grading: { idleUnder, warn, alarm },
    fx: {
      scanSpeed,
      edgeBoost,
      bloom: { strength: bloomStrength, radius: bloomRadius, threshold: bloomThreshold },
    },
    camera: { padding },
  };
}
