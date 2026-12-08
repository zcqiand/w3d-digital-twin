// twinClient——前端孪生读面唯一入口（Task 5）。
// 相对路径 /api/...：同源直连，prod 由 vhost /api/ upstream 承接，无 VITE_* 烘焙环节。
// 类型面 = backend 镜像（真源 backend/src/twin/types.ts + routes/twin.ts + simulator.ts，
// 逐字段对齐，不发明字段）——Scenario=TwinConfig 镜像，TickState/StationSample 同名镜像。
// 三层错误归一：①网络层 fail 原样 throw（不包装）；②非 2xx 且 {error:{code,message}}
// JSON 体 → TwinError 透出后端 code/message；③非 2xx 坏体（HTML 等）→ fallback
// code="HTTP_<status>"。AbortSignal 全端点透传（轮询任务可随时打断在途请求）。

export const STATION_STATES = ['running', 'idle', 'warn', 'alarm'] as const;
export type StationState = (typeof STATION_STATES)[number];

/** backend TwinConfig 前端镜像（scenario = /api/scenario 全文） */
export interface Scenario {
  source: string;
  sim: { seed: number; tickMs: number };
  stations: Array<{ id: string; name: string; position: { x: number; z: number } }>;
  stateColors: Record<StationState, string>;
  grading: {
    idleUnder: number;
    warn: { loadOver: number; tempOver: number };
    alarm: { loadOver: number; tempOver: number };
  };
  fx: {
    scanSpeed: number;
    edgeBoost: number;
    bloom: { strength: number; radius: number; threshold: number };
  };
  camera: { padding: number };
}

/** backend TickState 前端镜像（/api/state 快照，metrics 与 state 后端钉死自洽） */
export interface TickState {
  tick: number;
  stations: Array<{
    id: string;
    name: string;
    state: StationState;
    metrics: { load: number; temp: number };
  }>;
}

/** 后端错误形状 {error:{code,message}} 的前端归一：status=HTTP 码，code 兜底 HTTP_<status> */
export class TwinError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'TwinError';
    this.status = status;
    this.code = code;
  }
}

/** 后端 4xx/5xx 统一错误体形状（Fastify error handler 输出） */
interface ApiErrorBody {
  error?: { code?: unknown; message?: unknown };
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { signal });
  } catch (err) {
    // ①网络层失败（断网/abort）原样外抛——调用方区分「网络坏」与「业务坏」
    throw err;
  }
  if (!res.ok) {
    // ②③非 2xx 归一：JSON 错误体取后端 code/message；坏体（HTML 等）fallback HTTP_<status>
    let code = `HTTP_${res.status}`;
    let message = res.statusText || `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as ApiErrorBody;
      if (typeof body.error?.code === 'string') code = body.error.code;
      if (typeof body.error?.message === 'string') message = body.error.message;
    } catch {
      // 坏体保持 fallback——HTML 错误页/网关页不假装成业务错误
    }
    throw new TwinError(res.status, code, message);
  }
  return (await res.json()) as T;
}

/** GET /api/scenario → twin.json 校验后全文（TwinConfig 镜像） */
export function fetchScenario(signal?: AbortSignal): Promise<Scenario> {
  return getJson<Scenario>('/api/scenario', signal);
}

/** GET /api/state → 当前 tick 全线快照（响应带 no-store，勿在客户端再缓存） */
export function fetchState(signal?: AbortSignal): Promise<TickState> {
  return getJson<TickState>('/api/state', signal);
}
