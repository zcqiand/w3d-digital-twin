// CameraRig——ch7 §7.3 正典五步取景 + 阻尼推镜（Task 7）。
// fitCameraToBox 纯数学：不 import three，camera 参数只消费 {aspect, fov} 两个数；
// CameraRig 只在类型位收真 three PerspectiveCamera（运行时只调 position/lookAt 方法），
// update(dt) 用纯数值 dt——jsdom 测试不碰渲染面（渲染面不进 jsdom 铁律）。
// padding 真源=scenario.camera.padding（T9 装配侧从 Scenario 读入构造器）；
// focusOverview 接受全场景盒：装配侧先把 stations 包围盒 Box3.union 成一个盒再传入
// （union 归装配侧、rig 只管取景——取景与集合解耦，纯数值可测）。

import type { Box3, PerspectiveCamera } from 'three';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Box3Like {
  min: Vec3;
  max: Vec3;
}

export interface CameraFraming {
  position: Vec3;
  target: Vec3;
}

/** 斜上定值机位方向（ch7 §7.3 第⑤步）：normalize(1, 0.9, 1)，远端偏移 */
const VIEW_DIRECTION: Vec3 = (() => {
  const len = Math.hypot(1, 0.9, 1);
  return { x: 1 / len, y: 0.9 / len, z: 1 / len };
})();

/** 退化盒下限（米）：盒任一维 0 → maxDim 钳到 0.5，防机位推到盒里 */
const MIN_BOX_DIMENSION = 0.5;

/** padding 默认值=scenario.camera.padding（签名兜底；真值由 T9 装配侧传入） */
export const DEFAULT_CAMERA_PADDING = 1.4;

/** 到位阈值（米）：机位/注视点距目标 < 0.01 判停推 */
const SETTLE_EPSILON = 0.01;

/**
 * ch7 §7.3 五步取景：
 * ①包围盒取中心 ②取最大维度（退化钳制 0.5 下限）③半张角换算（fov 竖直→水平按
 * aspect 换算取大者）④dist=(maxDim/2)/tan(半角)*padding ⑤斜上定值机位（远端偏移）。
 */
export function fitCameraToBox(
  camera: { aspect: number; fov: number },
  box: Box3Like,
  padding: number,
): CameraFraming {
  if (!(padding > 1)) {
    throw new Error(`padding must be > 1, got ${padding}`);
  }

  // ① 包围盒取中心
  const target: Vec3 = {
    x: (box.min.x + box.max.x) / 2,
    y: (box.min.y + box.max.y) / 2,
    z: (box.min.z + box.max.z) / 2,
  };

  // ② 最大维度（退化钳制：零尺寸盒下限 0.5）
  const maxDim = Math.max(
    Math.abs(box.max.x - box.min.x),
    Math.abs(box.max.y - box.min.y),
    Math.abs(box.max.z - box.min.z),
    MIN_BOX_DIMENSION,
  );

  // ③ 半张角：fov 为竖直角（three 度量约定），水平按 aspect 换算，取大者
  const verticalHalf = (camera.fov * Math.PI) / 180 / 2;
  const horizontalHalf = Math.atan(Math.tan(verticalHalf) * camera.aspect);
  const halfAngle = Math.max(verticalHalf, horizontalHalf);

  // ④ 取景距离
  const dist = ((maxDim / 2) / Math.tan(halfAngle)) * padding;

  // ⑤ 斜上定值机位：中心沿固定方向远端偏移 dist
  const position: Vec3 = {
    x: target.x + VIEW_DIRECTION.x * dist,
    y: target.y + VIEW_DIRECTION.y * dist,
    z: target.z + VIEW_DIRECTION.z * dist,
  };

  return { position, target };
}

/**
 * 相机推镜台：focusBox/focusOverview 只算目标机位，update(dt) 帧率无关阻尼插值
 * （1 - 0.001^dt 指数趋近），到位距离 < 0.01 停推（幂等：已到位再推不抖动）。
 */
export class CameraRig {
  private readonly camera: PerspectiveCamera;
  private readonly padding: number;
  private desired: CameraFraming | null = null;
  private lookAtPoint: Vec3 = { x: 0, y: 0, z: 0 };
  private settledFlag = true;

  constructor(camera: PerspectiveCamera, padding: number = DEFAULT_CAMERA_PADDING) {
    if (!(padding > 1)) {
      throw new Error(`padding must be > 1, got ${padding}`);
    }
    this.camera = camera;
    this.padding = padding;
  }

  /** 聚焦单盒：three Box3 与纯数值 Box3Like 结构同构（min/max 各 x/y/z 三个数），双收 */
  focusBox(box: Box3 | Box3Like): void {
    this.focus(box);
  }

  /** 全场景取景：装配侧先把 stations 包围盒 union 成一个盒再传入 */
  focusOverview(sceneBox: Box3Like): void {
    this.focus(sceneBox);
  }

  /** 停推信号：update 循环的收敛判据 */
  get settled(): boolean {
    return this.settledFlag;
  }

  /** 阻尼推镜一步；dt ≤ 0 或已停推时为 no-op */
  update(dt: number): void {
    if (this.settledFlag || this.desired === null || dt <= 0) return;
    const k = 1 - Math.pow(0.001, dt);
    const p = this.camera.position;
    const d = this.desired.position;
    const l = this.lookAtPoint;
    const t = this.desired.target;
    p.x += (d.x - p.x) * k;
    p.y += (d.y - p.y) * k;
    p.z += (d.z - p.z) * k;
    l.x += (t.x - l.x) * k;
    l.y += (t.y - l.y) * k;
    l.z += (t.z - l.z) * k;
    this.camera.lookAt(l.x, l.y, l.z);
    if (
      Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z) < SETTLE_EPSILON &&
      Math.hypot(t.x - l.x, t.y - l.y, t.z - l.z) < SETTLE_EPSILON
    ) {
      p.set(d.x, d.y, d.z);
      this.lookAtPoint = { ...t };
      this.camera.lookAt(t.x, t.y, t.z);
      this.settledFlag = true;
    }
  }

  private focus(box: Box3Like): void {
    const framing = fitCameraToBox(
      { aspect: this.camera.aspect, fov: this.camera.fov },
      box,
      this.padding,
    );
    // 注视点续用上次停推位置阻尼趋近新目标，避免视线瞬跳；
    // 首次聚焦无历史视线可续，直落目标（机位仍阻尼推）
    if (this.desired === null) {
      this.lookAtPoint = { ...framing.target };
    }
    this.desired = framing;
    this.settledFlag = false;
  }
}
