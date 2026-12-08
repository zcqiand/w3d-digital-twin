import type { FastifyInstance } from 'fastify';
import type { TwinConfig } from '../twin/types.js';
import type { Simulator } from '../twin/simulator.js';

// 孪生读面两件（Task 4）：/api/state 实时快照 + /api/scenario 数据全文。
// tick 唯一来源 = sim.currentTick(Date.now())（模拟器源头已钳非负，路由零特判）；
// 快照 = sim.stateAt(tick)——metrics 与 state 永远自洽（模拟器 T3 钉死的性质）。
// 响应带 no-store：演示台轮询面禁缓存，任何一层缓存都会让「数字在动」的画面失真。

/** 路由注入依赖：校验后的 twin.json 数据 + tick 模拟器（测试可注入 spy） */
export interface TwinRouteDeps {
  twin: TwinConfig;
  sim: Simulator;
}

// /api/state 响应形状 schema（fast-json-stringify 序列化声明，不做运行时校验）——
// 契约漂移的真正护栏是 routes-twin.test.ts 深等钉，勿只信 schema。
const STATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['tick', 'stations'],
  properties: {
    tick: { type: 'number' },
    stations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'name', 'state', 'metrics'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          state: { type: 'string', enum: ['running', 'idle', 'warn', 'alarm'] },
          metrics: {
            type: 'object',
            additionalProperties: false,
            required: ['load', 'temp'],
            properties: { load: { type: 'number' }, temp: { type: 'number' } },
          },
        },
      },
    },
  },
} as const;

/**
 * 孪生读面注册。两件端点：
 * - GET /api/state → {tick, stations:[{id,name,state,metrics}]}，no-store；
 * - GET /api/scenario → twin.json 校验后全文，**不挂 response schema**：
 *   fast-json-stringify 对无 properties 的裸 object 会展平丢字段（asset-qc
 *   redlines 同族指纹前置避开），无 schema 即原样 JSON.stringify，全文保真，
 *   深等护栏在 routes-twin.test.ts。
 */
export function registerTwin(app: FastifyInstance, deps: TwinRouteDeps): void {
  app.get(
    '/api/state',
    { schema: { response: { 200: STATE_SCHEMA } } },
    async (_request, reply) => {
      const tick = deps.sim.currentTick(Date.now());
      reply.header('cache-control', 'no-store');
      return { tick, stations: deps.sim.stateAt(tick).stations };
    },
  );

  app.get('/api/scenario', async () => deps.twin);
}
