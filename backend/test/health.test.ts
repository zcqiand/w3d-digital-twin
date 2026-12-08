import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';

// 家族探活契约（agent.md 统一形状）：GET /api/health → {"ok":true,"mode":"digital-twin"}
// 生命周期用 beforeEach/afterEach 构建/关闭 app（case-1 模式），测试内不重复起 buildServer。
describe('GET /api/health', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildServer({ port: 8810 }); // 测试注入 port，不依赖 env
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with exact family contract body', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, mode: 'digital-twin' });
  });
});

// APP_PORT fail-fast（家族铁律：禁 env 默认值兜底）——缺/非正整数在读取处即 throw，
// 测试经 buildServer 无 overrides 注入的构造路径触发（env 读写后必复原，防污染其他 case）。
describe('APP_PORT fail-fast', () => {
  const saved = process.env.APP_PORT;

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.APP_PORT;
    } else {
      process.env.APP_PORT = saved;
    }
  });

  it('throws when APP_PORT is not a positive integer', async () => {
    process.env.APP_PORT = 'abc';
    await expect(buildServer()).rejects.toThrow(/APP_PORT/);
  });

  it('throws when APP_PORT is missing', async () => {
    delete process.env.APP_PORT;
    await expect(buildServer()).rejects.toThrow(/APP_PORT/);
  });
});
