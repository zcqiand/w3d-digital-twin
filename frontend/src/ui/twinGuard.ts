// twinGuard——轮询世代守卫 + tick 回退双保险（Task 9）。
// createGuard 是 asset-qc createGenerationGuard 的抽纯同款（本仓独立实现）：
// 请求发出前 next() 领号，响应到达先 isCurrent(gen) 验号——晚到旧响应静默丢弃。
// 判定只看序号不看错误类型：fetch reject（含 abort）与真断链在错误层不可区分，
// catch 后靠错误形状判「是不是自己取消」是禁止姿势，序号是唯一真相（案例二 M3 同禁）。
// startPolling 双保险：①世代序号守卫（晚到旧响应丢弃）②tick 回退守卫
// （同 tick 重复响应幂等丢弃；tick 回高→0 视为服务端重启走 resync 重置基线并落地——
// tick 真源=simulator bootAt，部署重启后归零重计数，下游告警自动推镜不重复触发）。
// 纯逻辑零 DOM 零三方依赖：fake timers 可测；fetch/apply 由调用方注入（编排归 main.ts）。

import type { TickState } from '../api/twinClient.js';

export interface GenerationGuard {
  /** 领取新世代号：作废所有先前世代的响应资格，返回递增序号（1 起）。 */
  next(): number;
  /** 该世代号是否仍是当前世代（false = 晚到的旧响应，调用方必须丢弃且不写状态）。 */
  isCurrent(id: number): boolean;
}

export function createGuard(): GenerationGuard {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isCurrent(id: number): boolean {
      return id === current;
    },
  };
}

export interface PollingHandle {
  /** 停止轮询：清计时器 + 作废在途响应（stop 后到达的响应一律丢弃）。 */
  stop(): void;
}

/**
 * 2s 轮询台（intervalMs 读 scenario.sim.tickMs）：首轮立即发起，此后按间隔循环。
 * 每轮领新世代号；响应到达依次过双保险（世代验号 → tick 回退），全过才 apply。
 * 单轮失败不终止循环（下一周期照常发起），错误经 onError 上报（面板状态行消费，
 * 可选参——本件不吞错：没挂 onError 的调用方自行决定是否静默）。
 */
export function startPolling(
  fetch: () => Promise<TickState>,
  apply: (state: TickState) => void,
  intervalMs: number,
  onError?: (err: unknown) => void,
): PollingHandle {
  const guard = createGuard();
  let lastAppliedTick: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined = undefined;
  let stopped = false;

  const cycle = (): void => {
    if (stopped) return;
    const gen = guard.next();
    void fetch()
      .then((state) => {
        if (stopped || !guard.isCurrent(gen)) return; // 双保险①世代序号：晚到旧响应丢弃
        if (lastAppliedTick !== null) {
          if (state.tick === lastAppliedTick) return; // 双保险②a同 tick 重复响应：幂等丢弃
          if (state.tick < lastAppliedTick) {
            // 双保险②b服务端重启恢复：tick 真源=simulator bootAt（容器创建时刻），
            // 部署重启后 bootAt 重置、tick 从 0 重计数——世代守卫只管本会话晚到响应，
            // 拦不住重启归零；视作 resync：重置基线并落地（否则已打开页面永久静默
            // 丢弃后续全部响应=面板冻结无提示，opus 终审 Important 实锤）
            lastAppliedTick = state.tick;
            apply(state);
            return;
          }
        }
        lastAppliedTick = state.tick;
        apply(state);
      })
      .catch((err: unknown) => {
        if (!stopped) onError?.(err);
      });
  };

  cycle(); // 首轮立即发起
  timer = setInterval(cycle, intervalMs);
  return {
    stop(): void {
      stopped = true;
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}
