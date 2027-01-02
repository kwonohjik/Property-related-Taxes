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
import { compareKeys, pieceOrderKeysOf } from "./transfer-tax-aggregate-content-key";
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
/** 감면 조합을 다 보지 못한 신고(128개 초과)에서, 세액이 같은 조합 중 가산세까지 계산해 보는 수의 상한(응답 시간). 다 본 신고는 전부 비교한다. */
export const MAX_PENALTY_COMPARISONS = 12;

export const REDUCTION_CHOICE_PARTIAL_NOTICE =
  "감면이 겹치는 자산이 많아 자산별 감면의 모든 조합을 비교하지 못했습니다. 다른 조합의 세액 합계가 더 작을 수 있습니다 — " +
  "자산마다 적용할 감면을 하나씩만 골라 비교해 보세요(조특법 §127⑦ · 확인 필요).";
export const REDUCTION_CHOICE_PENALTY_PARTIAL_NOTICE =
  "감면을 어느 자산에 적용해도 세액이 같은 조합이 많아 가산세를 모두 비교하지 못했습니다. 가산세가 더 적은 조합이 있을 수 있습니다 — " +
  "자산마다 적용할 감면을 하나씩만 골라 비교해 보세요(조특법 §127⑦ · 확인 필요).";

type Item = {
  propertyId: string;
  transferPrice: number;
  transferDate?: Date;
  acquisitionPrice: number;
  reductions?: TransferReduction[];
  /** `reductions` 밖에서 세액감면을 내는 입력(API 직접 호출) */
  newHousingDetails?: object;
  filingPenaltyDetails?: object;
  delayedPaymentDetails?: object;
};

/** 조합을 견주는 데 읽는 신고 결과 */
type Filing = {
  determinedTax: number;
  localIncomeTax: number;
  ruralSurtax: number;
  totalTax: number;
  properties: readonly { reductionType?: string; reductionAmount: number }[];
};

/** §127⑦ 비교의 신고 세액 — 가산세는 뺀다(머리주석) */
const taxOf = (r: Filing) => r.determinedTax + r.localIncomeTax + r.ruralSurtax;

/** 한 물건을 나눈 카드의 묶음 키 — 일반건물 · 겸용주택 파트 카드(`base#물건`)와 이월과세 채무분 꼬리 카드(`…__purchased`)를 원래 물건으로 되돌린다. */
function pieceKeyOf(propertyId: string): string {
  const id = purchasedPartParentIdOf(propertyId);
  const base = baseCardId(id);
  return GB_CARD_BASE_IDS.has(base) || base.startsWith("mu-") ? `card${id.slice(base.length) || "#"}` : id;
}

/**
 * 카드를 **물건의 내용 순**으로 견주는 비교자 — 한 물건의 카드끼리는 원래 순서를 지킨다(단건 계산기의 카드 순서).
 * 신고 단위에서 카드를 하나씩 판정하는 순서(§97의2②3호)가 목록 위치를 타지 않게 쓴다.
 */
export function contentOrderOfCards(properties: readonly Item[]): (a: number, b: number) => number {
  const pieces = new Map<string, number[]>();
  properties.forEach((p, i) => {
    const key = pieceKeyOf(p.propertyId);
    pieces.set(key, [...(pieces.get(key) ?? []), i]);
  });
  const groups = [...pieces.values()];
  const keys = pieceOrderKeysOf(groups.map((g) => g.map((i) => properties[i])));
  const contentOf = new Map(groups.flatMap((g, k) => g.map((i) => [i, keys[k]] as const)));
  return (a, b) => compareKeys(contentOf.get(a)!, contentOf.get(b)!) || a - b;
}

export interface FilingReductionChoice<I, T> {
  result: T;
  /** 채택한 감면을 고정한 자산 — 예정신고 세액처럼 뒤따르는 계산이 같은 감면을 쓰게 한다. */
  properties: readonly I[];
  /** 모든 조합을 비교하지 못했는가 */
  partial: boolean;
  /** 세액이 같은 조합의 가산세를 모두 비교하지 못했는가 */
  penaltyPartial: boolean;
}

/**
 * 세액이 같은 조합 중 가산세가 가장 적은 것 — `combos`는 조합 순서(내용 순)다. 상한 안이면 모두 계산하고, 넘으면 성격이 다른
 * 출발점(가산세 물건의 감면이 가장 큰 · 가장 작은 조합, 유형마다 가산세 물건이 가장 많이 그 유형인 조합)에서 시작해
 * 두 물건까지 다른 조합으로 옮겨 가며 줄인다. 상한이 가산세 물건의 배정이 같은 조합에 다 쓰일 수 있어, 아직 보지 않은 배정이
 * 상한 수 이하면 배정마다 하나씩 더 본다(더 많으면 보지 않는다 — 응답 시간). `partial`은 보지 않은 조합이 남았고 가산세가 더 줄 수 있을 때만이다.
 */
function leastPenaltyCombo<C extends { types: readonly string[] }>(
  combos: readonly C[],
  /** 가산세를 내는 물건의 자리 */
  penalized: readonly number[],
  /** 그 조합에서 가산세 물건들이 받는 감면의 배정 — 내용이 같은 물건끼리 맞바꾼 것은 같다 */
  assignmentOf: (c: C) => string,
  /** 그 조합에서 가산세 물건들이 받는 감면세액 */
  savedOf: (c: C) => number,
  costOf: (c: C) => number,
  limit: number,
): { best: C; partial: boolean } {
  const costs = new Map<C, number>();
  const cost = (c: C) => costs.get(c) ?? (costs.set(c, costOf(c)), costs.get(c)!);
  const cheaper = (a: C, b: C) => (cost(b) < cost(a) ? b : a);
  if (combos.length <= limit) return { best: combos.reduce(cheaper), partial: false };

  const first = (score: (c: C) => number) => combos.reduce((a, b) => (score(b) > score(a) ? b : a));
  const typeCount = (type: string) => (c: C) => penalized.filter((k) => c.types[k] === type).length;
  const types = [...new Set(combos.flatMap((c) => penalized.map((k) => c.types[k])))].sort();
  const seeds = [...new Set([first(savedOf), first((c) => -savedOf(c)), ...types.map((t) => first(typeCount(t)))])];
  let best = seeds.reduce(cheaper);
  const distance = (a: C, b: C) => a.types.reduce((n, t, k) => n + (t === b.types[k] ? 0 : 1), 0);
  for (let improved = true; improved && cost(best) > 0 && costs.size < MAX_PENALTY_COMPARISONS; ) {
    improved = false;
    for (const next of combos) {
      if (costs.size >= MAX_PENALTY_COMPARISONS) break;
      if (costs.has(next) || distance(best, next) > 2 || cost(next) >= cost(best)) continue;
      [best, improved] = [next, true];
    }
  }
  const seenAssignments = new Set([...costs.keys()].map(assignmentOf));
  /** 보지 않은 배정 → 지금 고른 조합에 가장 가까운 조합(가산세 없는 물건의 선택은 되도록 그대로) */
  const unseen = new Map<string, C>();
  for (const c of combos) {
    const key = assignmentOf(c);
    const held = unseen.get(key);
    if (!seenAssignments.has(key) && (!held || distance(best, c) < distance(best, held))) unseen.set(key, c);
  }
  for (const c of unseen.size <= MAX_PENALTY_COMPARISONS ? [...unseen.values()].sort((a, b) => savedOf(b) - savedOf(a)) : []) {
    if (cost(best) === 0) break;
    best = cheaper(best, c);
  }
  return { best, partial: cost(best) > 0 && costs.size < combos.length };
}

/**
 * 신고 전체 — 한도를 자산들이 나눠 쓰므로 한 자산의 선택이 다른 자산의 감면액을 바꾼다. 물건별 선택의 **조합**을 신고 세액으로 비교한다.
 * 조합이 상한을 넘으면 «한도 전 감면세액이 큰 것»에서 출발해 물건을 하나씩 바꿔 본다 — 출발점보다 나빠지지 않지만 가장 작은 조합이 아닐 수 있다.
 *
 * 세액이 같은 조합끼리는 가산세(`penaltyOf` — 다건의 자산별 예정신고 가산세)가 적은 쪽, 없으면 총 납부세액이 적은 쪽이다.
 * 조합은 물건의 **내용 순**으로 만든다 — 그마저 같은 조합의 귀속이 목록 위치를 타지 않는다.
 */
export function withFilingReductionChoice<I extends Item, T extends Filing>(
  properties: readonly I[],
  run: (properties: readonly I[]) => T,
  /** 감면을 고정한 자산으로 낼 자산별 가산세 합계 */
  penaltyOf?: (properties: readonly I[]) => number,
): FilingReductionChoice<I, T> {
  const groups = new Map<string, { idxs: number[]; types: string[] }>();
  properties.forEach((p, i) => {
    const key = pieceKeyOf(p.propertyId);
    const g = groups.get(key) ?? { idxs: [], types: [] };
    g.idxs.push(i);
    g.types = [...new Set([...g.types, ...choicesOf(p.reductions)])].sort();
    groups.set(key, g);
  });
  const choosable = [...groups.values()].filter((g) => g.types.length > 0);
  const contents = pieceOrderKeysOf(choosable.map((g) => g.idxs.map((i) => properties[i])));
  const open = choosable.map((g, k) => ({ ...g, content: contents[k] })).sort((a, b) => compareKeys(a.content, b.content));
  if (open.length === 0) return { result: run(properties), properties, partial: false, penaltyPartial: false };

  const withTypes = (types: readonly string[]): I[] => {
    const out = [...properties];
    open.forEach((g, k) => {
      for (const i of g.idxs)
        if (choicesOf(out[i].reductions).length > 0)
          out[i] = { ...out[i], reductions: mark(out[i].reductions!, types[k], g.idxs.length > 1 ? "first" : "only") };
    });
    return out;
  };
  type Candidate = { result: T; types: readonly string[] };
  /** 지금까지 본 가장 작은 세액의 조합들 — 계산해 본 순서 */
  let tied: Candidate[] = [];
  /** 참이면 가장 작은 세액을 더 낮추지 않고 같은 세액의 조합만 모은다(가산세 전용 이동) */
  let floorFixed = false;
  const keep = (c: Candidate) => {
    if (tied.length === 0 || (!floorFixed && taxOf(c.result) < taxOf(tied[0].result))) tied = [c];
    else if (taxOf(c.result) === taxOf(tied[0].result)) tied.push(c);
  };
  let runs = 0;
  const seen = new Map<string, number>();
  const taxAt = (types: readonly string[]): number => {
    const key = types.join("|");
    const hit = seen.get(key);
    if (hit !== undefined) return hit;
    runs++;
    const result = run(withTypes(types));
    keep({ result, types });
    seen.set(key, taxOf(result));
    return taxOf(result);
  };

  const hasPenaltyInput = (p: I) => Boolean(p.filingPenaltyDetails || p.delayedPaymentDetails);
  /** 그 물건에 가산세 입력이 있는가 */
  const penalized = open.map((g) => g.idxs.some((i) => hasPenaltyInput(properties[i])));
  /**
   * 감면 선택이 가산세에 닿는가. 가산세 물건 자신의 선택이 아니면, 예정신고 세액이 남의 선택에서 읽는 것은 **먼저 양도한**(같은 날 포함)
   * 신고가 쓴 감면 한도(조특법 §133)와 기본공제뿐이다. 가산세 물건에 감면 입력이 하나도 없으면(`calcReductions`가 곧바로 0) 한도는 닿지
   * 않고, 세액감면끼리의 선택은 기본공제를 바꾸지 않는다 — 5년 뒤 소득 차감이 되는 미분양 · 신축주택 특례만 소득을 바꾼다.
   */
  const lastPenaltyAt = Math.max(...properties.filter(hasPenaltyInput).map((p) => p.transferDate?.getTime() ?? Infinity));
  const penalizedPieces = new Set(properties.filter(hasPenaltyInput).map((p) => pieceKeyOf(p.propertyId)));
  const penalizedHasReduction = properties.some(
    (p) => penalizedPieces.has(pieceKeyOf(p.propertyId)) && ((p.reductions?.length ?? 0) > 0 || Boolean(p.newHousingDetails)),
  );
  const reachesPenalty = open.some(
    (g, k) =>
      penalized[k] ||
      ((penalizedHasReduction || g.types.some((t) => ALL_HYBRID_IDS.includes(t))) &&
        g.idxs.some((i) => (properties[i].transferDate?.getTime() ?? -Infinity) <= lastPenaltyAt)),
  );
  const done = (partial: boolean) => {
    let best = tied[0];
    let penaltyPartial = false;
    if (tied.length > 1 && !penaltyOf) best = tied.reduce((a, b) => (b.result.totalTax < a.result.totalTax ? b : a));
    // 조합을 다 봤으면 가산세도 전부 비교한다 — 예정신고의 같은 날 공제 순서가 다른 자산의 감면에도 달려 «닿지 않는 조합»을 가릴 수 없다.
    else if (tied.length > 1 && (!partial || reachesPenalty)) {
      // 내용이 같은 물건끼리 감면을 맞바꾼 조합은 가산세도 같다 — 한 번만 계산한다.
      const distinct = [...new Map(tied.map((c) => [c.types.map((t, k) => `${open[k].content}=${t}`).sort().join(), c])).values()];
      const found = leastPenaltyCombo(
        distinct,
        open.flatMap((_, k) => (penalized[k] ? [k] : [])),
        (c) => open.flatMap((g, k) => (penalized[k] ? [`${g.content}=${c.types[k]}`] : [])).sort().join(),
        (c) => open.reduce((s, g, k) => (penalized[k] ? s + g.idxs.reduce((n, i) => n + c.result.properties[i].reductionAmount, 0) : s), 0),
        (c) => penaltyOf!(withTypes(c.types)),
        partial ? MAX_PENALTY_COMPARISONS : MAX_REDUCTION_COMBINATIONS,
      );
      [best, penaltyPartial] = [found.best, found.partial];
    }
    return { result: best.result, properties: withTypes(best.types), partial, penaltyPartial };
  };

  if (open.reduce((n, g) => n * g.types.length, 1) <= MAX_REDUCTION_COMBINATIONS) {
    open.reduce<string[][]>((acc, g) => acc.flatMap((c) => g.types.map((t) => [...c, t])), [[]]).forEach(taxAt);
    return done(false);
  }

  const byAmount = run(properties.map((p) => (choicesOf(p.reductions).length > 0 ? { ...p, reductions: p.reductions!.map((r) => ({ ...r, choice: "amount" }) as Marked) } : p)));
  const start = open.map((g) => g.types.find((t) => g.idxs.some((i) => byAmount.properties[i]?.reductionType?.startsWith(t))) ?? g.types[0]);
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
  // 가산세를 내는 물건의 감면을 다른 물건과 맞바꾼 조합 — 하나씩 바꿔서는 나오지 않는다. 세액이 같은 것만 가산세 비교에 넣는다:
  // 여기서 세액이 더 낮은 조합을 채택하면 가산세 입력을 켠 신고만 감면 선택이 달라지고 총 납부세액이 늘 수 있다.
  if (penaltyOf) {
    floorFixed = true;
    for (const t of [...new Set(open.flatMap((g) => g.types))].sort())
      taxAt(current.map((v, k) => (penalized[k] && open[k].types.includes(t) ? t : v)));
    const swaps = order.filter((k) => penalized[k]).flatMap((k) => order.filter((j) => !penalized[j]).map((j) => [k, j] as const));
    let budget = MAX_PENALTY_COMPARISONS;
    for (const [k, j] of swaps) {
      if (budget === 0) break;
      if (current[k] === current[j] || !open[k].types.includes(current[j]) || !open[j].types.includes(current[k])) continue;
      budget--;
      taxAt(current.map((v, i) => (i === k ? current[j] : i === j ? current[k] : v)));
    }
  }
  if (taxOf(byAmount) < taxOf(tied[0].result)) tied = [{ result: byAmount, types: start }];
  return done(true);
}

/** 채택한 감면 표시를 다른 카드(같은 자리)로 옮긴다. 표시가 없으면 그대로다. */
export function copyReductionChoice<I extends { reductions?: TransferReduction[] }>(to: I, from: { reductions?: TransferReduction[] } | undefined): I {
  const row = from?.reductions?.find((r) => choiceOf(r) !== undefined);
  return row && to.reductions ? { ...to, reductions: mark(to.reductions, row.type, choiceOf(row)!) } : to;
}
