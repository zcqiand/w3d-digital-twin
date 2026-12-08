// sceneBuilder 钉（Task 6，TDD）：WebGL 不进 jsdom——NodeFactory 注入假对象工厂，
// 不 import three 渲染面（仅 import type，编译期擦除）。钉五个面：
// ①8 工位逐座建组+group.position 深等 scenario 坐标；②device userData.stationId 对位（raycast 锚）；
// ③图元尺寸/初始色全出固定常量；④双建双拍：同 scenario 两次 build 节点树形状逐位一致（零随机源）；
// ⑤setBaseColor 落到 device 材质面。

import { describe, expect, it } from 'vitest';
import type { Group, Mesh, Object3D } from 'three';
import type { Scenario } from '../api/twinClient.js';
import { buildStations, STATION_LAYOUT, type NodeFactory, type StationRig } from './sceneBuilder.js';

/** 假节点：只记录拼装调用结果，零 three 实例（WebGL 不进 jsdom） */
interface FakeNode {
  name: string;
  position: { x: number; y: number; z: number };
  userData: Record<string, unknown>;
  children: FakeNode[];
  dims: { w: number; h: number; d: number } | null;
  colorHex: string;
}

function fakeNode(name: string): FakeNode {
  return { name, position: { x: 0, y: 0, z: 0 }, userData: {}, children: [], dims: null, colorHex: '' };
}

/** 假工厂：groups/meshes 登记簿供测试直读，scene 也走同款假对象 */
function makeFakeFactory() {
  const groups: FakeNode[] = [];
  const meshes: FakeNode[] = [];
  const sceneFake = fakeNode('scene');
  const factory: NodeFactory = {
    createGroup(name) {
      const n = fakeNode(name);
      groups.push(n);
      return n as unknown as Group;
    },
    createMesh(name, dims, colorHex) {
      const n = fakeNode(name);
      n.dims = { ...dims };
      n.colorHex = colorHex;
      meshes.push(n);
      return n as unknown as Mesh;
    },
    add(parent, child) {
      (parent as unknown as FakeNode).children.push(child as unknown as FakeNode);
    },
    place(node, x, y, z) {
      (node as unknown as FakeNode).position = { x, y, z };
    },
    paint(mesh, colorHex) {
      (mesh as unknown as FakeNode).colorHex = colorHex;
    },
  };
  return { factory, groups, meshes, scene: sceneFake as unknown as Object3D };
}

const STATION_IDS = ['st-01', 'st-02', 'st-03', 'st-04', 'st-05', 'st-06', 'st-07', 'st-08'];

function scenarioFixture(): Scenario {
  return {
    source: 'backend/data/twin.json',
    sim: { seed: 20480, tickMs: 2000 },
    stations: STATION_IDS.map((id, i) => ({
      id,
      name: `工位${i + 1}`,
      position: { x: -7 + i * 2, z: i % 2 === 0 ? -4 : 4 },
    })),
    stateColors: { running: '#2e7d32', idle: '#9e9e9e', warn: '#f9a825', alarm: '#c62828' },
    grading: {
      idleUnder: 15,
      warn: { loadOver: 70, tempOver: 68 },
      alarm: { loadOver: 90, tempOver: 86 },
    },
    fx: {
      scanSpeed: 1.2,
      edgeBoost: 0.6,
      bloom: { strength: 0.8, radius: 0.4, threshold: 0.85 },
    },
    camera: { padding: 1.15 },
  };
}

/** 节点树形状序列化：确定性双拍的比对面（位置/尺寸/色/userData 逐位） */
function shape(rigs: Map<string, StationRig>): unknown {
  return [...rigs.values()].map((rig) => {
    const g = rig.group as unknown as FakeNode;
    return {
      id: rig.id,
      groupPos: g.position,
      children: g.children.map((c) => ({
        name: c.name,
        pos: c.position,
        dims: c.dims,
        colorHex: c.colorHex,
        userData: c.userData,
      })),
    };
  });
}

describe('buildStations', () => {
  it('8 工位逐座建组：rigs.size=8 且 id 对位', () => {
    const { factory, scene } = makeFakeFactory();
    const scenario = scenarioFixture();
    const rigs = buildStations(scene, scenario, factory);
    expect(rigs.size).toBe(8);
    for (const st of scenario.stations) {
      const rig = rigs.get(st.id);
      expect(rig, `工位 ${st.id} 缺组`).toBeDefined();
      expect(rig?.id).toBe(st.id);
    }
  });

  it('group.position 深等 scenario 坐标（y=0 落地），组全挂 scene', () => {
    const { factory, groups, scene } = makeFakeFactory();
    const scenario = scenarioFixture();
    const rigs = buildStations(scene, scenario, factory);
    for (const st of scenario.stations) {
      const rig = rigs.get(st.id);
      expect(rig?.group.position).toEqual({ x: st.position.x, y: 0, z: st.position.z });
    }
    expect(groups).toHaveLength(8);
    expect((scene as unknown as FakeNode).children).toHaveLength(8);
  });

  it('device mesh userData.stationId 对位（raycast 锚），组内 desk+device 两图元命名对位', () => {
    const { factory, scene } = makeFakeFactory();
    const rigs = buildStations(scene, scenarioFixture(), factory);
    for (const rig of rigs.values()) {
      expect(rig.device.userData.stationId).toBe(rig.id);
      const g = rig.group as unknown as FakeNode;
      expect(g.children).toHaveLength(2);
      expect(g.children.map((c) => c.name)).toEqual([`${rig.id}-desk`, `${rig.id}-device`]);
    }
  });

  it('图元尺寸全出固定常量：desk 尺寸/台面高、device 尺寸/坐台面，初始色出常量', () => {
    const { factory, scene } = makeFakeFactory();
    const rigs = buildStations(scene, scenarioFixture(), factory);
    const deskY = STATION_LAYOUT.desk.topY - STATION_LAYOUT.desk.h / 2;
    const deviceY = STATION_LAYOUT.desk.topY + STATION_LAYOUT.device.h / 2;
    for (const rig of rigs.values()) {
      const [desk, device] = (rig.group as unknown as FakeNode).children;
      expect(desk?.dims).toEqual({
        w: STATION_LAYOUT.desk.w,
        h: STATION_LAYOUT.desk.h,
        d: STATION_LAYOUT.desk.d,
      });
      expect(desk?.position).toEqual({ x: 0, y: deskY, z: 0 });
      expect(desk?.colorHex).toBe(STATION_LAYOUT.desk.colorHex);
      expect(device?.dims).toEqual({
        w: STATION_LAYOUT.device.w,
        h: STATION_LAYOUT.device.h,
        d: STATION_LAYOUT.device.d,
      });
      expect(device?.position).toEqual({ x: 0, y: deviceY, z: 0 });
    }
  });

  it('双建双拍：同 scenario 两次 build 节点树形状逐位一致（确定性/零随机源）', () => {
    const scenario = scenarioFixture();
    const a = makeFakeFactory();
    const b = makeFakeFactory();
    const rigsA = buildStations(a.scene, scenario, a.factory);
    const rigsB = buildStations(b.scene, scenario, b.factory);
    expect(shape(rigsA)).toEqual(shape(rigsB));
  });

  it('setBaseColor 落到 device 材质面（不触 desk）', () => {
    const { factory, scene } = makeFakeFactory();
    const rigs = buildStations(scene, scenarioFixture(), factory);
    const rig = rigs.get('st-03');
    expect(rig).toBeDefined();
    rig?.setBaseColor('#123abc');
    const [desk, device] = (rig?.group as unknown as FakeNode).children;
    expect(device?.colorHex).toBe('#123abc');
    expect(desk?.colorHex).toBe(STATION_LAYOUT.desk.colorHex);
  });
});
