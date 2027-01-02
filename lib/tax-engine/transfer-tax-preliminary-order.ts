/**
 * 예정신고 세액(가산세 기준)의 **같은 날 양도 순서** — 신고 전체 부담이 가장 적은 순서를 고른다.
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md
 *
 * §103②(기본공제) · 조특법 §133(감면한도)은 「먼저 양도한」 순서를 따르는데 같은 날이면 선후가 없다 — 「납세자에게 유리하다고
 * 판단되는 양도자산」부터(재일46014-1685). 예정신고 세액은 확정신고 세액에는 닿지 않고 **가산세 기준**이므로, 유리한 순서는
 * 가산세 합계가 가장 적은 순서다. 종전에는 목록 순서였다.
 *
 * 같은 날 묶음이 작으면 부분집합 동적계획법으로 모든 순서를 본다(앞선 자산들의 사용액이 같으면 뒤는 같다). 크면 자산 내용
 * 순의 출발점에서 자리를 옮겨 가며 개선한다. 어느 쪽이든 (양도일, 내용) 순으로 번호를 다시 매겨 풀어, 보는 순서와 부담이
 * 같은 순서끼리의 우열이 목록 위치를 타지 않는다.
 */
import type { PriorReductionRecord } from "./aggregate-reduction-limits";
import { compareKeys } from "./transfer-tax-aggregate-content-key";

/** 이 크기까지의 같은 날 묶음은 모든 순서를 본다(8건 = 부분집합 256개) */
const EXHAUSTIVE_LIMIT = 8;
/** 그보다 크면 이 횟수까지 자산 1건 계산을 새로 한다(응답 시간). 900이면 20건에서 탐색이 중간에 끊겼다(실측: 4,100회 안에서 멎는다) */
const RUN_BUDGET = 6000;

export interface PreliminaryStep {
  /** 이 건이 쓴 기본공제 */
  basicDeduction: number;
  /** 이 건이 쓴 감면한도 */
  usage: readonly PriorReductionRecord[];
  /** 이 건의 가산세 합계 */
  penalty: number;
}

export interface PreliminaryOrderUnit {
  /** 양도일(밀리초) — 다른 날 사이의 순서는 바꾸지 않는다 */
  at: number;
  /** 자산 내용 키 — 후보를 만드는 순서이자 부담이 같은 순서끼리의 우열 */
  content: string;
}

interface State {
  used: number;
  usage: PriorReductionRecord[];
  cost: number;
  path: number[];
}

export const usageKey = (usage: readonly PriorReductionRecord[]) => {
  const sums = new Map<string, number>();
  for (const u of usage) {
    const k = `${u.year}:${u.type}:${u.earlierInSamePeriod ? 1 : 0}`;
    sums.set(k, (sums.get(k) ?? 0) + u.amount);
  }
  return [...sums].sort(([a], [b]) => (a < b ? -1 : 1)).join("|");
};

/** 같은 연도 · 유형의 사용액은 한 행으로 — 한도는 합계만 읽고, 행이 쌓이면 20건에서 순서 하나를 보는 비용이 건수의 제곱이 된다 */
const merged = (usage: readonly PriorReductionRecord[], added: readonly PriorReductionRecord[]) => {
  const out = [...usage];
  for (const a of added) {
    const i = out.findIndex((u) => u.year === a.year && u.type === a.type && u.earlierInSamePeriod === a.earlierInSamePeriod);
    if (i < 0) out.push(a);
    else out[i] = { ...out[i], amount: out[i].amount + a.amount };
  }
  return out;
};

const compareNumbers = (a: readonly number[], b: readonly number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

const better = (a: State, b: State | undefined) => !b || a.cost < b.cost || (a.cost === b.cost && compareNumbers(a.path, b.path) < 0);

type Run = (unit: number, used: number, usage: readonly PriorReductionRecord[]) => PreliminaryStep;

/**
 * `units`는 (양도일, 목록 위치) 오름차순이어야 한다 — 돌려주는 값은 그 위치들의 실행 순서다.
 * `run`은 「앞선 건이 기본공제 `used` · 감면 `usage`를 썼을 때」 그 건의 계산이다(순수 함수).
 */
export function pickPreliminaryOrder(
  units: readonly PreliminaryOrderUnit[],
  initialUsed: number,
  initialUsage: readonly PriorReductionRecord[],
  run: Run,
): number[] {
  if (new Set(units.map((u) => u.at)).size === units.length) return units.map((_, i) => i);
  // 내용이 같은 건끼리만 목록 위치로 갈린다 — 그 둘은 바꿔도 결과가 같다.
  const canonical = units
    .map((_, i) => i)
    .sort((a, b) => units[a].at - units[b].at || compareKeys(units[a].content, units[b].content) || a - b);
  return searchOrder(
    canonical.map((i) => units[i].at),
    initialUsed,
    initialUsage,
    (k, used, usage) => run(canonical[k], used, usage),
  ).map((k) => canonical[k]);
}

/** `at[k]`는 (양도일, 자산 내용) 순으로 매긴 k번 건의 양도일 — 번호가 곧 내용 순이다. */
function searchOrder(at: readonly number[], initialUsed: number, initialUsage: readonly PriorReductionRecord[], run: Run): number[] {
  const days = new Map<number, number[]>();
  at.forEach((day, i) => days.set(day, [...(days.get(day) ?? []), i]));

  const memo = new Map<string, PreliminaryStep>();
  const stepOf = (i: number, state: State) => {
    const key = `${i}#${state.used}#${usageKey(state.usage)}`;
    let hit = memo.get(key);
    if (!hit) memo.set(key, (hit = run(i, state.used, state.usage)));
    return hit;
  };
  const after = (i: number, state: State): State => {
    const s = stepOf(i, state);
    return { used: state.used + s.basicDeduction, usage: merged(state.usage, s.usage), cost: state.cost + s.penalty, path: [...state.path, i] };
  };
  const start: State = { used: initialUsed, usage: [...initialUsage], cost: 0, path: [] };
  const sortedDays = [...days.keys()].sort((a, b) => a - b).map((at) => days.get(at)!);

  if (sortedDays.every((d) => d.length <= EXHAUSTIVE_LIMIT)) {
    let states: State[] = [start];
    for (const members of sortedDays) {
      let level = new Map<string, { mask: number; state: State }>(
        states.map((state) => [`0#${state.used}#${usageKey(state.usage)}`, { mask: 0, state }]),
      );
      for (let depth = 0; depth < members.length; depth++) {
        const next = new Map<string, { mask: number; state: State }>();
        for (const { mask, state } of level.values()) {
          members.forEach((i, bit) => {
            if (mask & (1 << bit)) return;
            const s = after(i, state);
            const m = mask | (1 << bit);
            const key = `${m}#${s.used}#${usageKey(s.usage)}`;
            if (better(s, next.get(key)?.state)) next.set(key, { mask: m, state: s });
          });
        }
        level = next;
      }
      states = [...level.values()].map((v) => v.state);
    }
    return states.reduce((a, b) => (better(b, a) ? b : a)).path;
  }

  const runThrough = (order: number[]) => order.reduce((state, i) => after(i, state), start);
  /** 그 건만 먼저 신고했을 때의 가산세와, 앞선 신고가 기본공제를 다 쓴 때보다 줄어드는 폭 */
  const alone = at.map((_, i) => stepOf(i, start).penalty);
  const saving = at.map((_, i) => stepOf(i, { ...start, used: Number.MAX_SAFE_INTEGER }).penalty - alone[i]);
  const seeded = (compare: (a: number, b: number) => number) =>
    sortedDays.flatMap((d) => [...d].sort((a, b) => Number(alone[b] > 0) - Number(alone[a] > 0) || compare(a, b) || a - b));
  const seeds = [
    seeded(() => 0),
    seeded((a, b) => b - a),
    seeded((a, b) => saving[b] - saving[a]),
    seeded((a, b) => alone[b] - alone[a]),
    seeded((a, b) => alone[a] - alone[b]),
  ];
  const dayStart = sortedDays.reduce<number[]>((acc, d) => [...acc, acc[acc.length - 1] + d.length], [0]);
  /** 같은 날 묶음 안에서 한 건을 다른 자리로 옮겨 부담이 줄면 거기서 다시 */
  const climb = (seed: State): State => {
    let best = seed;
    for (let improved = true; improved && memo.size < RUN_BUDGET; ) {
      improved = false;
      sortedDays.forEach((members, day) => {
        const lo = dayStart[day];
        const hi = lo + members.length;
        for (const unit of members) {
          for (let to = lo; to < hi && memo.size < RUN_BUDGET; to++) {
            const rest = best.path.filter((i) => i !== unit);
            const moved = [...rest.slice(0, to), unit, ...rest.slice(to)];
            if (compareNumbers(moved, best.path) === 0) continue;
            const state = runThrough(moved);
            if (state.cost < best.cost) {
              best = state;
              improved = true;
            }
          }
        }
      });
    }
    return best;
  };
  // 부담이 적은 출발점부터 모두 올라가 본다 — 가장 나은 출발점 하나만 올라가면 1원 높은 곳에서 멈출 수 있다.
  const best = seeds
    .map(runThrough)
    .sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0))
    .map(climb)
    .reduce((a, b) => (better(b, a) ? b : a));
  return best.path;
}
