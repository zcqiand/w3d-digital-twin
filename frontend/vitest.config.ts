import { defineConfig } from 'vitest/config';

// 前端 vitest：纯逻辑 + jsdom DOM（面板/轮询守卫 DOM 测试随后续任务批次落地）。
// passWithNoTests 保留为脚手架容忍（空目录场景不假红），非当前状态描述。
// WebGL 场景不写 jsdom 假测试（Global Constraints 铁律），场景纯逻辑面单独 node 环境测。
export default defineConfig({
  test: {
    environment: 'jsdom',
    passWithNoTests: true,
  },
});
