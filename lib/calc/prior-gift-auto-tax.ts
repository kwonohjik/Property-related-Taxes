/**
 * 사전증여 기납부 증여세 자동계산 — single-source (donee-phase2)
 *
 * 단순 1건 독립 산식: (증여재산가액 − §53 관계별 증여재산공제) × §56 누진세율.
 *   §57 세대생략 할증·§69 신고세액공제는 미반영 (인터뷰 Q1).
 *   같은 수증자의 앞 증여가 함께 입력돼 있으면 `autoComputePriorGiftTaxInList`가 §47② 합산 후
 *   앞 회차 세액을 뺀 값을 낸다 (서면4팀-1833 · 교재 서사-916 — 2026-12 사용자 결정으로 Q1 확장).
 *
 * 라우팅:
 *   - 자연인(상속인·수유자)·비영리법인 → giftTaxPaid 제안 (§28 증여세액공제용)
 *   - 영리법인 → corporateGiftComputedTax(§3의2② 산출세액 상당액) 대체
 *
 * 검증(실측): 배우자 760m → 22,000,000 / 영리법인 700m(공제 0) → 150,000,000.
 *
 * Plan:   docs/00-pm/inheritance-prior-gift-donee-phase2.plan.md
 * Design: docs/02-design/features/inheritance-prior-gift-donee-phase2.design.md
 */

import { calcRelationDeduction } from "@/lib/tax-engine/deductions/gift-deductions";
import { priorGiftDoneeKey } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { sequentialRelationDeductions } from "@/lib/tax-engine/deductions/gift-deductions";
import { resolveExplicitRows } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
import { explicitRowsInMixedSameDateGroups } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
import type { ExplicitAwareRow, ResolvedExplicitRows } from "@/lib/tax-engine/deductions/prior-gift-window-caps";
import { isWithinSec47Window } from "@/lib/tax-engine/gift-prior-aggregation";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { giftPriorTaxCreditLimit } from "@/lib/tax-engine/inheritance-gift-credit-value-ratio";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { calcInheritanceGiftTax } from "@/lib/tax-engine/inheritance-gift-common";
import { giftTaxBaseMinimum } from "@/lib/tax-engine/gift-tax-helpers";
import { TAX_BASE_MIN } from "@/lib/tax-engine/gift-tax-helpers";
import { toGiftDeductionDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { isDoneeMinorAtGift } from "@/lib/calc/prior-gift-deduction-perspective";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { calcSpecialTreatmentStream } from "@/lib/tax-engine/gift-special-stream";
import { earlierSameDoneeSpecialIndices } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentBeforeEnactment } from "@/lib/calc/special-treatment-era-rule";
import { FAMILY_BUSINESS_MULTI_DONEE_FROM } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessMultiDonee } from "@/lib/calc/inheritance-required-inputs";
import { SPECIAL_PRIOR_MULTI_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NO_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import type {
  DonorRelation,
  GiftDonorRelation,
  Heir,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 단순 1건 추정의 과세표준 — `relation`은 §53 관계(**수증자 관점**: 증여자가 수증자의 무엇인가).
 * 관계가 있는데 증여일이 비어 있으면 어느 시기의 한도인지 알 수 없어 0(추정하지 않음).
 */
function estimateTaxBase(
  giftAmount: number,
  relation: DonorRelation | undefined,
  giftDate: string,
  marriageBirthDeduction = 0,
): number {
  if (giftAmount <= 0) return 0;
  if (!relation) return giftAmount;
  if (!giftDate) return 0;
  const { relationDeduction } = calcRelationDeduction(
    { donorRelation: relation, priorUsedDeduction: 0 },
    giftAmount,
    giftDate,
  );
  return Math.max(0, giftAmount - relationDeduction - marriageBirthDeduction);
}

/**
 * 행마다 적용할 §53의2 혼인·출산 공제 — 엔진 `derivePriorGiftTaxBase`와 같은 캡(증여일 2024.1.1. 이후·수증자별 합산 1억,
 * `marriageBirthDeductionsByDate`)을 엔진과 같은 순서(증여일 순)·같은 대상 행에 적용한다. 같은 수증자(doneeId) 행끼리 한도를 나눠 쓰고,
 * 수증자가 없으면 행마다 1억. 과세표준을 직접 입력한 행(이력 행)은 그 회차가 받은 §53의2 입력값(엔진과 같이 한도를 쓴다 — 별건 ②),
 * 특례 행·관계 없는 행은 0.
 */
function marriageBirthDeductionsOf(gifts: readonly PriorGift[]): number[] {
  return marriageBirthDeductionsByDate(
    gifts,
    (g) => g.giftTaxBase === undefined && g.specialTreatmentType === undefined && Boolean(g.doneeRelation),
  );
}

function estimateTax(taxBase: number, giftDate: string): number {
  const minimum = giftDate ? giftTaxBaseMinimum(giftDate) : TAX_BASE_MIN;
  if (taxBase < minimum) return 0; // §55② 과세최저한 — 미만이면 부과하지 않음
  return calcInheritanceGiftTax(taxBase); // §56 누진세율 (brackets 기본값 = 현행 · 2000.1.1.부터 같음)
}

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
 * 상속세 사전증여의 `doneeRelation`(피상속인 관점) → §53 관계. 미성년은 반영하지 않는다(성년 기준 추정) — 행·상속인을 받지 않는
 * 단건 함수(`autoComputeGiftTaxBase`·`autoComputePriorGiftTax`) 전용. 목록 계산은 `rowDeductionRelation`.
 */
function inheritanceRowRelation(doneeRelation: DonorRelation | undefined): DonorRelation | undefined {
  return doneeRelation ? toGiftDeductionDonorRelation(doneeRelation, false) : undefined;
}

/**
 * 사전증여 1건의 증여세 과세표준 자동계산 (증여재산가액 − 증여일 기준 §53 관계별 공제).
 *
 * 상속세 모드 사전증여엔 과세표준(giftTaxBase) 입력 UI가 없어(증여세 모드 전용),
 * 배우자 법정상속분(§19) 산정의 spouseGiftTaxBase가 giftAmount로 fallback되는 버그를 차단.
 *   배우자 760m → 760m − 600m(§53 배우자공제) = 160m.
 *
 * @param doneeRelation 상속세 사전증여의 수증자 관계(**피상속인 관점**)
 * @returns 과세표준 (원, 정수). §55 단서(50만원 미만)는 적용 안 함 — 한도 분자 차감용 raw 과세표준.
 */
export function autoComputeGiftTaxBase(
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
  giftDate: string,
  marriageBirthDeduction?: number,
): number {
  const mb = marriageBirthDeductionsOf([{ giftDate, giftAmount, giftTaxPaid: 0, isHeir: true, doneeRelation, marriageBirthDeduction }])[0];
  return estimateTaxBase(giftAmount, inheritanceRowRelation(doneeRelation), giftDate, mb);
}

/**
 * 사전증여 1건의 증여세 산출세액 자동계산 (단순 1건 독립).
 *
 * @param giftAmount 증여재산가액 (원)
 * @param doneeRelation 수증자 관계(**피상속인 관점**). undefined(영리법인·비친족 수유자) → 공제 0.
 * @param giftDate 증여일 — §53 한도 기준. 관계가 있는데 비어 있으면 0.
 * @param marriageBirthDeduction 그 증여에 적용된 §53의2 혼인·출산 공제(2024.1.1. 이후 증여·1억 한도) — §53과 별개로 과세가액에서 공제
 * @returns 산출세액 (원, 정수). giftAmount ≤ 0 또는 과세표준이 §55② 과세최저한 미만 → 0.
 */
export function autoComputePriorGiftTax(
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
  giftDate: string,
  marriageBirthDeduction?: number,
): number {
  return estimateTax(autoComputeGiftTaxBase(giftAmount, doneeRelation, giftDate, marriageBirthDeduction), giftDate);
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
  const priorIdx = gifts
    .map((_, i) => i)
    .filter(
      (i) =>
        i !== index &&
        isCorporateAggregatable(gifts[i]) &&
        gifts[i].doneeId === target.doneeId &&
        isEarlier(i) &&
        isWithinSec47Window(gifts[i].giftDate, ref),
    );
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
      ...(explicit ? { deductionCap: Math.max(0, g.giftAmount - g.giftTaxBase!), marriageBirth: g.marriageBirthDeduction } : {}),
    };
  });
  const resolved = relation ? resolveExplicitRowsMemo(donorRows) : undefined;
  const originalDeductions = resolved ? sequentialRelationDeductions(resolved.rows) : donorIdx.map(() => 0);
  const posOf = (i: number) => donorIdx.indexOf(i);
  const originalDeductionOf = (i: number) => originalDeductions[posOf(i)] ?? 0;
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
    (isSpecialAutoRow(g) && isLegacyGeneralAutoTax(g))
  );
}

// ─── 조특법 §30의5(창업자금)·§30의6(가업승계) 특례 행 (RO2612 확인 필요 2) ───

/** 특례 산식 자동값 대상 — 특례 표시이고 영리법인이 아닌 행 */
function isSpecialAutoRow(g: PriorGift): boolean {
  return Boolean(g.specialTreatmentType) && g.beneficiaryType !== "corporate";
}

/** 특례 행인데 자동값을 계산하지 않고 기납부 증여세를 직접 입력받아야 하는 이유 */
export type SpecialPriorDirectTaxReason = "no_donee" | "multi_donee";

/**
 * 증여일이 있고 신설 후인 특례 행 중 자동값을 계산하지 않는 행과 그 이유.
 *   - no_donee: 수증자를 고르지 않았다 — 같은 수증자의 앞 특례 증여(합산)와 다른 수증자를 가릴 수 없다.
 *   - multi_donee: §30의6②(2020.1.1. 이후 증여) 가업승계 수증자 2명 이상 — 1인이 모두 받은 것으로 보아 과세하고 각자 세액은
 *     대통령령으로 정하는 방법으로 나눈다. 각자 세액은 계산하지 않는다(확인 필요). 수증자 구분은 `familyBusinessMultiDonee`.
 */
export function specialPriorGiftDirectTaxReason(
  gifts: readonly PriorGift[],
  index: number,
): SpecialPriorDirectTaxReason | null {
  const g = gifts[index];
  if (!isSpecialAutoRow(g) || !g.giftDate || specialTreatmentBeforeEnactment(g.specialTreatmentType, g.giftDate)) return null;
  // 「상속인에게 증여」 켜진 미선택 행은 ⑧·⑫가 먼저 수증자 선택을 요구한다(`checkSpecialTreatmentDoneeRule`) — 이 분기는 토글 꺼진 행
  // (상속인이 아닌 사람)·이력·직접 호출 경로의 자동값 0 유지용으로 남긴다
  if (!g.doneeId) return "no_donee";
  return g.specialTreatmentType === "family_business" &&
    g.giftDate >= FAMILY_BUSINESS_MULTI_DONEE_FROM &&
    familyBusinessMultiDonee(gifts)
    ? "multi_donee"
    : null;
}

/** 특례 행 자동값을 계산할 수 있는가 — 증여일이 있고 신설 후이며, 직접 입력 사유(`specialPriorGiftDirectTaxReason`)가 없는 행 */
export function specialPriorGiftAutoTaxApplies(gifts: readonly PriorGift[], index: number): boolean {
  const g = gifts[index];
  if (!isSpecialAutoRow(g) || !g.giftDate || specialTreatmentBeforeEnactment(g.specialTreatmentType, g.giftDate)) return false;
  return specialPriorGiftDirectTaxReason(gifts, index) === null;
}

/** 특례 스트림 세액 — 증여일 구간 가장 큰 한도 옵션 · 사전증여 행은 연령 요건을 다시 묻지 않는다 */
function specialStreamTax(t: PriorGift, priors: PriorGift[]): number {
  return calcSpecialTreatmentStream(
    t.giftAmount ?? 0,
    priors,
    {
      isFiledOnTime: false, // 특례 스트림은 읽지 않는다(§69는 §30의5⑪로 배제)
      specialTreatment: t.specialTreatmentType,
      startupNewHiresAtLeast10: true,
      familyBusinessYears: 30,
    },
    t.giftDate,
    // 사전증여 행은 「특례로 과세된 회차」의 기록이다 — 증여자·연령 요건(§30의5①·§30의6①)을 다시 묻지 않는다.
    //   중복 적용 배제(§30의5⑭·§30의6⑦)도 다시 판정하지 않는다("recorded") — 같은 수증자 두 유형 기록 행은 상속 ⑧·⑫가 막는다.
    "recorded",
    [],
    { ageRequirementRecorded: true },
  ).finalTax;
}

/**
 * ⑧·⑫ 단일 술어 — 자동값을 계산하지 않는 특례 행의 기납부 증여세가 비었거나 예전 일반 산식 자동값이면 직접 입력을 요구하는 문구.
 * 빈 값은 그 행 혼자 특례 세액이 0보다 클 때만 막는다 — 같은 수증자 합산 세액(앞 회차 공제 사용)이나 1인 의제 안분 세액은
 * 그보다 작을 수 없어 0이 될 수 없고, 혼자 세액이 0인 금액(공제 이하)은 0이 맞을 수 있다.
 * 이력에서 불러온 행·직접 입력한 값은 막지 않는다.
 */
export function specialPriorGiftDirectTaxIssue(gifts: readonly PriorGift[], index: number): string | null {
  const reason = specialPriorGiftDirectTaxReason(gifts, index);
  if (!reason) return null;
  const g = gifts[index];
  const stale = g.giftTaxPaid ? isLegacyGeneralAutoTax(g) : specialStreamTax(g, []) > 0;
  if (!stale) return null;
  return reason === "multi_donee" ? SPECIAL_PRIOR_MULTI_DONEE_NOTE : SPECIAL_PRIOR_NO_DONEE_NOTE;
}

/** 사전증여 목록 — 첫 위반 회차를 「사전증여 N: …」으로 (⑧). ⑫는 회차 경로마다 같은 문구 */
export function priorGiftsSpecialDirectTaxError(gifts: readonly PriorGift[] | undefined): string | null {
  const list = gifts ?? [];
  for (let i = 0; i < list.length; i++) {
    const m = specialPriorGiftDirectTaxIssue(list, i);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

/**
 * 상속세 사전증여 특례 행의 기납부 증여세 자동값 — 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」.
 *
 * 증여세 계산기와 같은 산식(gift-special-stream.ts calcSpecialTreatmentStream · 연혁표 special-treatment-eras.ts)을
 * 그 행 증여일로 부른다. 같은 수증자·같은 유형 앞 회차(증여일 순, 같은 날이면 입력 순)는 합산하고 그 행에 입력된
 * 기납부 증여세를 기납부 특례세액으로 뺀다(창업자금 §30의5① 후단. 가업승계 합산 근거는 확인 필요 —
 * `earlierSameDoneeSpecialIndices`).
 * 한도는 증여일 구간에서 가능한 가장 큰 한도(10명 이상 신규 고용·영위 30년)로 둔다 — 그보다 큰 금액은 ⑧·⑫가 막고
 * (`checkSpecialTreatmentLimitRule`), 가장 작은 한도와 가장 큰 한도 사이 금액은 특례 세율 산식이 한도와 무관하므로
 * 최소 한도로 자르면 자동값이 과소해진다.
 * 증여일이 비었거나 신설 전이면 0, 직접 입력 사유(`specialPriorGiftDirectTaxReason`)가 있으면 0 — 그 값은 ⑧·⑫
 * (`specialPriorGiftDirectTaxIssue`)가 직접 입력을 요구한다.
 */
export function specialPriorGiftTaxAt(gifts: readonly PriorGift[], index: number): number {
  if (!specialPriorGiftAutoTaxApplies(gifts, index)) return 0;
  const priors = earlierSameDoneeSpecialIndices(gifts, index).map((i) => ({
    ...gifts[i],
    priorSpecialTaxPaid: gifts[i].giftTaxPaid ?? 0,
  }));
  return specialStreamTax(gifts[index], priors);
}

/**
 * 특례 행에 남은 예전 자동값인가 — 이 수정 전에는 특례 행도 일반 산식(§53 공제 + §56 세율, 그 행 증여일 또는 시기 표본)으로
 * 채웠다. 이력에서 불러온 행(sourceCalculationId)·사용자가 친 값(manual 표지)·0은 아니다.
 * ⑧·⑫ 공용 — manual 항은 ⑫ priorGiftSchema가 표지를 통과시켜야 성립한다(RO2612 별건 O 사용자 결정 O-2: 직접 입력 사유 행에
 * 예전 값과 같은 사실값을 치면 ⑧·⑫가 함께 막던 막다른 길을 푼다).
 */
function isLegacyGeneralAutoTax(g: PriorGift): boolean {
  const v = g.giftTaxPaid;
  if (!v || g.sourceCalculationId || g.priorGiftTaxSource === "manual") return false;
  const amount = g.giftAmount ?? 0;
  return v === autoComputePriorGiftTax(amount, g.doneeRelation, g.giftDate) || isReplaceablePriorGiftTax(v, amount, g.doneeRelation);
}

/**
 * 저장된 특례 행의 예전 일반 산식 자동값을 특례 자동값으로 바꾼다 (사용자 결정 2-2 ② — ④ API 변환·화면 표시 공용).
 * 그 행 뒤 같은 수증자 특례 행이 자동값이면 함께 다시 계산한다(앞 회차 세액을 빼므로). 직접 입력한 값은 그대로 둔다.
 * manual 표지 행·이력에서 불러온 행(sourceCalculationId)은 예전 일반 산식 값이나 그때 특례 자동값과 같아도 바꾸지 않는다 —
 * 사용자가 친 값·이력 값은 그 회차의 사실값이다(상증법 §28① · RO2612 별건 O 메인 판단 O-1 · 별건 3). 교체 대상 확인과 순서 필터
 * 두 곳에 같은 술어 — 순서 필터에서 빠지면 둘째 항(그때 특례 자동값과 같음)으로 앞 회차 교체 뒤 manual·이력 뒤 회차가 덮인다.
 * 확인 쪽은 `isLegacyGeneralAutoTax`가 manual·이력 행을 이미 거짓으로 보아(사용자 결정 O-2) 지금은 중복이다 — 그 술어가 바뀌어도
 * 「바꿀 것이 없으면 같은 배열」을 지키도록 둔다.
 * 이 함수는 ④(InheritanceTaxForm buildInput)·화면만 돌린다 — ⑧은 ④ 정제본을, ⑫는 같은 body를 검사하고 route는 다시 돌리지 않아
 * 표지를 읽어도 ⑧·⑫가 갈리지 않는다. 표지 없는 옛 저장분은 종전대로 추정한다(친 값이 예전 값과 같으면 교체 — 칸도 교체값 표시).
 * store는 바꾸지 않는다(엔진 전달·표시용). 바꿀 것이 없으면 같은 배열을 돌려준다.
 */
export function applySpecialPriorGiftTaxMigration(gifts: PriorGift[]): PriorGift[] {
  const kept = (g: PriorGift) => g.priorGiftTaxSource === "manual" || Boolean(g.sourceCalculationId);
  if (!gifts.some((g, i) => !kept(g) && specialPriorGiftAutoTaxApplies(gifts, i) && isLegacyGeneralAutoTax(g))) return gifts;
  const order = gifts
    .map((_, i) => i)
    .filter(
      (i) =>
        !kept(gifts[i]) &&
        specialPriorGiftAutoTaxApplies(gifts, i) &&
        (isLegacyGeneralAutoTax(gifts[i]) || gifts[i].giftTaxPaid === specialPriorGiftTaxAt(gifts, i)),
    )
    .sort((a, b) => gifts[a].giftDate.localeCompare(gifts[b].giftDate) || a - b);
  const out = [...gifts];
  for (const i of order) {
    const tax = specialPriorGiftTaxAt(out, i);
    if (tax !== out[i].giftTaxPaid) out[i] = { ...out[i], giftTaxPaid: tax };
  }
  return out;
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
 * 영리법인 산출세액 상당액 fallback·과세표준 → 특례 행 예전 일반 산식 자동값 교체. 두 곳이 다른 값을 읽으면 결과 명세의 기납부
 * 증여세 칸과 §28·§30의5⑩ 공제가 어긋난다.
 */
export function normalizeInheritancePriorGifts(gifts: PriorGift[]): PriorGift[] {
  return applySpecialPriorGiftTaxMigration(applyCorporateGiftTaxBase(applyCorporateGiftTaxFallback(gifts)));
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
  // 표지 없는 옛 저장분·직접 친 값(manual)·이력 행은 건드리지 않는다.
  const wasAutoCorporate = new Set(
    prev.filter(
      (g) =>
        !g.sourceCalculationId &&
        isCorporateAggregatable(g) &&
        (g.corporateGiftComputedTax ?? 0) > 0 &&
        g.priorGiftTaxSource === "auto",
    ),
  );
  const order = next
    .map((_, i) => i)
    .filter((i) => wasAuto.has(next[i]) || wasAutoCorporate.has(next[i]))
    .sort((a, b) => next[a].giftDate.localeCompare(next[b].giftDate) || a - b);
  if (order.length === 0) return next;
  const out = [...next];
  for (const i of order) {
    const tax = autoComputePriorGiftTaxInList(out, i, heirs);
    if (wasAutoCorporate.has(next[i])) {
      if (tax > 0 && tax !== out[i].corporateGiftComputedTax) out[i] = { ...out[i], corporateGiftComputedTax: tax, priorGiftTaxSource: "auto" };
      continue;
    }
    // 값이 바뀔 때만 쓴다 — 같으면 객체 동일성을 지키고 표지도 붙이지 않는다(추정 판정 결과를 영구 표지로 굳히지 않음).
    if (tax !== out[i].giftTaxPaid) out[i] = { ...out[i], giftTaxPaid: tax, priorGiftTaxSource: "auto" };
  }
  return out;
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

/**
 * 증여세 모드 사전증여 ⑤ 합산과세표준·⑦ 산출세액 prefill (store commit — D1).
 *
 * 증여자(donor) + 증여재산가액에서 §53 관계를 deriveDonorRelation으로 도출하여
 * 단순 1건 독립 기준 ⑤·⑦ 추정값을 산정. UI(GiftRowEditor)가 미터치·비특례 시
 * 실제 store에 set하여 validate(동일그룹 ⑤·⑦ 필수)를 통과시킨다.
 *
 * 게이트: donor 미선택·giftAmount ≤ 0·증여일 공란 → null (prefill 안 함).
 * 미성년 직계존속 공제는 성인 기준 추정 — 사용자 수정으로 커버.
 * 그 회차가 또 합산됐거나 2000.1.1. 전 세율이면 실제 신고서 ⑤·⑦로 수정 필요(⑧ `gift-prior-prefill-gate.ts`).
 *
 * @returns { giftTaxBase, computedTax } 또는 null (게이트 미충족)
 */
export function computePriorGiftBaseTaxPrefill(
  donor: GiftDonorRelation | undefined,
  giftAmount: number,
  giftDate: string,
  /** 그 회차 혼인·출산 공제액(`roundMarriageBirthDeduction`) — 그 회차 과세표준에서 §53과 함께 뺀다. 공란은 0 */
  roundMarriageBirthDeduction = 0,
): { giftTaxBase: number; computedTax: number } | null {
  if (!donor || giftAmount <= 0 || !giftDate) return null;
  // deriveDonorRelation은 이미 수증자 관점 — 다시 뒤집지 않는다.
  const giftTaxBase = estimateTaxBase(giftAmount, deriveDonorRelation(donor, false), giftDate, roundMarriageBirthDeduction);
  return { giftTaxBase, computedTax: estimateTax(giftTaxBase, giftDate) };
}

/** 증여일 규칙이 갈리는 시기의 대표 날짜 — 저장된 값이 «자동 추정값»인지 가리는 데만 쓴다 */
const DEDUCTION_ERA_SAMPLES = ["1997-01-01", "2003-01-01", "2008-01-01", "2014-01-01", "2016-01-01"];

/**
 * 증여일을 고칠 때 기납부 증여세를 다시 추정해도 되는가 — 비어 있거나 어느 시기의 추정값과 같을 때만.
 * 사용자가 신고서에서 옮긴 값은 덮지 않는다.
 */
export function isReplaceablePriorGiftTax(
  value: number | undefined,
  giftAmount: number,
  doneeRelation: DonorRelation | undefined,
): boolean {
  if (!value) return true;
  return DEDUCTION_ERA_SAMPLES.some((d) => autoComputePriorGiftTax(giftAmount, doneeRelation, d) === value);
}

/** `isReplaceablePriorGiftTax`의 증여세 모드 ⑤·⑦ 판 */
export function isReplaceablePriorGiftBaseTax(
  current: { giftTaxBase?: number; computedTax?: number; roundMarriageBirthDeduction?: number },
  donor: GiftDonorRelation | undefined,
  giftAmount: number,
): boolean {
  if (!current.giftTaxBase && !current.computedTax) return true;
  return DEDUCTION_ERA_SAMPLES.some((d) => {
    const p = computePriorGiftBaseTaxPrefill(donor, giftAmount, d, current.roundMarriageBirthDeduction);
    return (
      p !== null &&
      (p.giftTaxBase || undefined) === (current.giftTaxBase || undefined) &&
      (p.computedTax || undefined) === (current.computedTax || undefined)
    );
  });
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
    isAutoPriorGiftTax(gifts, index, heirs)
    ? { priorGiftTaxSource: "auto" }
    : {};
}
