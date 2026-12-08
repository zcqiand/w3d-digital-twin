// twinClient 契约钉（Task 5，TDD）：fetch stub 注入，五钉 + 网络层直抛钉。
// 场景/state 深等 = 消费方（UI/场景/相机任务）唯一可依赖的响应形状护栏。

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchScenario,
  fetchState,
  TwinError,
  type Scenario,
  type TickState,
} from './twinClient.js';

type FetchImpl = (url: string, init?: RequestInit) => Response | Promise<Response>;

/** 记录调用的 stub 工厂：tests 断言 url/signal 透传 */
function stubFetch(impl: FetchImpl): { calls: Array<{ url: string; init?: RequestInit }> } {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const stub = (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    return Promise.resolve(impl(url, init));
  };
  vi.stubGlobal('fetch', vi.fn(stub));
  return { calls };
}

function jsonOk(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => body,
  } as unknown as Response;
}

const scenarioFixture: Scenario = {
  source: 'backend/data/twin.json',
  sim: { seed: 20480, tickMs: 2000 },
  stations: [
    { id: 'st-01', name: '下料机', position: { x: -6, z: -4 } },
    { id: 'st-02', name: '装配臂', position: { x: 0, z: -4 } },
  ],
  stateColors: { running: '#0a0', idle: '#cc0', warn: '#e80', alarm: '#e00' },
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

const stateFixture: TickState = {
  tick: 42,
  stations: [
    { id: 'st-01', name: '下料机', state: 'running', metrics: { load: 43.21, temp: 41.09 } },
    { id: 'st-02', name: '装配臂', state: 'alarm', metrics: { load: 95.5, temp: 90.2 } },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchScenario', () => {
  it('200 → 深等返回 scenario 全文', async () => {
    stubFetch(() => jsonOk(scenarioFixture));
    await expect(fetchScenario()).resolves.toEqual(scenarioFixture);
  });

  it('相对路径：url 以 /api/ 开头且无 host（同源，vhost 承接）', async () => {
    const { calls } = stubFetch(() => jsonOk(scenarioFixture));
    await fetchScenario();
    expect(calls[0]?.url).toBe('/api/scenario');
    expect(calls[0]?.url.startsWith('/api/')).toBe(true);
    expect(calls[0]?.url).not.toMatch(/^https?:\/\//);
  });
});

describe('fetchState', () => {
  it('200 → 深等返回 tick 快照', async () => {
    stubFetch(() => jsonOk(stateFixture));
    await expect(fetchState()).resolves.toEqual(stateFixture);
  });

  it('相对路径：url 以 /api/ 开头且无 host', async () => {
    const { calls } = stubFetch(() => jsonOk(stateFixture));
    await fetchState();
    expect(calls[0]?.url).toBe('/api/state');
    expect(calls[0]?.url.startsWith('/api/')).toBe(true);
    expect(calls[0]?.url).not.toMatch(/^https?:\/\//);
  });
});

describe('三层错误归一', () => {
  it('非 2xx 且 {error:{code,message}} JSON 体 → TwinError 透出后端 code/message/status', async () => {
    stubFetch(() =>
      ({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({ error: { code: 'CONFIG_INVALID', message: 'twin.json 校验失败' } }),
      }) as unknown as Response,
    );
    const err = await fetchState().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TwinError);
    const te = err as TwinError;
    expect(te.status).toBe(500);
    expect(te.code).toBe('CONFIG_INVALID');
    expect(te.message).toBe('twin.json 校验失败');
  });

  it('非 2xx 且 HTML 错误体（json() 抛）→ fallback code="HTTP_<status>"', async () => {
    stubFetch(() =>
      ({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => {
          throw new SyntaxError('<html> is not valid JSON');
        },
      }) as unknown as Response,
    );
    const err = await fetchScenario().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TwinError);
    const te = err as TwinError;
    expect(te.status).toBe(500);
    expect(te.code).toBe('HTTP_500');
    expect(te).toBeInstanceOf(Error);
  });

  it('网络层失败（fetch reject）→ 原样 throw，不包装成 TwinError', async () => {
    const boom = new TypeError('Failed to fetch');
    stubFetch(() => Promise.reject(boom));
    const err = await fetchState().catch((e: unknown) => e);
    expect(err).toBe(boom);
    expect(err).not.toBeInstanceOf(TwinError);
  });
});

describe('AbortSignal 透传', () => {
  it('fetchScenario / fetchState 都把 signal 原样传给 fetch', async () => {
    const { calls } = stubFetch(() => jsonOk(stateFixture));
    const controller = new AbortController();
    await fetchScenario(controller.signal);
    await fetchState(controller.signal);
    expect(calls[0]?.init?.signal).toBe(controller.signal);
    expect(calls[1]?.init?.signal).toBe(controller.signal);
  });

  it('不传 signal 时 fetch 收到 undefined（不伪造 AbortSignal）', async () => {
    const { calls } = stubFetch(() => jsonOk(stateFixture));
    await fetchScenario();
    expect(calls[0]?.init?.signal).toBeUndefined();
  });
});
