// CameraRig 测试——纯数学面（fitCameraToBox）+ 阻尼推镜面（CameraRig，jsdom 不碰渲染面）。
// PerspectiveCamera 只当数值/方法载体用（aspect/fov/position/lookAt），零 WebGL 上下文。

import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import {
  CameraRig,
  DEFAULT_CAMERA_PADDING,
  fitCameraToBox,
  type Box3Like,
  type CameraFraming,
} from './cameraRig.js';

/** 机位到目标点的距离（取景距离 dist 的观测面） */
function framingDistance(f: CameraFraming): number {
  return Math.hypot(
    f.position.x - f.target.x,
    f.position.y - f.target.y,
    f.position.z - f.target.z,
  );
}

/** ① 号用例盒：边长 1 正方体，中心在原点 */
const CUBE: Box3Like = {
  min: { x: -0.5, y: -0.5, z: -0.5 },
  max: { x: 0.5, y: 0.5, z: 0.5 },
};

/** ② 号用例盒：x 向 4 米宽盒 */
const WIDE: Box3Like = {
  min: { x: 0, y: 0, z: 0 },
  max: { x: 4, y: 1, z: 1 },
};

describe('fitCameraToBox 五步取景（纯数学）', () => {
  it('① 正方体盒 fov=60 aspect=1 padding=1.4 → dist 手工复算深等（0.5/tan30°×1.4≈1.2124）', () => {
    const framing = fitCameraToBox({ aspect: 1, fov: 60 }, CUBE, 1.4);
    // aspect=1 时水平半角=竖直半角=30°，dist=(1/2)/tan(30°)*1.4
    expect(framingDistance(framing)).toBeCloseTo(1.2124, 3);
  });

  it('② 宽盒 aspect=2 → 水平半角起作用，dist>① 且手工复算深等（2/tan49.1°×1.4≈2.4249）', () => {
    const cubeDist = framingDistance(fitCameraToBox({ aspect: 1, fov: 60 }, CUBE, 1.4));
    const framing = fitCameraToBox({ aspect: 2, fov: 60 }, WIDE, 1.4);
    // hHalf=atan(tan30°*2)=49.1066°，dist=(4/2)/tan(hHalf)*1.4=2.4249
    expect(framingDistance(framing)).toBeCloseTo(2.4249, 3);
    expect(framingDistance(framing)).toBeGreaterThan(cubeDist);
  });

  it('③ 零尺寸盒 → 输出全分量有限且 dist 基于下限 0.5（0.25/tan30°×1.4≈0.6062）', () => {
    const framing = fitCameraToBox(
      { aspect: 1, fov: 60 },
      { min: { x: 1, y: 2, z: 3 }, max: { x: 1, y: 2, z: 3 } },
      1.4,
    );
    for (const v of [framing.position.x, framing.position.y, framing.position.z,
      framing.target.x, framing.target.y, framing.target.z]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(framingDistance(framing)).toBeCloseTo(0.6062, 3);
  });

  it('④ target=盒中心深等', () => {
    const framing = fitCameraToBox({ aspect: 2, fov: 60 }, WIDE, 1.4);
    expect(framing.target).toEqual({ x: 2, y: 0.5, z: 0.5 });
  });

  it('⑦ padding ≤ 1 throw（=1 / <1 均拒）', () => {
    expect(() => fitCameraToBox({ aspect: 1, fov: 60 }, CUBE, 1)).toThrow();
    expect(() => fitCameraToBox({ aspect: 1, fov: 60 }, CUBE, 0.9)).toThrow();
    expect(() => fitCameraToBox({ aspect: 1, fov: 60 }, CUBE, 1.4)).not.toThrow();
  });
});

describe('CameraRig 阻尼推镜', () => {
  function makeRig(box: Box3Like, aspect = 1): { camera: PerspectiveCamera; rig: CameraRig; want: CameraFraming } {
    const camera = new PerspectiveCamera(60, aspect, 0.1, 1000);
    camera.position.set(10, 10, 10);
    const rig = new CameraRig(camera);
    rig.focusBox(box);
    const want = fitCameraToBox({ aspect, fov: 60 }, box, DEFAULT_CAMERA_PADDING);
    return { camera, rig, want };
  }

  it('⑤ focusBox 后循环 update(0.016) 至停推，机位≈目标（容差 0.01）且朝向盒中心', () => {
    const { camera, rig, want } = makeRig(CUBE);
    let frames = 0;
    while (!rig.settled && frames < 500) {
      rig.update(0.016);
      frames += 1;
    }
    expect(rig.settled).toBe(true);
    expect(frames).toBeLessThan(500);
    expect(Math.abs(camera.position.x - want.position.x)).toBeLessThan(0.01);
    expect(Math.abs(camera.position.y - want.position.y)).toBeLessThan(0.01);
    expect(Math.abs(camera.position.z - want.position.z)).toBeLessThan(0.01);
    // lookAt 已生效：视线方向 = 机位→盒中心
    camera.updateMatrixWorld();
    const dir = camera.getWorldDirection(new Vector3());
    const toCenter = new Vector3(
      want.target.x - camera.position.x,
      want.target.y - camera.position.y,
      want.target.z - camera.position.z,
    ).normalize();
    expect(dir.distanceTo(toCenter)).toBeLessThan(0.01);
  });

  it('⑥ 重复 focusBox 同盒 = 幂等（已停推后再推不抖动）', () => {
    const { camera, rig, want } = makeRig(CUBE);
    while (!rig.settled) rig.update(0.016);
    const before = camera.position.clone();
    rig.focusBox(CUBE);
    rig.update(0.016);
    expect(camera.position.distanceTo(before)).toBeLessThan(1e-6);
    while (!rig.settled) rig.update(0.016);
    expect(camera.position.distanceTo(before)).toBeLessThan(1e-6);
    expect(camera.position.distanceTo(new Vector3(want.position.x, want.position.y, want.position.z))).toBeLessThan(0.01);
  });

  it('⑧ focusOverview 全场景盒 → 同样收敛到 fitCameraToBox 结果', () => {
    const scene: Box3Like = { min: { x: -5, y: 0, z: -4 }, max: { x: 5, y: 3, z: 4 } };
    const { camera, rig, want } = makeRig(scene);
    while (!rig.settled) rig.update(0.016);
    expect(Math.abs(camera.position.x - want.position.x)).toBeLessThan(0.01);
    expect(Math.abs(camera.position.y - want.position.y)).toBeLessThan(0.01);
    expect(Math.abs(camera.position.z - want.position.z)).toBeLessThan(0.01);
  });

  it('⑦b CameraRig 构造 padding ≤ 1 throw', () => {
    expect(() => new CameraRig(new PerspectiveCamera(60, 1, 0.1, 1000), 1)).toThrow();
    expect(() => new CameraRig(new PerspectiveCamera(60, 1, 0.1, 1000), 1.4)).not.toThrow();
  });
});
