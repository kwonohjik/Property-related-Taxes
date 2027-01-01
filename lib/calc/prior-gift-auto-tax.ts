/**
 * 사전증여 기납부 증여세 자동계산 — single-source (donee-phase2)
 *
 * 단순 1건 독립 산식: (증여재산가액 − §53 관계별 증여재산공제) × §56 누진세율.
 *   §57 세대생략 할증·§69 신고세액공제는 넣지 않는다 — 법령상 맞다: §28① 괄호 「증여 당시의 그 증여재산에 대한 증여세산출세액」.
 *   상속증여세과-633(2013.12.30.)·재산세과-149(2010.3.10.)·재삼46014-99(1999.1.18.) 「§57 할증과세액은 증여세액공제가 적용되지
 *   않는 것」(KoreanLaw MCP 원문 대조 2026-12-18 — 결함으로 다시 제기하지 말 것). 증여 모드 자동 채움도 ⑦(할증 전)이다.
 *   같은 수증자의 앞 증여가 함께 입력돼 있으면 `autoComputePriorGiftTaxInList`가 §47② 합산 후
 *   앞 회차 세액을 뺀 값을 낸다 (서면4팀-1833 · 교재 서사-916 — 2026-12 사용자 결정으로 Q1 확장).
 *
 * 라우팅:
 *   - 자연인(상속인·수유자)·비영리법인 → giftTaxPaid 제안 (§28 증여세액공제용)
 *   - 영리법인 → corporateGiftComputedTax(§3의2② 산출세액 상당액) 대체
 *
 * 검증(실측): 배우자 760m → 22,000,000 / 영리법인 700m(공제 0) → 150,000,000.
 *
 * 파일: 단건 추정 산식 prior-gift-auto-tax-single.ts · 특례 행 prior-gift-auto-tax-special.ts (2026-12-16 분리 — 이 파일이 재수출)
 *
 * Plan:   docs/00-pm/inheritance-prior-gift-donee-phase2.plan.md
 * Design: docs/02-design/features/inheritance-prior-gift-donee-phase2.design.md
 */

import { priorGiftDoneeKey } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { otherParentAggregationDate } from "@/lib/calc/prior-gift-other-parent";
import { sequentialRelationDeductions } from "@/lib/tax-engine/deductions/gift-deductions";
import { resolveExplicitRows } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
import { explicitRowsInMixedSameDateGroups } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
import type { ExplicitAwareRow, ResolvedExplicitRows } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-aggregation";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { giftPriorTaxCreditLimit } from "@/lib/tax-engine/inheritance-gift-credit-value-ratio";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { toGiftDeductionDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { isDoneeMinorAtGift } from "@/lib/calc/prior-gift-deduction-perspective";
import { recordedGiftDeduction } from "@/lib/calc/prior-gift-tax-base-rule";
import type {
  DonorRelation,
  Heir,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { estimateTaxBase } from "@/lib/calc/prior-gift-auto-tax-single";
import { estimateTax } from "@/lib/calc/prior-gift-auto-tax-single";
import { marriageBirthDeductionsOf } from "@/lib/calc/prior-gift-auto-tax-single";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax-single";
import { isReplaceablePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax-single";
import { isReplaceablePriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax-single";
import { isSpecialAutoRow } from "@/lib/calc/prior-gift-auto-tax-special";
import { isLegacyGeneralAutoTax } from "@/lib/calc/prior-gift-auto-tax-special";
import { isSpecialPriorGiftAutoValue } from "@/lib/calc/prior-gift-auto-tax-special";
import { specialPriorGiftTaxAt } from "@/lib/calc/prior-gift-auto-tax-special";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax-special";

// 분리한 단건 산식·특례 행 함수 — 호출처 import 경로를 바꾸지 않도록 여기서 다시 내보낸다
export { autoComputeGiftTaxBase } from "@/lib/calc/prior-gift-auto-tax-single";
export { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax-single";
export { computePriorGiftBaseTaxPrefill } from "@/lib/calc/prior-gift-auto-tax-single";
export { isReplaceablePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax-single";
export { isReplaceablePriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax-single";
export type { SpecialPriorDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax-special";
export { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax-special";
export { specialPriorGiftAutoTaxApplies } from "@/lib/calc/prior-gift-auto-tax-special";
export { specialPriorGiftDirectTaxIssue } from "@/lib/calc/prior-gift-auto-tax-special";
export { priorGiftsSpecialDirectTaxError } from "@/lib/calc/prior-gift-auto-tax-special";
export { specialPriorGiftZeroTaxNotice } from "@/lib/calc/prior-gift-auto-tax-special";
export { specialPriorGiftTaxAt } from "@/lib/calc/prior-gift-auto-tax-special";
export { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax-special";

/**
 * 사전증여 1행의 §53 관계 — 엔진 `derivePriorGiftTaxBase`와 같이 행마다 그 증여일의 미성년 여부를 반영한다
 * (상속인 생년월일 우선, 없으면 행의 미성년 표지). 자동 행·과세표준 명시 행 모두(사용자 결정 2026-12-16 — 종전 자동 행은 성년 추정).
 */
function rowDeductionRelation(g: PriorGift, heirs: readonly Heir[] | undefined): DonorRelation | undefined {
  if (!g.doneeRelation) return undefined;
  const birthDate = g.doneeId ? heirs?.find((h) => h.id === g.doneeId)?.birthDate : undefined;
  const minor = isDoneeMinorAtGift({ giftDate: g.giftDate, birthDate, doneeWasMinorAtGift: g.doneeWasMinorAtGift });
  return toGiftDeductionDonorRelation(g.doneeRelation, minor);
}

/**
 * 같은 수증자 명시 행 판정 메모 — 목록 갱신은 행마다 `autoComputePriorGiftTaxInList`를 불러 같은 수증자 행을 같은 내용으로 다시
 * 판정한다(행 수 n이면 n번). 판정은 O(명시 행 × n²)이라 50행 목록에서 수백 ms가 걸려(2026-12-15 실측) 내용을 키로 기억한다.
 * 결과는 읽기 전용으로만 쓴다.
 */
const resolvedMemo = new Map<string, ResolvedExplicitRows>();
const RESOLVED_MEMO_SIZE = 16;
function resolveExplicitRowsMemo(rows: ExplicitAwareRow[]): ResolvedExplicitRows {
  // String()으로 — JSON.stringify는 NaN·Infinity를 null로 써 서로 다른 입력을 같은 키로 묶는다
  const key = rows
    .map((r) => [r.giftDate, r.giftAmount, r.donorRelation, r.deductionCap, r.marriageBirth].map(String).join("|"))
    .join(";");
  const hit = resolvedMemo.get(key);
  if (hit) return hit;
  const resolved = resolveExplicitRows(rows);
  if (resolvedMemo.size >= RESOLVED_MEMO_SIZE) resolvedMemo.delete(resolvedMemo.keys().next().value!);
  resolvedMemo.set(key, resolved);
  return resolved;
}

/** 합산 자동계산 대상 행 — 수증자(doneeId 또는 수동 행 「수증자 이름」)·가액·증여일이 있고, 영리법인·조특법 특례(§47② 합산 제외)가 아닌 행 */
function isAggregatable(g: PriorGift): boolean {
  return (
    priorGiftDoneeKey(g) !== undefined &&
    // 수증자 미선택 행은 관계가 있어야 엔진이 같은 수증자 묶음에 넣는다(derivePriorGiftTaxBase resolveKey) — 관계 없는 이름 행은 화면도 뺀다
    (Boolean(g.doneeId) || g.doneeRelation !== undefined) &&
    Boolean(g.giftDate) &&
    (g.giftAmount ?? 0) > 0 &&
    g.beneficiaryType !== "corporate" &&
    !g.specialTreatmentType
  );
}

/**
 * §47② 「해당 증여일 전 10년 이내에 동일인으로부터 받은 증여재산가액을 합친 금액이 1천만원 이상인 경우에는 그 가액을 … 가산한다」 —
 * 앞선 날의 증여가 있고 그 합계가 1천만원 미만이면 가산하지 않는다(엔진 `aggregatePriorGiftsForGift`와 같은 해석).
 * 같은 날 증여는 이 판정에 넣지 않는다 — §47① 「증여일 현재 … 증여재산가액을 합친 금액」이라 금액과 관계없이 함께 과세한다.
 */
function isBelowAggregationThreshold(gifts: PriorGift[], priorIdx: number[], giftDate: string): boolean {
  const earlier = priorIdx.filter((i) => gifts[i].giftDate < giftDate);
  return earlier.length > 0 && earlier.reduce((s, i) => s + gifts[i].giftAmount, 0) < GIFT.AGGREGATION_THRESHOLD;
}

/** 영리법인 합산 자동계산 대상 행 — 영리법인(수증자 지정)·가액·증여일이 있고 조특법 특례가 아닌 행 */
function isCorporateAggregatable(g: PriorGift): boolean {
  return (
    Boolean(g.doneeId) &&
    Boolean(g.giftDate) &&
    (g.giftAmount ?? 0) > 0 &&
    g.beneficiaryType === "corporate" &&
    !g.specialTreatmentType
  );
}

/**
 * 영리법인 사전증여 1건의 증여세 산출세액 상당액 자동계산(⑩a) — 같은 영리법인의 앞 증여를 §47② 합산한다.
 *
 * 근거: 재산상속46014-2182(1999.12.31.) — 피상속인이 같은 영리법인에 합산기간 안에 두 번 증여하면 상속세 산출세액에서 공제할 증여세액은
 * 「1차 증여재산에 대한 증여세 산출세액」과 「1·2차 증여재산을 합산한 금액에 대한 증여세산출세액에서 기납부세액(1차 증여재산에 대한
 * 증여세 산출세액 상당액)을 차감한 후의 세액」을 합산한 금액이다. 영리법인은 §53 공제가 없어(별건 R) 합산 과세표준 = 가액 합계.
 *
 *   합산 산출세액 = §56 세율(§55② 과세최저한 포함) × (기간 안 앞 증여가액 + 이 회차 가액)   [기간: 10년, 1999.1.1. 전 증여분 5년]
 *   이 회차 세액 = 합산 산출세액 − Σ앞 회차 세액(그 행에 입력된 ⑩a, 비었으면 같은 식으로 구한 자동값)
 *
 * 같은 영리법인 = 같은 `doneeId`(수증자 미지정 행은 같은 법인인지 알 수 없어 합산하지 않는다 — 단건 값). 같은 날은 입력 순서.
 * 앞선 날의 증여 합계가 1천만원 미만이면 합산하지 않는다 — §47② 문언을 그대로 쓴 것이고, 위 회신은 1천만원을 다루지 않는다(확인 필요).
 * 앞 회차에 §58② 한도(합산 산출세액 × 앞 회차 과세표준 ÷ 합산 과세표준)는 두지 않는다 — 회신에 없고, 공제 없는 누진세율에서는
 * 앞 회차 단건 세액이 그 한도를 넘지 않는다(평균세율은 가액이 클수록 같거나 커진다). 직접 고쳐 쓴 앞 회차 값이 크면 이 회차가 그만큼 준다.
 */
export function autoComputeCorporateGiftTaxInList(gifts: PriorGift[], index: number): number {
  const target = gifts[index];
  // §53 공제 없음 — 관계(doneeRelation)를 넘기지 않는다(별건 R: 가액 전체에 세율)
  const single = autoComputePriorGiftTax(target.giftAmount ?? 0, undefined, target.giftDate);
  if (!isCorporateAggregatable(target)) return single;

  const ref = parseISO(target.giftDate);
  const isEarlier = (i: number) =>
    gifts[i].giftDate < target.giftDate || (gifts[i].giftDate === target.giftDate && i < index);
  const windowPriorIdx = gifts
    .map((_, i) => i)
    .filter(
      (i) =>
        i !== index &&
        isCorporateAggregatable(gifts[i]) &&
        gifts[i].doneeId === target.doneeId &&
        isEarlier(i) &&
        isWithinSec47Window(gifts[i].giftDate, ref),
    );
  const priorIdx = isBelowAggregationThreshold(gifts, windowPriorIdx, target.giftDate)
    ? windowPriorIdx.filter((i) => gifts[i].giftDate === target.giftDate)
    : windowPriorIdx;
  if (priorIdx.length === 0) return single;

  const windowAmount = priorIdx.reduce((s, i) => s + gifts[i].giftAmount, target.giftAmount);
  const aggregatedTax = estimateTax(windowAmount, target.giftDate);
  const priorTax = priorIdx.reduce((s, i) => {
    const entered = gifts[i].corporateGiftComputedTax;
    return s + (entered !== undefined && entered > 0 ? entered : autoComputeCorporateGiftTaxInList(gifts, i));
  }, 0);
  return Math.max(0, aggregatedTax - priorTax);
}

/**
 * 상속세 사전증여 1건의 기납부 증여세 자동계산 — 같은 수증자의 앞 증여를 §47② 합산한다.
 *
 * 상속세 화면의 사전증여는 증여자가 모두 피상속인이라, 같은 수증자(doneeId)의 앞 증여는
 * 그 증여 당시 §47②로 합산 과세됐다. 그 증여의 증여세(§28① 「증여 당시의 그 증여재산에 대한
 * 증여세산출세액」)는 합산 산출세액에서 앞 회차 세액(§58)을 뺀 값이다
 * (서면인터넷방문상담4팀-1833, 2005.10.6. · 교재 인용 서사-916, 2004.6.22.).
 *
 *   앞선 날의 증여 합계가 1천만원 미만이면 가산하지 않는다(§47②) — 이 날 증여 가액 − 남은 §53 공제에 세율.
 *   합산 과세표준 = Σ(합산기간 안 증여재산가액 − §53 순차 공제)   [기간: 10년, 1999.1.1. 전 증여분 5년]
 *   합산 산출세액 = §56 세율 (§55② 과세최저한 포함)
 *   앞 회차 공제 = Min(앞 회차 기납부 증여세 합, 합산 산출세액 × 앞 회차 과세표준 ÷ 합산 과세표준)  [§58]
 *     (2001.1.1. 전 증여는 구 §58② — 합산 산출세액 × 앞 회차 증여재산가액 ÷ 합산 증여재산가액)
 *   이 회차 세액 = 합산 산출세액 − 앞 회차 공제
 *
 * §58② 「가산한 증여재산의 과세표준」(재산세과-289, 2009.9.23. · 서일46014-10913, 2003.7.11.):
 *   - 그 증여 당시 증여재산공제가 적용됐으면 → 증여재산가액 − 그 공제액
 *   - 적용되지 않았으면(더 앞 증여가 공제를 다 썼으면) → 증여재산가액 − 이번 합산의 공제액을
 *     합산 대상 증여재산가액 비율로 안분한 금액
 *   더 앞 증여가 합산기간 밖으로 빠진 3차 합산에서 차이가 난다
 *   (1997 4천만·2001 4천만·2009 2천만 → 2009분 1,000,000. 이번 합산 안 순차 공제로 나누면 2,000,000).
 *   안분은 그렇게 풀린 공제가 있을 때만이다(엔진 `freedDeductionTaxBase`와 같다). 빠진 증여가 없으면 당시 공제 0인 회차도
 *   가액 그대로 — 그 경우를 정한 해석례가 없고(안분 회신은 사실관계가 전부 drop-out), 안분하면 앞 회차가 다 쓴 공제를 한 번 더
 *   빼 합계 세액이 일괄 과세보다 커진다(2015 5천만·2016 5천만·2017 1천만 → 2017분 1,000,000, 안분 시 3,272,728 · 사용자 결정 2026-12-15).
 *
 * 앞 회차 세액은 그 행에 입력된 「기납부 증여세」 값을 쓴다(신고서에서 옮긴 값 존중).
 * 같은 날 증여는 입력 순서로 앞뒤를 정한다. 앞 회차가 없으면 단순 1건 값과 같다.
 *
 * @param gifts 사전증여 목록 전체 (화면 입력 순서)
 * @param index 계산할 행
 * @param heirs 상속인 — 과세표준 명시 행의 증여 당시 미성년 여부(생년월일)를 엔진과 같이 정한다. 없으면 행의 미성년 표지만 본다.
 */
export function autoComputePriorGiftTaxInList(gifts: PriorGift[], index: number, heirs?: readonly Heir[]): number {
  const target = gifts[index];
  // 영리법인 행 — 같은 영리법인의 앞 증여를 §47② 합산한다(재산상속46014-2182, 1999.12.31. — 사용자 결정 2026-12-13)
  if (target.beneficiaryType === "corporate" && !target.specialTreatmentType) return autoComputeCorporateGiftTaxInList(gifts, index);
  // 조특법 특례 행 — 일반 산식(§53·§56)이 아니라 증여일 시행본 특례 공제·세율 (RO2612 확인 필요 2)
  if (target.specialTreatmentType && target.beneficiaryType !== "corporate") return specialPriorGiftTaxAt(gifts, index);
  // §53의2 혼인·출산 공제 — 엔진 행 과세표준과 같은 캡(수증자별 합산 1억)으로 목록 전체에서 정한다
  const mbs = marriageBirthDeductionsOf(gifts);
  // 다른 부모 증여와 합산한 회차 — 합산 산출세액 중 피상속인 증여가액 비율분(재산세과-1658·재산세과-81)
  const combinedDate = otherParentAggregationDate(gifts, index);
  if (combinedDate) {
    const amount = target.giftAmount ?? 0;
    const combined = amount + (target.otherParentGiftAmount ?? 0);
    const base = estimateTaxBase(combined, rowDeductionRelation(target, heirs), combinedDate, mbs[index]);
    return safeMultiplyThenDivide(estimateTax(base, combinedDate), amount, combined);
  }
  // 한계(2026-12-15 3차 검증 F3): 앞 회차가 없는 단건은 과세표준 명시 행도 규칙값으로 추정한다(이력 행 가액을 고치면 규칙값으로 다시
  // 계산하는 종전 결정) — 합산 경로는 명시 행을 상한으로 소비하므로, 설명되지 않는 같은 날 명시 행 묶음에서는 「첫 행」이 입력 순서에
  // 따라 바뀌어 행별 값이 갈릴 수 있다.
  const single = estimateTax(
    estimateTaxBase(target.giftAmount ?? 0, rowDeductionRelation(target, heirs), target.giftDate, mbs[index]),
    target.giftDate,
  );
  if (!isAggregatable(target)) return single;

  const ref = parseISO(target.giftDate);
  const isEarlier = (i: number) =>
    gifts[i].giftDate < target.giftDate || (gifts[i].giftDate === target.giftDate && i < index);
  const priorIdx = gifts
    .map((_, i) => i)
    .filter(
      (i) =>
        i !== index &&
        isAggregatable(gifts[i]) &&
        priorGiftDoneeKey(gifts[i]) === priorGiftDoneeKey(target) &&
        isEarlier(i) &&
        isWithinSec47Window(gifts[i].giftDate, ref),
    );
  if (priorIdx.length === 0) return single;

  const windowIdx = [...priorIdx, index];
  const relation = rowDeductionRelation(target, heirs);
  // 같은 수증자 전체 — 과세표준 명시 행(이력 행·직접 입력)은 그 회차가 실제로 받은 공제(가액 − 과세표준)까지만 §53 한도를 쓴다.
  // 엔진 `derivePriorGiftTaxBase`와 같은 상한(확정 4번) — 종전에는 규칙값으로 소비해 엔진 행 과세표준과 갈렸다(별건 ③).
  // 단 기록이 입력된 앞 증여로 설명되는 명시 행은 자동 행과 같이 다룬다(`resolveExplicitRows`). §53 관계는 엔진과 같이 행마다
  // 그 증여일의 미성년 여부로 정한다(자동 행·명시 행 모두).
  const donorIdx = gifts
    .map((_, i) => i)
    .filter((i) => isAggregatable(gifts[i]) && priorGiftDoneeKey(gifts[i]) === priorGiftDoneeKey(target));
  // 같은 날 자동 행과 함께 있는 명시 행은 종전처럼 규칙값으로 소비한다(판정할 수 없는 묶음 — `explicitRowsInMixedSameDateGroups`).
  const mixedSameDate = explicitRowsInMixedSameDateGroups(
    donorIdx.map((i) => ({ giftDate: gifts[i].giftDate, deductionCap: gifts[i].giftTaxBase === undefined ? undefined : 0 })),
  );
  const donorRows = donorIdx.map((i, pos) => {
    const g = gifts[i];
    const explicit = g.giftTaxBase !== undefined && !mixedSameDate[pos];
    return {
      giftDate: g.giftDate,
      giftAmount: g.giftAmount,
      donorRelation: rowDeductionRelation(g, heirs) ?? relation!,
      ...(explicit
        ? { deductionCap: recordedGiftDeduction({ ...g, giftTaxBase: g.giftTaxBase! }), marriageBirth: g.marriageBirthDeduction }
        : {}),
    };
  });
  const resolved = relation ? resolveExplicitRowsMemo(donorRows) : undefined;
  const originalDeductions = resolved ? sequentialRelationDeductions(resolved.rows) : donorIdx.map(() => 0);
  const posOf = (i: number) => donorIdx.indexOf(i);
  const originalDeductionOf = (i: number) => originalDeductions[posOf(i)] ?? 0;
  // §47② 1천만원 미달 — 앞선 날의 증여를 가산하지 않고 이 날 증여만 과세한다. 앞 증여가 쓴 증여재산공제는 §53 후단 10년 한도에
  // 들어가므로 남은 공제만 뺀다(엔진 `aggregatePriorGiftsForGift`의 미달 안내와 같은 규칙 — 세액공제 리뷰 N-33).
  // 같은 날 앞 순번 행이 있으면 함께 과세한 세액에서 그 행의 세액을 뺀다(§47①).
  if (isBelowAggregationThreshold(gifts, priorIdx, target.giftDate)) {
    const sameDay = priorIdx.filter((i) => gifts[i].giftDate === target.giftDate);
    const dayBase = [...sameDay, index].reduce((s, i) => s + gifts[i].giftAmount - originalDeductionOf(i) - mbs[i], 0);
    const sameDayPaid = sameDay.reduce((s, i) => s + (gifts[i].giftTaxPaid ?? 0), 0);
    return Math.max(0, estimateTax(Math.max(0, dayBase), target.giftDate) - sameDayPaid);
  }
  // 이번 합산의 과세표준 — 합산기간 안 증여에 §53 공제를 날짜순으로 + 그 증여들에 적용된 §53의2 공제
  // (§53의2①② 「§53 공제와 별개로 과세가액에서 공제」 · ③ 「공제받았거나 받을 금액」 합계 1억 — §53과 같은 문형).
  // 설명되는 명시 행은 입력된 창 밖 앞 증여가 쓰던 몫을 자동 행과 같이 받는다(엔진 「풀린 공제」와 같은 판정).
  const windowPos = windowIdx.map(posOf).sort((a, b) => a - b);
  const windowDeductions = resolved
    ? sequentialRelationDeductions(windowPos.map((p) => resolved.windowRows[p]))
    : windowPos.map(() => 0);
  const windowAmount = windowIdx.reduce((s, i) => s + gifts[i].giftAmount, 0);
  const relationTotal = windowDeductions.reduce((s, d) => s + d, 0);
  const marriageBirthTotal = windowIdx.reduce((s, i) => s + mbs[i], 0);
  const totalBase = Math.max(0, windowAmount - relationTotal - marriageBirthTotal);
  // 「풀린 공제」 안분은 §53 공제만 — §53의2는 행마다 적용액이 정해져 있다
  const currentDeduction = Math.min(relationTotal, windowAmount);

  // 앞 회차 과세표준(§58② 한도 분자) — 그 증여 당시 받은 공제(같은 수증자 전체 순차)로 판정. 공제 0인 명시 행은 입력된 앞 증여로
  // 그 0이 설명될 때만 자동 행과 같이 안분한다(엔진과 같은 술어).
  // 안분은 이번 합산의 공제가 창 안 증여들이 당시 받은 공제 합보다 클 때(합산기간 밖으로 빠진 증여가 쓰던 공제가 풀렸을 때)만 —
  // 엔진 `freedDeductionTaxBase`와 같은 조건. 풀린 공제가 없으면 당시 공제 0인 회차도 가액 그대로다(사용자 결정 2026-12-15).
  const freed = relationTotal > windowIdx.reduce((s, i) => s + originalDeductionOf(i), 0);
  const priorBase = priorIdx.reduce((s, i) => {
    const amount = gifts[i].giftAmount;
    const original = originalDeductionOf(i);
    const deduction =
      !freed || original > 0 || (resolved !== undefined && !resolved.explained[posOf(i)])
        ? original
        : safeMultiplyThenDivide(currentDeduction, amount, windowAmount);
    return s + Math.max(0, amount - deduction - mbs[i]);
  }, 0);

  const aggregatedTax = estimateTax(totalBase, target.giftDate);
  const priorPaid = priorIdx.reduce((s, i) => s + (gifts[i].giftTaxPaid ?? 0), 0);
  // 2001.1.1. 전 증여는 구 §58② 재산가액 비율(가산 증여재산가액 ÷ 합계액) — 엔진 증여세 §58②와 같은 헬퍼
  const { limit } = giftPriorTaxCreditLimit({
    giftDate: target.giftDate,
    computedTax: aggregatedTax,
    priorAddedTaxBase: priorBase,
    aggregatedTaxBase: totalBase,
    priorAddedValue: priorIdx.reduce((s, i) => s + gifts[i].giftAmount, 0),
    aggregatedValue: windowAmount,
  });
  return Math.max(0, aggregatedTax - Math.min(priorPaid, totalBase > 0 ? limit : 0));
}

/** 그 행의 기납부 증여세가 자동값(합산값 또는 어느 시기의 단순 1건 추정값)인가 */
export function isAutoPriorGiftTax(gifts: PriorGift[], index: number, heirs?: readonly Heir[]): boolean {
  const g = gifts[index];
  return (
    g.giftTaxPaid === autoComputePriorGiftTaxInList(gifts, index, heirs) ||
    isReplaceablePriorGiftTax(g.giftTaxPaid, g.giftAmount ?? 0, g.doneeRelation) ||
    (isSpecialAutoRow(g) && isLegacyGeneralAutoTax(g)) ||
    // 특례 행 — §58② 한도 전 앱이 채운 자동값(앞 회차 기납부 전액 차감)도 자동값이다(표지 없는 옛 저장분 추정)
    (isSpecialAutoRow(g) && isSpecialPriorGiftAutoValue(gifts, index))
  );
}

/**
 * 영리법인 행의 과세표준 = 증여재산가액 (엔진 전달용 정제 — store 불변, RO2612 별건 Q).
 *
 * 이력에서 영리법인으로 옮긴 행(`candidateToPriorGift` asCorporate)은 불러온 자연인 증여세의 합산 ⑤(§53 공제 뒤 값)를 `giftTaxBase`로
 * 갖는다. 영리법인에는 §53 공제가 없다(§53 「거주자가 … 증여를 받은 경우」, §2 8호 거주자=사람) — 영리법인 수증분의 과세표준 상당액은
 * 가액이다(§55①4호, 감정평가 수수료가 없는 경우). 그 값이 남으면 §24 3호 「공제받은 금액」(`computePriorGiftDeductionForLimit`:
 * 가액 − 과세표준)이 받을 수 없는 공제를 만든다(사용자 결정 N-1과 같은 근거 — 한 번도 고치지 않은 행·편집기를 거치지 않은 옛 저장분
 * 포함). 엔진의 `giftTaxBase ?? giftAmount` fallback 값과 같고, 결과 화면이 「자동 도출(§53)」(자연인 라벨) 대신 가액을 보이게 값으로 둔다.
 * 이 값을 읽는 엔진 경로는 둘이다 — ① §24 3호 공제(`computePriorGiftDeductionForLimit`)와 ② 영리법인 §28② 면제 한도의 분자
 * (`inheritance-corporate-exemption-step`). 그래서 결정세액은 입력에 따라 늘기도 줄기도 한다(실측, 토지·⑩a는 아래 별건 Q 테스트 [B]).
 * 「영리법인 가산 증여재산의 과세표준 = 가액」은 §53 비적용에서 따른 해석이다 — ②의 분자에 대한 직접 법문·해석례는 확인 필요
 * (엔진 종합사례 fixture와 기존 fallback이 같은 값을 쓴다). ⑩a(산출세액 상당액)는 이력 값(자연인 §53 공제 뒤 ⑤ 기준)이라 이 정제와
 * 기준이 다를 수 있다 — 이력→영리법인 경로의 의미(결정 K2 별건)는 확인 필요.
 * 영리법인 행에는 과세표준·산정 방식을 고칠 칸이 없으므로(GiftTaxBaseModeBlock `!isCorporate` 게이트) 사용자가 정한 값이 있을 수 없다.
 * 모드 플래그도 함께 비운다 — 옛 저장분의 「직접 입력」 모드는 이 행에서 설정·해제할 수 없다(IG-065).
 */
export function applyCorporateGiftTaxBase(gifts: PriorGift[]): PriorGift[] {
  return gifts.map((g) =>
    g.beneficiaryType === "corporate" &&
    (g.giftTaxBase !== g.giftAmount || g.priorGiftTaxBaseInputMode !== undefined)
      ? { ...g, giftTaxBase: g.giftAmount, priorGiftTaxBaseInputMode: undefined }
      : g,
  );
}

/**
 * 상속세 사전증여 — 엔진 입력(④ buildInput)과 결과 화면·PDF가 함께 쓰는 정제본 (store 불변).
 * 영리법인 산출세액 상당액 fallback·과세표준 → 특례 행 예전 일반 산식 자동값 교체 → 지운 세액 칸 자동값. 두 곳이 다른 값을 읽으면 결과 명세의 기납부
 * 증여세 칸과 §28·§30의5⑩ 공제가 어긋난다.
 */
export function normalizeInheritancePriorGifts(gifts: PriorGift[], heirs?: readonly Heir[]): PriorGift[] {
  const migrated = applySpecialPriorGiftTaxMigration(applyCorporateGiftTaxBase(applyCorporateGiftTaxFallback(gifts)));
  return restoreClearedPriorGiftTaxes(migrated, heirs);
}

/** 세액 칸을 지운 행(자동 표지 · 0원) — 「빈칸 = 자동값」. 영리법인 ⑩a는 진입 fallback이 맡는다 */
function isClearedPriorGiftTax(g: PriorGift): boolean {
  return g.priorGiftTaxSource === "auto" && g.beneficiaryType !== "corporate" && !g.giftTaxPaid;
}

/** 지운 세액 칸을 자동값으로 되돌린다. 직접 넣은 0원(manual)·표지 없는 0원(이력·옛 저장분)은 그대로다 */
export function restoreClearedPriorGiftTaxes(gifts: PriorGift[], heirs?: readonly Heir[]): PriorGift[] {
  // 자동값이 0보다 커야 지운 칸이다 — 공제 이하라 원래 0원인 자동 행 때문에 다른 행을 다시 계산하지 않는다
  const cleared = new Set(
    gifts.flatMap((g, i) => (isClearedPriorGiftTax(g) && autoComputePriorGiftTaxInList(gifts, i, heirs) > 0 ? [i] : [])),
  );
  if (cleared.size === 0) return gifts;
  // 0원을 앞 회차로 합산해 둔 같은 수증자의 뒤 회차 자동값도 함께 고친다 — 계산은 목록 갱신과 같은 함수
  const donees = new Set([...cleared].map((i) => priorGiftDoneeKey(gifts[i])).filter(Boolean));
  const refreshed = refreshAggregatedPriorGiftTaxes(gifts, gifts, heirs);
  const out = gifts.map((g, i) =>
    cleared.has(i) || (g.priorGiftTaxSource === "auto" && donees.has(priorGiftDoneeKey(g))) ? refreshed[i] : g,
  );
  // 목록 갱신 대상이 아닌 행(수증자를 알 수 없는 행)은 여기서 단건 자동값
  for (const i of cleared) {
    if (!out[i].giftTaxPaid) out[i] = { ...out[i], giftTaxPaid: autoComputePriorGiftTaxInList(out, i, heirs) };
  }
  return out;
}

/**
 * 이력에서 불러온 영리법인 행의 ⑩a를 앱이 다시 계산하는가 — 같은 영리법인(doneeId) 행이 둘 이상일 때만(세액공제 리뷰 N-36, 사용자 결정
 * 2026-12-28: 결정 M-3 「법인을 고르기만 해서는 덮지 않는다」의 예외). 불러온 ⑩a는 이력 세액이 아니라 앱의 단건 자동값(결정 R-1)이라
 * 그대로 두면 재산상속46014-2182의 합산이 빠진다.
 * 대상은 앱이 낸 값뿐이다 — 다시 계산해 auto 표지가 붙은 행, 또는 표지가 없고 값이 단건 자동값인 행. 직접 친 값과 R-1 전에 옮긴
 * 이력 산출세액은 덮지 않는다. auto 표지 행은 같은 법인 행이 하나만 남아도 단건값으로 되돌린다.
 */
export function isRecomputedCorporateHistoryRow(gifts: PriorGift[], index: number): boolean {
  const g = gifts[index];
  if (!g?.sourceCalculationId || !isCorporateAggregatable(g) || !((g.corporateGiftComputedTax ?? 0) > 0)) return false;
  if (g.priorGiftTaxSource !== undefined) return g.priorGiftTaxSource === "auto";
  return (
    gifts.some((o, i) => i !== index && isCorporateAggregatable(o) && o.doneeId === g.doneeId) &&
    isReplaceablePriorGiftTax(g.corporateGiftComputedTax, g.giftAmount, undefined)
  );
}

/**
 * 이력 영리법인 행의 다른 칸(자산 명칭·증여일 등)을 고쳐 이력 링크가 지워질 때 — ⑩a가 앱의 단건 자동값 그대로면 auto 표지를 남긴다.
 * 표지가 없으면 나중에 같은 법인의 앞 증여를 더해도 합산되지 않아, 고친 순서에 따라 세액이 갈린다(N-36 검토).
 */
export function corporateHistoryUnlinkSource(prev: PriorGift, updated: PriorGift): Partial<PriorGift> {
  return updated.beneficiaryType === "corporate" &&
    prev.beneficiaryType === "corporate" &&
    updated.priorGiftTaxSource === undefined &&
    (prev.corporateGiftComputedTax ?? 0) > 0 &&
    updated.corporateGiftComputedTax === prev.corporateGiftComputedTax &&
    isReplaceablePriorGiftTax(prev.corporateGiftComputedTax, prev.giftAmount, undefined)
    ? { priorGiftTaxSource: "auto" }
    : {};
}

/**
 * 목록이 바뀐 뒤, 바뀌기 전에 자동값이던 다른 행의 기납부 증여세를 다시 계산한다 (상속세 모드).
 *
 * 앞 증여를 추가·수정·삭제하면 같은 수증자 뒤 회차의 합산 세액이 달라진다. 그 행 카드는 열려 있지
 * 않으므로 목록 단위에서 갱신한다(onChange 경로 — useEffect 미러링 아님). 직접 입력한 값은 덮지 않는다.
 * 행은 객체 동일성으로 대응한다 — 수정된 행(새 객체)은 그 카드가 이미 처리했으므로 건드리지 않는다.
 * 앞 회차 값이 뒤 회차 계산에 쓰이므로 증여일 순서로 갱신한다.
 */
export function refreshAggregatedPriorGiftTaxes(
  prev: PriorGift[],
  next: PriorGift[],
  heirs?: readonly Heir[],
): PriorGift[] {
  // 특례 행도 — 앞 회차 특례 증여가 바뀌면 같은 수증자 뒤 회차 특례 자동값이 달라진다(§30의5① 후단 합산).
  // 자동값이던 특례 행이 직접 입력 사유(§30의6② 다수 수증자 등)에 걸리면 그 자동값은 더 이상 맞지 않아 0으로 비우고,
  // ⑧·⑫(`specialPriorGiftDirectTaxIssue`)가 직접 입력을 요구한다 — 옛 단독 자동값을 남기면 막을 표지가 없다.
  // 이력에서 불러온 행(sourceCalculationId)은 그 회차에 실제로 낸 세액이다 — 지금 목록 자동값과 우연히 같아도 다시 계산하지 않는다
  // (RO2612 별건 3 — 이력 2회차 특례세액이 앞 회차 수정으로 덮이던 경로). 값을 고치면 sourceCalculationId가 지워져 종전대로 갱신된다.
  // 자동값 판정은 표지(`priorGiftTaxSource`) 우선 — 표지 없는 표지 도입 전 저장분만 `isAutoPriorGiftTax` 추정(RO2612 별건 M).
  // 수증자를 잃은 행(isAggregatable 거짓)은 auto 표지여도 다른 행 수정으로 몰래 단건값이 되지 않는다(그 행을 고칠 때 다시 계산 — 사용자 결정 M-2).
  const wasAuto = new Set(
    prev.filter(
      (_, i) =>
        !prev[i].sourceCalculationId &&
        (isAggregatable(prev[i]) || isSpecialAutoRow(prev[i])) &&
        (priorGiftTaxSourceIsAuto(prev[i]) ?? isAutoPriorGiftTax(prev, i, heirs)),
    ),
  );
  // 영리법인 ⑩a — 앞 영리법인 증여가 바뀌면 같은 법인 뒤 회차 합산값이 달라진다(재산상속46014-2182). 표지가 auto로 남은 행만 —
  // 표지 없는 옛 저장분·직접 친 값(manual)은 건드리지 않는다. 이력 행은 아래 `historyCorporate`가 맡는다.
  const wasAutoCorporate = new Set(
    prev.filter(
      (g) =>
        !g.sourceCalculationId &&
        isCorporateAggregatable(g) &&
        (g.corporateGiftComputedTax ?? 0) > 0 &&
        g.priorGiftTaxSource === "auto",
    ),
  );
  // 방금 법인을 고른 행(새 객체)도 포함한다 — 편집기는 이력 행 ⑩a를 바꾸지 않는다(M-3)
  const historyCorporate = new Set(next.filter((_, i) => isRecomputedCorporateHistoryRow(next, i)));
  const order = next
    .map((_, i) => i)
    .filter((i) => wasAuto.has(next[i]) || wasAutoCorporate.has(next[i]) || historyCorporate.has(next[i]))
    .sort((a, b) => next[a].giftDate.localeCompare(next[b].giftDate) || a - b);
  if (order.length === 0) return next;
  const out = [...next];
  for (const i of order) {
    const tax = autoComputePriorGiftTaxInList(out, i, heirs);
    if (wasAutoCorporate.has(next[i]) || historyCorporate.has(next[i])) {
      // 0(직접 친 앞 회차 값이 합산세액 이상)이면 편집기와 같이 빈칸으로 — 낡은 값을 남기지 않고 ⑧이 입력을 요구한다
      const value = tax > 0 ? tax : undefined;
      if (value !== out[i].corporateGiftComputedTax) out[i] = { ...out[i], corporateGiftComputedTax: value, priorGiftTaxSource: "auto" };
      continue;
    }
    // 값이 바뀔 때만 쓴다 — 같으면 객체 동일성을 지키고 표지도 붙이지 않는다(추정 판정 결과를 영구 표지로 굳히지 않음).
    if (tax !== out[i].giftTaxPaid) out[i] = { ...out[i], giftTaxPaid: tax, priorGiftTaxSource: "auto" };
  }
  return out;
}

/**
 * 저장된 이력 복원 — 이력에서 불러온 같은 영리법인 행의 ⑩a를 합산값으로 맞춘다. 그 값을 빼는 뒤 회차 영리법인 auto 행도 함께 갱신한다.
 * `prev`에 영리법인 행만 넘겨 자연인 자동값 행은 대상이 되지 않는다(복원한 값을 그대로 두는 종전 규칙).
 */
export function refreshCorporateHistoryGiftTaxes(gifts: PriorGift[]): PriorGift[] {
  if (!gifts.some((_, i) => isRecomputedCorporateHistoryRow(gifts, i))) return gifts;
  return refreshAggregatedPriorGiftTaxes(gifts.filter((g) => g.beneficiaryType === "corporate"), gifts);
}

/**
 * 편집 중인 행의 자동 세액 (상속세 모드) — 증여일·가액·수증자 수정으로 회차 순서가 바뀌면 새로 앞 회차가 된 행의 자동값부터 고친 뒤
 * 이 행을 계산한다. 옛 값(이 행을 앞 회차로 합산한 세액)을 그대로 빼면 이 행 세액이 적게 남고, 목록 갱신은 고친 행을 다시 계산하지
 * 않는다(세액공제 리뷰 N-31 — 월만 고쳐 순서가 뒤집히면 71,111,112, 처음부터 입력하면 75,000,000).
 */
export function autoComputeEditedPriorGiftTax(prev: PriorGift[], index: number, edited: PriorGift, heirs?: readonly Heir[]): number {
  const next = prev.map((g, i) => (i === index ? edited : g));
  return autoComputePriorGiftTaxInList(refreshAggregatedPriorGiftTaxes(prev, next, heirs), index, heirs);
}

/**
 * 영리법인 사전증여 §3의2② 산출세액 상당액 진입 fallback (phase2-후속).
 *
 * 기존 데이터·진입 시점(onChange 트리거 없음)에 corporateGiftComputedTax가 미설정(undefined)·0·음수이고
 * 증여재산가액이 있으면 autoComputePriorGiftTax로 채워 계산 정합을 보장.
 *   - corporateGiftComputedTax === undefined 또는 ≤ 0 → 미계산 → fallback (가액>0 시)
 *     (영리법인은 가액>0이면 산출세액>0이 정상. cgct=0은 가액 입력 전 수증자 선택·구버전 데이터의 잔재로
 *      표시 빈칸·계산 0·validate 차단을 유발 — probe 실증. feedback_anchor_correction_legal_priority)
 *   - > 0 (이력·계산값) → 존중 (덮어쓰지 않음)
 *
 * UI 표시 fallback(GiftRowEditor)과 동일 산식 — mirror 3중(표시·API) single-source.
 * store(폼 state)는 변경하지 않음 — 엔진 전달용 정제만.
 *
 * @param gifts 사전증여 배열
 * @returns corporate 미계산 항목만 cgct 채운 새 배열 (그 외 동일 참조)
 */
export function applyCorporateGiftTaxFallback(gifts: PriorGift[]): PriorGift[] {
  return gifts.map((g, i) =>
    g.beneficiaryType === "corporate" &&
    (g.corporateGiftComputedTax === undefined ||
      g.corporateGiftComputedTax <= 0) &&
    (g.giftAmount ?? 0) > 0
      ? {
          ...g,
          // 수증자를 지정한 영리법인 행은 같은 법인의 앞 증여를 §47② 합산한 값(재산상속46014-2182) — 화면 자동값과 같다
          corporateGiftComputedTax: isCorporateAggregatable(g)
            ? autoComputeCorporateGiftTaxInList(gifts, i)
            : autoComputePriorGiftTax(g.giftAmount, g.doneeRelation, g.giftDate),
        }
      : g,
  );
}

// ─── 다시 연 편집 대화상자의 「사용자가 친 값」 판정 (RO2612 별건 L1) ───
// GiftRowEditor의 지역 플래그는 마운트마다 초기화된다. 초기값을 저장값으로 판정해야 대화상자를 닫았다 다시 연 뒤
// 가액·증여자·관계 수정이 신고서에서 옮긴 ⑤·⑦·기납부를 단건 추정값으로 덮지 않는다. ⑤·⑦·기납부는 그 회차에 신고·결정된
// 사실값이고(상증법 §58①·§28① 「증여 당시의 … 증여세산출세액」), 화면은 가액 입력 실수 정정인지 그 회차 경정인지 가릴 수 없다.

/**
 * 증여세 모드 ⑤·⑦이 사용자가 친 값(신고서·이력 값)인가 — 자동 채움 표지가 없고 어느 시기의 추정값도 아니다.
 * 표지 항: 지금 추정과 다른 낡은 자동 채움 값은 가액을 다시 입력하면 갱신된다(⑧ `prefilledPriorRoundIssue` 조건 3 안내).
 * 증여일 경로는 `isReplaceablePriorGiftBaseTax`만 본다 — 그 값을 덮지 않고 ⑧ 조건 3에 맡긴다.
 * 한계(구조적): 사용자가 친 값이 어느 시기 추정값과 우연히 같으면 자동값으로 본다.
 */
export function isUserEnteredPriorGiftBaseTax(g: PriorGift): boolean {
  return !g.baseTaxPrefilled && !isReplaceablePriorGiftBaseTax(g, g.donor, g.giftAmount ?? 0);
}

/**
 * 상속세 모드 세액 칸 표지 판정 — true = 자동값, false = 사용자가 친 값, undefined = 표지 없음(표지 도입 전 저장분·이력 행 →
 * 호출부가 저장값 추정 판정을 쓴다). 영리법인 ⑩a 0·빈칸은 표지보다 먼저 자동(진입 자동값 복원 — 결정 L1).
 * 쓰는 곳: `isUserEnteredPriorGiftTax`·목록 갱신 `refreshAggregatedPriorGiftTaxes`·GiftRowEditor 증여일 경로·특례 라디오.
 * ④ `applySpecialPriorGiftTaxMigration`은 manual 표지를 직접 읽어 그 행을 바꾸지 않는다(RO2612 별건 O 메인 판단 O-1 — 결정 M의
 * 「④는 표지를 읽지 않는다」를 좁힘: ⑧은 ④ 정제본을, ⑫는 같은 body를 검사하고 route는 migration을 다시 돌리지 않아 정합 유지).
 * 예: 창업자금 2020-06-01 5억에 친 80,000,000(예전 일반 산식 값과 같음)은 칸·④ 모두 80,000,000 — 수정 전에는 칸 80,000,000·④ 0.
 * ⑧·⑫ 공용 `isLegacyGeneralAutoTax`도 manual을 읽는다 — ⑫ priorGiftSchema가 표지를 통과시킨다(사용자 결정 O-2, 결정 M의 「Zod에
 * 넣지 않음」을 바꿈). 표지가 있으면 이 함수가 먼저 답해 `isAutoPriorGiftTax`(→ `isLegacyGeneralAutoTax`)는 표지 없는 행에서만 불린다.
 */
export function priorGiftTaxSourceIsAuto(g: PriorGift): boolean | undefined {
  if (g.beneficiaryType === "corporate" && !g.corporateGiftComputedTax) return true;
  return g.priorGiftTaxSource === undefined ? undefined : g.priorGiftTaxSource === "auto";
}

/**
 * 상속세 모드 기납부 증여세(영리법인은 §3의2② 산출세액 상당액)가 사용자가 친 값인가.
 *   - 표지(`priorGiftTaxSource`)가 있으면 표지대로 — 이력 표지 행에 직접 친 값(manual)도 가액 수정이 덮지 않고(결정 L1-1 해소),
 *     예전 산식 값·수증자를 잃은 합산값도 auto면 그 행을 고칠 때 다시 계산한다(L1-2 해소). 영리법인 0·빈칸은 표지보다 먼저 false.
 *   - 표지 없음(표지 도입 전 저장분·이력에서 불러온 행) — 저장값 추정:
 *     · 이력 링크(sourceCalculationId)·이력 표지(모드 미설정 + giftTaxBase — K4-1과 같은 표지) → false: 결정 H 1-1대로 가액·관계를
 *       고치면 다시 계산한다. 표지 도입 전 저장분만 남는 한계: 이 표지 행에 사용자가 기납부를 직접 친 값도 false다.
 *     · 영리법인: 어느 시기 추정값도 아니면 true.
 *     · 그 밖: 목록 갱신과 같은 `isAutoPriorGiftTax`의 반대. 표지 도입 전 저장분만 남는 한계: 예전 산식(815a834f0)으로 채운
 *       자동값은 true다(그 칸을 비우면 자동 복귀). 수증자를 지운 합산 자동값은 지우는 순간 auto 표지를 붙인다
 *       (`priorGiftTaxSourceBeforeDoneeClear` — 사용자 결정 M-1). 이미 doneeId가 지워진 채 저장된 행은 한계로 남는다.
 */
export function isUserEnteredPriorGiftTax(gifts: PriorGift[], index: number, heirs?: readonly Heir[]): boolean {
  const g = gifts[index];
  const marked = priorGiftTaxSourceIsAuto(g);
  if (marked !== undefined) return !marked;
  if (g.sourceCalculationId) return false;
  if (g.priorGiftTaxBaseInputMode === undefined && g.giftTaxBase != null) return false;
  if (g.beneficiaryType === "corporate") {
    return !isReplaceablePriorGiftTax(g.corporateGiftComputedTax, g.giftAmount ?? 0, g.doneeRelation);
  }
  return !isAutoPriorGiftTax(gifts, index, heirs);
}

/**
 * 수증자(doneeId)를 지우기 직전 — 표지 없는 옛 저장분 행이 지우기 전 목록 기준 자동값(같은 수증자 합산값 포함)이면 auto 표지 patch
 * (사용자 결정 M-1: 상속인 삭제 `pruneOrphanHeirReferences`·수증자 「선택 안 함」). 지운 뒤에는 같은 수증자 합산을 알아볼 수 없어
 * 합산 자동값이 「사용자 값」으로 분류된다. 표지가 있으면·이력 링크 행이면 그대로 둔다. 영리법인 행은 대상이 아니다(⑩a는 수증자
 * 합산과 무관하고, `isAutoPriorGiftTax`는 giftTaxPaid를 보므로 직접 친 ⑩a를 auto로 굳힐 수 있다).
 * 한계: 추정 판정 결과가 영구 표지가 된다 — 사용자 값이 어느 시기 추정값과 우연히 같으면 auto로 굳는다(지금도 auto로 분류되던 값).
 * 이력 복원 직후(InheritanceTaxForm 복원 → prune)에도 불린다.
 */
export function priorGiftTaxSourceBeforeDoneeClear(
  gifts: PriorGift[],
  index: number,
  heirs?: readonly Heir[],
): Partial<PriorGift> {
  const g = gifts[index];
  return g.priorGiftTaxSource === undefined &&
    !g.sourceCalculationId &&
    g.beneficiaryType !== "corporate" &&
    // 표지 없는 0원(이력·옛 저장분)에 auto를 붙이면 「지운 칸」으로 읽힌다
    Boolean(g.giftTaxPaid) &&
    isAutoPriorGiftTax(gifts, index, heirs)
    ? { priorGiftTaxSource: "auto" }
    : {};
}
