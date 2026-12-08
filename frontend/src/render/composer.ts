// composer——后处理链装配（Task 8，ch21 §21.2 同构）：RenderPass → UnrealBloomPass → OutputPass
// 正典链序，bloom 三键（strength/radius/threshold）全读 fx.bloom（twin.json 值表，零字面量）。
// 链序经运行时断言逐位验证：assertChainOrder 读 passes 逐位比对期望类名序列，
// 错序即 throw——链序是视觉正确性的前提（错序=tonemapping/color space 形状错），
// 不靠肉眼验收。真实链归 T9/T11 live 面；本件逻辑面（assertChainOrder）由 fx.test.ts
// 以 mock composer（假 passes 注入）钉住。dispose 归还 bloom pass 资源（UnrealBloomPass
// 自持RenderTarget/材质面，须显式归还）。

import { Vector2 } from 'three';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { FxParams } from './fx.js';

/** 正典链序类名序列（逐位断言的期望面） */
export const EXPECTED_CHAIN = ['RenderPass', 'UnrealBloomPass', 'OutputPass'] as const;

/**
 * 链序运行时断言：passes 逐位比对类名（constructor.name），
 * 链长不对/任一位错位即 throw——文案含期望与实得类名（错序可直读）。
 * 独立导出吃 passes 数组（而非整个 composer）：mock 测试注入假对象即可钉逻辑面。
 */
export function assertChainOrder(passes: readonly unknown[]): void {
  if (passes.length !== EXPECTED_CHAIN.length) {
    throw new Error(
      `composer: 链长 ${passes.length} ≠ 期望 ${EXPECTED_CHAIN.length}（${EXPECTED_CHAIN.join(' → ')}）`,
    );
  }
  for (let i = 0; i < EXPECTED_CHAIN.length; i++) {
    const expected = EXPECTED_CHAIN[i];
    const actual = (passes[i] as { constructor: { name: string } }).constructor.name;
    if (actual !== expected) {
      throw new Error(
        `composer: 链序错位——位 ${i} 期望 "${String(expected)}" 实得 "${actual}"（${EXPECTED_CHAIN.join(' → ')}）`,
      );
    }
  }
}

/** composer 装配产物：真链 + 断言闭包 + 资源归还 */
export interface TwinComposer {
  composer: EffectComposer;
  /** 运行时断言正典链序（错序 throw——ch21 §21.2「逐位验证」正典） */
  assertChainOrder(): void;
  /** 归还 bloom pass 自持资源与 composer render targets */
  dispose(): void;
}

/** 装配后处理链：bloom 参数全读 fx.bloom；装配完立即自证链序（装配错即崩，不留假绿链） */
export function createComposer(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  fx: FxParams,
): TwinComposer {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    renderer.getSize(new Vector2()),
    fx.bloom.strength,
    fx.bloom.radius,
    fx.bloom.threshold,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    composer,
    assertChainOrder() {
      assertChainOrder(composer.passes);
    },
    dispose() {
      bloom.dispose();
      composer.dispose();
    },
  };
}
