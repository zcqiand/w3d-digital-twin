import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadTwinConfig } from '../src/twin/config.js';
import { STATION_STATES, type TwinConfig } from '../src/twin/types.js';

// twin.json 数据唯一权威纪律：全部数值只落 backend/data/twin.json（ch28 交付物），
// 本文件只持校验与类型断言，零硬编码副本（①深等例外：测试即权威镜像，漂移即红）。
// fail-fast：缺/坏/序倒挂一律 throw，坏数据宁可启动失败，不许带病运行。

const REAL_PATH = fileURLToPath(new URL('../data/twin.json', import.meta.url));
const WORK_DIR = fileURLToPath(new URL('../../../_work/twin-config-test/', import.meta.url));

/** 权威镜像（①深等用）——与 brief 值表逐字，改动 twin.json 必须同批改这里并反之 */
const EXPECTED: TwinConfig = {
  source: 'xr-know-023 书四 ch28 轻量数字孪生台',
  sim: { seed: 20428, tickMs: 2000 },
  stations: [
    { id: 'st-01', name: '工位01-贴片', position: { x: -6, z: -4 } },
    { id: 'st-02', name: '工位02-焊接', position: { x: -2, z: -4 } },
    { id: 'st-03', name: '工位03-检测', position: { x: 2, z: -4 } },
    { id: 'st-04', name: '工位04-返修', position: { x: 6, z: -4 } },
    { id: 'st-05', name: '工位05-组装', position: { x: -6, z: 4 } },
    { id: 'st-06', name: '工位06-老化', position: { x: -2, z: 4 } },
    { id: 'st-07', name: '工位07-测试', position: { x: 2, z: 4 } },
    { id: 'st-08', name: '工位08-总装', position: { x: 6, z: 4 } },
  ],
  stateColors: {
    running: '#2e7d32',
    idle: '#9e9e9e',
    warn: '#f9a825',
    alarm: '#c62828',
  },
  grading: {
    idleUnder: 20,
    warn: { loadOver: 80, tempOver: 70 },
    alarm: { loadOver: 95, tempOver: 85 },
  },
  fx: {
    scanSpeed: 1.0,
    edgeBoost: 1.2,
    bloom: { strength: 0.9, radius: 0.4, threshold: 0.85 },
  },
  camera: { padding: 1.4 },
};

/** 盘面 twin.json 克隆 + 变异 → 落 _work/ 临时件 → 返回路径（过程件不进正式区） */
let variantSeq = 0;
function variant(mutate: (root: Record<string, unknown>) => void): string {
  const root = JSON.parse(readFileSync(REAL_PATH, 'utf8')) as Record<string, unknown>;
  mutate(root);
  mkdirSync(WORK_DIR, { recursive: true });
  const filePath = `${WORK_DIR}variant-${++variantSeq}.json`;
  writeFileSync(filePath, JSON.stringify(root, null, 2), 'utf8');
  return filePath;
}

afterEach(() => {
  rmSync(WORK_DIR, { recursive: true, force: true });
});

describe('loadTwinConfig', () => {
  it('① 合法 twin.json 全量解析深等（basis 剥离不进类型）', () => {
    expect(loadTwinConfig()).toEqual(EXPECTED);
  });

  it('盘面文件每节带 basis 注记（指向 ch28 交付物）', () => {
    const root = JSON.parse(readFileSync(REAL_PATH, 'utf8')) as Record<string, unknown>;
    for (const section of ['sim', 'stations', 'stateColors', 'grading', 'fx', 'camera']) {
      const node = root[section] as unknown;
      if (section === 'stations') {
        const entries = node as Array<Record<string, unknown>>;
        expect(entries.length).toBeGreaterThan(0);
        for (const entry of entries) {
          expect(typeof entry.basis).toBe('string');
          expect((entry.basis as string).length).toBeGreaterThan(0);
        }
      } else {
        const record = node as Record<string, unknown>;
        expect(typeof record.basis).toBe('string');
        expect((record.basis as string).length).toBeGreaterThan(0);
      }
    }
  });

  it('② stateColors 表外键（halt）throw', () => {
    expect(() =>
      loadTwinConfig(variant((root) => {
        (root.stateColors as Record<string, unknown>).halt = '#000000';
      })),
    ).toThrow(/stateColors.*halt/);
  });

  it('③ warn.loadOver > alarm.loadOver 倒挂 throw', () => {
    expect(() =>
      loadTwinConfig(variant((root) => {
        (root.grading as Record<string, unknown>).warn = { loadOver: 96, tempOver: 70 };
      })),
    ).toThrow(/loadOver/);
  });

  it('④ warn.tempOver > alarm.tempOver 倒挂 throw', () => {
    expect(() =>
      loadTwinConfig(variant((root) => {
        (root.grading as Record<string, unknown>).warn = { loadOver: 80, tempOver: 86 };
      })),
    ).toThrow(/tempOver/);
  });

  it('⑤ stations 空数组 throw / 重复 id throw', () => {
    expect(() =>
      loadTwinConfig(variant((root) => {
        root.stations = [];
      })),
    ).toThrow(/stations/);
    expect(() =>
      loadTwinConfig(variant((root) => {
        const stations = root.stations as Array<Record<string, unknown>>;
        const st01 = stations[0];
        if (st01 === undefined) {
          throw new Error('unreachable: fixture stations[0]');
        }
        stations[1] = structuredClone(st01);
      })),
    ).toThrow(/st-01/);
  });

  it('⑥ bloom.threshold 不在 (0,1] throw', () => {
    for (const bad of [0, 1.2]) {
      expect(() =>
        loadTwinConfig(variant((root) => {
          (root.fx as Record<string, unknown>).bloom = { strength: 0.9, radius: 0.4, threshold: bad };
        })),
      ).toThrow(/bloom\.threshold/);
    }
  });

  it('⑦ camera.padding ≤ 1 throw', () => {
    for (const bad of [1, 0.8]) {
      expect(() =>
        loadTwinConfig(variant((root) => {
          root.camera = {
            padding: bad,
            basis: (root.camera as Record<string, unknown>).basis,
          };
        })),
      ).toThrow(/padding/);
    }
  });

  it('⑧ seed 非正整数 throw', () => {
    for (const bad of [0, -1, 1.5]) {
      expect(() =>
        loadTwinConfig(variant((root) => {
          root.sim = { seed: bad, tickMs: 2000 };
        })),
      ).toThrow(/sim\.seed/);
    }
  });

  it('⑨ tickMs 非正整数 throw', () => {
    for (const bad of [0, -2000, 2.5]) {
      expect(() =>
        loadTwinConfig(variant((root) => {
          root.sim = { seed: 20428, tickMs: bad };
        })),
      ).toThrow(/sim\.tickMs/);
    }
  });

  it('⑩ idleUnder ≥ warn.loadOver throw（序约束）', () => {
    expect(() =>
      loadTwinConfig(variant((root) => {
        (root.grading as Record<string, unknown>).idleUnder = 80;
      })),
    ).toThrow(/idleUnder/);
  });

  it('⑪ edgeBoost ≤ 0 throw', () => {
    expect(() =>
      loadTwinConfig(variant((root) => {
        (root.fx as Record<string, unknown>).edgeBoost = 0;
      })),
    ).toThrow(/edgeBoost/);
  });

  it('STATION_STATES 封闭集常量与类型面一致', () => {
    expect([...STATION_STATES]).toEqual(['running', 'idle', 'warn', 'alarm']);
  });
});
