import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { loadTwinConfig } from '../src/twin/config.js';
import type { Simulator, TickState } from '../src/twin/simulator.js';

// Task 4 三端点 TDD 钉。/api/state 走 spy sim 固定 TickState 注入（路由形状钉死）；
// /api/scenario 深等 loadTwinConfig 全文（响应无 schema——fast-json-stringify 裸
// object 展平丢字段指纹前置避开，深等即保真护栏）；错误形状家族 {error:{code,message}}。

/** spy sim 的固定快照（两工位异态异值，深等可分辨字段错序/漏字段） */
const FIXED_TICK_STATE: TickState = {
  tick: 42,
  stations: [
    { id: 'st-01', name: '夹具工位甲', state: 'alarm', metrics: { load: 96.5, temp: 88.1 } },
    { id: 'st-02', name: '夹具工位乙', state: 'idle', metrics: { load: 3.2, temp: 11 } },
  ],
};

/** 全程返回固定 tick 的 spy sim（stateAt 收 tick 备查，路由传参形状可断言） */
function spySim(fixedTick: number): Simulator & { ticksSeen: number[] } {
  const ticksSeen: number[] = [];
  return {
    ticksSeen,
    stateAt(tick: number): TickState {
      ticksSeen.push(tick);
      return FIXED_TICK_STATE;
    },
    currentTick(): number {
      return fixedTick;
    },
  };
}

describe('GET /api/state（spy sim 注入）', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildServer({ port: 8810, sim: spySim(42) });
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with exact {tick, stations} shape from the injected sim', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/state' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(FIXED_TICK_STATE);
  });

  it('passes currentTick(Date.now()) result into stateAt', async () => {
    const sim = spySim(7);
    const spyApp = await buildServer({ port: 8810, sim });
    try {
      await spyApp.inject({ method: 'GET', url: '/api/state' });
      expect(sim.ticksSeen).toEqual([7]);
    } finally {
      await spyApp.close();
    }
  });

  it('two GETs under the same mocked now deep-equal (tick stable)', async () => {
    const first = await app.inject({ method: 'GET', url: '/api/state' });
    const second = await app.inject({ method: 'GET', url: '/api/state' });

    expect(second.json()).toEqual(first.json());
    expect(first.json()).toEqual(FIXED_TICK_STATE);
  });

  it('sets cache-control: no-store on the response', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/state' });

    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('GET /api/state（真模拟器 now<bootAt 钳 0）', () => {
  let app: FastifyInstance;
  const bootNow = Date.now();

  beforeEach(async () => {
    // currentTick 内部 bootAt=创建时刻，路由的 Date.now() 落后于它（时钟回拨同构
    // 竞态）→ 路由零特判直接消费钳制产物：tick 必须=0，不许出现负值
    vi.spyOn(Date, 'now').mockImplementation(() => bootNow - 60_000);
    app = await buildServer({ port: 8810 });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('clamps tick to 0 when now < bootAt (no negative tick ever leaves the route)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/state' });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { tick: number; stations: unknown[] };
    expect(body.tick).toBe(0);
    expect(body.stations).toHaveLength(8);
    for (const station of body.stations) {
      expect(['running', 'idle', 'warn', 'alarm']).toContain(
        (station as { state: string }).state,
      );
    }
  });
});

describe('GET /api/scenario', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildServer({ port: 8810 });
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with the twin.json full validated text (8 stations, deep-equal)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/scenario' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(loadTwinConfig());
    expect((res.json() as { stations: unknown[] }).stations).toHaveLength(8);
  });
});

describe('错误形状家族（app 级 setErrorHandler 归一）', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildServer({ port: 8810, sim: spySim(42) });
  });

  afterEach(async () => {
    await app.close();
  });

  it('unknown route → 404 {error:{code,message}} family shape (no framework leak)', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/nope' });

    expect(res.statusCode).toBe(404);
    const body = res.json() as { error: { code: unknown; message: unknown } };
    expect(body.error).toBeDefined();
    expect(typeof body.error.code).toBe('string');
    expect(typeof body.error.message).toBe('string');
    expect(Object.keys(body)).toEqual(['error']);
    expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
  });
});
