import { pathToFileURL } from 'node:url';
import process from 'node:process';
import fastify, { type FastifyInstance } from 'fastify';
import { registerHealth } from './routes/health.js';

// 最小 Fastify 启动壳：buildServer 是路由注册工厂（不监听、测试可注入），
// main 才负责起服。路由一律以 register 函数挂载（测试可直接拿 buildServer 产物 inject）。

/** buildServer 注入覆盖（测试用）：port 注入即跳过 APP_PORT env 读取，不依赖环境 */
export interface BuildServerOverrides {
  port?: number;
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

  registerHealth(app);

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
