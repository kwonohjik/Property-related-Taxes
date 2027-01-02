/**
 * 조특법 증여세 특례 유형별 스트림 계산 — 창업자금(§30의5)·가업승계(§30의6)
 *
 * gift-special-stream.ts(800줄 정책 — 2026-12-09 분리)의 진입점 `calcSpecialTreatmentStream`이 특례 유형에 따라 부른다.
 * 판정 순서(두 유형 공통): 증여자 요건(gift-special-donor-gate.ts) → 중복 적용 배제 §30의5⑭·§30의6⑦(gift-special-exclusion-gate.ts)
 * → 연령 요건(gift-special-age-gate.ts) → 유형별 요건
 * (창업자금 투자 완료 §30의5④ / 가업 영위 10년 §30의6①) → 증여일 구간 한도·공제·세율(special-treatment-eras.ts).
 *
 * Pure function — DB 호출 없음.
 */

import { GIFT, TAX_CREDIT } from "./legal-codes";
import { applyRate } from "./tax-utils";
import type { CalculationStep, GiftTaxCreditInput } from "./types/inheritance-gift.types";
import type { AppraisalFeeResult } from "./types/inheritance-gift.types";
import { capGiftDisasterLossToBalance } from "./deductions/gift-disaster-loss-deduction";
import type { PriorGift } from "./types/inheritance-prior-gift.types";
import { familyBusinessEraAt } from "./special-treatment-eras";
import { familyBusinessCrossEra } from "./gift-family-business-cross-era-tax";
import { familyBusinessCrossEraTax } from "./gift-family-business-cross-era-tax";
import { portionRatesText } from "./gift-family-business-cross-era-tax";
import type { FamilyBusinessRatePortion } from "./gift-family-business-cross-era-tax";
import { familyBusinessLimit } from "./special-treatment-eras";
import { familyBusinessMinYears } from "./special-treatment-eras";
import { startupFundEraAt } from "./special-treatment-eras";
import { startupFundLimit } from "./special-treatment-eras";
import { specialTreatmentAgeIssue } from "./gift-special-age-gate";
import { specialPriorTaxCredit } from "./gift-special-prior-credit";
import type { SpecialPriorTaxCredit } from "./gift-special-prior-credit";
import { specialTreatmentDonorArgIssue } from "./gift-special-donor-gate";
import type { SpecialTreatmentDonorArg } from "./gift-special-donor-gate";
import { specialTreatmentExclusionIssue } from "./gift-special-exclusion-gate";
import type { SpecialExclusionPrior } from "./gift-special-exclusion-gate";

// 창업자금(§30의5)·가업승계(§30의6) 한도·공제·세율은 증여일 기준 연혁표(special-treatment-eras.ts)에서 읽는다.


/** 억원 단위 표시 (한도·공제·문턱은 모두 억원 단위 정수) */
const eok = (amount: number): string => `${amount / 100_000_000}억`;
const pct = (rate: number): string => `${rate * 100}%`;

/** 세율 구간이 다른 회차 몫 한 줄 — 종전 회차는 그 증여일 구간 세율(개정 부칙 경과조치) */
function crossEraPortionStep(x: FamilyBusinessRatePortion, giftDate: string): CalculationStep {
  const who = x.isCurrent ? `이번 증여분(${x.giftDate})` : `종전 특례분(${x.giftDate})`;
  const rates = portionRatesText(x, (n) => n.toLocaleString("ko-KR"));
  const band = x.threshold === undefined ? "단일세율" : `과세표준 ${eok(x.threshold)} 초과분 ${pct(x.highRate as number)}`;
  // 경과조치 부칙은 2023·2024 개정에만 있다. 이번 증여일 시행본이 직접 종전 규정으로 보내는 부칙을 인용한다 —
  //   이번 2024~: 2024.1.1. 전 회차는 §38①(2015~2022 회차는 거기서 다시 §35① — 회신 관련법령이 둘 다 든다),
  //   이번 2023: 2015~2022 회차는 §35①. 2015 개정(문턱 30억 신설) 전 회차(단일 10%)는 그 증여일 시행본 본문(§30의6①)
  const viaRule = !x.isCurrent && x.giftDate >= "2015-01-01";
  const lawRef =
    viaRule && x.giftDate < "2024-01-01" && giftDate >= "2024-01-01"
      ? TAX_CREDIT.FAMILY_BUSINESS_RATE_TRANSITION_2024_ADDENDA
      : viaRule && x.giftDate < "2023-01-01" && giftDate >= "2023-01-01"
        ? TAX_CREDIT.FAMILY_BUSINESS_TRANSITION_2023_ADDENDA
        : TAX_CREDIT.FAMILY_BUSINESS;
  const chained =
    lawRef === TAX_CREDIT.FAMILY_BUSINESS_RATE_TRANSITION_2024_ADDENDA && x.giftDate < "2023-01-01"
      ? ` → ${TAX_CREDIT.FAMILY_BUSINESS_TRANSITION_2023_ADDENDA}`
      : "";
  return {
    label: `가업승계 특례 산출세액 — ${who} 과세표준 몫 (${rates})`,
    amount: x.tax,
    lawRef,
    note: `${x.giftDate} 증여일 시행본 세율(${band}${chained ? ` — ${lawRef}${chained}` : ""}) · 10% 문턱은 합산 과세표준 전체에 하나 — 앞 회차가 10%로 쓴 몫을 뺀다 (사전-2024-법규재산-0526)`,
  };
}

// ============================================================
// 특례 스트림 계산 결과
// ============================================================

export interface SpecialStreamResult {
  /** 특례 스트림 합산 과세가액 = 신규 특례가액 + 과거 특례 prior 가액(기간무관) */
  aggregatedValue: number;
  /** 한도 안 과세가액 = min(aggregatedValue, 증여일 구간 한도) — 결과 ⑦ 산식 표시용(미적격 0) */
  eligibleValue: number;
  /** 특례 과세표준 = eligibleValue - 법정공제(5억/10억) - 재해손실공제(`disasterLoss`) - 감정평가수수료(특례가 맡은 몫 — `appraisalFee`) */
  taxBase: number;
  /** 특례 과세표준에서 뺀 감정평가수수료(상증법 §55① — 조특법 §30의5⑬·§30의6⑤). 맡지 않았으면 undefined */
  appraisalFee?: number;
  /** 특례 과세표준에서 뺀 §54 재해손실공제(별지 제10호의2서식 ㉓ — 한도 안 과세가액·공제 뒤 잔액을 넘지 않게 자른 값). 맡지 않았으면 undefined */
  disasterLoss?: number;
  /** 특례 산출세액(합산 기준) */
  grossSpecialTax: number;
  /**
   * 가업승계 — 세율 구간이 다른 종전 특례분을 합산해 회차마다 그 증여일 구간 세율을 쓴 회차 몫(gift-family-business-cross-era-tax.ts,
   * 증여일 순·마지막이 이번 증여분). 몫 세액 합계 = grossSpecialTax. 아니면 undefined
   */
  ratePortions?: FamilyBusinessRatePortion[];
  /** 기납부 특례세액 합산 (Σ priorSpecialTaxPaid) */
  priorSpecialTaxPaid: number;
  /** 실제로 뺀 기납부 특례세액 = min(priorSpecialTaxPaid, §58② 한도) — 상증법 §58(gift-special-prior-credit.ts) */
  priorSpecialTaxCredit: number;
  /** §58② 한도 = floor(grossSpecialTax × priorSpecialAddedTaxBase ÷ taxBase). 낸 세액이 없으면 undefined */
  priorSpecialTaxCreditLimit?: number;
  /** §58② 분자 — 종전 특례분 과세표준(종전 가액 합계 − 가장 최근 종전 회차 구간 공제). 낸 세액이 없으면 undefined */
  priorSpecialAddedTaxBase?: number;
  /** 최종 특례 스트림 세액 = max(0, grossSpecialTax - priorSpecialTaxCredit) */
  finalTax: number;
  /** 특례 적격 여부 (연령 요건 미충족·미입력·투자미완료·10년미만 등 미적격 시 false → 폴백) */
  isEligible: boolean;
  /** 미적격 사유 */
  ineligibleReason?: string;
  /**
   * 한도 초과분 중 이번 신규 증여분 — 일반 스트림 합산 대상.
   * §30의5①은 "창업자금" 정의 자체를 과세가액 50억(신규고용 10명 이상 100억) 한도로 캡,
   * §30의6①은 영위기간별 한도(300/400/600억)를 과세가액에 적용 — 초과분은 특례 대상이 아니므로
   * 일반 증여세 과세. min(합산 과세가액 − 한도, 신규 특례가액) — 과거 prior 기인 초과분은
   * 과거 신고분이므로 이번 일반 스트림에 합산하지 않음(이중과세 방지).
   */
  excessToOrdinary: number;
  breakdown: CalculationStep[];
  warnings: string[];
}

/** 특례 불성립 — 특례 자산 전액이 일반 스트림으로 간다(gift-tax-two-stream.ts 폴백) */
function ineligibleStream(ineligibleReason: string, warning: string): SpecialStreamResult {
  return {
    aggregatedValue: 0,
    eligibleValue: 0,
    taxBase: 0,
    grossSpecialTax: 0,
    priorSpecialTaxPaid: 0,
    priorSpecialTaxCredit: 0,
    finalTax: 0,
    isEligible: false,
    ineligibleReason,
    excessToOrdinary: 0,
    breakdown: [],
    warnings: [warning],
  };
}

/** 호출부 선택 — 상속세 사전증여 행처럼 「특례로 과세된 회차」 기록이면 연령 요건을 다시 묻지 않는다(증여자는 `"recorded"`) */
export interface SpecialStreamOptions {
  ageRequirementRecorded?: boolean;
  /**
   * 특례 과세표준에서 뺄 감정평가수수료(상증법 §55① — 특례 조문이 배제하지 않고 §30의5⑬이 상증법에 따르게 한다,
   * 별지 제10호의2서식 ㉕ = ㉑ − ㉒ − ㉓ − ㉔). 어느 호를 특례가 맡는지는 호출부(`specialStreamAppraisalFeeInput`)가 정한다.
   */
  appraisalFee?: AppraisalFeeResult;
  /**
   * 특례 과세표준에서 뺄 §54 재해손실공제 — 특례 자산 몫의 재산별 공제액 합계(상증법 §54 — 조특법 §30의5⑬이 상증법에 따르게 한다,
   * §30의5①·§30의6① 배제 목록은 §53·§53의2·§56뿐이다). 별지 제10호의2서식 ㉓. 한도 안 과세가액·법정공제 뒤 잔액을 넘으면 자르고,
   * 감정평가수수료(㉔)보다 먼저 뺀다. 어느 몫을 특례가 맡는지는 호출부(gift-tax-two-stream.ts)가 정한다.
   */
  disasterLoss?: number;
}

/**
 * 특례 과세표준 = max(0, 한도 안 과세가액 − 공제 − 재해손실공제 − 수수료) — 별지 제10호의2서식 ㉕ = ㉑ − ㉒ − ㉓ − ㉔.
 * 재해손실공제는 (한도 안 과세가액 − 공제) 잔액을 넘지 못하고, 수수료보다 먼저 뺀다. 행은 breakdown에 싣는다(수수료는 호별).
 * 반환 `disasterLoss`는 실제로 뺀 값.
 */
function specialTaxBase(
  eligibleAmount: number,
  deduction: number,
  disasterLoss: number | undefined,
  fee: AppraisalFeeResult | undefined,
  breakdown: CalculationStep[],
  warnings: string[],
): { taxBase: number; disasterLoss: number } {
  // 일반 스트림과 같은 잔액 상한·경고(capGiftDisasterLossToBalance) — 잘리면 결과 「주의 사항」에 알린다
  const cap = capGiftDisasterLossToBalance(
    Math.max(0, disasterLoss ?? 0),
    eligibleAmount - deduction,
    "특례분",
    "특례 한도 안 과세가액에서 특례 공제(창업자금 5억·가업승계 10억 등)를 뺀 잔액",
  );
  warnings.push(...cap.warnings);
  const appliedLoss = cap.applied;
  if (appliedLoss > 0) {
    breakdown.push({
      label: "특례분 재해손실공제 ㉓",
      amount: -appliedLoss,
      lawRef: GIFT.DISASTER_DEDUCTION,
      note: "별지 제10호의2서식 ㉕ = ㉑ − ㉒ − ㉓ − ㉔",
    });
  }
  const feeTotal = fee?.total ?? 0;
  for (const b of fee?.breakdown ?? []) {
    breakdown.push({ label: `특례분 ${b.label}`, amount: -b.amount, lawRef: b.lawRef });
  }
  return { taxBase: Math.max(0, eligibleAmount - deduction - appliedLoss - feeTotal), disasterLoss: appliedLoss };
}

/** 맡은 수수료 echo — 0이면 싣지 않는다 */
const feeEcho = (fee: AppraisalFeeResult | undefined) => ((fee?.total ?? 0) > 0 ? { appraisalFee: fee!.total } : {});

/** 종전 특례 기납부세액 공제 echo — 낸 세액이 없으면 한도·과세표준은 싣지 않는다 */
const priorCreditEcho = (p: SpecialPriorTaxCredit) => ({
  priorSpecialTaxPaid: p.paid,
  priorSpecialTaxCredit: p.credit,
  ...(p.limit !== undefined ? { priorSpecialTaxCreditLimit: p.limit, priorSpecialAddedTaxBase: p.addedTaxBase } : {}),
});

/** 뺀 §54 재해손실공제 echo — 0이면 싣지 않는다 */
const lossEcho = (disasterLoss: number) => (disasterLoss > 0 ? { disasterLoss } : {});

/**
 * 창업자금 특례 스트림 계산 (§30의5).
 *
 * 합산: 신규 특례가액 + 과거 특례 prior 가액 (기간무관, §30의5①후단)
 * 한도·공제·세율: 증여일 구간(startupFundEraAt) — 한도 30억(2016~ 고용 10명 이상 50억)·2023~ 50억(100억), 공제 5억, 10%
 * §69 배제: 호출자(gift-tax.ts)가 처리
 * 기납부 차감: min(Σ priorSpecialTaxPaid, §58② 한도) (상증법 §58 납부세액공제 — 별지 제10호의2서식 ㉙. ① 후단은 합산만 정한다)
 */
export function calcStartupStream(
  specialItemsValue: number,
  specialPriors: PriorGift[],
  creditInput: GiftTaxCreditInput,
  giftDate: string,
  donor: SpecialTreatmentDonorArg,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
  options: SpecialStreamOptions,
): SpecialStreamResult {
  const era = startupFundEraAt(giftDate);
  const breakdown: CalculationStep[] = [];
  const warnings: string[] = [];

  // 증여자 요건 (§30의5① 괄호 — 부모 + 증여 당시 사망한 아버지나 어머니의 부모) — 연령 게이트보다 먼저
  const donorIssue = specialTreatmentDonorArgIssue("startup", donor, giftDate);
  if (donorIssue) return ineligibleStream(donorIssue.reason, donorIssue.warning);

  // 중복 적용 배제 (§30의5⑭·§30의6⑦ — 다른 유형 특례 기록). 과세 기록 행("recorded")은 다시 묻지 않는다(상속 ⑧·⑫가 먼저 막는다)
  const exclusionIssue = donor === "recorded" ? null : specialTreatmentExclusionIssue("startup", exclusionPriors, giftDate);
  if (exclusionIssue) return ineligibleStream(exclusionIssue.reason, exclusionIssue.warning);

  // 연령 요건 (§30의5① — 2008.1.1. 전 증여 30세 이상이거나 혼인·부모 65세, 이후 18세·60세)
  const ageIssue = options.ageRequirementRecorded ? null : specialTreatmentAgeIssue("startup", creditInput, giftDate);
  if (ageIssue) return ineligibleStream(ageIssue.reason, ageIssue.warning);

  // 투자 미완료 폴백 (§30의5④ — 미적격 시 일반 과세)
  if (creditInput.startupInvestmentCompleted === false) {
    return ineligibleStream(
      "창업자금 투자 완료 조건 미충족 (§30의5④)",
      "창업자금 투자 완료 조건 미충족(§30의5④) — 특례 미적용, 일반 증여세로 과세합니다",
    );
  }

  // §30의5①후단: 기간무관 합산
  const priorSpecialValue = specialPriors.reduce((s, p) => s + p.giftAmount, 0);
  const aggregatedValue = specialItemsValue + priorSpecialValue;

  breakdown.push({
    label: "창업자금 신규 증여가액",
    amount: specialItemsValue,
    lawRef: TAX_CREDIT.STARTUP_FUND,
  });
  if (priorSpecialValue > 0) {
    breakdown.push({
      label: `창업자금 과거 특례 합산 (${TAX_CREDIT.STARTUP_FUND}①후단, 기간무관, ${specialPriors.length}건)`,
      amount: priorSpecialValue,
      lawRef: TAX_CREDIT.STARTUP_FUND,
    });
  }
  breakdown.push({
    label: "창업자금 합산 과세가액",
    amount: aggregatedValue,
    lawRef: TAX_CREDIT.STARTUP_FUND,
  });

  // 한도 적용 (§30의5① — 증여일 시행본. 고용 분기는 2016.1.1. 이후 증여분부터)
  const giftLimit = startupFundLimit(era, creditInput.startupNewHiresAtLeast10);
  const eligibleAmount = Math.min(aggregatedValue, giftLimit);
  // 한도 초과분 중 신규 증여분만 일반 스트림 이관 (prior 기인분은 과거 신고분 — 이중과세 방지)
  const excessToOrdinary = Math.min(
    aggregatedValue - eligibleAmount,
    specialItemsValue,
  );
  if (eligibleAmount < aggregatedValue) {
    breakdown.push({
      label: `과세가액 한도 (${eok(giftLimit)}) 적용`,
      amount: eligibleAmount,
      lawRef: TAX_CREDIT.STARTUP_FUND,
      note: `한도 초과분 중 신규 증여분 ${excessToOrdinary.toLocaleString("ko-KR")}원은 일반 스트림으로 이전`,
    });
    warnings.push(
      `창업자금 과세가액 ${eok(giftLimit)} 한도 초과 — 초과분은 일반 증여세 적용 (§30의5①)`,
    );
  }

  // 특례 과세표준 = 한도 내 금액 - 공제 - 재해손실공제(§54) - 감정평가수수료(특례가 맡은 몫)
  breakdown.push({
    label: `창업자금 기본 공제 (${eok(era.deduction)}, §30의5①)`,
    amount: -era.deduction,
    lawRef: TAX_CREDIT.STARTUP_FUND,
  });
  const { taxBase, disasterLoss } = specialTaxBase(eligibleAmount, era.deduction, options.disasterLoss, options.appraisalFee, breakdown, warnings);
  breakdown.push(
    {
      label: "창업자금 특례 과세표준",
      amount: taxBase,
      lawRef: TAX_CREDIT.STARTUP_FUND,
    },
  );

  // 단일세율
  const grossSpecialTax = applyRate(taxBase, era.rate);
  breakdown.push({
    label: `창업자금 특례 산출세액 (과세표준 ${taxBase.toLocaleString("ko-KR")} × ${pct(era.rate)})`,
    amount: grossSpecialTax,
    lawRef: TAX_CREDIT.STARTUP_FUND,
  });

  // 기납부 특례세액 차감 — 상증법 §58 납부세액공제와 ② 한도(§30의5⑬, 별지 제10호의2서식 ㉙). ① 후단은 합산만 정한다
  const prior = specialPriorTaxCredit(
    specialPriors, grossSpecialTax, taxBase, giftDate, (d) => startupFundEraAt(d).deduction, "창업자금", breakdown,
  );

  const finalTax = Math.max(0, grossSpecialTax - prior.credit);
  breakdown.push({
    label: "창업자금 특례 스트림 세액",
    amount: finalTax,
    lawRef: TAX_CREDIT.STARTUP_FUND,
  });

  return {
    aggregatedValue,
    eligibleValue: eligibleAmount,
    taxBase,
    ...feeEcho(options.appraisalFee),
    ...lossEcho(disasterLoss),
    grossSpecialTax,
    ...priorCreditEcho(prior),
    finalTax,
    isEligible: true,
    excessToOrdinary,
    breakdown,
    warnings,
  };
}

/**
 * 가업승계 특례 스트림 계산 (§30의6).
 *
 * 합산: 신규 특례가액 + 과거 특례 prior 가액 — 별지 제10호의2서식 부표 2 ⑦ 「해당 증여일 전에 동일 과세특례를 적용받은
 *   증여재산에 대한 과세가액」(기간 제한 문언 없음)·재산세과-2392(2008.8.22.). §30의6의 준용 항(시행본에 따라 ③·④·⑤ —
 *   §30의5 ⑦~⑫ 또는 ⑧~⑬)은 어느 시행본에도 ① 후단을 담지 않는다 — 합산 근거 조문·기간 제한 여부는 확인 필요.
 * 기납부 차감: 상증법 §58 납부세액공제와 ② 한도(별지 제10호의2서식 ㉙·사전-2024-법규재산-0526 질의2 — gift-special-prior-credit.ts)
 * 한도·공제·세율: 증여일 구간(familyBusinessEraAt)
 *   2008~2014 한도 30억·공제 5억·단일 10% / 2015~2022 한도 100억·5억·과세표준 30억 초과분 20%
 *   2023 영위기간별 300/400/600억·10억·60억 초과분 20% / 2024~ 120억 초과분 20%
 *   2027.7.1.~ 영위 20년 이상, 경영 연수 × 20억(50년 이상 1,000억)
 * 영위 10년 미만은 전 구간 특례 불가(일반 과세 폴백)
 * §69 배제: 호출자(gift-tax.ts)가 처리
 */
export function calcFamilyBusinessStream(
  specialItemsValue: number,
  specialPriors: PriorGift[],
  creditInput: GiftTaxCreditInput,
  giftDate: string,
  donor: SpecialTreatmentDonorArg,
  exclusionPriors: ReadonlyArray<SpecialExclusionPrior>,
  options: SpecialStreamOptions,
): SpecialStreamResult {
  const breakdown: CalculationStep[] = [];
  const warnings: string[] = [];
  const era = familyBusinessEraAt(giftDate);

  // 증여자 요건 (§30의6① — 부모의 범위는 2024.1.1. 전 자체 괄호, 이후 §30의5① 괄호) — 연령 게이트보다 먼저
  const donorIssue = specialTreatmentDonorArgIssue("family_business", donor, giftDate);
  if (donorIssue) return ineligibleStream(donorIssue.reason, donorIssue.warning);

  // 중복 적용 배제 (§30의5⑭·§30의6⑦ — 다른 유형 특례 기록). 과세 기록 행("recorded")은 다시 묻지 않는다(상속 ⑧·⑫가 먼저 막는다)
  const exclusionIssue = donor === "recorded" ? null : specialTreatmentExclusionIssue("family_business", exclusionPriors, giftDate);
  if (exclusionIssue) return ineligibleStream(exclusionIssue.reason, exclusionIssue.warning);

  // 연령 요건 (§30의6① — 수증자 18세·부모 60세)
  const ageIssue = options.ageRequirementRecorded ? null : specialTreatmentAgeIssue("family_business", creditInput, giftDate);
  if (ageIssue) return ineligibleStream(ageIssue.reason, ageIssue.warning);

  // 2027.7.1. 이후 구간은 빈칸을 10년으로 보지 않는다(⑧·⑫가 앞서 막는다 — 직접 호출 대비)
  if (era.yearsRequired && creditInput.familyBusinessYears === undefined) {
    return ineligibleStream(
      "가업 영위기간 미입력 (§30의6①)",
      "가업승계 특례 불가 — 가업 영위기간이 없어 요건과 한도를 정할 수 없습니다 (§30의6①)",
    );
  }
  const businessYears = creditInput.familyBusinessYears ?? 10;
  const minYears = familyBusinessMinYears(era);
  if (businessYears < minYears) {
    // 최소 햇수 미만 특례 불가 — 폴백
    return ineligibleStream(
      `가업 영위기간 ${minYears}년 미만 (§30의6①)`,
      `가업승계 특례 불가 — 가업 영위기간 ${minYears}년 미만 (§30의6①)`,
    );
  }
  const limit = familyBusinessLimit(era, businessYears);

  // 과거 특례분 합산 — 별지 제10호의2서식 부표 2 ⑦(위 함수 주석). 기간 제한 없이 더한다
  const priorSpecialValue = specialPriors.reduce((s, p) => s + p.giftAmount, 0);
  const aggregatedValue = specialItemsValue + priorSpecialValue;

  breakdown.push({
    label: "가업승계 신규 증여가액",
    amount: specialItemsValue,
    lawRef: TAX_CREDIT.FAMILY_BUSINESS,
  });
  if (priorSpecialValue > 0) {
    breakdown.push({
      label: `가업승계 과거 특례 합산 (기 과세특례적용분, ${specialPriors.length}건)`,
      amount: priorSpecialValue,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS,
    });
  }
  breakdown.push({
    label: "가업승계 합산 과세가액",
    amount: aggregatedValue,
    lawRef: TAX_CREDIT.FAMILY_BUSINESS,
  });

  // 한도 적용
  const eligibleAmount = Math.min(aggregatedValue, limit);
  // 한도 초과분 중 신규 증여분만 일반 스트림 이관 (prior 기인분은 과거 신고분 — 이중과세 방지)
  const excessToOrdinary = Math.min(
    aggregatedValue - eligibleAmount,
    specialItemsValue,
  );
  if (eligibleAmount < aggregatedValue) {
    breakdown.push({
      label: era.limitByYears
        ? `가업승계 특례 한도 (${eok(limit)}, 영위 ${businessYears}년)`
        : `가업승계 특례 한도 (${eok(limit)})`,
      amount: eligibleAmount,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS,
      note: `한도 초과분 중 신규 증여분 ${excessToOrdinary.toLocaleString("ko-KR")}원은 일반 스트림으로 이전`,
    });
    warnings.push(
      `가업승계 과세가액 한도 초과 — 초과분은 일반 증여세 적용 (§30의6①)`,
    );
  }

  // 특례 과세표준 = 한도 내 금액 - 공제 - 재해손실공제(§54) - 감정평가수수료(특례가 맡은 몫)
  breakdown.push({
    label: `가업승계 기본 공제 (${eok(era.deduction)}, §30의6①)`,
    amount: -era.deduction,
    lawRef: TAX_CREDIT.FAMILY_BUSINESS,
  });
  const { taxBase, disasterLoss } = specialTaxBase(eligibleAmount, era.deduction, options.disasterLoss, options.appraisalFee, breakdown, warnings);
  breakdown.push(
    {
      label: "가업승계 특례 과세표준",
      amount: taxBase,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS,
    },
  );

  // 문턱 이하 10% / 초과분 20% (2015.1.1. 이후 — 문턱 30억 → 2023 60억 → 2024 120억). 2014년까지는 단일 10%.
  // 세율 구간이 다른 종전 특례분이 섞이면 회차마다 그 증여일 구간 세율 — 부칙 §35①·§38①, 사전-2024-법규재산-0526 질의1
  let grossSpecialTax: number;
  const threshold = era.highRateThreshold;
  let ratePortions: FamilyBusinessRatePortion[] | undefined;
  if (familyBusinessCrossEra(specialPriors, giftDate)) {
    const cross = familyBusinessCrossEraTax(specialPriors, giftDate, taxBase);
    grossSpecialTax = cross.tax;
    ratePortions = cross.portions;
    for (const x of cross.portions) breakdown.push(crossEraPortionStep(x, giftDate));
  } else if (threshold === undefined || era.highRate === undefined || taxBase <= threshold) {
    grossSpecialTax = applyRate(taxBase, era.lowRate);
    breakdown.push({
      label: `가업승계 특례 산출세액 (과세표준 ${taxBase.toLocaleString("ko-KR")} × ${pct(era.lowRate)})`,
      amount: grossSpecialTax,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS,
    });
  } else {
    const lowPart = applyRate(threshold, era.lowRate);
    const excessPart = applyRate(taxBase - threshold, era.highRate);
    grossSpecialTax = lowPart + excessPart;
    breakdown.push(
      {
        label: `가업승계 특례 산출세액 (${eok(threshold)} 이하 ${pct(era.lowRate)}: ${lowPart.toLocaleString("ko-KR")})`,
        amount: lowPart,
        lawRef: TAX_CREDIT.FAMILY_BUSINESS,
      },
      {
        label: `가업승계 특례 산출세액 (${eok(threshold)} 초과 ${pct(era.highRate)}: ${excessPart.toLocaleString("ko-KR")})`,
        amount: excessPart,
        lawRef: TAX_CREDIT.FAMILY_BUSINESS,
      },
    );
  }

  // 기납부 특례세액 차감 — 상증법 §58 납부세액공제와 ② 한도(§30의5⑬ — §30의6⑤ 준용)
  const prior = specialPriorTaxCredit(
    specialPriors, grossSpecialTax, taxBase, giftDate, (d) => familyBusinessEraAt(d).deduction, "가업승계", breakdown,
  );

  const finalTax = Math.max(0, grossSpecialTax - prior.credit);
  breakdown.push({
    label: "가업승계 특례 스트림 세액",
    amount: finalTax,
    lawRef: TAX_CREDIT.FAMILY_BUSINESS,
  });

  return {
    aggregatedValue,
    eligibleValue: eligibleAmount,
    taxBase,
    ...feeEcho(options.appraisalFee),
    ...lossEcho(disasterLoss),
    grossSpecialTax,
    ...(ratePortions ? { ratePortions } : {}),
    ...priorCreditEcho(prior),
    finalTax,
    isEligible: true,
    excessToOrdinary,
    breakdown,
    warnings,
  };
}
