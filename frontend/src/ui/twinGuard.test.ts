// twinGuard 钉（Task 9，TDD）：①世代序号守卫 next 递增、isCurrent 只认最新；
// ②轮询乱序：慢响应 A(t1) 晚于快响应 B(t2) 到达 → 最终只应用 B、A 丢弃
// （世代序号 + tick 回退双保险——本场景两道守卫同时命中，落点一致）；
// ③tick 回退隔离：同世代响应 tick 不增即丢——同 tick 重复响应幂等，
// 下游「已聚焦集合」不重复推镜断言；④stop 后计时器不再发轮、在途响应不落地；
// ⑤fetch 失败经 onError 上报且轮询不停（下一周期照常发起）。
// fake timers 驱动 interval；fetch 用受控 deferred 桩（不碰真网络、不碰 DOM）。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TickState } from '../api/twinClient.js';
import { createGuard, startPolling } from './twinGuard.js';

/** 快照桩：tick 任意、单工位 alarm（推镜/幂等断言的最小形状） */
function makeState(tick: number): TickState {
  return {
    tick,
    stations: [
      { id: 'st-01', name: '工位01-贴片', state: 'alarm', metrics: { load: 96, temp: 86 } },
    ],
  };
}

/** 受控 fetch 桩：每次调用入队一个手动决议句柄（乱序/慢响应全靠它摆布） */
interface PendingFetch {
  resolve(state: TickState): void;
  reject(err: unknown): void;
}

function createDeferredFetch(): { fetch(): Promise<TickState>; pending: PendingFetch[] } {
  const pending: PendingFetch[] = [];
  return {
    fetch() {
      return new Promise<TickState>((resolve, reject) => {
        pending.push({ resolve, reject });
      });
    },
    pending,
  };
}

/** 微任务冲刷：then 链一层，advanceTimersByTimeAsync(0) 足以排干 */
async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

describe('createGuard 世代序号守卫', () => {
  it('① next 递增（1 起），isCurrent 只认最新世代', () => {
    const guard = createGuard();
    const first = guard.next();
    const second = guard.next();
    expect(first).toBe(1);
    expect(second).toBe(2);
    expect(guard.isCurrent(first)).toBe(false); // 旧世代已作废
    expect(guard.isCurrent(second)).toBe(true);

    const third = guard.next();
    expect(third).toBe(3);
    expect(guard.isCurrent(second)).toBe(false);
    expect(guard.isCurrent(third)).toBe(true);
    expect(guard.isCurrent(99)).toBe(false); // 从未领过的号不认
  });
});

describe('startPolling 世代+tick 双保险', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('② 乱序到达：慢 A(t1) 晚于快 B(t2) → 只应用 B，A 丢弃', async () => {
    const { fetch, pending } = createDeferredFetch();
    const applied: number[] = [];
    const handle = startPolling(fetch, (s) => applied.push(s.tick), 2000);

    expect(pending).toHaveLength(1); // 首轮立即发起，不等第一个间隔
    await vi.advanceTimersByTimeAsync(2000); // 第二轮发起
    expect(pending).toHaveLength(2);

    pending[1]!.resolve(makeState(2)); // 快响应 B 先到
    await flush();
    pending[0]!.resolve(makeState(1)); // 慢响应 A 晚到
    await flush();

    expect(applied).toEqual([2]); // B 落地；A 被世代序号+tick 回退双保险丢弃
    handle.stop();
  });

  it('③ tick 回退隔离：同世代响应 tick 不增即丢——同 tick 重复响应不重复推镜（已聚焦集合断言）', async () => {
    const { fetch, pending } = createDeferredFetch();
    const applied: number[] = [];
    const focused = new Set<string>();
    const pushes: string[] = [];
    const handle = startPolling(
      fetch,
      (s) => {
        applied.push(s.tick);
        // main.ts 自动推镜同款形状：alarm 工位首次出现才推，已聚焦集合防重复
        for (const st of s.stations) {
          if (st.state === 'alarm' && !focused.has(st.id)) {
            focused.add(st.id);
            pushes.push(st.id);
          }
        }
      },
      2000,
    );

    pending[0]!.resolve(makeState(2)); // 首帧落地：st-01 alarm 推镜一次
    await flush();
    await vi.advanceTimersByTimeAsync(2000);
    pending[1]!.resolve(makeState(2)); // 同 tick 重复响应
    await flush();
    await vi.advanceTimersByTimeAsync(2000);
    pending[2]!.resolve(makeState(1)); // tick 回退
    await flush();

    expect(applied).toEqual([2]); // 后两轮全被 tick 回退守卫丢弃
    expect(pushes).toEqual(['st-01']); // 推镜恰好一次（幂等纪律）
    expect(focused.size).toBe(1);
    handle.stop();
  });

  it('④ stop 后计时器不再发轮、在途响应不落地', async () => {
    const { fetch, pending } = createDeferredFetch();
    const applied: number[] = [];
    const handle = startPolling(fetch, (s) => applied.push(s.tick), 2000);
    handle.stop();

    await vi.advanceTimersByTimeAsync(6000);
    expect(pending).toHaveLength(1); // stop 后无新轮

    pending[0]!.resolve(makeState(9)); // 在途响应晚到
    await flush();
    expect(applied).toEqual([]); // stop 后一律丢弃
  });

  it('⑤ fetch 失败经 onError 上报且轮询不停（下一周期照常发起）', async () => {
    const { fetch, pending } = createDeferredFetch();
    const errors: unknown[] = [];
    const handle = startPolling(fetch, () => {}, 2000, (err) => errors.push(err));

    pending[0]!.reject(new Error('boom'));
    await flush();
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('boom');

    await vi.advanceTimersByTimeAsync(2000); // 失败不终止循环
    expect(pending).toHaveLength(2);
    handle.stop();
  });
});
