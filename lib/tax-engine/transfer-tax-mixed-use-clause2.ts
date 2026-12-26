/**
 * 겸용주택 §104⑤ 비교과세 파트 — 파트 타입 · 세율 판정 키 · 파트 차손 통산 · 2호(자산별 산출세액 합) 평가.
 * transfer-tax-mixed-use-totals.ts에서 분리(800줄 정책) — 동작은 그대로다.
 */

import { applyRate, calculateProgressiveTax } from "./tax-utils";
import { compareWithClause1 } from "./transfer-tax-rate-calc";
import { offsetLossesCore } from "./loss-offset-core";
import type { SurchargeRateClause } from "./transfer-tax-rate-clause";
import type { MixedUseRatePartKind } from "./types/transfer-mixed-use.types";
import type { MixedUseTotalTax } from "./types/transfer-mixed-use.types";
import type { TaxBracket } from "./types";

/**
 * 단기보유 세율 (「소득세법」 제104조 제1항 제2·3호).
 * 3호(1년 미만) 50% — **주택**(이에 딸린 토지 포함)은 70%.
 * 2호(1~2년)   40% — 주택은 60%.
 * 2년 이상이면 null(§55① 누진).
 */
function shortTermRate(holdingYears: number, isHousing: boolean): number | null {
  if (holdingYears < 1) return isHousing ? 0.7 : 0.5;
  if (holdingYears < 2) return isHousing ? 0.6 : 0.4;
  return null;
}

/** 주택분 파트인가 — 가르기 전(`housing`)과 가른 뒤(`housing_land` · `housing_building`) · 바꾼 부분(`housing_usage_change` — SR1225-136)을 함께 본다. */
export const isHousingRatePart = (kind: MixedUseRatePartKind): boolean =>
  kind === "housing" || kind === "housing_land" || kind === "housing_building" || kind === "housing_usage_change";

/**
 * §104⑤ 비교과세용 파트 — 겸용주택의 주택분(SR1225-23 — 토지·건물로 갈릴 수 있다)·상가토지분·상가건물분.
 * 세율 기산 연수는 caller가 산정해 넣는다(재도출 금지).
 */
export interface MixedUseRatePart {
  /**
   * `non_business_land` = 주택 부수토지 배율 초과분(「소득세법」 §104의3①5호).
   * §104⑤ 본문 **후단**이 "한 필지의 토지가 §104의3에 따른 비사업용 토지와 그 외의 토지로
   * 구분되는 경우에는 **각각을 별개의 자산으로 보아** 양도소득 산출세액을 계산한다"고 정한다
   * (2018.1.1. 이후 양도분 — 대법원 2014.10.30. 2012두15371 취지 반영).
   */
  kind: MixedUseRatePartKind;
  income: number;
  holdingYears: number;
  /**
   * 「소득세법」 제104조 제7항 다주택 중과 가산율(0.20 = 1·2호 / 0.30 = 3·4호).
   * **주택분 전용** — 대상이 「주택(이에 딸린 토지를 포함한다)」이라 상가 파트에는 붙지 않는다.
   * 미적용(비조정·유예·2008위기취득·2018-04-01 이전 양도) 시 undefined.
   */
  surchargeAddon?: number;
  /** 위 가산율에 대응하는 지방 가산율(「지방세법」 §103의3 · 국세 눈금). 없으면 `surchargeAddon`과 같다 */
  localSurchargeAddon?: number;
  /** §104⑦ 중과 호(주택 수로 정해진 `104-7-1`·`104-7-3`) — 주택분 전용 · 신고서 ③ 표시 전용(세액 계산에 쓰지 않는다) */
  surchargeClause?: SurchargeRateClause;
  /** 주택분 가산율이 §104⑧ 완화 값인가 — 신고서 ③을 비우고, 비사업용 토지와 가산율이 같아도 통산 키를 가른다 */
  surchargeRelief?: boolean;
}

/**
 * 파트의 「같은 세율」 판정 키(영 §167의2①1호) — 일반 합산 엔진(`loss-offset-rate-key.ts` `lossOffsetRateKey`)과 같은 규약:
 * 파트 **단독** 통산 전 소득에 §104①·⑦ 후단 비교를 해 **실제 적용되는** 세율로 묶는다(누진 표는 `prog:가산율`, 단일세율은 `rate:세율`).
 * 종전(PR-2)에는 보유기간의 단기세율 구간으로 정적 키를 만들어, 누진이 이긴 1~2년 파트를 40% 그룹에 남겼다(계획서 p3 §9.2).
 * 동률 처리도 `calcTax`와 같다 — 일반 단기는 누진이 더 클 때만, 비사업용 토지는 단기세율이 더 클 때만, 주택 중과는 중과가 더 클 때만 바뀐다
 * (차손 파트는 소득 0으로 판정 — 일반 엔진의 `calcTax(0)`).
 */
function mixedPartRateKey(p: MixedUseRatePart, brackets: TaxBracket[]): string {
  const base = Math.max(0, p.income);
  const st = shortTermRate(p.holdingYears, isHousingRatePart(p.kind));
  const addon = p.surchargeAddon ?? 0;
  const progressive = calculateProgressiveTax(base, brackets);
  // §104⑧ 완화 주택은 2027년 3주택 +10%p처럼 비사업용 토지와 가산율이 같을 수 있다 — 호가 다르면 표도 다르다(`loss-offset-rate-key.ts` 규약 1).
  const progKey = p.surchargeRelief ? `prog:${addon}:relief` : `prog:${addon}`;
  if (addon > 0) {
    const surcharged = progressive + applyRate(base, addon);
    if (st === null) return progKey;
    const shortTax = applyRate(base, st);
    const shortWins = p.kind === "non_business_land" ? shortTax > surcharged : !(surcharged > shortTax);
    return shortWins ? `rate:${st}` : progKey;
  }
  if (st === null) return "prog:0";
  return progressive > applyRate(base, st) ? "prog:0" : `rate:${st}`;
}

/**
 * SR1225-23 — 주택 토지 · 건물을 세율 파트 둘로 가를 것인가. 일반 주택의 토지·건물 분리 취득(`prepareSplitParts` 게이트 7)과 같은 규칙이다:
 * 확정 세율(단기세율 · 누진 구간 + 가산율)이 같으면 가르지 않는다. 단기세율 구간이 같으면 해당 호 집합이 같아 §104⑤2호에서 다시 합산되므로
 * 역시 가르지 않는다. 주택분 소득 합이 0 이하여도 가른다 — 토지 차손과 건물 이익이 통산되는 세율군이 다르고(영 §167의2①), 합이 0원을 지나는
 * 순간 건물의 세율이 단기세율로 바뀌면 세액이 끊긴다.
 */
export function shouldSplitHousingRateParts(land: MixedUseRatePart, building: MixedUseRatePart, brackets: TaxBracket[]): boolean {
  if (shortTermRate(land.holdingYears, true) === shortTermRate(building.holdingYears, true)) return false;
  const fixedRate = (p: MixedUseRatePart) => {
    const key = mixedPartRateKey(p, brackets);
    if (key.startsWith("rate:")) return key;
    const base = Math.max(0, p.income);
    return `${key}:${(brackets.find((b) => base <= (b.max ?? Infinity)) ?? brackets[brackets.length - 1]).rate}`;
  };
  return fixedRate(land) !== fixedRate(building);
}

/**
 * 겸용 파트 차손 통산 — 세목 공용 코어(`offsetLossesCore`)에 파트를 넘긴다(키는 `mixedPartRateKey`). 차손 파트의 통산 후 소득은 0이다.
 */
export function offsetMixedPartLosses(parts: MixedUseRatePart[], brackets: TaxBracket[]): {
  parts: MixedUseRatePart[];
  rows: { from: MixedUseRatePart["kind"]; to: MixedUseRatePart["kind"]; amount: number; scope: "same_group" | "other_group" }[];
} {
  const out = offsetLossesCore(parts.map((p) => ({ income: p.income, rateKey: mixedPartRateKey(p, brackets) })));
  return {
    parts: parts.map((p, i) => ({ ...p, income: out.incomeAfterOffset[i] })),
    rows: out.rows.map((r) => ({ from: parts[r.from].kind, to: parts[r.to].kind, amount: r.amount, scope: r.scope })),
  };
}

/** 「소득세법」 제104조 제5항 2호 — 파트(자산)별 산출세액 합. 1호와 같아지는 입력(전 파트 누진 · 중과 없음)이면 null */
export function evaluateMixedClause2(
  rateParts: MixedUseRatePart[] | undefined,
  brackets: TaxBracket[],
  { taxBase, aggregateIncome, basicDeduction }: { taxBase: number; aggregateIncome: number; basicDeduction: number },
) {
  if (!rateParts || rateParts.length === 0 || taxBase <= 0) return null;
  const rates = rateParts.map((p) => shortTermRate(p.holdingYears, isHousingRatePart(p.kind)));
  const addonOf = (i: number) => rateParts[i].surchargeAddon ?? 0;
  // 전 파트가 2년 이상이고 중과도 없으면 §55① 누진 하나뿐 — 1호와 같아지므로 진입 의미가 없다.
  if (rates.every((r) => r === null) && rateParts.every((_, i) => addonOf(i) === 0)) return null;

  // 기본공제의 기준(기본) 순서 — 세율이 가장 높은 파트부터 전액 귀속(§103② 취지). 최종 순서는 아래에서 후보를 모두 평가해 정한다.
  // 누진 파트의 한계세율은 최고 45%이고, 중과 파트는 거기에 가산율이 더해진다.
  const TOP = brackets[brackets.length - 1].rate;
  const effRate = (i: number) =>
    addonOf(i) > 0 ? Math.max(TOP + addonOf(i), rates[i] ?? 0) : rates[i] ?? TOP;
  // 🔑 어느 파트부터 공제하느냐는 신고 전체 세액을 바꾼다 — 법문(§103②)은 «먼저 양도한 자산»만 정하고 같은 날 한 물건의 파트 사이는 침묵한다.
  //   같은 날 양도 순서는 「납세자에게 유리하다고 판단되는 양도자산의 양도소득금액에서부터」(재일46014-1685)이므로 합산 엔진(`transfer-tax-aggregate-once.ts`)과
  //   같이 **후보 순서마다 2호 세액을 구해 가장 작은 순서**를 고른다(계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` Q-M2 (a)).
  //   기준 순서(`TOP+가산율` 큰 파트부터)를 먼저 평가하고 **엄격히 작을 때만** 바꾼다 — 같으면 종전 값·종전 echo 그대로다.
  const defaultOrder = rateParts.map((_, i) => i).sort((a, b) => effRate(b) - effRate(a));
  const evaluate = (order: number[]) => {
  let remaining = Math.min(basicDeduction, aggregateIncome);
  const bases = new Array<number>(rateParts.length).fill(0);
  for (const i of order) {
    const used = Math.min(remaining, rateParts[i].income);
    bases[i] = Math.max(0, rateParts[i].income - used);
    remaining -= used;
  }

  // 2호 — 「자산별」의 「자산」은 **§104 각 호별로 합산한 자산**이다(기획재정부 재산세제과-536 2018.6.19. · 국세청
  //   기준-2018-법령해석재산-0098 — 같은 호 합산은 본문이고 조건이 없다). 일반 합산 엔진의 호 버킷(`clauseBucketKey`)과 같은 단위로 묶는다:
  //   · 누진 호(§104①1호)만 해당하는 파트 → 과세표준 합산 1회.
  //   · 같은 단기세율 호(1호 + 2·3호 같은 세율 — 예: 1~2년 상가 토지 · 건물 40%) → 과세표준을 **합산한 뒤** §104① 후단(누진과 큰 것).
  //     합산된 자산이 둘 이상의 호에 해당하면 합산액에 호별 세율을 적용해 큰 것을 취하는 것이 §104⑤2호 단서다
  //     (2019.1.1. 이후 양도분 — 겸용 경로는 2022.1.1. 이후 양도만 계산한다. 교재 사례2 · D-11/P9 — 「별도로 비교하는 것이 아니라 합산한 금액에 대해」).
  //   · 중과(§104⑦) · 비사업용(§104①8호) 파트는 호가 달라 단독이다(겸용에 각 하나뿐 — 주택분을 토지·건물로 가른 경우도 단기세율 구간이 달라 해당 호 집합이 다르다).
  //
  //   🔁 2026-08-13 F20 구현은 단기 파트를 파트마다 후단 비교했다(「버킷 합계에 MAX를 씌우면 과다과세」) — 위 예규와 어긋나
  //      리뷰 F20이 지적한 과소(주택 10억 · 상가 토지 12억 · 상가 건물 8억 · 1.5년: 34,060,000)가 그대로 남았다. 계획서 p3 §9.1 Q-R1(2026-10-20 사용자 결정).
  //   ⚠️ 규칙을 손으로 다시 쓰지 않는다 — 후단 비교는 단건 정본 `compareWithClause1`에 위임한다.
  let progressiveBase = 0;
  let sum = 0;
  // 지방 가산율로 구한 합이 국세 합보다 얼마나 큰지 — 가산이 붙는 파트에서만 갈린다.
  let localExcess = 0;
  // R-c02-04 — 표시 전용 echo(항별 세율·세액). 아래 합산과 같은 값만 싣는다(산식 불변).
  const terms: NonNullable<MixedUseTotalTax["clause2Terms"]> = [];
  const progressiveKinds: MixedUseRatePart["kind"][] = [];
  const clauseOf = (i: number) => (rateParts[i].holdingYears < 1 ? "104-1-3" : "104-1-2") as "104-1-3" | "104-1-2";
  const shortTermBuckets = new Map<number, { base: number; kind: MixedUseRatePart["kind"]; kinds: MixedUseRatePart["kind"][]; clause: "104-1-2" | "104-1-3" }>();
  rateParts.forEach((part, i) => {
    const addon = addonOf(i);
    if (addon > 0) {
      // §104⑦ 본문 — §55① 누진세율 + 가산율.
      // 가산율 ≥ 0이라 항상 §104①1호(누진) 이상 → 후단에서 1호가 이길 수 없다(비교 생략).
      const surcharged = calculateProgressiveTax(bases[i], brackets) + applyRate(bases[i], addon);
      const st = rates[i];
      // §104⑦ **후단** — 보유 2년 미만이면 §104①2·3호 세액과 MAX
      const partTax = st === null ? surcharged : Math.max(surcharged, applyRate(bases[i], st));
      sum += partTax;
      const localSurcharged = surcharged - applyRate(bases[i], addon) + applyRate(bases[i], part.localSurchargeAddon ?? addon);
      localExcess += (st === null ? localSurcharged : Math.max(localSurcharged, applyRate(bases[i], st))) - partTax;
      terms.push({
        kinds: [part.kind], taxBase: bases[i], tax: partTax, addon,
        applied: st !== null && partTax > surcharged ? "short_term" : "surcharge",
        ...(st !== null ? { shortTermRate: st, shortTermClause: clauseOf(i) } : {}),
      });
      return;
    }
    const r = rates[i];
    if (r === null) {
      progressiveBase += bases[i]; // 누진 호(§104①1호)는 과세표준 합산 후 1회
      progressiveKinds.push(part.kind);
      return;
    }
    const bucket = shortTermBuckets.get(r);
    if (bucket) {
      bucket.base += bases[i];
      bucket.kinds.push(part.kind);
    } else shortTermBuckets.set(r, { base: bases[i], kind: part.kind, kinds: [part.kind], clause: clauseOf(i) });
  });
  for (const [r, { base, kind, kinds, clause }] of shortTermBuckets) {
    const shortTermTax = applyRate(base, r);
    const clause1 = compareWithClause1(base, brackets, shortTermTax, undefined, `${kind} 단기세율 ${(r * 100).toFixed(0)}%`);
    sum += clause1 ? clause1.calculatedTax : shortTermTax;
    terms.push({
      kinds, taxBase: base, tax: clause1 ? clause1.calculatedTax : shortTermTax,
      applied: clause1 ? "progressive" : "short_term", shortTermRate: r, shortTermClause: clause,
    });
  }
  if (progressiveBase > 0) {
    const progressiveTax = calculateProgressiveTax(progressiveBase, brackets);
    sum += progressiveTax;
    terms.push({ kinds: progressiveKinds, taxBase: progressiveBase, tax: progressiveTax, applied: "progressive" });
  }
  return { tax: sum, localTax: sum + localExcess, maxRate: Math.max(...rateParts.map((_, i) => effRate(i))), terms };
  };
  let best = evaluate(defaultOrder);
  for (const order of permutationsOf(rateParts.length)) {
    if (order.every((v, k) => v === defaultOrder[k])) continue;
    const candidate = evaluate(order);
    if (candidate.tax < best.tax) best = candidate;
  }
  return best;
}

/** 0..n-1의 모든 순열(n ≤ 6 — 겸용 파트는 주택(토지·건물로 갈리면 둘)·바꾼 부분(SR1225-136)·상가 토지·상가 건물·배율 초과분뿐이다). */
function permutationsOf(n: number): number[][] {
  if (n <= 1) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  const rec = (head: number[], rest: number[]) => {
    if (rest.length === 0) {
      out.push(head);
      return;
    }
    rest.forEach((v, k) => rec([...head, v], [...rest.slice(0, k), ...rest.slice(k + 1)]));
  };
  rec([], Array.from({ length: n }, (_, i) => i));
  return out;
}
