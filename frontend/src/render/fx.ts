// fx——告警分级高亮特效（Task 8，ch21 §21.1 同构）：边缘菲涅尔近似 + 扫描环底座，
// 一套 GLSL 两个效果全在 shader 里；warn/alarm 分级差异化只动 uniform
// （uEdgeColor 读 stateColors 表，uEdgeBoost 读 fx 内插）——色值零字面量
// （真源=scenario.stateColors），boost 内插系数 0.6/1.0 是本件值表（brief 钉死）。
// applyGrade/tickTime 吃结构化 uniform 袋（ShaderMaterial 结构子集）——jsdom 测试
// 注入 mock uniform 对象形状，three 运行时面不进测试（同 sceneBuilder 铁律）；
// makeEdgeHighlightMaterial 是 three 真面（Color/ShaderMaterial 均 CPU 对象，零 WebGL 上下文），
// 由 T9 面板装配接线（本件不建 renderer/不进渲染循环）。

import { Color, ShaderMaterial } from 'three';
import type { Scenario } from '../api/twinClient.js';

/** fx 参数（T5 twinClient Scenario.fx 镜像单源） */
export type FxParams = Scenario['fx'];

/** 分级封闭集：只有 warn/alarm 两态告警（running/idle 走 colorMap 基色面） */
export type AlertGrade = 'warn' | 'alarm';

/** 分级色表：只要 warn/alarm 两键（Scenario.stateColors 的子集，传全表也兼容） */
export type GradeStateColors = Pick<Scenario['stateColors'], AlertGrade>;

/** 清警色表：分级两键 + idle 中性基色（clearGrade 回落锚，传全表也兼容） */
export type ClearStateColors = Pick<Scenario['stateColors'], AlertGrade | 'idle'>;

/**
 * 分级 boost 内插值表（brief 钉死，非色值面）：warn=暖黄低亮 ×0.6，alarm=红高亮 ×1.0。
 * 入参 fx.edgeBoost 为满档基准（twin.json=1.2）。
 */
export const GRADE_BOOST_FACTOR: Record<AlertGrade, number> = { warn: 0.6, alarm: 1.0 };

/** uniform 袋最小结构：three IUniform 的结构镜像（{value: any}） */
export interface UniformLike<T = unknown> {
  value: T;
}

/** 可分级材质最小结构：ShaderMaterial 的结构子集（真实 ShaderMaterial 结构兼容可直接传入） */
export interface GradeableMaterial {
  uniforms: Record<string, UniformLike>;
}

/** 色值写入最小结构：three Color.set 的结构镜像（mock 用捕获对象替身） */
interface ColorSetter {
  set(hex: string): unknown;
}

function requireUniform<T>(mat: GradeableMaterial, name: string): UniformLike<T> {
  const u = mat.uniforms[name];
  if (!u) {
    throw new Error(`fx: 材质缺 uniform "${name}"——须由 makeEdgeHighlightMaterial 产出（GLSL 一套两效果共用五 uniform）`);
  }
  return u as UniformLike<T>;
}

/**
 * 边缘高亮材质：GLSL 一套两效果——边缘=菲涅尔近似 dot(viewDir, normal)，
 * 扫描=y 向正弦带随 uTime×uScanSpeed 上移。初始全中性（uEdgeColor=基色、
 * uEdgeBoost/uScanSpeed/uTime=0），分级/时钟全由 applyGrade/tickTime 推。
 */
export function makeEdgeHighlightMaterial(params: { baseColor: string }): ShaderMaterial {
  const base = new Color(params.baseColor);
  return new ShaderMaterial({
    uniforms: {
      uBaseColor: { value: base.clone() },
      uEdgeColor: { value: base.clone() },
      uEdgeBoost: { value: 0 },
      uScanSpeed: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vWorldY;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPosition.xyz);
        vWorldY = (modelMatrix * vec4(position, 1.0)).y;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uEdgeColor;
      uniform float uEdgeBoost;
      uniform float uScanSpeed;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying float vWorldY;
      const float SCAN_DENSITY = 10.0;
      const float TWO_PI = 6.2831853;
      const float SCAN_TINT = 0.15;
      const float FRESNEL_POWER = 2.0;
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vViewDir), normalize(vNormal))), FRESNEL_POWER);
        float scan = 0.5 + 0.5 * sin(vWorldY * SCAN_DENSITY - uTime * uScanSpeed * TWO_PI);
        vec3 color = uBaseColor
          + uEdgeColor * fresnel * uEdgeBoost
          + uEdgeColor * scan * SCAN_TINT;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

/**
 * 分级落色：state 封闭集 {warn, alarm} 表外 throw（不设第 3 级）；
 * uEdgeColor←stateColors[state]（色值零字面量）、uEdgeBoost←fx.edgeBoost×GRADE_BOOST_FACTOR[state]、
 * uScanSpeed←fx.scanSpeed（分级不变量，fx 进入材质的唯一通道，幂等可重刷）。
 */
export function applyGrade(
  mat: GradeableMaterial,
  state: AlertGrade,
  fx: FxParams,
  stateColors: GradeStateColors,
): void {
  if (state !== 'warn' && state !== 'alarm') {
    throw new Error(`fx.applyGrade: 表外分级 "${String(state)}"——分级封闭集 {warn, alarm} 不设第 3 级`);
  }
  const edge = requireUniform<ColorSetter>(mat, 'uEdgeColor');
  edge.value.set(stateColors[state]);
  requireUniform<number>(mat, 'uEdgeBoost').value = fx.edgeBoost * GRADE_BOOST_FACTOR[state];
  requireUniform<number>(mat, 'uScanSpeed').value = fx.scanSpeed;
}

/**
 * 清警回落（T9 评审 Important 修复）：uEdgeColor 归中性基色（stateColors.idle）+
 * uEdgeBoost=0——fragment 的 scan 项 `uEdgeColor * scan * SCAN_TINT` 不受 boost 门控，
 * 只清 boost 会残留低强度警色扫描带（面板已清、3D 还在闪=两面说谎）；
 * uScanSpeed 保持 fx 不变量（分级进入材质的唯一通道，与 applyGrade 同锚）。
 */
export function clearGrade(mat: GradeableMaterial, fx: FxParams, stateColors: ClearStateColors): void {
  requireUniform<ColorSetter>(mat, 'uEdgeColor').value.set(stateColors.idle);
  requireUniform<number>(mat, 'uEdgeBoost').value = 0;
  requireUniform<number>(mat, 'uScanSpeed').value = fx.scanSpeed;
}

/** 推扫描时钟：uTime += dt（渲染循环每帧调，正 dt 下单调） */
export function tickTime(mat: GradeableMaterial, dt: number): void {
  const time = requireUniform<number>(mat, 'uTime');
  time.value += dt;
}
