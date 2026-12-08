import { pathToFileURL } from 'node:url';
import process from 'node:process';
import fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { registerHealth } from './routes/health.js';
import { registerTwin } from './routes/twin.js';
import { loadTwinConfig } from './twin/config.js';
import { createSimulator, type Simulator } from './twin/simulator.js';

// 最小 Fastify 启动壳：buildServer 是路由注册工厂（不监听、测试可注入），
// main 才负责起服。路由一律以 register 函数挂载（测试可直接拿 buildServer 产物 inject）。

/** buildServer 注入覆盖（测试用）：port 注入即跳过 APP_PORT env 读取；sim 注入
 * spy 模拟器即跳过真模拟器创建（/api/scenario 仍读真 twin.json），不依赖环境 */
export interface BuildServerOverrides {
  port?: number;
  sim?: Simulator;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** buildServer 解析后的监听端口（overrides.port 或 APP_PORT fail-fast 解析产物） */
    port: number;
  }
}

/**
 * APP_PORT fail-fast（家族铁律：禁 env 默认值兜底）：
 * 缺失/空串/非正整数在读取处即 throw，禁默认端口静默兜底。
 */
export function resolvePort(raw: string | undefined): number {
  if (raw === undefined || raw === '') {
    throw new Error('APP_PORT is required');
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`APP_PORT must be a positive integer, got: ${raw}`);
  }
  return port;
}

export async function buildServer(overrides: BuildServerOverrides = {}): Promise<FastifyInstance> {
  // 端口单点解析：测试注入优先，否则读 APP_PORT（fail-fast 校验两个入口都过）
  const port = overrides.port ?? resolvePort(process.env.APP_PORT);

  const app = fastify({ logger: true });
  app.decorate('port', port);

  // 数据启动期一次加载：twin.json fail-fast 结构+语义校验（loadTwinConfig），
  // 模拟器绑定 bootAt=创建时刻（currentTick 的非负钳制在源头，路由零特判）；
  // sim 覆盖注入（测试 spy）时跳过真模拟器，twin 数据仍从盘上读
  const twin = loadTwinConfig();
  const sim = overrides.sim ?? createSimulator(twin);

  // 错误形状家族统一 {error:{code,message}}（agent.md 家族契约）：Fastify 404
  // （FST_ERR_NOT_FOUND 等）与默认错误默认形状 {"statusCode":404,...} 泄漏框架面，
  // 一律归一成家族形状；状态码保真，错误信息保真，不吞不静默。
  // 未知路由 404 走 router 面（不经 setErrorHandler），须 setNotFoundHandler 归一；
  // setErrorHandler 收其余默认错误（4xx 归 BAD_REQUEST / 5xx 归 INTERNAL_ERROR）。
  app.setNotFoundHandler((request, reply) => {
    return reply
      .status(404)
      .send({ error: { code: 'NOT_FOUND', message: `Route ${request.method}:${request.url} not found` } });
  });
  app.setErrorHandler((error: FastifyError, _request: FastifyRequest, reply: FastifyReply) => {
    const status = error.statusCode ?? 500;
    const code = status === 404 ? 'NOT_FOUND' : status < 500 ? 'BAD_REQUEST' : 'INTERNAL_ERROR';
    return reply.status(status).send({ error: { code, message: error.message } });
  });

  registerHealth(app);
  registerTwin(app, { twin, sim });

  return app;
}

export async function main(): Promise<void> {
  const app = await buildServer();
  // bind 全接口：容器部署（api 5417 双层映射 vhost）依赖非 localhost 绑定
  await app.listen({ port: app.port, host: '0.0.0.0' });
}

// 仅经 tsx/node 直接运行本文件时才起服；被测试 import 时不自动监听
const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
