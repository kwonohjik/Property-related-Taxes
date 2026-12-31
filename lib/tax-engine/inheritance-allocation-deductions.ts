/**
 * 상속인별 배부 — 자산-수준 분배·차감 안분 헬퍼 (800줄 정책 분리, 2026-06-09)
 *
 * inheritance-allocation.ts에서 추출. 순수 함수 모음:
 *  - resolveAllocationsByHeir: 협의분할 입력/법정상속분 fallback 집계
 *  - computePresumedByHeir: 추정상속재산 분배(협의분할 비율 / 미입력분 합산 1회 법정상속분)
 *  - scaleMapToTotal: 목표 총액으로 비율 환산(잔액 흡수)
 *  - computeExemptByHeir: ㉠ 비과세/과세가액 불산입 2맵 분리 안분
 *  - computeDebtByHeirWithFuneralCap: ㉡ 채무/공과금/장례비 3맵 분리 안분(장례비 §14 한도)
 *
 * Pure Engine.
 */

import {
  distributeByLegalShares,
  type LegalShareResult,
} from "./inheritance-legal-share";
import {
  findExemptionRuleById,
  getExemptionTreatment,
} from "./exemption-rules";
import {
  buildSummaryCategory,
  emptyCategoryBreakdown,
  type CategoryBreakdown,
} from "./inheritance-asset-category";
import type {
  Heir,
  EstateItem,
  HeirAllocation,
  DebtItem,
  ExemptionCheckedItem,
  PresumedInheritanceItem,
} from "./types/inheritance-gift.types";
import { safeMultiplyThenDivide } from "./tax-utils";

/**
 * heir별 금액 집계 — `heirAllocations` 입력 자산은 그 합, **미입력(undefined/빈배열) 자산은
 * 법정상속분(`legalShares`)으로 자동 배분**. (계획 §2, 디자인 §2-3)
 * @param amountOf 미입력 자산의 배분 기준 금액(평가액·채무액)
 */
export function resolveAllocationsByHeir<
  T extends { heirAllocations?: HeirAllocation[] },
>(
  items: T[],
  amountOf: (item: T) => number,
  legalShares: LegalShareResult,
): Map<string, number> {
  const sums = new Map<string, number>();
  for (const item of items) {
    if (item.heirAllocations && item.heirAllocations.length > 0) {
      // 협의분할 입력 — 그대로 합산 (합계검증은 validate에서)
      for (const alloc of item.heirAllocations) {
        sums.set(alloc.heirId, (sums.get(alloc.heirId) ?? 0) + alloc.amount);
      }
    } else {
      // 미입력 — 법정상속분 자동 배분
      const dist = distributeByLegalShares(amountOf(item), legalShares);
      for (const [heirId, amt] of dist) {
        sums.set(heirId, (sums.get(heirId) ?? 0) + amt);
      }
    }
  }
  return sums;
}

/**
 * Map<heirId, raw>을 목표 총액(target)으로 비율 환산 — 마지막 항목 잔액 흡수(Σ==target 보장).
 * `scaleAllocations`(inheritance-collateral-debt.ts)의 Map 버전. raw 합 0이면 빈 Map.
 */
export function scaleMapToTotal(
  raw: Map<string, number>,
  target: number,
): Map<string, number> {
  const out = new Map<string, number>();
  const entries = [...raw.entries()].filter(([, v]) => v !== 0);
  if (entries.length === 0 || target <= 0) return out;
  const denom = entries.reduce((s, [, v]) => s + v, 0);
  if (denom <= 0) return out;
  let running = 0;
  entries.forEach(([heirId, v], i) => {
    const isLast = i === entries.length - 1;
    // 곱 2^53 초과 시 double 반올림으로 1원이 옮겨 가던 것 → BigInt 경로(2026-12-14)
    const amt = isLast ? target - running : safeMultiplyThenDivide(target, v, denom);
    running += amt;
    out.set(heirId, amt);
  });
  return out;
}

/**
 * 추정상속재산 분배 — heirAllocations 입력 항목은 개별 비율 안분, 미입력 항목은 법정상속분.
 * ★ 미입력 항목이 여럿이면 added를 합산한 뒤 **1회만** distributeByLegalShares 적용.
 *   (항목별로 floor 안분하면 매 항목 잔액 흡수자(최다분자 상속인)가 +오차를 누적해
 *    350M → 배우자 150,000,004 / 자녀 99,999,998 같은 오차 발생. 합산 1회 안분으로 차단.)
 */
export function computePresumedByHeir(
  presumedItems: PresumedInheritanceItem[],
  presumedAddedById: Map<string, number>,
  legalShares: LegalShareResult,
): Map<string, number> {
  const presumedByHeir = new Map<string, number>();
  let unallocatedPresumedTotal = 0; // 미입력(법정상속분 fallback) 항목 added 합산
  for (const pi of presumedItems) {
    const added = presumedAddedById.get(pi.id) ?? 0;
    if (added === 0) continue;
    const totalAlloc =
      pi.heirAllocations?.reduce((s, a) => s + a.amount, 0) ?? 0;
    if (pi.heirAllocations && pi.heirAllocations.length > 0 && totalAlloc > 0) {
      // 협의분할 입력 — 개별 비율 안분 (사용자 명시 분배. 통상 added == totalAlloc)
      // L-2 수정: 마지막 항목에 잔액 흡수 (feedback_floor_residual_absorption)
      //   added != totalAlloc 시 각 항목 독립 floor → Σshare < added 최대 (n-1)원.
      //   마지막 alloc에서 앞 항목 floor 합을 뺀 잔액을 배분하여 Σ == added 보장.
      //   통상 케이스(added == totalAlloc)에선 마지막 항목도 동일 floor 값 → 결과 불변.
      //   곱이 2^53을 넘으면 double 곱이 반올림돼 통상 케이스에서도 1원이 옮겨 갔다 → BigInt 경로(2026-12-14).
      let allocatedSum = 0;
      const allocs = pi.heirAllocations;
      for (let ai = 0; ai < allocs.length; ai++) {
        const alloc = allocs[ai];
        const isLast = ai === allocs.length - 1;
        const share = isLast
          ? added - allocatedSum  // 잔액 흡수 — Σ == added 보장
          : safeMultiplyThenDivide(added, alloc.amount, totalAlloc);
        allocatedSum += share;
        presumedByHeir.set(
          alloc.heirId,
          (presumedByHeir.get(alloc.heirId) ?? 0) + share,
        );
      }
    } else {
      // 미입력(또는 빈 협의분할) — 합산 후 일괄 안분 대상에 누적
      unallocatedPresumedTotal += added;
    }
  }
  if (unallocatedPresumedTotal > 0) {
    const dist = distributeByLegalShares(unallocatedPresumedTotal, legalShares);
    for (const [heirId, amt] of dist) {
      presumedByHeir.set(heirId, (presumedByHeir.get(heirId) ?? 0) + amt);
    }
  }
  return presumedByHeir;
}

/**
 * 비과세·과세가액 불산입 재산의 상속인별 차감액(exemptByHeir) 계산 (작업4, anchor A1 확정).
 *
 * 2단계 안분 — 분배 단위(claimedAmount) ≠ 차감 단위(인정 exemptAmount):
 *   1. claimedAmount 비율로 raw 분배(협의분할 입력) 또는 법정상속분(미입력)
 *   2. scaleMapToTotal(raw, 인정 exemptAmount)로 인정액 안분(잔액 흡수, Σ==인정액)
 * 한도초과(금양임야·족보 등)에서 claimedAmount ≠ exemptAmount이므로 단순 합산 불가.
 */
export function computeExemptByHeir(
  exemptionItems: ExemptionCheckedItem[],
  recognizedByRuleId: Map<string, number>,
  legalShares: LegalShareResult,
): { nonTaxableByHeir: Map<string, number>; notIncludedByHeir: Map<string, number> } {
  // ㉠ 분리 — 비과세(§11·§12)와 과세가액 불산입(§16·§17) 각각 안분.
  //   ExemptionCheckedItem에는 treatment 없음(ruleId만) → 룰 정의에서 단일 헬퍼로 판정.
  const nonTaxableByHeir = new Map<string, number>();
  const notIncludedByHeir = new Map<string, number>();
  for (const ex of exemptionItems) {
    const recognized = recognizedByRuleId.get(ex.ruleId) ?? 0;
    if (recognized <= 0) continue; // 인정액 0(사회통념 미입력 등) → 차감 없음
    // 1단계: claimedAmount 분배 비율 raw
    const raw =
      ex.heirAllocations && ex.heirAllocations.length > 0
        ? new Map(ex.heirAllocations.map((a) => [a.heirId, a.amount]))
        : distributeByLegalShares(ex.claimedAmount, legalShares);
    // 2단계: 인정액으로 환산(잔액 흡수)
    const scaled = scaleMapToTotal(raw, recognized);
    // 3단계: treatment 판정 — 단일 헬퍼 재사용 (rule.taxTreatment ?? "non_taxable")
    const rule = findExemptionRuleById(ex.ruleId);
    const target =
      rule && getExemptionTreatment(rule) === "not_included"
        ? notIncludedByHeir
        : nonTaxableByHeir;
    for (const [heirId, v] of scaled) {
      target.set(heirId, (target.get(heirId) ?? 0) + v);
    }
  }
  return { nonTaxableByHeir, notIncludedByHeir };
}

/**
 * T7 (R3): 채무 인별 배부 + 장례비 §14①2호 인별 안분.
 *
 * 장례비는 엔진 총 `funeralDeduction`(상증령 §9② 식대 clamp[500만,1천만]+봉안 min(,500만),
 * 비거주자 §14② 배제 시 0)을 **단일진실**로 안분 — Σ funeralByHeir == funeralDeduction 불변식.
 *   - 분배 기준: funeral DebtItems 있으면 그 금액 비율(협의분할 반영), 없으면(레거시 funeralExpense
 *     scalar 경로) 법정상속분.
 *   - H-34: 종전 debtItems만 참조 → 레거시 경로 funeral 미반영(각 상속인 과세가액상당액 과다).
 *   - M-8: 종전 Math.min만(500만 floor 미적용) → §9②1호 최소보장 소실. funeralDeduction 주입으로 정합.
 * 비-funeral 채무는 그대로. Σ debtByHeir == deductedBeforeAggregation(엔진 STEP3)과 정합.
 *
 * 공과금·채무 합산 입력(aggregateDebt — debtItems 없는 legacy debts)은 법정상속분(민법 §1009 · 대법원 97다8809)으로
 * 나눠 4번째 맵에 둔다. 공과금·채무 구분이 없어 채무(§14①3호)·공과금(§14①1호) 맵에 섞지 않는다.
 */
export function computeDebtByHeirWithFuneralCap(
  debtItems: DebtItem[],
  legalShares: LegalShareResult,
  funeralDeduction: number,
  aggregateDebt = 0,
): {
  debtPrincipalByHeir: Map<string, number>; // ㉡ 채무 §14①3호 (financial+personal)
  publicChargeByHeir: Map<string, number>; // ㉡ 공과금 §14①1호 (tax)
  funeralByHeir: Map<string, number>; // ㉡ 장례비 §14①2호 (funeral, Σ==funeralDeduction)
  aggregateDebtByHeir: Map<string, number>; // ㉡ 공과금·채무 합산 입력 (법정상속분)
} {
  // ㉡ 분리 — 채무(financial+personal)와 공과금(tax) 별도 안분.
  const principalItems = debtItems.filter(
    (d) => d.category === "financial" || d.category === "personal",
  );
  const taxItems = debtItems.filter((d) => d.category === "tax");
  const funeralItems = debtItems.filter((d) => d.category === "funeral");

  const debtPrincipalByHeir = resolveAllocationsByHeir(principalItems, (it) => it.amount, legalShares);
  const publicChargeByHeir = resolveAllocationsByHeir(taxItems, (it) => it.amount, legalShares);

  // 장례비 — funeral 항목 금액 비율(있으면) 또는 법정상속분(레거시 scalar)으로 raw 분배 후
  //   엔진 총액(funeralDeduction)으로 환산(잔액 흡수). Σ == funeralDeduction 보장.
  const funeralRawByHeir =
    funeralItems.length > 0
      ? resolveAllocationsByHeir(funeralItems, (it) => it.amount, legalShares)
      : distributeByLegalShares(funeralDeduction, legalShares);
  const funeralByHeir = scaleMapToTotal(funeralRawByHeir, funeralDeduction);

  const aggregateDebtByHeir =
    aggregateDebt > 0 ? distributeByLegalShares(aggregateDebt, legalShares) : new Map<string, number>();

  return { debtPrincipalByHeir, publicChargeByHeir, funeralByHeir, aggregateDebtByHeir };
}

/**
 * 법정상속인이 없는 신고(수유자·비영리법인만, 모두 포기)에서 부담할 사람을 정하지 않은 채무·공과금·장례비 — 받은 재산의 비율로 나눈다.
 *
 * 법정상속분으로 나눌 사람이 없어 위 함수가 아무에게도 주지 않는다. 그대로 두면 차이가 배부 잔차가 되어 과세표준상당액이 가장 큰
 * 사람에게 전부 간다. 상증법 §3의2①은 「각자가 받았거나 받을 재산을 기준으로」 한 비율로 납부하게 하므로 그 비율을 쓴다 — 부담자를 정하지
 * 않은 채무·장례비를 수유자끼리 나누는 규정과 해석례는 찾지 못했다(확인 필요 — 배부표 고지). 공과금은 국세기본법 §24③·시행령 §11④과
 * 지방세기본법 §42③이 수유자를 포함해 받은 재산의 비율로 정한다(그 가액은 부채 등을 뺀 금액이라 이 비율과 다를 수 있다 — 같은 고지).
 *
 * @param received 받은 재산(상속재산 + 추정상속재산) — 비율
 * @returns 나눈 금액 합
 */
export function fillUnassignedDebtsByReceived(
  debts: ReturnType<typeof computeDebtByHeirWithFuneralCap>,
  received: Map<string, number>,
  debtItems: DebtItem[],
  funeralDeduction: number,
  aggregateDebt: number,
): number {
  const unassigned = (categories: DebtItem["category"][]) =>
    debtItems
      .filter((d) => categories.includes(d.category) && !d.heirAllocations?.length)
      .reduce((s, d) => s + d.amount, 0);
  const funeralAssigned = [...debts.funeralByHeir.values()].reduce((s, v) => s + v, 0);
  let filled = 0;
  const fill = (target: Map<string, number>, amount: number) => {
    for (const [id, v] of scaleMapToTotal(received, amount)) {
      target.set(id, (target.get(id) ?? 0) + v);
      filled += v;
    }
  };
  fill(debts.debtPrincipalByHeir, unassigned(["financial", "personal"]));
  fill(debts.publicChargeByHeir, unassigned(["tax"]));
  fill(debts.funeralByHeir, funeralDeduction - funeralAssigned);
  fill(debts.aggregateDebtByHeir, aggregateDebt);
  return filled;
}

/**
 * Phase B4: 상속인별 자산 4분류 categoryBreakdown 집계 (PDF 표8 상단 4행 echo).
 * 협의분할 입력 자산은 배분액 그대로, 미입력 자산은 법정상속분(영리법인·수유자 자동 제외 — inheritance-legal-share.ts).
 */
export function aggregateCategoryBreakdownByHeir(
  heirs: Heir[],
  estateItems: EstateItem[],
  valuatedAmountById: Map<string, number>,
  legalShares: LegalShareResult,
): Map<string, CategoryBreakdown> {
  const byHeir = new Map<string, CategoryBreakdown>();
  for (const heir of heirs) byHeir.set(heir.id, emptyCategoryBreakdown());
  for (const item of estateItems) {
    const cat = buildSummaryCategory(item);
    if (item.heirAllocations && item.heirAllocations.length > 0) {
      for (const alloc of item.heirAllocations) {
        const bucket = byHeir.get(alloc.heirId);
        if (bucket) bucket[cat] += alloc.amount;
      }
    } else {
      const amount = valuatedAmountById.get(item.id) ?? 0;
      for (const [heirId, amt] of distributeByLegalShares(amount, legalShares)) {
        const bucket = byHeir.get(heirId);
        if (bucket) bucket[cat] += amt;
      }
    }
  }
  return byHeir;
}
