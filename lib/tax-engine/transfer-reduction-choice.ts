/**
 * 겹치는 세액감면의 선택 — 조특법 §127⑦ «그 거주자가 선택하는 하나의 감면규정만을 적용한다».
 *
 * 계산기는 **결정세액 + 지방소득세 + 농어촌특별세**의 합계가 가장 작은 감면을 고른다. 감면마다 연 · 5년 한도와 농특세 과세 여부가 달라
 * 한도 전 감면세액만으로는 순서가 정해지지 않는다. 그래서 산식을 따로 두지 않고 감면을 하나씩 고정해 **끝까지 계산한 결과**를 비교한다.
 *
 * - 고정은 감면 행의 `choice` 표시로 하고 `calcReductions`가 읽는다. 고정한 감면이 성립하지 않으면 감면은 0이다 — 다른 감면으로 바꾸면
 *   이월과세 A/B 비교처럼 한 계산 안에서 두 번 판정하는 경로가 서로 다른 감면을 써서, 어느 감면 하나로도 나올 수 없는 세액이 된다.
 * - 가산세는 비교에서 뺀다. route가 가산세 없이 구한 세액을 가산세 기준으로 다시 넣으므로, 두 계산이 같은 감면을 골라야 한다.
 */
import { isTaxAmountTrack } from "./transfer-reductions/income-deduction-router";
import { ALL_HYBRID_IDS } from "./transfer-reductions/unsold-hybrid-p3";
import { GB_CARD_BASE_IDS, baseCardId, purchasedPartParentIdOf } from "./general-building-share-id";
import type { TransferReduction } from "./types/transfer.types";

/**
 * - `only`: 이 감면만 쓴다(성립하지 않으면 감면 0)
 * - `first`: 이 감면을 먼저 쓰고, 이 카드에서 성립하지 않으면 남은 감면 중에서 고른다(한 물건이 여러 카드일 때 — §127⑦ 단서 «남은 부분»)
 * - `amount`: 고정 없이 한도 전 감면세액이 큰 것(탐색 출발점)
 */
type Choice = "only" | "first" | "amount";
type Marked = TransferReduction & { choice?: Choice };
const choiceOf = (r: TransferReduction): Choice | undefined => (r as Marked).choice;

/** 진입부가 고른 감면의 유형 — 고르기 전이거나 «한도 전 감면세액이 큰 것» 탐색이면 `undefined`. */
export const markedReductionType = (reductions: readonly TransferReduction[]): string | undefined =>
  reductions.find((r) => choiceOf(r) === "only" || choiceOf(r) === "first")?.type;

/** 감면 후보에서 쓸 것만 남긴다 — 표시가 없으면 전부. `source`는 후보를 낸 감면 행의 유형이다. */
export function candidatesByChoice<C extends { type: string; source?: string }>(candidates: C[], reductions: readonly TransferReduction[]): C[] {
  const row = reductions.find((r) => choiceOf(r) === "only" || choiceOf(r) === "first");
  if (!row) return candidates;
  const chosen = candidates.filter((c) => (c.source ?? c.type) === row.type);
  return chosen.length > 0 || choiceOf(row) === "only" ? chosen : candidates;
}

/**
 * 고른 감면에 표시한다. 미분양 · 신축주택 특례(`ALL_HYBRID_IDS`)를 골랐으면 다른 특례 행은 뺀다 — 중과 배제 · 소득 차감 · 세액감면 단계가
 * 모두 목록의 첫 특례만 읽어서, 남겨 두면 고른 것과 다른 특례가 적용된다.
 */
const mark = (reductions: readonly TransferReduction[], type: string, choice: Choice): TransferReduction[] => {
  const dropOthers = ALL_HYBRID_IDS.includes(type) && reductions.some((r) => r.type === type);
  return reductions
    .filter((r) => !dropOthers || r.type === type || !ALL_HYBRID_IDS.includes(r.type))
    .map((r) => (r.type === type ? ({ ...r, choice } as Marked) : r));
};

/** 고를 수 있는 세액감면 유형 — 둘 이상일 때만 비교한다. 이미 정한 입력이면 빈 목록. */
function choicesOf(reductions: readonly TransferReduction[] | undefined): string[] {
  if (!reductions || reductions.some((r) => choiceOf(r) !== undefined)) return [];
  // 미분양 · 신축주택 특례는 5년 이내면 세액감면, 5년 뒤면 소득 차감이다 — 어느 쪽이든 특례끼리는 하나만 적용하므로 함께 비교한다.
  const types = [...new Set(reductions.map((r) => r.type).filter((t) => isTaxAmountTrack(t, true)))].sort();
  return types.length >= 2 ? types : [];
}

/** 자산 하나 — 감면을 하나씩 고정해 계산하고 `taxOf`가 가장 작은 결과를 돌려준다. */
export function withReductionChoice<T>(
  reductions: readonly TransferReduction[] | undefined,
  /** 인자가 없으면 원래 입력 그대로 */
  run: (reductions?: TransferReduction[]) => T,
  taxOf: (r: T) => number,
): T {
  const types = choicesOf(reductions);
  if (types.length === 0) return run();
  return types.map((t) => run(mark(reductions!, t, "only"))).reduce((a, b) => (taxOf(b) < taxOf(a) ? b : a));
}

/** 신고 하나에서 계산해 보는 조합의 상한. 넘으면 전부 비교하지 않는다. */
export const MAX_REDUCTION_COMBINATIONS = 128;

export const REDUCTION_CHOICE_PARTIAL_NOTICE =
  "감면이 겹치는 자산이 많아 자산별 감면의 모든 조합을 비교하지 못했습니다. 다른 조합의 세액 합계가 더 작을 수 있습니다 — " +
  "자산마다 적용할 감면을 하나씩만 골라 비교해 보세요(조특법 §127⑦ · 확인 필요).";

type Item = { propertyId: string; transferPrice: number; acquisitionPrice: number; reductions?: TransferReduction[] };

/** 한 물건을 나눈 카드의 묶음 키 — 일반건물 · 겸용주택 파트 카드(`base#물건`)와 이월과세 채무분 꼬리 카드(`…__purchased`)를 원래 물건으로 되돌린다. */
function pieceKeyOf(propertyId: string): string {
  const id = purchasedPartParentIdOf(propertyId);
  const base = baseCardId(id);
  return GB_CARD_BASE_IDS.has(base) || base.startsWith("mu-") ? `card${id.slice(base.length) || "#"}` : id;
}

export interface FilingReductionChoice<I, T> {
  result: T;
  /** 채택한 감면을 고정한 자산 — 예정신고 세액처럼 뒤따르는 계산이 같은 감면을 쓰게 한다. */
  properties: readonly I[];
  /** 모든 조합을 비교하지 못했는가 */
  partial: boolean;
}

/**
 * 신고 전체 — 한도를 자산들이 나눠 쓰므로 한 자산의 선택이 다른 자산의 감면액을 바꾼다. 물건별 선택의 **조합**을 신고 세액으로 비교한다.
 * 조합이 상한을 넘으면 «한도 전 감면세액이 큰 것»에서 출발해 물건을 하나씩 바꿔 본다 — 출발점보다 나빠지지 않지만 가장 작은 조합이 아닐 수 있다.
 */
export function withFilingReductionChoice<I extends Item, T>(
  properties: readonly I[],
  run: (properties: readonly I[]) => T,
  taxOf: (r: T) => number,
  /** 자산 순서대로 적용된 감면의 결과 id */
  appliedOf: (r: T) => readonly (string | undefined)[],
): FilingReductionChoice<I, T> {
  const groups = new Map<string, { idxs: number[]; types: string[] }>();
  properties.forEach((p, i) => {
    const key = pieceKeyOf(p.propertyId);
    const g = groups.get(key) ?? { idxs: [], types: [] };
    g.idxs.push(i);
    g.types = [...new Set([...g.types, ...choicesOf(p.reductions)])].sort();
    groups.set(key, g);
  });
  const open = [...groups.values()].filter((g) => g.types.length > 0);
  if (open.length === 0) return { result: run(properties), properties, partial: false };

  const withTypes = (types: readonly string[]): I[] => {
    const out = [...properties];
    open.forEach((g, k) => {
      for (const i of g.idxs)
        if (choicesOf(out[i].reductions).length > 0)
          out[i] = { ...out[i], reductions: mark(out[i].reductions!, types[k], g.idxs.length > 1 ? "first" : "only") };
    });
    return out;
  };
  let best: { result: T; types: readonly string[] } | undefined;
  let runs = 0;
  const seen = new Map<string, number>();
  const taxAt = (types: readonly string[]): number => {
    const key = types.join("|");
    const hit = seen.get(key);
    if (hit !== undefined) return hit;
    runs++;
    const result = run(withTypes(types));
    const tax = taxOf(result);
    seen.set(key, tax);
    if (!best || tax < taxOf(best.result)) best = { result, types };
    return tax;
  };
  const done = (partial: boolean) => ({ result: best!.result, properties: withTypes(best!.types), partial });

  if (open.reduce((n, g) => n * g.types.length, 1) <= MAX_REDUCTION_COMBINATIONS) {
    open.reduce<string[][]>((acc, g) => acc.flatMap((c) => g.types.map((t) => [...c, t])), [[]]).forEach(taxAt);
    return done(false);
  }

  const byAmount = run(properties.map((p) => (choicesOf(p.reductions).length > 0 ? { ...p, reductions: p.reductions!.map((r) => ({ ...r, choice: "amount" }) as Marked) } : p)));
  const applied = appliedOf(byAmount);
  const start = open.map((g) => g.types.find((t) => g.idxs.some((i) => applied[i]?.startsWith(t))) ?? g.types[0]);
  // 바꿔 보는 순서는 자산 id가 아니라 금액으로 정한다 — id만 다른 같은 신고의 세액이 갈리지 않게.
  const sizeOf = (g: { idxs: number[] }) => g.idxs.reduce((s, i) => s + properties[i].transferPrice - properties[i].acquisitionPrice, 0);
  const order = open.map((_, k) => k).sort((a, b) => sizeOf(open[b]) - sizeOf(open[a]) || properties[open[b].idxs[0]].transferPrice - properties[open[a].idxs[0]].transferPrice);
  let current = start;
  let tax = taxAt(start);
  for (let improved = true; improved && runs < MAX_REDUCTION_COMBINATIONS; ) {
    improved = false;
    for (const k of order) {
      for (const t of open[k].types) {
        if (runs >= MAX_REDUCTION_COMBINATIONS) break;
        const next = current.map((v, j) => (j === k ? t : v));
        const nextTax = taxAt(next);
        if (nextTax < tax) [current, tax, improved] = [next, nextTax, true];
      }
    }
  }
  if (taxOf(byAmount) < tax) best = { result: byAmount, types: start };
  return done(true);
}

/** 채택한 감면 표시를 다른 카드(같은 자리)로 옮긴다. 표시가 없으면 그대로다. */
export function copyReductionChoice<I extends { reductions?: TransferReduction[] }>(to: I, from: { reductions?: TransferReduction[] } | undefined): I {
  const row = from?.reductions?.find((r) => choiceOf(r) !== undefined);
  return row && to.reductions ? { ...to, reductions: mark(to.reductions, row.type, choiceOf(row)!) } : to;
}
