/**
 * §103② 같은 날 양도 — 순서 후보가 많아 순열을 다 볼 수 없을 때의 탐색(`pickBasicUnitOrder`).
 * 계획서: docs/02-design/features/transfer-multi-order-invariance.plan.md
 *
 * 세액은 **누가 기본공제를 얼마 받는가**로만 갈린다. 250만원이 끊기는 자리(양도일 · 감면 단계)의 행 중
 * 「전부 받는 행들 + 남은 금액을 받는 행 하나」가 후보 하나다 — 순열을 만들지 않는다.
 * 후보 **집합**은 자산 내용 순으로 만들고(목록 순서와 무관), 세액이 같은 후보끼리만 표시 규약(`displayOrder`)으로 고른다.
 * 후보가 상한을 넘으면 내용 순 출발점에서 받는 행과 받지 않는 행을 맞바꿔 가며 개선한다.
 */
import { beatsTieScore, type TieScore } from "./transfer-tax-aggregate-tie-score";
import { reducibleOf, reducibleSlicesOf, type BasicDeductionEligible, type TieCandidate } from "./transfer-tax-aggregate-helpers";

/** 자리마다 빠짐없이 나열하는 후보 수 상한 */
const ENUMERATION_LIMIT = 64;
/** 맞바꾸기까지 포함한 평가 횟수 상한(응답 시간) */
const EVALUATION_LIMIT = 160;

interface Chunk {
  /** [단계, 양도일(입력 순서 전략은 자산), 감면율] — 작은 것부터 공제한다 */
  slot: [number, number, number];
  idx: number;
  room: number;
}

interface Boundary {
  /** 공제가 끊기는 자리의 행 → 받을 수 있는 금액 */
  rooms: Map<number, number>;
  /** 그 자리에 남은 공제액 */
  available: number;
}

const compareSlots = (a: Chunk["slot"], b: Chunk["slot"]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function boundaryOf(chunks: Chunk[], available: number): Boundary | undefined {
  const sorted = chunks.filter((c) => c.room > 0).sort((a, b) => compareSlots(a.slot, b.slot));
  let remaining = available;
  for (let i = 0; i < sorted.length && remaining > 0; ) {
    const rooms = new Map<number, number>();
    let j = i;
    for (; j < sorted.length && compareSlots(sorted[j].slot, sorted[i].slot) === 0; j++)
      rooms.set(sorted[j].idx, (rooms.get(sorted[j].idx) ?? 0) + sorted[j].room);
    const total = [...rooms.values()].reduce((s, v) => s + v, 0);
    if (total >= remaining) return rooms.size > 1 ? { rooms, available: remaining } : undefined;
    remaining -= total;
    i = j;
  }
  return undefined;
}

/** `order`를 앞에서부터 채운다 — 전부 받는 행들과 남은 금액을 받는 행. */
function fill(order: readonly number[], { rooms, available }: Boundary): number[] {
  const picked: number[] = [];
  let remaining = available;
  for (const idx of order) {
    picked.push(idx);
    remaining -= rooms.get(idx)!;
    if (remaining <= 0) break;
  }
  return picked;
}

const compareSequences = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

export function searchSameDayOrders(args: {
  rows: readonly BasicDeductionEligible[];
  available: number;
  strategy: "FIRST" | "EARLIEST_TRANSFER";
  /** 같은 날 감면율이 다른 감면소득이 있다 — 「자산 블록」 순서(조특법 §133)도 후보다 */
  withBlocks: boolean;
  /** 후보 집합을 만드는 순서 — 자산 내용 */
  contentOrder: (a: number, b: number) => number;
  /** 세액이 같은 후보 사이의 귀속 */
  displayOrder: (a: number, b: number) => number;
  evaluate: (candidate: TieCandidate) => TieScore;
}): TieCandidate {
  const { rows, available, strategy, withBlocks, contentOrder, displayOrder, evaluate } = args;
  const slotOf = (e: { idx: number; assetIdx?: number; transferDate: Date }) =>
    strategy === "FIRST" ? (e.assetIdx ?? e.idx) : e.transferDate.getTime();
  const first: Chunk[] = rows.map((e) => ({ slot: [0, slotOf(e), 0], idx: e.idx, room: e.income - reducibleOf(e) }));
  const byRate: Chunk[] = rows.flatMap(reducibleSlicesOf).map((s) => ({ slot: [1, slotOf(s), s.rate], idx: s.idx, room: s.income }));
  const blocks: Chunk[] = rows.map((e) => ({ slot: [1, slotOf(e), 0], idx: e.idx, room: reducibleOf(e) }));

  const displayed = rows.map((e) => e.idx).sort(displayOrder);
  const position = new Map(displayed.map((idx, i) => [idx, i]));
  const rankOf = (head: number[]) => {
    const rank = new Map<number, number>();
    for (const idx of [...head, ...displayed]) if (!rank.has(idx)) rank.set(idx, rank.size);
    return rank;
  };

  let best: { candidate: TieCandidate; score: TieScore; key: number[] } | undefined;
  // 맞바꾸기의 출발점 — 세액이 같으면 먼저 평가한 쪽(내용 순)에 머문다. 귀속(`best`)을 따라가면 평가 집합이 목록 순서를 탄다.
  let climb: { score: TieScore; head: number[]; variant: number } | undefined;
  let evaluations = 0;
  const seen = new Set<string>();
  const variants = [boundaryOf([...first, ...byRate], available), ...(withBlocks ? [boundaryOf([...first, ...blocks], available)] : [])];

  /** 후보 하나를 평가한다 — 세액이 더 적어졌으면 true */
  const consider = (variant: number, picked: number[]): boolean => {
    const partial = picked[picked.length - 1];
    const full = picked.slice(0, -1).sort(displayOrder);
    const id = `${variant}|${[...full].sort((a, b) => a - b).join(",")}|${partial}`;
    if (seen.has(id) || evaluations >= EVALUATION_LIMIT) return false;
    seen.add(id);
    evaluations++;
    const head = [...full, partial];
    const rank = rankOf(head);
    const candidate: TieCandidate = variant === 0 ? { tieRank: rank } : { tieRank: rank, reducibleRank: rank };
    const score = evaluate(candidate);
    const key = [variant, ...head.map((idx) => position.get(idx)!)];
    if (!best || beatsTieScore(score, best.score) || (!beatsTieScore(best.score, score) && compareSequences(key, best.key) < 0))
      best = { candidate, score, key };
    const better = !climb || beatsTieScore(score, climb.score);
    if (better) climb = { score, head: picked, variant };
    return better;
  };

  variants.forEach((boundary, variant) => {
    if (!boundary) return;
    const members = [...boundary.rooms.keys()].sort(contentOrder);
    const room = (idx: number) => boundary.rooms.get(idx)!;
    let listed = 0;
    const walk = (picked: number[], from: number, remaining: number) => {
      // 뒤의 행을 다 받고 남은 금액을 가장 큰 앞 행에 줘도 모자라면 이 가지에는 후보가 없다 — 그런 가지까지 훑으면 행 수에 지수적이다.
      let reach = 0;
      let spare = 0;
      members.forEach((idx, i) => {
        if (i >= from) reach += room(idx);
        else if (!picked.includes(idx)) spare = Math.max(spare, room(idx));
      });
      if (reach + spare < remaining) return;
      for (let i = 0; i < members.length && listed < ENUMERATION_LIMIT; i++) {
        const idx = members[i];
        if (picked.includes(idx)) continue;
        if (room(idx) >= remaining) {
          listed++;
          consider(variant, [...picked, idx]);
        } else if (i >= from) walk([...picked, idx], i + 1, remaining - room(idx));
      }
    };
    walk([], 0, boundary.available);
    if (listed < ENUMERATION_LIMIT) return;
    // 다 나열하지 못했다 — 작은 행부터 · 큰 행부터 · 감면율(세율) 순의 출발점을 더한다.
    for (const order of [
      [...members].reverse(),
      [...members].sort((a, b) => room(a) - room(b) || contentOrder(a, b)),
      [...members].sort((a, b) => room(b) - room(a) || contentOrder(a, b)),
    ])
      consider(variant, fill(order, boundary));
  });

  // 받는 행 하나를 받지 않는 행으로 바꿔 본다 — 나아지면 거기서 다시.
  for (let improved = true; improved && climb && evaluations < EVALUATION_LIMIT; ) {
    improved = false;
    const { head, variant } = climb;
    const boundary = variants[variant]!;
    const members = [...boundary.rooms.keys()].sort(contentOrder);
    const outside = members.filter((idx) => !head.includes(idx));
    const rest = (used: number[]) => members.filter((idx) => !used.includes(idx));
    for (const r of outside) {
      for (let i = 0; i < head.length && !improved; i++) {
        const swapped = head.map((idx, k) => (k === i ? r : idx));
        improved = consider(variant, fill([...swapped, ...rest(swapped)], boundary));
      }
      if (!improved) {
        const inserted = [...head.slice(0, -1), r, head[head.length - 1]];
        improved = consider(variant, fill([...inserted, ...rest(inserted)], boundary));
      }
      if (improved || evaluations >= EVALUATION_LIMIT) break;
    }
  }
  // 끊기는 자리가 없으면 누가 얼마를 받을지가 이미 정해져 있다.
  return best?.candidate ?? { tieRank: rankOf([]) };
}
