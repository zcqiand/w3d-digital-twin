// sceneBuilder——程序化工位确定性拼装（Task 6）。
// desk+device 两图元：尺寸/初始色全固定常量、group position 全来自 scenario.stations，
// 零随机源——同 scenario 任意次 buildStations 输出节点树形状逐位一致
// （相机取景/raycast/状态着色三个下游任务共用的地基）。
// NodeFactory 注入隔离 WebGL：jsdom 测试注入假对象工厂（渲染面不进 jsdom 铁律），
// 浏览器走 threeNodeFactory——几何/材质只是 CPU 对象，WebGL 上下文由 renderer 层另起。
// 状态着色零字面量：device 初始中性灰在此（布局常量面），状态色全由 colorMap 从 scenario 读。

import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Object3D } from 'three';
import type { Scenario } from '../api/twinClient.js';

/**
 * 布局常量（米）：桌面台面高 0.9 / 厚 0.1，设备坐台面居中。
 * 这是场景布局面（非数据面）——数值权威纪律（全部业务数值只落 twin.json）不覆盖几何常量。
 */
export const STATION_LAYOUT = {
  desk: { w: 2.4, h: 0.1, d: 1.2, topY: 0.9, colorHex: '#8d8d8d' },
  device: { w: 0.9, h: 0.6, d: 0.6, colorHex: '#9e9e9e' },
} as const;

export interface StationRig {
  id: string;
  group: Group;
  device: Mesh;
  /** 状态着色唯一入口（colorMap 调用）：只动 device 材质面 */
  setBaseColor(hex: string): void;
}

interface BoxDims {
  w: number;
  h: number;
  d: number;
}

/** 渲染面最小抽象：真实现=three，测试=假对象工厂（同接口） */
export interface NodeFactory {
  createGroup(name: string): Group;
  createMesh(name: string, dims: BoxDims, colorHex: string): Mesh;
  add(parent: Object3D, child: Object3D): void;
  place(node: Object3D, x: number, y: number, z: number): void;
  paint(mesh: Mesh, colorHex: string): void;
}

/** three 真实现：不创建 renderer/WebGL 上下文 */
export const threeNodeFactory: NodeFactory = {
  createGroup(name) {
    const g = new Group();
    g.name = name;
    return g;
  },
  createMesh(name, dims, colorHex) {
    const geo = new BoxGeometry(dims.w, dims.h, dims.d);
    const mat = new MeshStandardMaterial({ color: new Color(colorHex) });
    const m = new Mesh(geo, mat);
    m.name = name;
    return m;
  },
  add(parent, child) {
    parent.add(child);
  },
  place(node, x, y, z) {
    node.position.set(x, y, z);
  },
  paint(mesh, colorHex) {
    (mesh.material as MeshStandardMaterial).color.set(colorHex);
  },
};

/**
 * 程序化建全线工位：每座一 group（position=scenario 坐标，y=0 落地），
 * 内挂 desk+device 两 mesh（局部坐标，固定尺寸常量）；device userData.stationId=id（raycast 锚）。
 * 返回 id→rig 有序 Map（scenario.stations 顺序即遍历顺序）。
 */
export function buildStations(
  scene: Object3D,
  scenario: Scenario,
  makeNode: NodeFactory = threeNodeFactory,
): Map<string, StationRig> {
  const rigs = new Map<string, StationRig>();
  const deskY = STATION_LAYOUT.desk.topY - STATION_LAYOUT.desk.h / 2;
  const deviceY = STATION_LAYOUT.desk.topY + STATION_LAYOUT.device.h / 2;
  for (const st of scenario.stations) {
    const group = makeNode.createGroup(`station-${st.id}`);
    makeNode.place(group, st.position.x, 0, st.position.z);

    const { w: dw, h: dh, d: dd } = STATION_LAYOUT.desk;
    const desk = makeNode.createMesh(`${st.id}-desk`, { w: dw, h: dh, d: dd }, STATION_LAYOUT.desk.colorHex);
    makeNode.place(desk, 0, deskY, 0);

    const { w: gw, h: gh, d: gd } = STATION_LAYOUT.device;
    const device = makeNode.createMesh(`${st.id}-device`, { w: gw, h: gh, d: gd }, STATION_LAYOUT.device.colorHex);
    makeNode.place(device, 0, deviceY, 0);
    device.userData.stationId = st.id;

    makeNode.add(group, desk);
    makeNode.add(group, device);
    makeNode.add(scene, group);

    rigs.set(st.id, {
      id: st.id,
      group,
      device,
      setBaseColor: (hex: string) => makeNode.paint(device, hex),
    });
  }
  return rigs;
}
