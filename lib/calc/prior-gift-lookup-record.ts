/**
 * 사전증여 이력 조회 — 이력 레코드 판별 헬퍼 (증여세 모드·상속세 모드 공용)
 *
 * `prior-gift-lookup.ts`(증여 모드 후보·행 변환)와 `prior-gift-lookup-inheritance.ts`(상속 모드 후보)가 함께 쓴다.
 * 두 파일이 서로를 런타임 import하지 않도록 공용 헬퍼만 여기에 둔다(타입은 `prior-gift-lookup.ts`에서 type import).
 */

import { toEstateItemValuationMethodCode } from "@/components/calc/results/inheritance-filing-form-helpers";
import type { PropertyValuationResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { filterSpecialPriors } from "@/lib/tax-engine/gift-special-stream";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { isBefore } from "@/lib/tax-engine/utc-date";
import { parseISO } from "@/lib/tax-engine/utc-date";
import { subYears } from "@/lib/tax-engine/utc-date";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { specialTreatmentDeductionAt } from "@/lib/tax-engine/special-treatment-eras";
import { innerPriorRows } from "@/lib/calc/prior-gift-round-tax";
import { historyPriorRows } from "@/lib/calc/prior-gift-round-tax";
import { hasReducedFarmlandItem } from "@/lib/tax-engine/gift-prior-round-rules";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { buildSpecialTreatmentFacts } from "@/lib/calc/gift-special-treatment-facts";
import { priorFamilyBusinessYearsApplies } from "@/lib/calc/special-treatment-era-rule";
import { priorStartupNewHiresApplies } from "@/lib/calc/special-treatment-era-rule";
import type {
  EstateItem,
  GiftDonorRelation,
  GiftPriorPropertyCategory,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";
import type { PriorGiftCandidateSpecial } from "@/lib/calc/prior-gift-lookup";

// ============================================================
// 상수 — donor enum 가드용
// ============================================================

const VALID_DONORS: ReadonlyArray<GiftDonorRelation> = [
  "father",
  "mother",
  "grandparent",
  "spouse",
  "lineal_descendant",
  "sibling",
  "other_relative",
  "other",
];

export function isValidDonor(v: unknown): v is GiftDonorRelation {
  return typeof v === "string" && VALID_DONORS.includes(v as GiftDonorRelation);
}

// ============================================================
// 조특법 특례 이력 판별 (RO2612 별건 3)
// ============================================================

/** 특례 이력 판별·역산이 읽는 결과 echo 키 — 결과 타입 키로 묶어 엔진에서 이름이 바뀌면 tsc가 잡는다 */
const SPECIAL_HISTORY_ECHO = {
  eligible: "specialTreatmentEligible",
  eligibleValue: "specialStreamEligibleValue",
  specialTax: "specialStreamTax",
  ordinaryTax: "ordinaryStreamTax",
  disasterLoss: "specialStreamDisasterLoss",
  appraisalFee: "specialStreamAppraisalFee",
} as const satisfies Record<string, keyof GiftTaxResult>;

/** 옛 형식 특례 이력 제외 사유 (사용자 결정 3-1) */
export const LEGACY_SPECIAL_HISTORY_MESSAGE =
  "옛 형식 특례 이력이라 특례 금액을 알 수 없습니다 — 직접 입력하거나 그 이력을 다시 계산해 저장한 뒤 불러오세요";

type SpecialHistory =
  | { kind: "none" }
  | { kind: "legacy" }
  | { kind: "special"; special: Omit<PriorGiftCandidateSpecial, "ordinaryOutsideWindow"> };

/**
 * 그 회차 특례분 과세표준 — 상증령 §3①1호 「상속인별 증여재산의 과세표준」에 쓴다(세액공제 리뷰 N-38).
 *   합산 특례 과세표준 = 한도 안 과세가액 − 특례 공제 − 재해손실공제 − 감정평가수수료(엔진 gift-special-stream-by-type.ts specialTaxBase와 같은 식)
 *   그 회차 과세표준 = 합산 특례 과세표준 − 앞 회차 몫(앞 회차 가액 합계 − 가장 최근 앞 회차 증여일의 특례 공제 — gift-special-prior-credit.ts 한도 분자와 같은 정의).
 * 상속 엔진은 과세표준을 비운 특례 행을 「가액 − 특례 공제」로 정하는데(`derivePriorGiftTaxBase`), 상속 목록에는 다른 부모가 준 앞 회차가
 * 없고 재해손실공제·감정평가수수료 칸도 없다. 그 행 혼자 정한 값과 다를 때만 돌려준다 — 같으면 비워 자동 도출과 가업승계 수증자 2명 이상
 * 검사(`familyBusinessMultiDoneeAutoTaxBase`)를 그대로 둔다. 재해손실공제·수수료가 있으면 항상 돌려준다 — 혼자일 때 둘 다 0원이어도, 같은 부모의 앞 회차가 목록에 함께 있으면
 * 자동 도출이 남은 공제만 빼 0원이 아닌 값을 만든다.
 */
function specialRoundTaxBase(
  type: "startup" | "family_business",
  giftDate: string | undefined,
  currentValue: number,
  sameTypePriors: PriorGift[],
  priorValue: number,
  eligibleValue: number,
  result: Record<string, unknown>,
): number | undefined {
  if (!giftDate || currentValue <= 0) return undefined;
  const deduction = specialTreatmentDeductionAt(type, giftDate);
  const echo = (key: string) => (typeof result[key] === "number" ? (result[key] as number) : 0);
  const lossAndFee = echo(SPECIAL_HISTORY_ECHO.disasterLoss) + echo(SPECIAL_HISTORY_ECHO.appraisalFee);
  const aggregatedTaxBase = Math.max(0, eligibleValue - deduction - lossAndFee);
  const latestPriorDate = sameTypePriors.reduce((d, p) => (p.giftDate > d ? p.giftDate : d), "");
  const priorBase = latestPriorDate ? Math.max(0, priorValue - specialTreatmentDeductionAt(type, latestPriorDate)) : 0;
  const base = Math.min(currentValue, Math.max(0, aggregatedTaxBase - priorBase));
  return lossAndFee === 0 && base === Math.max(0, currentValue - deduction) ? undefined : base;
}

/**
 * 이력이 특례 이력인가.
 *   - 특례 미선택·불성립(specialTreatmentEligible === false — 특례 자산 전액을 일반 스트림으로 계산) → none(종전 일반 행 1개)
 *   - 특례 선택인데 적격 여부·한도 안 과세가액 echo가 없는 옛 저장분 → legacy(후보 제외)
 */
export function readSpecialHistory(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
): SpecialHistory {
  const type = input.specialTreatment;
  if (type !== "startup" && type !== "family_business") return { kind: "none" };
  const eligible = result[SPECIAL_HISTORY_ECHO.eligible];
  if (eligible === false) return { kind: "none" };
  const eligibleValue = result[SPECIAL_HISTORY_ECHO.eligibleValue];
  const specialTax = result[SPECIAL_HISTORY_ECHO.specialTax];
  const ordinaryTax = result[SPECIAL_HISTORY_ECHO.ordinaryTax];
  if (
    eligible !== true ||
    typeof eligibleValue !== "number" ||
    typeof specialTax !== "number" ||
    typeof ordinaryTax !== "number"
  ) {
    return { kind: "legacy" };
  }
  // 엔진과 같은 필터(filterSpecialPriors)로 같은 유형 앞 특례 행을 고른다 — ④는 priorGifts를 1:1로 넘긴다
  const innerPriors = Array.isArray(input.priorGifts) ? (input.priorGifts as PriorGift[]) : [];
  const sameType = filterSpecialPriors(innerPriors, type);
  const priorValue = sameType.reduce((s, p) => s + (typeof p.giftAmount === "number" ? p.giftAmount : 0), 0);
  // 2023.1.1. 이후 가업승계 이력 — 그 이력이 엔진에 보낸 영위기간(④ buildSpecialTreatmentFacts와 같은 값)을 특례 행 칸으로 옮긴다.
  //   행 칸은 완성된 햇수(⑫ int)라 소수 아래를 버린다(한도 구간 경계 10·20·30년은 정수라 구간이 바뀌지 않는다). 빈칸은 그대로 빈칸.
  const giftDate = typeof input.giftDate === "string" ? input.giftDate : undefined;
  const engineYears = priorFamilyBusinessYearsApplies(type, giftDate)
    ? buildSpecialTreatmentFacts(input as unknown as Parameters<typeof buildSpecialTreatmentFacts>[0]).familyBusinessYears
    : undefined;
  const familyBusinessYears =
    engineYears !== undefined && Number.isFinite(engineYears) ? Math.trunc(engineYears) : undefined;
  // 2016.1.1. 이후 창업자금 이력 — 그 이력이 엔진에 보낸 「10명 이상 신규 고용」(④ gift-api: startup일 때 form 값 그대로)을 행 토글로 옮긴다.
  //   켜져 있을 때만 옮긴다(꺼짐 = 행 토글 기본값).
  const startupNewHiresAtLeast10 =
    priorStartupNewHiresApplies(type, giftDate) && input.startupNewHiresAtLeast10 === true ? true : undefined;
  const currentValue = Math.max(0, eligibleValue - priorValue);
  const roundTaxBase = specialRoundTaxBase(type, giftDate, currentValue, sameType, priorValue, eligibleValue, result);
  return {
    kind: "special",
    special: {
      type,
      currentValue,
      ...(roundTaxBase !== undefined ? { roundTaxBase } : {}),
      taxPaid: specialTax,
      priorSpecialRowCount: sameType.length,
      ...(familyBusinessYears !== undefined ? { familyBusinessYears } : {}),
      ...(startupNewHiresAtLeast10 ? { startupNewHiresAtLeast10 } : {}),
    },
  };
}

/**
 * 합산기간 밖 이력을 특례 행으로 남길지 (사용자 결정 3-2). 특례 금액이 0이면 남기지 않는다.
 *   - 창업자금: 증여·상속 모두 기간 무관(조특법 §30의5① 후단 합산·§30의5⑨ 상속 가산·중복 배제 — 기간 문언 없음)
 *   - 가업승계: 상속만 기간 무관(§30의6⑤가 §30의5⑨ 준용). 증여 모드는 제외 목록에 사유를 남긴다.
 */
export function keepOutsideWindow(sh: SpecialHistory, mode: "gift" | "inheritance"): boolean {
  if (sh.kind !== "special" || sh.special.currentValue <= 0) return false;
  return mode === "inheritance" || sh.special.type === "startup";
}

/** 이 이력이 일반(특례 아닌) 사전증여 행을 만드는가 — `candidateToPriorGifts`의 일반 행 조건과 같다(일반 부분 > 0·기간 안) */
export function makesGeneralRow(
  result: Record<string, unknown>,
  sh: SpecialHistory,
  ordinaryOutsideWindow: boolean,
): boolean {
  return (result.grossGiftValue as number) > 0 && !(sh.kind === "special" && ordinaryOutsideWindow);
}

// ============================================================
// §47② 합산·§13 가산 가액 — 그 회차 과세가액 중 이번 회차분 (RO2612 남은 별건 2, 사용자 결정 K2-1)
// ============================================================

/**
 * 이력 결과에서 다음 회차 §47② 합산·상속 §13 가산에 옮길 가액 = 그 회차 증여세 과세가액 중 이번 회차분.
 * 상증법 §47①(과세가액 = 증여재산가액 − 수증자 인수 채무)·조심2016서3286(사전증여 인수 채무를 상속 가산액에서 차감).
 * 엔진이 이번 회차를 합산할 때 쓰는 값과 같다(gift-tax.ts netCurrentGiftValue · gift-tax-two-stream.ts ordinaryNetValue).
 *   - echo(netCurrentGiftValue)가 있으면 그대로.
 *   - 없는 옛 이력은 엔진과 같은 식 max(0, grossGiftValue − exemptAmount − debtAssumed). 채무 입력과 debtAssumed echo는 같은
 *     커밋(2026-06-11)에 들어왔으므로 debtAssumed가 없으면 0이다. 2-스트림 경로도 debtAssumed echo = ordinaryNetValue에서 뺀
 *     채무(assumedDebtTotal)라 최초 구현(422503ac0)부터 같은 식이다.
 *   - exemptAmount가 숫자가 아니면 undefined(호출부 result_missing — 엔진 결과 필수 필드라 실제 이력에는 늘 있다).
 */
export function readAggregationValue(result: Record<string, unknown>): number | undefined {
  if (typeof result.grossGiftValue !== "number" || typeof result.exemptAmount !== "number") return undefined;
  if (typeof result.netCurrentGiftValue === "number") return result.netCurrentGiftValue;
  const debt = typeof result.debtAssumed === "number" ? result.debtAssumed : 0;
  return Math.max(0, result.grossGiftValue - result.exemptAmount - debt);
}

/**
 * 증여자가 대신 낸 증여세(연대납세의무 아님) — 증여세를 대신 내 준 이익도 같은 증여자의 증여다(상증법 §36①, 재산01254-1492).
 * 증여세 결과의 합산 과세가액·과세표준·산출세액에는 들어 있고 행 가액(순액 `readAggregationValue`)에는 없다. 적용하지 않은 이력은 0.
 */
export function readDonorPaidTax(result: Record<string, unknown>): number {
  const g = result.donorPaidTaxGrossUp as { applied?: unknown; donorPaidTax?: unknown } | undefined;
  return g?.applied === true && typeof g.donorPaidTax === "number" ? g.donorPaidTax : 0;
}

/** 조특법 §71 상속세 가산 제외가 시작되는 증여일 — 법률 제8146호 부칙 §2④(2007.1.1. 시행) */
const FARMLAND_GIFT_REDUCTION_FROM = "2007-01-01";

/**
 * 이력에 든 「조특법 §71로 증여세를 감면받은 농지」 — 상속세 과세가액에 가산하지 않는 가액(그 회차 순액 `aggregationValue` 기준).
 * excludedValue = 농지가액 × 감면세액 ÷ 농지분 산출세액(사전-2024-법규재산-0291). 회신은 인수 채무를 다루지 않는다 — 순액 기준에 맞춰
 * 농지가액에서 채무를 뺀다. 저장된 `reducedFarmlandValue`는 쓰지 않는다(2027-01-01 전 저장분은 채무를 빼기 전 가액으로 나눈 값).
 * 감면세액이 0이거나 2007.1.1. 전 증여이거나 농지의 순액이 0이면 undefined.
 */
export function readFarmlandReduction(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
  aggregationValue: number,
): { reductionAmount: number; farmlandComputedTax: number; excludedValue: number } | undefined {
  const detail = result.farmlandReductionDetail as Partial<NonNullable<GiftTaxResult["farmlandReductionDetail"]>> | undefined;
  const { farmlandValue, reductionAmount, farmlandComputedTax } = detail ?? {};
  if (typeof farmlandValue !== "number" || typeof reductionAmount !== "number" || typeof farmlandComputedTax !== "number") return undefined;
  if (reductionAmount <= 0 || farmlandComputedTax <= 0) return undefined;
  if (typeof input.giftDate !== "string" || input.giftDate < FARMLAND_GIFT_REDUCTION_FROM) return undefined;
  // 감면 대상 자산 조건은 엔진 deriveFarmlandReduction과 같다
  const items = Array.isArray(input.giftItems) ? (input.giftItems as Partial<EstateItem>[]) : [];
  // 엔진이 ㉮를 나눈 기준액 — echo가 있으면 그 값(채무를 빼고 과세가액을 넘지 않게), 없으면 채무를 뺀 농지가액
  const farmlandNet = detail?.farmlandNetValue ?? Math.max(0, Math.min(farmlandValue - reducedFarmlandDebt(items), aggregationValue));
  const excludedValue = Math.min(
    aggregationValue,
    safeMultiplyThenDivide(farmlandNet, reductionAmount, farmlandComputedTax),
  );
  return excludedValue > 0 ? { reductionAmount, farmlandComputedTax, excludedValue } : undefined;
}

/**
 * 사용자 결정 K2-1 — 고치기 전 방식(앞 회차 총액 합산)으로 저장된 뒤 회차 이력. 문구는 결정 그대로다 — 순액은 비과세도 빼므로
 * 채무 없이 비과세만 있는 출처 이력도 걸리는데 문구는 「부담부증여」라고 한다(한계, 문구 변경은 사용자 결정 사항).
 */
export const LEGACY_GROSS_PRIOR_ROUND_MESSAGE =
  "앞 회차 부담부증여 이력을 채무를 빼기 전 가액으로 합산한 이력입니다 — 다시 계산한 뒤 불러오세요";

/**
 * 이 이력 입력의 앞 회차 행 가운데, 출처 표시(sourceCalculationId)가 목록의 증여세 이력을 가리키고 행 가액이 그 이력의
 * 총액(grossGiftValue)과 같으면서 순액(`readAggregationValue`)과 다른 행이 있는가 — 그 이력의 ⑤·⑦은 앞 회차를 총액으로
 * 합산해 계산됐다(사용자 결정 K2-1: 후보 제외). 특례 행(특례 금액)·영리법인 행(총액 유지 경로)은 보지 않는다.
 * 그 이력 계산에서 §47② 합산된 앞 회차가 없으면(엔진 `aggregatePriorGiftsForGift` matched 0건 — 다른 증여자 그룹·기간 밖·
 * 1천만원 미달) 엔진은 앞 회차 행 가액을 어디에도 쓰지 않으므로 ⑤·⑦이 총액 행의 영향을 받지 않았다 → 제외하지 않는다
 * (미달은 총액 합계 < 1천만이면 순액 합계도 < 1천만이라 같다).
 * 합산된 앞 회차가 1건이라도 있으면 합산되지 않은 행의 총액도 ⑤를 바꿀 수 있어 행 단위로 좁히지 않는다 — 다른 그룹 행 가액이
 * §53 순차 공제 배분(`priorUndeductedAmount` — 합산 밖 회차도 넣는다)에 들어간다(실측: 조부 행 순액 1천만/총액 1억 + 부 합산 행
 * → 2천만 증여 ⑤ 90,000,000 / 100,000,000). 사망 제외 회차 가액도 §58 사망 안분 분모에 들어간다.
 * 한계: 출처 이력이 목록에 없거나(삭제) 사용자가 행을 고쳐 출처 표시가 지워졌으면 가려낼 수 없다.
 */
export function hasLegacyGrossPriorRound(
  input: Record<string, unknown>,
  records: ReadonlyArray<{ id: string; taxType: string; resultData?: unknown }>,
): boolean {
  return someAggregatedSourceRow(input, records, (rowAmount, source) => {
    const net = readAggregationValue(source);
    return net !== undefined && rowAmount === source.grossGiftValue && rowAmount !== net;
  });
}

/** 앞 회차 행에 대납액이 빠진 채 저장한 뒤 회차 이력(2026-12-31 전 불러오기) — 다시 계산만 해서는 행이 그대로라 풀리지 않는다 */
export const LEGACY_UNPAID_TAX_PRIOR_ROUND_MESSAGE =
  "앞 회차 행에 증여자가 대신 낸 증여세가 빠진 채 계산한 이력입니다 — 그 이력의 사전증여 행을 삭제하고 앞 회차를 다시 불러와 " +
  "계산·저장한 뒤 불러오세요";

/** 예전 방식으로 저장한 감면 농지 이력의 문구 — 대납 회차 · 인수 채무·비과세 안분 · 그런 회차를 합산한 뒤 회차 */
export const LEGACY_DONOR_PAID_FARMLAND_MESSAGE =
  "감면 농지의 증여세를 증여자가 대신 낸 이력을 예전 방식으로 저장해 감면받은 농지가액이 다를 수 있습니다 — " +
  "다시 계산해 저장한 뒤 불러오세요";

export const LEGACY_FARMLAND_SHARE_MESSAGE =
  "감면 농지와 인수 채무·비과세가 함께 있는 이력을 예전 방식으로 저장해 감면세액과 감면받은 농지가액이 다를 수 있습니다 — " +
  "다시 계산해 저장한 뒤 불러오세요";

/** 그런 앞 회차의 값(㉯)으로 합산해 저장한 뒤 회차 이력 — 다시 계산만 해서는 행이 그대로라 풀리지 않는다 */
export const LEGACY_FARMLAND_PRIOR_MESSAGE =
  "앞 감면 농지 회차를 예전 방식 값으로 합산해 계산한 이력입니다 — 앞 회차를 다시 계산해 저장하고, " +
  "이 이력의 사전증여 행을 삭제해 다시 불러와 계산·저장한 뒤 불러오세요. 그래도 같은 안내가 나오면 예전에 저장한 앞 회차 " +
  "이력을 삭제하세요";

/** 이 이력(또는 이 이력이 합산한 앞 회차)이 예전 ㉣으로 저장됐으면 그 문구. 이번 증여가 감면 농지면 앞 농지는 전액 합산이라 ㉯를 쓰지 않는다 */
export function legacyFarmlandMessage(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
  records: ReadonlyArray<{ id: string; taxType: string; inputData?: unknown; resultData?: unknown }>,
): { reason: "legacy_donor_paid_farmland" | "legacy_farmland_share"; message: string } | undefined {
  // 둘 다면 안분 문구 — 다시 계산하면 함께 풀린다
  if (hasLegacyFarmlandShare(input, result)) return { reason: "legacy_farmland_share", message: LEGACY_FARMLAND_SHARE_MESSAGE };
  if (hasLegacyDonorPaidFarmlandBase(result)) {
    return { reason: "legacy_donor_paid_farmland", message: LEGACY_DONOR_PAID_FARMLAND_MESSAGE };
  }
  if (hasReducedFarmlandItem(input.giftItems)) {
    // 앞 농지는 전액 합산이라 ㉯는 쓰지 않지만, 5년 1억 한도에 넣은 앞 감면세액이 예전 안분이면 이 회차 감면세액이 틀린다
    return hasLegacyShareInReductionLimit(input, records)
      ? { reason: "legacy_farmland_share", message: LEGACY_FARMLAND_PRIOR_MESSAGE }
      : undefined;
  }
  let reason: "legacy_donor_paid_farmland" | "legacy_farmland_share" | undefined;
  someAggregatedSourceRow(input, records, (_rowAmount, source, row) => {
    const sourceInput = records.find((r) => r.id === row.sourceCalculationId)?.inputData as Record<string, unknown> | undefined;
    if (sourceInput && hasLegacyFarmlandShare(sourceInput, source)) reason = "legacy_farmland_share";
    else if (hasLegacyDonorPaidFarmlandBase(source)) reason = "legacy_donor_paid_farmland";
    // 출처가 감면 농지 회차면 그 회차의 5년 한도 누계가 예전 안분일 수 있다
    else if (sourceInput && hasReducedFarmlandItem(sourceInput.giftItems) && hasLegacyShareInReductionLimit(sourceInput, records)) {
      reason = "legacy_farmland_share";
    }
    return reason !== undefined;
  });
  return reason ? { reason, message: LEGACY_FARMLAND_PRIOR_MESSAGE } : undefined;
}

/** 5년 감면한도 누계에 든 앞 감면 농지 행(증여자 무관 — §133은 수증자별) 가운데 출처가 예전 안분인 것이 있는가 */
function hasLegacyShareInReductionLimit(
  input: Record<string, unknown>,
  records: ReadonlyArray<{ id: string; taxType: string; inputData?: unknown; resultData?: unknown }>,
): boolean {
  if (typeof input.giftDate !== "string") return false;
  const from = subYears(parseISO(input.giftDate), 5);
  return innerPriorRows(input).some((row) => {
    if (!row.farmlandReductionApplied || !row.giftDate || isBefore(parseISO(row.giftDate), from)) return false;
    const source = records.find((r) => r.id === row.sourceCalculationId && r.taxType === "gift");
    const sourceInput = source?.inputData as Record<string, unknown> | undefined;
    const raw = source?.resultData as Record<string, unknown> | undefined;
    const result = raw && typeof raw === "object" && "result" in raw ? (raw.result as Record<string, unknown>) : raw;
    return !!sourceInput && !!result && hasLegacyFarmlandShare(sourceInput, result);
  });
}

/**
 * 저장된 ㉣ 안분 비율이 과세가액 기준과 다른가(2027-01-01 전 저장분 — 분모·분자에서 인수 채무·비과세를 빼지 않았다). 다르면 그 회차
 * 감면세액이나 ㉮가 틀릴 수 있다. 5년 한도 잔여가 0이던 회차는 감면이 없어 남긴다.
 */
function hasLegacyFarmlandShare(input: Record<string, unknown>, result: Record<string, unknown>): boolean {
  const d = result.farmlandReductionDetail as Partial<NonNullable<GiftTaxResult["farmlandReductionDetail"]>> | undefined;
  const net = readAggregationValue(result);
  // 농지분 산출세액이 0이면 감면이 없어 값이 같다
  if (!d || typeof d.farmlandValue !== "number" || !net || (d.farmlandComputedTax ?? 0) <= 0) return false;
  // 분모 칸이 없는 저장분(2026-12-08 전)은 일반 증여재산 평가액 합계가 분모였다
  const valuations = Array.isArray(result.valuationResults) ? (result.valuationResults as PropertyValuationResult[]) : [];
  const total = d.currentTotalGiftValue ?? valuations.reduce((s, v) => s + (v.valuatedAmount ?? 0), 0);
  if (!total) return false;
  if ((d.reductionLimitRemaining ?? 0) <= 0) return false;
  const items = Array.isArray(input.giftItems) ? (input.giftItems as Partial<EstateItem>[]) : [];
  const farmNet = Math.max(0, Math.min(d.farmlandValue - reducedFarmlandDebt(items), net));
  const used = d.farmlandNetValue ?? d.farmlandValue;
  return BigInt(used) * BigInt(net) !== BigInt(farmNet) * BigInt(total);
}

/** 감면 신청한 농지에 담보된 인수 채무 합 — 엔진 deriveFarmlandReduction의 대상 자산 조건과 같다 */
function reducedFarmlandDebt(items: ReadonlyArray<Partial<EstateItem>>): number {
  return items.reduce(
    (s, i) => (i.category === "real_estate_land" && i.isFarmlandGiftReduction ? s + (i.assumedDebtForGift ?? 0) : s),
    0,
  );
}

/**
 * 감면이 5년 한도에 걸린 대납 회차인데 `donorPaidExcludedBase`가 없는가(도입 전 저장분) — 저장된 ㉣·㉮를 그대로 쓰면 뒤 회차
 * 합산가액(㉯)이 달라진다. 한도 미달이던 회차는 값이 같아 남긴다.
 */
function hasLegacyDonorPaidFarmlandBase(result: Record<string, unknown>): boolean {
  const d = result.farmlandReductionDetail as Partial<NonNullable<GiftTaxResult["farmlandReductionDetail"]>> | undefined;
  if (!d || d.donorPaidExcludedBase !== undefined || readDonorPaidTax(result) <= 0) return false;
  return (d.reductionAmount ?? 0) > 0 && (d.reductionAmount ?? 0) >= (d.reductionLimitRemaining ?? Infinity);
}

/** 대납액을 같은 증여일·증여자의 별도 행(출처 없음, 금액 = 대납액)으로 넣었는가 — 그 계산의 합산에는 대납액이 들어 있다 */
export function hasSeparatePaidTaxRow(rows: ReadonlyArray<Partial<PriorGift>>, row: Partial<PriorGift>, paidTax: number): boolean {
  return rows.some(
    (o) => !o.sourceCalculationId && o.giftDate === row.giftDate && o.donor === row.donor && o.giftAmount === paidTax,
  );
}

/**
 * 이 이력 입력의 앞 회차 행 가운데, 출처 이력에 대납액이 있는데 행 가액이 순액 그대로이고 대납액 별도 행도 없는 것이 있는가 — 그
 * 이력의 ⑤·⑦·대납액은 앞 회차 대납액 없이 계산됐다. 직접 고친 행은 출처 표시가 지워져 보지 않는다. 한계는 `hasLegacyGrossPriorRound`와 같다.
 */
export function hasLegacyUnpaidTaxPriorRound(
  input: Record<string, unknown>,
  records: ReadonlyArray<{ id: string; taxType: string; resultData?: unknown }>,
): boolean {
  return someAggregatedSourceRow(input, records, (rowAmount, source, row, rows) => {
    const paidTax = readDonorPaidTax(source);
    return paidTax > 0 && rowAmount === readAggregationValue(source) && !hasSeparatePaidTaxRow(rows, row, paidTax);
  });
}

/** 이력이 §47② 합산을 했고, 출처 이력이 있는 일반 행 가운데 `test`에 걸리는 것이 있는가 */
function someAggregatedSourceRow(
  input: Record<string, unknown>,
  records: ReadonlyArray<{ id: string; taxType: string; resultData?: unknown }>,
  test: (
    rowAmount: number | undefined,
    source: Record<string, unknown>,
    row: Partial<PriorGift>,
    rows: ReadonlyArray<Partial<PriorGift>>,
  ) => boolean,
): boolean {
  const donor = input.donor as GiftDonorRelation;
  if (aggregatePriorGiftsForGift(historyPriorRows(input), input.giftDate as string, donor).matchedPriorGifts.length === 0) {
    return false;
  }
  const priors = Array.isArray(input.priorGifts) ? (input.priorGifts as Partial<PriorGift>[]) : [];
  return priors.some((p) => {
    if (!p || typeof p.sourceCalculationId !== "string" || p.specialTreatmentType || p.beneficiaryType === "corporate") return false;
    const source = records.find((r) => r.id === p.sourceCalculationId && r.taxType === "gift");
    const raw = source?.resultData as Record<string, unknown> | undefined;
    const result = raw && typeof raw === "object" && "result" in raw ? (raw.result as Record<string, unknown>) : raw;
    return result ? test(p.giftAmount, result, p, priors) : false;
  });
}

/**
 * 앞 감면 농지 행을 지금과 다른 합산 가액으로 계산해 저장한 이력인가 — 행의 출처(sourceCalculationId)가 감면세액이 있는 농지
 * 이력인데 행의 합산 가액이 그 이력에서 도출한 과세부분 ㉯와 다르다(감면 표시 없음·㉯ 빈칸 저장분). 그 이력의 ⑤·⑦은 전액
 * 합산 값이다. 그 이력의 증여가 감면 농지면 전액 합산이 맞아 보지 않는다. 값은 바꾸지 않고 카드 안내에만 쓴다.
 */
export function hasStaleFarmlandPriorRow(
  input: Record<string, unknown>,
  records: ReadonlyArray<{ id: string; taxType: string; inputData?: unknown; resultData?: unknown }>,
): boolean {
  if (hasReducedFarmlandItem(input.giftItems)) return false;
  const rows = innerPriorRows(input);
  return rows.some((row) => {
    const source = records.find((r) => r.id === row.sourceCalculationId && r.taxType === "gift");
    const sourceInput = source?.inputData as Record<string, unknown> | undefined;
    const raw = source?.resultData as Record<string, unknown> | undefined;
    const result = raw && typeof raw === "object" && "result" in raw ? (raw.result as Record<string, unknown>) : raw;
    if (!sourceInput || !result) return false;
    const net = readAggregationValue(result);
    const farmland = net === undefined ? undefined : readFarmlandReduction(sourceInput, result, net);
    // ㉯에는 대신 낸 증여세(현금)도 든다 — 별도 행으로 넣었으면 그 행에 있다
    const paidTax = readDonorPaidTax(result);
    const inRow = hasSeparatePaidTaxRow(rows, row, paidTax) ? 0 : paidTax;
    return net !== undefined && farmland !== undefined && priorAggregatedValue(row) !== net - farmland.excludedValue + inRow;
  });
}

/** 감면 신청한 농지를 뺀 이력 입력 — 농지가 전부 감면돼 남은 재산만 옮길 때 자산 종류·명칭을 정하는 데 쓴다 */
export function withoutReducedFarmlandItems(input: Record<string, unknown>): Record<string, unknown> {
  const items = Array.isArray(input.giftItems) ? (input.giftItems as Partial<EstateItem>[]) : [];
  return { ...input, giftItems: items.filter((i) => !(i?.category === "real_estate_land" && i.isFarmlandGiftReduction)) };
}

export function hasSimultaneousGiftForms(input: Record<string, unknown>): boolean {
  return Array.isArray(input.simultaneousGiftForms) && input.simultaneousGiftForms.length > 0;
}

/** 사전증여 행이 받는 자산 종류 가운데 증여세 재산 종류와 이름이 같은 것 — 그 밖의 종류(지상권·무체재산권 등)는 비워 둔다 */
const HISTORY_PROPERTY_CATEGORIES: ReadonlyArray<GiftPriorPropertyCategory> = [
  "cash", "real_estate_land", "real_estate_apartment", "real_estate_building",
  "listed_stock", "unlisted_stock", "financial", "deposit", "other",
];

type HistoryItem = { id?: string; category?: string; name?: string } | undefined;
const historyItems = (input: Record<string, unknown>): HistoryItem[] =>
  [input.giftItems, input.stockItems].flatMap((v) => (Array.isArray(v) ? (v as HistoryItem[]) : []));

/** 그 재산들의 평가기준코드 — 하나면 그 값, 섞였으면 08. 재산이 없거나 평가결과가 모두 없으면(현금 제외) 비운다 */
function historyValuationMethodCode(items: HistoryItem[], result: Record<string, unknown>): string | undefined {
  const results = Array.isArray(result.valuationResults) ? (result.valuationResults as PropertyValuationResult[]) : [];
  const codes = new Set(
    items.map((item) => {
      const vr = results.find((r) => r.estateItemId === item?.id);
      return item && (vr || item.category === "cash") ? toEstateItemValuationMethodCode(item as EstateItem, vr) : undefined;
    }),
  );
  return codes.size > 1 ? "08" : [...codes][0];
}

/**
 * 부표 1 표시 메타(자산 종류·재산명·평가기준코드) — 종류·이름은 이력의 첫 재산(일반 재산 먼저, 없으면 주식) 것을 옮긴다.
 * 평가기준코드는 조특법 특례 재산과 일반 재산을 나눠 정한다. 증여·상속 모드 공용
 */
export function readHistoryProperty(
  input: Record<string, unknown>,
  result: Record<string, unknown>,
): Pick<PriorGiftCandidate, "propertyCategory" | "propertyName" | "valuationMethodCode" | "specialValuationMethodCode"> {
  const first = historyItems(input)[0];
  const category = HISTORY_PROPERTY_CATEGORIES.find((c) => c === first?.category);
  // 정식평가 비상장은 저장된 자산명이 비어 있을 수 있다 — ④와 같은 헬퍼로 법인명을 읽는다
  const rawName: unknown = first && resolveActiveUnlistedValuation(first as EstateItem).name;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  const specialIds = new Set(Array.isArray(result.specialStreamItemIds) ? (result.specialStreamItemIds as string[]) : []);
  const isSpecial = (i: HistoryItem) => i?.id !== undefined && specialIds.has(i.id);
  return {
    propertyCategory: category,
    propertyName: name || undefined,
    valuationMethodCode: historyValuationMethodCode(historyItems(input).filter((i) => !isSpecial(i)), result),
    specialValuationMethodCode: historyValuationMethodCode(historyItems(input).filter(isSpecial), result),
  };
}

/** 재산 종류가 둘 이상인 이력인가 — `readHistoryProperty`는 첫 재산의 종류만 읽으므로 상속 모드는 이때 종류를 비운다 */
export function hasMixedPropertyTypes(input: Record<string, unknown>): boolean {
  return new Set(historyItems(input).map((i) => i?.category)).size > 1;
}

/**
 * 산출세액 ⑦ — 상증법 §45의5② 특정법인 한도가 걸린 이력은 **한도 적용 전** 금액으로 되돌린다.
 * 그 증여를 뒤의 증여에 합산할 때 공제하는 증여세액은 「당해 한도가 적용되기 전의 증여 당시의 해당 증여이익에 대한 증여세
 * 산출세액」이다(서면-2021-자본거래-4522, 자본거래관리과-441, 2021.9.8.). 이력의 computedTax는 한도 후 값이다.
 * 상속세 증여세액공제(상증법 §28①)에도 같은 금액을 쓴다 — 괄호 문언(「증여 당시의 그 증여재산에 대한 증여세산출세액」)이 §58①과 같다.
 * 상속세를 직접 다룬 해석은 없고, 조심 2026서0353은 한도 후 금액을 「산출세액」이라 부른다 — 확인 필요 안내를 단다(사용자 결정 2026-12-26).
 * 한도 초과액 행을 되더한다. 지금 결과는 산출세액만 잘라 할증 두 값이 같아 상쇄되고, 할증까지 합쳐 자르던 때(2026-12-26 전)
 * 저장한 이력은 한도 후 할증을 더하고 한도 전 할증을 빼야 되돌아간다.
 */
function computedTaxBeforeSpecificCorpLimit(result: Record<string, unknown>): number {
  const computedTax = result.computedTax as number;
  const rows = Array.isArray(result.breakdown) ? (result.breakdown as { amount?: unknown; lawRef?: unknown }[]) : [];
  const row = rows.find((r) => r?.lawRef === GIFT.SPECIFIC_CORP_LIMIT && typeof r.amount === "number" && r.amount < 0);
  if (!row) return computedTax;
  const surcharge = typeof result.additionalGenerationSkipSurcharge === "number" ? result.additionalGenerationSkipSurcharge : 0;
  const detail = result.generationSkipSurchargeDetail as { additionalSurcharge?: number } | null | undefined;
  return computedTax + surcharge - (row.amount as number) - (detail?.additionalSurcharge ?? 0);
}

/**
 * 한도가 걸린 이력의 ⑦과 그 회차 §58 납부세액공제를 함께 한도 적용 전 기준으로 되돌린 결과 사본 — 그 회차분 산출세액(⑦ − 공제)을
 * 구하는 `resolveRoundComputedTax`에 넘긴다. 저장된 공제는 한도 후 산출세액으로 §58② 한도를 계산해 줄어 있을 수 있어,
 * ⑦만 되돌리면 앞 회차 몫이 덜 빠진다. 한도가 걸리지 않았으면 그대로 돌려준다.
 */
export function resultBeforeSpecificCorpLimit(result: Record<string, unknown>): Record<string, unknown> {
  const computedTax = computedTaxBeforeSpecificCorpLimit(result);
  if (computedTax === result.computedTax) return result;
  const prior = result.priorGiftCreditDetail as
    | { priorComputedTax: number; priorAddedTaxBase: number; aggregatedTaxBase: number }
    | null
    | undefined;
  if (!prior || !(prior.aggregatedTaxBase > 0)) return { ...result, computedTax };
  const limit = safeMultiplyThenDivide(computedTax, prior.priorAddedTaxBase, prior.aggregatedTaxBase);
  const giftTaxCredit = Math.min(prior.priorComputedTax, limit);
  return { ...result, computedTax, creditDetail: { ...(result.creditDetail as object | undefined), giftTaxCredit } };
}

/** 특정법인과의 거래 이익 증여의제(상증법 §45의5) 화면에서 넘어온 재산이 있는 이력인가 */
export function hasSpecificCorpDeemedGift(input: Record<string, unknown>): boolean {
  const items = Array.isArray(input.giftItems) ? (input.giftItems as { deemedGiftTaxCap?: unknown }[]) : [];
  return items.some((i) => i?.deemedGiftTaxCap != null);
}
