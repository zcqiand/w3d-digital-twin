// fx 钉（Task 8，TDD）：three 运行时面不进 jsdom——ShaderMaterial 用 mock uniform 对象形状测，
// 不 import three（同 sceneBuilder.test.ts 铁律）。钉四个面：
// ①applyGrade warn/alarm 分级差异化深等——uEdgeColor 对位 stateColors 表、
//   uEdgeBoost 内插 warn=fx.edgeBoost×0.6=0.72 / alarm=fx.edgeBoost×1.0=1.2（值表 twin.json fx.edgeBoost=1.2）；
// ②表外分级 throw（分级封闭集 {warn, alarm}，不设第 3 级——colorMap 表外态 throw 同构）；
// ③assertChainOrder——mock composer（passes 数组注入假对象）链序正确不 throw、
//   错序（swap bloom/output）throw 且文案含两个类名、链长不对 throw（真 composer 不进 jsdom）；
// ④tickTime 推进 uTime 单调（正 dt 只增不减）。

import { describe, expect, it } from 'vitest';
import type { FxParams, GradeableMaterial, GradeStateColors } from './fx.js';
import { applyGrade, clearGrade, GRADE_BOOST_FACTOR, tickTime } from './fx.js';
import { assertChainOrder } from './composer.js';

/** fx 值表 fixture=backend twin.json 镜像（edgeBoost 1.2 / bloom 三键） */
const FX: FxParams = {
  scanSpeed: 1.0,
  edgeBoost: 1.2,
  bloom: { strength: 0.9, radius: 0.4, threshold: 0.85 },
};

/** stateColors fixture=twin.json 四态色（真源在后端 twin.json，此处测试镜像） */
const STATE_COLORS = {
  running: '#2e7d32',
  idle: '#9e9e9e',
  warn: '#f9a825',
  alarm: '#c62828',
} satisfies GradeStateColors & Record<string, string>;

/** mock 材质：uniform 对象形状=ShaderMaterial 结构子集（uEdgeColor.value 走 set(hex) 捕获面） */
function makeMockMaterial(): { mat: GradeableMaterial; edgeCaptured: { hex: string } } {
  const edgeCaptured = { hex: '' };
  const mat: GradeableMaterial = {
    uniforms: {
      uBaseColor: { value: '#2e7d32' },
      uEdgeColor: {
        value: {
          set(hex: string): void {
            edgeCaptured.hex = hex;
          },
        },
      },
      uEdgeBoost: { value: 0 },
      uScanSpeed: { value: 0 },
      uTime: { value: 0 },
    },
  };
  return { mat, edgeCaptured };
}

describe('applyGrade 分级 uniform 差异化（同一套 GLSL 只动 uniform）', () => {
  it('①a warn → uEdgeColor=#f9a825（对位 stateColors）+ uEdgeBoost=1.2×0.6=0.72 + uScanSpeed=fx.scanSpeed', () => {
    const { mat, edgeCaptured } = makeMockMaterial();
    applyGrade(mat, 'warn', FX, STATE_COLORS);
    expect(edgeCaptured.hex).toBe(STATE_COLORS.warn);
    expect(mat.uniforms.uEdgeBoost?.value).toBeCloseTo(0.72, 10);
    expect(mat.uniforms.uScanSpeed?.value).toBe(FX.scanSpeed);
  });

  it('①b alarm → uEdgeColor=#c62828 + uEdgeBoost=1.2×1.0=1.2（boost 值表钉死：warn 低 alarm 高）', () => {
    const { mat, edgeCaptured } = makeMockMaterial();
    applyGrade(mat, 'alarm', FX, STATE_COLORS);
    expect(edgeCaptured.hex).toBe(STATE_COLORS.alarm);
    expect(mat.uniforms.uEdgeBoost?.value).toBe(FX.edgeBoost * GRADE_BOOST_FACTOR.alarm);
    expect(mat.uniforms.uEdgeBoost?.value).toBeCloseTo(1.2, 10);
    expect(mat.uniforms.uEdgeBoost?.value).toBeGreaterThan(0.72);
  });

  it('② 表外分级 throw（running 不属分级封闭集 {warn, alarm}）', () => {
    const { mat } = makeMockMaterial();
    expect(() => applyGrade(mat, 'running' as 'warn', FX, STATE_COLORS)).toThrow(/表外分级/);
    expect(() => applyGrade(mat, 'idle' as 'alarm', FX, STATE_COLORS)).toThrow(/表外分级/);
  });
});

describe('assertChainOrder 链序运行时断言（mock composer passes 注入）', () => {
  class RenderPass {}
  class UnrealBloomPass {}
  class OutputPass {}

  it('③a 正典链序 RenderPass → UnrealBloomPass → OutputPass 不 throw', () => {
    expect(() =>
      assertChainOrder([new RenderPass(), new UnrealBloomPass(), new OutputPass()]),
    ).not.toThrow();
  });

  it('③b 错序（swap bloom/output）throw 且文案同时含两个类名', () => {
    const swapped = [new RenderPass(), new OutputPass(), new UnrealBloomPass()];
    let message = '';
    try {
      assertChainOrder(swapped);
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('OutputPass');
    expect(message).toContain('UnrealBloomPass');
  });

  it('③c 链长不对 throw（缺 OutputPass / 多传均拒）', () => {
    expect(() => assertChainOrder([new RenderPass(), new UnrealBloomPass()])).toThrow(/链长/);
    expect(() =>
      assertChainOrder([new RenderPass(), new UnrealBloomPass(), new OutputPass(), new OutputPass()]),
    ).toThrow(/链长/);
  });
});

describe('tickTime 扫描时钟', () => {
  it('④ 正 dt 推进 uTime 单调（0 → 0.5 → 0.75 只增不减）', () => {
    const { mat } = makeMockMaterial();
    expect(mat.uniforms.uTime?.value).toBe(0);
    tickTime(mat, 0.5);
    const t1 = mat.uniforms.uTime?.value as number;
    tickTime(mat, 0.25);
    const t2 = mat.uniforms.uTime?.value as number;
    expect(t1).toBeCloseTo(0.5, 10);
    expect(t2).toBeCloseTo(0.75, 10);
    expect(t2).toBeGreaterThan(t1);
  });
});

describe('clearGrade 清警回落（T9 评审 Important 修复）', () => {
  it('⑤ 点亮后清警：uEdgeColor 归 idle 色（scan 项不受 boost 门控，只清 boost 会残留警色扫描带）+ uEdgeBoost=0 + uScanSpeed 不变量保持', () => {
    const { mat, edgeCaptured } = makeMockMaterial();
    applyGrade(mat, 'alarm', FX, STATE_COLORS);
    expect(edgeCaptured.hex).toBe(STATE_COLORS.alarm); // 先确证点亮
    clearGrade(mat, FX, STATE_COLORS);
    expect(edgeCaptured.hex).toBe(STATE_COLORS.idle); // 警色残留清零（面板/3D 两面一致）
    expect(mat.uniforms.uEdgeBoost?.value).toBe(0);
    expect(mat.uniforms.uScanSpeed?.value).toBe(FX.scanSpeed);
  });

  it('⑤b warn 清警同形状：uEdgeColor 归 idle（warn/alarm 两级清警同路径）', () => {
    const { mat, edgeCaptured } = makeMockMaterial();
    applyGrade(mat, 'warn', FX, STATE_COLORS);
    clearGrade(mat, FX, STATE_COLORS);
    expect(edgeCaptured.hex).toBe(STATE_COLORS.idle);
    expect(mat.uniforms.uEdgeBoost?.value).toBe(0);
  });
});
