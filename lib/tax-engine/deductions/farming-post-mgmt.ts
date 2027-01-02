/**
 * 영농상속공제 사후관리 추징 (F-7)
 *
 * 법령 (KoreanLaw MCP 검증 2026-05-21):
 *   - 상증법 §18의3④ (5년 내 처분·종사 중단 추징) — 산입액을 "과세가액에 산입하여 상속세를 부과"
 *   - 상증법 §18의3⑥ (조세포탈·회계부정 — 시행령 §16⑨ → §15⑲)
 *   - 상증법 §18의2⑧ 괄호 (행위 기간: 상속개시일 전 10년 ~ 후 5년, 「이하 제18조의3에서 같다」)
 *   - 법률 제19195호 부칙 §8② (2023.1.1. 이후 상속개시분의 2023.1.1. 이후 행위)
 *   - 상증법 §18의3⑦ (사유 발생일 속하는 달 말일 + 6개월 이내 신고)
 *   - 상증령 §16⑥ (정당한 사유 7종)
 *   - 상증령 §16⑦ ("100분의 100" — 과세가액 산입율, 추징세액률 아님)
 *   - 상증령 §16⑧1호 (이자상당액 기준 = "④ 전단에 따라 결정한 상속세액" = marginal 추징세액)
 *
 * 당초 공제적용한도액이 0원이면 「공제받은 금액 없음」 — 추징세액·이자상당액 0원 (사용자 결정 2026-12-26).
 * ⚠️ 추징세액 = 상속세(다시 계산한 과세표준) − 상속세(당초 과세표준) = §26 누진 marginal 재계산.
 *    산입액(공제 전액)을 곧 세액으로 보는 것은 오류(과세가액↔세액 차원 혼동, 최고 50%인데 100% 징수).
 *    산입액은 과세가액에 더하므로 §24 한도도 다시 계산한다(`recalcAfterAddback`).
 *    종사 중단·조세포탈·회계부정은 공제 전액, 일부 처분만 처분 비율(`farming-disposal-ratio.ts`).
 * 정수 연산: 이자상당액 BigInt 단일 floor (applyRate 다중 호출 정밀도 손실 회피)
 */

import { NO_RECAPTURE_INTEREST_NOTE } from "../data/recapture-interest-era";
import { recaptureInterestConfirmations } from "../data/recapture-interest-era";
import { recaptureInterestApplies } from "../data/recapture-interest-era";
import { addYears, differenceInDays, isAfter, isBefore, parseISO, subYears, isRealIsoDate } from "../utc-date";
import { monthEndPeriodEnd } from "../civil-period";

import { calcInheritanceGiftTax } from "../inheritance-gift-common";
import { belowTaxBaseMinimumNote, taxBaseMinimumAt } from "../tax-base-minimum";
import { recalcAfterAddback } from "./inheritance-deduction-limit";
import { INH } from "../legal-codes";
import { farmingDisposalAddback } from "./farming-disposal-ratio";
import { excludedPeriodConfirm } from "./postmgmt-excluded-period";
import { excludedPeriodError } from "./postmgmt-excluded-period";
import { excludedPeriodMatters } from "./postmgmt-excluded-period";
import { postMgmtPeriodEnd } from "./postmgmt-excluded-period";
import type {
  CalculationStep,
  FarmingCorporateStockDisposalGround,
  FarmingPostMgmtInput,
  FarmingPostMgmtJustifiedReason,
  FarmingPostMgmtResult,
  FarmingPostMgmtViolation,
} from "../types/inheritance-farming.types";
import { inheritanceDeductionArticles } from "../data/inheritance-deduction-article";
import { farmingDecreeText } from "../data/farming-decree-article";
import { farmingPostMgmtDecree } from "../data/farming-decree-article";
import { shortArticle } from "../data/inheritance-deduction-article";
import { farmingReportArticle } from "../data/inheritance-deduction-article";

// ============================================================
// 정당사유 매칭 — §18의3④ 트랙에만 적용
// ============================================================

const FOURTH_PARA_VIOLATIONS: FarmingPostMgmtViolation[] = [
  "asset_disposed",
  "farming_ceased",
];

function isJustifiedReasonApplicable(
  violation: FarmingPostMgmtViolation,
): boolean {
  return FOURTH_PARA_VIOLATIONS.includes(violation);
}

/** §16⑥6호 사유 중 화면에서 요건 충족을 따로 확인받는 것 (§15⑧3호 다목·바목) */
export function farmingStockGroundNeedsProviso(
  ground: FarmingCorporateStockDisposalGround | "" | undefined,
): boolean {
  return ground === "heir_death_succession" || ground === "uniform_capital_decrease";
}

/** 6호 사유를 고르지 않았을 때의 문구 (화면·스키마 공용) */
export const FARMING_STOCK_GROUND_REQUIRED = "가목·나목 중 어느 경우인지 선택하세요.";

type JustifiedReasonInput = Pick<
  FarmingPostMgmtInput,
  "violation" | "justifiedReason" | "maintainsMajorShareholder" | "corporateStockDisposalGround" | "disposalGroundProvisoMet"
>;

/** 상증칙 §6 단서의 어순이 바뀐 개정(기획재정부령 제557호) — 부칙 §2: 이 날 이후 상속개시분부터 */
export const RULE6_REWORDED_FROM = "2016-03-21";

/**
 * §16⑥7호(부득이한 사유)는 재산 처분에 적용하지 않는다 — 상증칙 §6 단서 「영농상속받은 재산을 처분하는 경우를 제외한다」.
 * 2016.3.21. 이후 어순은 「사유가 종료된 후」의 처분만 제외한다고 읽을 여지가 있어 「확인 필요」를 붙인다(사용자 결정 2027-01-01).
 */
export function isOtherSimilarBarredForDisposal(violation: FarmingPostMgmtViolation): boolean {
  return violation === "asset_disposed";
}

export const RULE6_DISPOSAL_READING_CONFIRM =
  "확인 필요: 「기타 유사 사유」는 상속받은 재산의 처분에 적용하지 않고 추징으로 계산했습니다(상증칙 §6 단서). 2016.3.21. 이후 문언은 「사유가 끝난 뒤의 처분」만 제외한다고 읽을 여지가 있으며, 직접 판단한 해석례는 확인하지 못했습니다.";

/** §16⑥6호 — 「주식등을 처분한 경우」의 가·나목이고, 처분 후에도 상속인이 최대주주등인 경우만 */
function isExemptStockDisposal(input: JustifiedReasonInput): boolean {
  const ground = input.corporateStockDisposalGround;
  return (
    input.violation === "asset_disposed" &&
    input.maintainsMajorShareholder === true &&
    ground !== undefined &&
    ground !== "not_applicable" &&
    (!farmingStockGroundNeedsProviso(ground) || input.disposalGroundProvisoMet === true)
  );
}

function evaluateJustifiedReason(
  input: JustifiedReasonInput,
): FarmingPostMgmtJustifiedReason | undefined {
  if (!isJustifiedReasonApplicable(input.violation)) return undefined;
  if (!input.justifiedReason) return undefined;

  // 6호 법인주식 처분 — 가·나목 + 최대주주 유지
  if (input.justifiedReason === "corporate_stock_disposal") {
    return isExemptStockDisposal(input) ? "corporate_stock_disposal" : undefined;
  }
  if (input.justifiedReason === "other_similar" && isOtherSimilarBarredForDisposal(input.violation)) {
    return undefined;
  }
  // 1~5호·7호 — 단순 면제
  return input.justifiedReason;
}

/** §18의3④ 5년 사후관리기간 경과 — 만료일(상속개시일 + 5년 + 뺀 날수) 다음날부터 */
function isAfterManagementPeriod(
  input: Pick<FarmingPostMgmtInput, "inheritanceStartDate" | "violationDate" | "excludedPeriods">,
): boolean {
  const { end } = postMgmtPeriodEnd(input.inheritanceStartDate, input.excludedPeriods);
  return end !== "" && input.violationDate > end;
}

/**
 * 처분 비율이 결과를 바꾸는가 — 아니면 두 가액을 묻지 않는다(화면·스키마 공용).
 * 아래 `calcFarmingPostMgmt`가 가액을 쓰기 전에 0원으로 돌려주는 경우(5년 경과 · 정당사유 · 당초 한도액 0원)와 같다.
 */
export function needsFarmingDisposalValues(
  input: JustifiedReasonInput & Pick<FarmingPostMgmtInput, "violationDate" | "inheritanceStartDate" | "excludedPeriods">,
  zeroDeductionLimit: boolean,
): boolean {
  if (input.violation !== "asset_disposed" || zeroDeductionLimit) return false;
  if (evaluateJustifiedReason(input)) return false;
  const datesFilled = input.inheritanceStartDate.length === 10 && input.violationDate.length === 10;
  return !(datesFilled && isAfterManagementPeriod(input));
}

/**
 * 날짜 앞뒤 검증 (화면·스키마 공용). 같은 날은 허용한다.
 * 행위일은 조세포탈·회계부정 사유에서만 본다 — 그때 `violationDate`는 형 확정일이다.
 */
export function farmingPostMgmtDateError(
  input: Pick<FarmingPostMgmtInput, "violation" | "violationDate" | "actDate" | "inheritanceStartDate" | "filingDeadline" | "excludedPeriods">,
): string | undefined {
  const { violationDate, actDate, inheritanceStartDate, filingDeadline } = input;
  // 옛 저장 자료에 「…-00」이 있을 수 있다(2027-01-02 전 날짜 칸) — 달력에 없는 날짜로는 계산하지 않는다
  const dates = [violationDate, inheritanceStartDate, filingDeadline, isJustifiedReasonApplicable(input.violation) ? undefined : actDate];
  if (dates.some((d) => d?.length === 10 && !isRealIsoDate(d))) return "날짜를 확인하세요. 달력에 없는 날짜가 있습니다.";
  const before = (a: string | undefined, b: string | undefined) =>
    a?.length === 10 && b?.length === 10 && a < b;
  if (before(violationDate, inheritanceStartDate)) return "위반일은 상속개시일보다 앞설 수 없습니다.";
  if (before(filingDeadline, inheritanceStartDate)) return "신고기한은 상속개시일보다 앞설 수 없습니다.";
  if (!isJustifiedReasonApplicable(input.violation) && before(violationDate, actDate)) {
    return "형 확정일은 행위일보다 앞설 수 없습니다.";
  }
  if (isJustifiedReasonApplicable(input.violation)) {
    return excludedPeriodError(input.excludedPeriods, inheritanceStartDate);
  }
  return undefined;
}

const JUSTIFIED_REASON_LABEL: Record<FarmingPostMgmtJustifiedReason, string> = {
  heir_death: "상속인 사망 (§16⑥1호)",
  overseas_relocation: "해외이주 (§16⑥2호)",
  expropriation: "공익사업 수용·협의매수 (§16⑥3호)",
  government_transfer: "국가·지자체 양도·증여 (§16⑥4호)",
  land_exchange: "영농상 농지 교환·분합·대토 (§16⑥5호)",
  corporate_stock_disposal: "법인주식 처분 + 최대주주 유지 (§16⑥6호)",
  other_similar: "재정경제부령 유사 사유 (§16⑥7호)",
};

/** 처분·종사중단의 조문은 상속개시일 시행본 — 조세포탈·회계부정은 2023.1.1. 이후 상속에만 있다 */
function violationLabel(violation: FarmingPostMgmtViolation, inheritanceStartDate: string): string {
  const articles = inheritanceDeductionArticles(inheritanceStartDate);
  const labels: Record<FarmingPostMgmtViolation, string> = {
    asset_disposed: `영농상속재산 처분 (${shortArticle(articles.farmingDisposal)})`,
    farming_ceased: `영농 종사 중단 (${shortArticle(articles.farmingCeased)})`,
    tax_fraud_conviction: "조세포탈 형 확정 (§18의3⑥2호 + §15⑲1호)",
    accounting_fraud: "회계부정 형 확정 (§18의3⑥2호 + §15⑲2호)",
  };
  return labels[violation];
}

// ============================================================
// 조세포탈·회계부정 — 행위일 대상 판정 (§18의3⑥ 트랙)
// ============================================================

/** 법률 제19195호 부칙 §8② — 상속개시일·행위일 모두 이 날 이후 */
export const FRAUD_TRACK_FROM = "2023-01-01";

const FRAUD_EXCLUDED_NOTE: Record<NonNullable<FarmingPostMgmtResult["fraudActExcluded"]>, string> = {
  inheritance_before_2023: `2023.1.1. 전 상속개시분 (${INH.FARMING_FRAUD_START_ADDENDA})`,
  act_before_2023: `2023.1.1. 전 행위 (${INH.FARMING_FRAUD_START_ADDENDA})`,
  outside_window: `행위일이 상속개시일 전 10년 ~ 상속개시일부터 5년 밖 (${INH.FARMING_FRAUD_ACT_WINDOW} 괄호 — 제18조의3에서도 같다)`,
};

/** 기간의 경계일은 기간 안이다 (④ 5년 게이트와 같은 규칙) */
function evaluateFraudAct(
  inheritanceStartDate: string,
  actDate: string,
): FarmingPostMgmtResult["fraudActExcluded"] {
  const from = parseISO(FRAUD_TRACK_FROM);
  const start = parseISO(inheritanceStartDate);
  const act = parseISO(actDate);
  if (isBefore(start, from)) return "inheritance_before_2023";
  if (isBefore(act, from)) return "act_before_2023";
  if (isBefore(act, subYears(start, 10)) || isAfter(act, addYears(start, 5))) return "outside_window";
  return undefined;
}

// ============================================================
// 이자상당액 — BigInt 단일 floor
// ============================================================

const RATE_SCALE = 1_000_000_000n;  // 1e9 — 이자율 소수점 9자리까지

function calcInterestAmount(
  determinedTax: number,
  days: number,
  interestRate: number,
): number {
  if (determinedTax <= 0 || days <= 0 || interestRate <= 0) return 0;
  // BigInt 곱셈 후 단일 floor — 정밀도 손실 회피
  // interestAmount = floor(determinedTax × days × interestRate / 365)
  // = floor(determinedTax × days × round(rate × 1e9) / (365 × 1e9))
  const rateScaled = BigInt(Math.round(interestRate * Number(RATE_SCALE)));
  const numerator =
    BigInt(determinedTax) * BigInt(days) * rateScaled;
  const denominator = BigInt(365) * RATE_SCALE;
  const result = numerator / denominator;
  return Number(result);
}

// ============================================================
// 신고기한 §18의3⑦ — 사유 발생일 속하는 달 말일 + 6개월
// ============================================================

function calcReportDeadline(violationDate: string): string {
  const date = parseISO(violationDate);
  // 말일 다음날부터 6개월 = 만료 월의 말일 (민법 §157·§160①)
  const deadline = monthEndPeriodEnd(date, 6);
  // YYYY-MM-DD 직렬화
  return deadline.toISOString().slice(0, 10);
}

// ============================================================
// 메인 — calcFarmingPostMgmt
// ============================================================

export function calcFarmingPostMgmt(
  originalDeduction: number,
  input: FarmingPostMgmtInput,
): FarmingPostMgmtResult {
  const safeOriginal = Math.max(0, originalDeduction);
  const reportDeadline = calcReportDeadline(input.violationDate);
  const articles = inheritanceDeductionArticles(input.inheritanceStartDate);
  const postMgmt = shortArticle(articles.farmingPostMgmt);
  const reportArticle = farmingReportArticle(input.inheritanceStartDate, input.violationDate);

  const decree = farmingPostMgmtDecree(input.inheritanceStartDate);
  /** 근거 번호는 현행으로 적고 상속개시일 시행본 번호로 바꾼다 */
  const dated = (step: CalculationStep): CalculationStep => ({
    ...step,
    label: farmingDecreeText(step.label, input.inheritanceStartDate),
    ...(step.note && { note: farmingDecreeText(step.note, input.inheritanceStartDate) }),
  });

  // 일수 — 신고기한 다음날부터 위반일까지 (위반일 포함).
  //   differenceInDays(위반일, 신고기한)이 곧 그 일수 (신고기한 자체는 제외, 다음날=1일차).
  //   가업 §18의2 daysFromFilingToViolation과 동일 관행. 종전 addDays(+1) 후 differenceInDays는
  //   첫날을 이중 배제해 1일 과소였음 (M-9).
  const interestDays = Math.max(
    0,
    differenceInDays(parseISO(input.violationDate), parseISO(input.filingDeadline)),
  );

  // §18의3④ 5년 사후관리기간 — ④ 트랙(처분·종사중단)만. 5년 경과 후 위반 → 무추징.
  //   §18의3⑥ 트랙(조세포탈·회계부정 형 확정)은 형 확정일이 아니라 행위일로 판정한다 (아래).
  const period = isJustifiedReasonApplicable(input.violation)
    ? postMgmtPeriodEnd(input.inheritanceStartDate, input.excludedPeriods)
    : undefined;
  const periodFields = period && period.excludedDays > 0 ? { managementPeriod: period } : {};
  const periodConfirmations =
    period && excludedPeriodMatters(input.inheritanceStartDate, input.violationDate, period)
      ? [excludedPeriodConfirm("영농", period)]
      : [];
  if (period && isAfterManagementPeriod(input)) {
    return {
      recaptureRequired: false,
      outsideManagementPeriod: true,
      ...periodFields,
      ...(periodConfirmations.length > 0 ? { confirmationNeeded: periodConfirmations } : {}),
      taxableAmountAddback: 0,
      recaptureAmount: 0,
      interestAmount: 0,
      totalRecapture: 0,
      reportDeadline,
      interestDays,
      breakdown: [
        {
          label: `위반 사유: ${violationLabel(input.violation, input.inheritanceStartDate)}`,
          amount: 0,
        },
        {
          label: "사후관리기간(5년) 경과 — 추징 대상 아님",
          amount: 0,
          note:
            period.excludedDays > 0
              ? `상속개시일 ${input.inheritanceStartDate} + 5년 + 뺀 ${period.excludedDays.toLocaleString("ko-KR")}일 = 만료일 ${period.end} < 위반일 ${input.violationDate} (${articles.farmingPostMgmt} · ${INH.FARMING_PERIOD_RULING})`
              : `상속개시일 ${input.inheritanceStartDate} + 5년 < 위반일 ${input.violationDate} (${articles.farmingPostMgmt})`,
        },
        { label: "추징세액", amount: 0 },
        { label: "이자상당액", amount: 0 },
      ],
    };
  }

  // §18의3⑥ 트랙 — 행위일이 없으면 추징도 「대상 아님」도 낼 수 없다
  if (!isJustifiedReasonApplicable(input.violation)) {
    if (!input.actDate) throw new Error("조세포탈·회계부정 추징에는 행위일(actDate)이 필요합니다.");
    const fraudActExcluded = evaluateFraudAct(input.inheritanceStartDate, input.actDate);
    if (fraudActExcluded) {
      return {
        recaptureRequired: false,
        fraudActExcluded,
        taxableAmountAddback: 0,
        recaptureAmount: 0,
        interestAmount: 0,
        totalRecapture: 0,
        reportDeadline,
        interestDays,
        breakdown: [
          { label: `위반 사유: ${violationLabel(input.violation, input.inheritanceStartDate)}`, amount: 0 },
          {
            label: "추징 대상 행위 아님",
            amount: 0,
            note: `상속개시일 ${input.inheritanceStartDate} · 행위일 ${input.actDate} — ${FRAUD_EXCLUDED_NOTE[fraudActExcluded]}`,
          },
          { label: "추징세액", amount: 0 },
          { label: "이자상당액", amount: 0 },
        ],
      };
    }
  }

  // 정당사유 매칭 — §18의3④ 트랙만
  const exemptedBy = evaluateJustifiedReason(input);
  if (exemptedBy) {
    return {
      recaptureRequired: false,
      exemptedBy,
      taxableAmountAddback: 0,
      recaptureAmount: 0,
      interestAmount: 0,
      totalRecapture: 0,
      reportDeadline,
      interestDays,
      breakdown: [
        {
          label: `위반 사유: ${violationLabel(input.violation, input.inheritanceStartDate)}`,
          amount: 0,
        },
        dated({
          label: `면제 적용: ${JUSTIFIED_REASON_LABEL[exemptedBy]}`,
          amount: 0,
          note: "정당한 사유 인정 (시행령 §16⑥)",
        }),
        { label: "추징세액", amount: 0 },
        { label: "이자상당액", amount: 0 },
      ],
    };
  }

  if (input.originalReturn.deductionLimit === 0) {
    return {
      recaptureRequired: false,
      noDeductionBenefit: true,
      taxableAmountAddback: 0,
      recaptureAmount: 0,
      interestAmount: 0,
      totalRecapture: 0,
      reportDeadline,
      interestDays,
      breakdown: [
        { label: `위반 사유: ${violationLabel(input.violation, input.inheritanceStartDate)}`, amount: 0 },
        { label: "당초 공제적용한도액 0원 — 공제받은 금액 없음", amount: 0 },
        { label: "추징세액", amount: 0 },
        { label: "이자상당액", amount: 0 },
      ],
    };
  }

  // 추징 적용 — 과세가액 산입 후 상속세 재계산 증가분 (§18의3④ 전단, C-2 동형)
  //   ① 산입액 = 공제액 × 100%(§16⑦). 일부 처분(④1호)은 처분한 재산가액의 비율만큼(부표 6 ㉖).
  //   ② 산입액을 과세가액에 더하고 §24 한도를 다시 계산한 과세표준으로 상속세를 구한다.
  //   ③ 추징세액 = 상속세(다시 계산한 과세표준) − 상속세(당초 과세표준) = §26 누진 marginal.
  const isDisposal = input.violation === "asset_disposed";
  const taxableAmountAddback = isDisposal
    ? farmingDisposalAddback(safeOriginal, input.disposedFarmingAssetValue, input.totalFarmingAssetValue)
    : safeOriginal;
  const recalculation = recalcAfterAddback(input.originalReturn, taxableAmountAddback);
  const safeBase = recalculation.originalTaxBase;
  //   §25② 과세최저한 — 과세표준이 최저한 미만이면 상속세 0. 당초 과세표준이 미만이면 증가분 = 상속세(다시 계산한 과세표준) − 0.
  const taxBaseMinimum = taxBaseMinimumAt(input.inheritanceStartDate);
  const taxAt = (base: number) => (base < taxBaseMinimum ? 0 : calcInheritanceGiftTax(base));
  const recaptureAmount = Math.max(0, taxAt(recalculation.taxBaseAfter) - taxAt(safeBase));
  // 이자상당액 기준세액 = 재계산 증가분(§16⑧1호 "④ 전단에 따라 결정한 상속세액")
  const interestApplies = recaptureInterestApplies(input.violationDate);
  const interestAmount = interestApplies ? calcInterestAmount(recaptureAmount, interestDays, input.interestRate) : 0;
  const rule6Reading =
    input.justifiedReason === "other_similar" &&
    isOtherSimilarBarredForDisposal(input.violation) &&
    input.inheritanceStartDate >= RULE6_REWORDED_FROM;
  const confirmations = [
    ...periodConfirmations,
    ...(recaptureAmount > 0
      ? [
          ...(rule6Reading ? [RULE6_DISPOSAL_READING_CONFIRM] : []),
          ...recaptureInterestConfirmations(input.violationDate, input.inheritanceStartDate),
        ]
      : []),
  ];
  const totalRecapture = recaptureAmount + interestAmount;

  const breakdown: CalculationStep[] = [
    {
      label: `위반 사유: ${violationLabel(input.violation, input.inheritanceStartDate)}`,
      amount: 0,
    },
  ];

  if (period && periodConfirmations.length > 0) {
    breakdown.push({
      label: `사후관리 만료일 (5년 + 뺀 ${period.excludedDays.toLocaleString("ko-KR")}일 · ${INH.FARMING_PERIOD_RULING})`,
      amount: 0,
      note: period.end,
    });
  }

  // §18의3⑥ 트랙은 정당사유 미적용 안내
  if (!isJustifiedReasonApplicable(input.violation) && input.justifiedReason) {
    breakdown.push({
      label: `정당사유 미적용 — §18의3⑥ 트랙 (조세포탈·회계부정)`,
      amount: 0,
      note: `§16⑥ 정당사유는 ${postMgmt} 위반에만 적용`,
    });
  } else if (input.justifiedReason === "other_similar" && isOtherSimilarBarredForDisposal(input.violation)) {
    breakdown.push({
      label: "§16⑥7호는 재산 처분에 적용되지 않아 추징",
      amount: 0,
      note: `${INH.FARMING_UNAVOIDABLE_REASON_RULE} 단서 — 상속받은 재산을 처분하는 경우는 부득이한 사유에서 제외`,
    });
  } else if (input.justifiedReason === "corporate_stock_disposal") {
    // 여기까지 왔으면 6호가 부적용이다 — 이유를 나눠 적는다
    breakdown.push(
      input.violation !== "asset_disposed"
        ? { label: "§16⑥6호는 주식 처분에만 적용 — 영농 종사 중단은 추징", amount: 0 }
        : input.maintainsMajorShareholder !== true
          ? {
              label: "법인주식 처분 정당사유 부적용 — 최대주주 미유지",
              amount: 0,
              note: "§16⑥6호 단서 — 최대주주 지위 유지 시만 면제",
            }
          : {
              label: "§16⑥6호 가·나목에 해당하지 않아 추징",
              amount: 0,
              note: farmingStockGroundNeedsProviso(input.corporateStockDisposalGround)
                ? "선택한 나목 사유의 요건 확인이 없습니다 (§15⑧3호)"
                : "가목(물납) 또는 나목(§15⑧3호 각 목)인 처분만 면제",
            },
    );
  }

  // 산입·이자상당액 근거는 트랙마다 다르다 — ④는 법 §18의3④ 전단·령 §16⑦⑧, ⑥2호는 법 §18의3⑥2호·령 §16⑩.
  //   금액은 같다(공제액 전액 산입 · 같은 이자 산식). RO2612 r2-aux-results-03.
  const fraudTrack = !isJustifiedReasonApplicable(input.violation);

  if (fraudTrack) {
    breakdown.push({ label: "조세포탈·회계부정 행위일", amount: 0, note: input.actDate });
  }

  breakdown.push({ label: "공제받은 영농상속공제액", amount: safeOriginal });
  if (isDisposal) {
    breakdown.push(
      { label: "영농상속받은 재산가액 (상속개시일 현재 평가액)", amount: input.totalFarmingAssetValue! },
      { label: "처분한 재산가액 (상속개시일 현재 평가액)", amount: input.disposedFarmingAssetValue! },
    );
  }
  breakdown.push(
    {
      label: fraudTrack
        ? `상속세 과세가액 산입액 (${INH.FARMING_FRAUD_RECAPTURE} — 공제금액 전액)`
        : isDisposal
          ? `상속세 과세가액 산입액 (${postMgmt} 전단·${decree.rate} 100% × 처분 비율)`
          : `상속세 과세가액 산입액 (${postMgmt} 전단·${decree.rate} 100%)`,
      amount: taxableAmountAddback,
      ...(isDisposal
        ? { note: "공제액 중 영농상속받은 재산가액에서 처분한 재산가액이 차지하는 비율만큼, 원 미만 절사 (상증칙 별지 제9호서식 부표 6 ㉖ · 기본통칙 18의3-16…1②)" }
        : {}),
    },
    {
      label: "당초 과세표준",
      amount: safeBase,
      // 화면 산식 상세는 0원 금액을 비워 두므로 note로 적는다 (한도에 걸린 사건은 당초 과세표준이 0인 경우가 흔하다)
      ...(safeBase === 0 ? { note: "0원" } : {}),
      ...(safeBase > 0 && safeBase < taxBaseMinimum
        ? { lawRef: INH.TAX_BASE_MINIMUM, note: `${belowTaxBaseMinimumNote(safeBase, taxBaseMinimum)} — 당초 상속세 0원` }
        : {}),
    },
    {
      label: "산입 후 상속세 과세가액 = 당초 과세가액 + 산입액",
      amount: recalculation.estateValueAfter,
    },
    {
      label: "다시 계산한 §24 공제 한도 = 산입 후 과세가액 − §24 각 호 차감액(당초 판정)",
      amount: recalculation.deductionLimitAfter,
      lawRef: INH.DEDUCTION_LIMIT,
      note: `§24 각 호 차감액 ${(input.originalReturn.taxableEstateValue - input.originalReturn.deductionLimit).toLocaleString("ko-KR")}원`,
    },
    {
      label: "다시 계산한 과세표준 = 산입 후 과세가액 − 공제액(다시 계산한 한도 적용) − 감정평가수수료 공제액",
      amount: recalculation.taxBaseAfter,
      ...(recalculation.taxBaseAfter === 0 ? { note: "0원" } : {}),
    },
    {
      label: "추징세액 = 상속세(다시 계산한 과세표준) − 상속세(당초 과세표준)",
      amount: recaptureAmount,
      lawRef: fraudTrack ? INH.FARMING_FRAUD_RECAPTURE : articles.farmingPostMgmt,
    },
    ...(interestApplies
      ? [
      {
        label: `이자상당액 산정 일수 (신고기한+1 ~ 위반일)`,
        amount: interestDays,
        note: `${input.filingDeadline} + 1일 ~ ${input.violationDate}`,
      },
      {
        // 🔴 G-19: 국세기본법 제43조는 「과세표준신고의 관할」이고 제43조의3은 없다.
        label: `이자율 (국세기본법 시행령 §43의3② 본문 → 시행규칙 §19의3)`,
        amount: 0,
        note: `${(input.interestRate * 100).toFixed(3)}% (사용자 입력)`,
      },
      {
        label: "이자상당액 = 추징세액 × 일수 × (이자율) / (365)",
        amount: interestAmount,
        lawRef: fraudTrack ? INH.FARMING_FRAUD_INTEREST : decree.interest,
      },
        ]
      : [{ label: "이자상당액", amount: 0, note: NO_RECAPTURE_INTEREST_NOTE }]),
    {
      label: "총 추징액 (세액 + 이자)",
      amount: totalRecapture,
    },
    {
      label: reportArticle ? `신고기한 (${shortArticle(reportArticle)})` : "신고기한",
      amount: 0,
      note: `${reportDeadline} (사유 발생 월 말일 + 6개월)`,
    },
  );

  return {
    recaptureRequired: true,
    taxableAmountAddback,
    recaptureAmount,
    recalculation,
    interestAmount,
    ...periodFields,
    ...(interestApplies ? {} : { interestNotApplicable: true as const }),
    ...(confirmations.length > 0 ? { confirmationNeeded: confirmations } : {}),
    totalRecapture,
    reportDeadline,
    interestDays,
    breakdown: breakdown.map(dated),
  };
}
