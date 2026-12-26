/**
 * 증여세 가산세·분납 — 서식(신고)별 산정 (RO2612 서식 대조, 사용자 결정 2026-12-08)
 *
 * ## 전제 — 한 계산에 신고서가 둘 이상 있을 수 있다
 *
 * 증여세 신고서는 서식마다 따로다 — 일반분은 별지 제10호, 조특법 §30의5·§30의6 특례분은 제10호의2
 * (「…경우에만 사용」, 한도 초과분은 제10호), 합산배제분은 §55① 호별 과세표준이 따로다. 이 엔진은 한 계산에서
 * 그 스트림들을 함께 계산하므로(gift-tax.ts · gift-tax-two-stream.ts) **가산세는 스트림별 결정세액에 스트림별로**
 * 산정하고(신고불성실 국기법 §47의2·§47의3 — 각각 floor 후 합), 결정세액(finalTax)은 바꾸지 않는다.
 *
 * ## 분납 — 합계 기준 유지, 가산세는 분납 대상이 아니다
 *
 * 분납 기준은 결정세액(가산세 제외)이고 가산세는 전액 신고납부한다(사용자 확인 — §70②는 「제1항에 따라
 * 납부할 금액」이라고만 하며 서식 단위를 정하지 않아 합계 기준을 유지한다).
 * 단 2019.1.1. 이후 명의신탁 의제분(`nominee_trust`)은 **실제소유자**가 납세의무자(상증법 §4의2②)라
 * 수증자 몫과 합칠 수 없다 — 가산세·분납 모두 따로 산정하고, 그 몫의 분납은 그 몫 결정세액 기준이다.
 *
 * ## 서식별로 나눌 수 없는 입력 — 자동 안분 금지, 병존이면 차단
 *
 * 과소신고 당초 신고세액·부정행위분, 납부지연 미납세액·납부기한·납부일, 분납 희망액은 계산 단위 하나의 값이라
 * 스트림에 나눌 근거가 없다. 병존일 때 입력하면 ⑧(`gift-tax-form-validate.ts`)·⑩(`gift-tax-input-refine.ts`)·
 * 이 엔진이 같은 술어(`giftPenaltyStreamInputIssue`)로 거부한다. 기한 내 신고·무신고·기한후신고·최대 분납은
 * 스트림 결정세액만으로 계산되므로 허용한다.
 *
 * 신고기한이 스트림마다 다른 조합(§68① 단서 — §45의3·§45의5 신고기한, §41의3·§41의5 정산 신고기한)은
 * 입력(`statutoryDeadline`)이 하나뿐이라 기한후신고(감면 구간이 기한에 달림)에서 차단한다.
 * 일반분 기한을 빌려 쓰지 않는다.
 */
import { GIFT } from "./legal-codes";
import { calcInstallmentSplit } from "./credits/installment-split";
import type { InstallmentSplitResult } from "./credits/installment-split";
import {
  calcInheritanceGiftFilingPenalty,
  calcInheritanceGiftLatePayment,
  inheritanceGiftPenaltyNotices,
} from "./inheritance-gift-penalty";
import type { FilingPenaltyEra } from "./inheritance-gift-penalty-era";
import type {
  InheritanceGiftLatePaymentResult,
  InheritanceGiftPenaltyInput,
  InheritanceGiftPenaltyResult,
} from "./inheritance-gift-penalty";
import { calcAggregationExcludedStream } from "./gift-aggregation-excluded-stream";
import type { AggregationExcludedStreamResult } from "./gift-aggregation-excluded-stream";
import { filingDeadlineIsoFrom } from "./inheritance-gift-filing-era";
import { isNomineeGeneralStreamFiling, isPreAmendmentNomineeDate } from "./gift-nominee-trust-era";
import { resolveSpecialAndOrdinaryStreams } from "./gift-special-stream-spill";
import type { SpecialExclusionPrior } from "./gift-special-exclusion-gate";
import { TaxCalculationError, TaxErrorCode } from "./tax-errors";
import type { EstateItem, GiftTaxCreditInput, GiftTaxInput } from "./types/inheritance-gift.types";
import type { PriorGift } from "./types/inheritance-prior-gift.types";
import type { GiftDonorRelation } from "./types/inheritance-gift.types";
import type { TaxBracket } from "./types";

export type GiftPenaltyStreamKey = "ordinary" | "special" | "aggregation_excluded" | "nominee_trust";

const KEY_ORDER: GiftPenaltyStreamKey[] = ["ordinary", "special", "aggregation_excluded", "nominee_trust"];

export const GIFT_PENALTY_STREAM_LABELS: Record<GiftPenaltyStreamKey, string> = {
  ordinary: "일반분 (별지 제10호서식)",
  special: "조특법 특례분 (별지 제10호의2서식)",
  aggregation_excluded: "합산배제증여재산분 (§55① 호별 과세표준)",
  nominee_trust: `명의신탁 의제분 (실제소유자 납부, ${GIFT.NOMINEE_TRUST_TAXPAYER})`,
};

/** 몫별 분납 echo — 명의신탁 몫에만 붙는다(나머지는 합계 기준 분납) */
export interface GiftPenaltyStreamInstallment {
  eligible: boolean;
  applied: boolean;
  maxSplitAmount: number;
  splitAmount: number;
  /** 1차 납부(가산세 제외) = 그 몫 결정세액 − 분납액 */
  firstPayment: number;
}

/** 스트림(신고서) 한 몫의 결정세액·가산세 */
export interface GiftPenaltyStreamShare {
  key: GiftPenaltyStreamKey;
  label: string;
  /** 그 스트림 결정세액 — 합은 결과 finalTax와 같다 */
  finalTax: number;
  /** 신고불성실가산세 (§47의2·§47의3) — 그 스트림 결정세액 기준 */
  filingPenalty: number;
  /** 납부지연가산세 (§47의4) — 병존이면 납부지연 입력이 차단되므로 항상 0 */
  latePaymentPenalty: number;
  totalPenalty: number;
  filingPenaltyDetail?: InheritanceGiftPenaltyResult;
  /** 명의신탁 몫만 — 그 몫 결정세액 기준 분납(§70② · 시행령 §66②) */
  installment?: GiftPenaltyStreamInstallment;
}

/** 스트림별 결정세액 — 존재하는 스트림만 값을 가진다 */
export type GiftStreamTaxes = Partial<Record<GiftPenaltyStreamKey, number>>;

type StreamItem = Pick<
  EstateItem,
  "isAggregationExcludedGift" | "aggregationExcludedClass" | "isSpecialTreatmentAsset"
>;

/** 병존 판정이 읽는 입력 — 특례가 있으면 엔진과 같은 평가·한도 계산(`gift-special-stream-spill.ts`)에 쓰인다 */
export interface GiftStreamKeyFacts {
  giftDate: string;
  giftItems: ReadonlyArray<StreamItem>;
  specialTreatment?: "startup" | "family_business";
  /** 특례 한도 판정용 — 특례 prior(기간무관 합산)·창업자금 투자 완료·고용·가업 영위기간 */
  priorGiftsWithin10Years?: ReadonlyArray<PriorGift>;
  creditInput?: GiftTaxCreditInput;
  /** 특례 증여자 요건(§30의5①·§30의6①) — 특례 적격이 스트림 존재를 정한다(엔진과 같은 사실) */
  donor: GiftDonorRelation;
  /** 상증법 §57① 단서 — donor가 grandparent일 때만 읽는다 */
  isSubstituteGift?: boolean;
  /**
   * §30의5⑭·§30의6⑦ 중복 적용 배제 판정용 — 동시증여는 모든 건의 특례 사전증여 행 합집합(엔진 gift-simultaneous.ts와 같은 값).
   * 없으면 priorGiftsWithin10Years(단건은 그 건 목록이 곧 합집합이다).
   */
  specialExclusionPriors?: ReadonlyArray<SpecialExclusionPrior>;
}

/** 가산세·분납 게이트가 읽는 입력 — GiftTaxInput의 부분 집합(⑧은 폼에서, ⑩은 Zod 출력에서 같은 모양으로 만든다) */
export interface GiftStreamGateFacts extends GiftStreamKeyFacts {
  filingPenalty?: Pick<
    InheritanceGiftPenaltyInput,
    | "filingStatus"
    | "statutoryDeadline"
    | "isUnderReported"
    | "originalFiledTax"
    | "fraudulentPortion"
    | "unpaidTax"
  >;
  applyInstallmentSplit?: boolean;
  requestedSplitAmount?: number;
}

const NOMINEE_AMENDMENT_FROM = "2019-01-01";

/** 2019.1.1. 이후 의제분 명의신탁 항목인가 — 납세의무자가 실제소유자(§4의2②)라 수증자 몫과 분리한다 */
export function isSeparatelyTaxedNomineeItem(item: StreamItem, giftDate: string): boolean {
  return (
    item.isAggregationExcludedGift === true &&
    item.aggregationExcludedClass === "nominee_trust" &&
    giftDate >= NOMINEE_AMENDMENT_FROM &&
    !isPreAmendmentNomineeDate(giftDate)
  );
}

/**
 * 입력에서 읽은 스트림(신고서) 구성 — ⑧·⑩의 병존 판정에 쓴다.
 *
 * 특례(조특법 §30의5·§30의6)가 선택돼 있으면 엔진과 같은 함수로 평가·한도를 계산해 일반 스트림 존재를 정한다
 * (`resolveSpecialAndOrdinaryStreams`) — 특례 1건이라도 사업무관자산 비율분·한도 초과 신규분은 일반 스트림이 되고,
 * 특례 미적격이면 특례 스트림이 없다. 평가가 실패하면(엔진도 같은 입력으로 실패) 귀속 표시만으로 보수적으로 판정한다
 * (병존으로 더 많이 막는 쪽이라 UI 통과 ↔ 엔진 거부 모순은 생기지 않는다).
 */
export function detectGiftPenaltyStreamKeys(f: GiftStreamKeyFacts): GiftPenaltyStreamKey[] {
  // 2004.1.1.~2018.12.31. 의제분 명의신탁만의 신고 — 합산배제가 아니라 일반 스트림 하나
  if (isNomineeGeneralStreamFiling([...f.giftItems], f.giftDate)) return ["ordinary"];
  const nonExcluded = f.giftItems.filter((i) => i.isAggregationExcludedGift !== true);
  const excluded = f.giftItems.filter((i) => i.isAggregationExcludedGift === true);
  const keys = new Set<GiftPenaltyStreamKey>();
  if (nonExcluded.length > 0) {
    const exact = f.specialTreatment
      ? resolveSpecialAndOrdinaryStreams({
          giftDate: f.giftDate,
          giftItems: f.giftItems as ReadonlyArray<EstateItem>,
          priorGiftsWithin10Years: f.priorGiftsWithin10Years,
          creditInput: { isFiledOnTime: true, ...f.creditInput, specialTreatment: f.specialTreatment },
          donor: { donor: f.donor, isSubstituteGift: f.isSubstituteGift },
          specialExclusionPriors: f.specialExclusionPriors ?? f.priorGiftsWithin10Years ?? [],
        })
      : null;
    if (exact) {
      if (exact.special) keys.add("special");
      if (exact.ordinary) keys.add("ordinary");
    } else if (!f.specialTreatment) {
      keys.add("ordinary");
    } else if (nonExcluded.length === 1) {
      keys.add("special"); // 자산 1건은 전체가 특례 귀속(partitionGiftItems)
    } else {
      if (nonExcluded.some((i) => i.isSpecialTreatmentAsset === true)) keys.add("special");
      if (nonExcluded.some((i) => i.isSpecialTreatmentAsset !== true)) keys.add("ordinary");
    }
  }
  if (excluded.some((i) => !isSeparatelyTaxedNomineeItem(i, f.giftDate))) keys.add("aggregation_excluded");
  if (excluded.some((i) => isSeparatelyTaxedNomineeItem(i, f.giftDate))) keys.add("nominee_trust");
  return KEY_ORDER.filter((k) => keys.has(k));
}

const SPLIT_GUIDE = "서식(신고)별로 나눠 계산하세요 (자동 안분 없음).";
const SHORT_LABELS: Record<GiftPenaltyStreamKey, string> = {
  ordinary: "일반분",
  special: "과세특례분",
  aggregation_excluded: "합산배제분",
  nominee_trust: "명의신탁분",
};
/** 실제 병존 스트림을 적은 차단 문구 머리 — 「서식(신고)이 둘 이상」인 이유를 그대로 보인다 */
const coexistHead = (keys: GiftPenaltyStreamKey[]) =>
  `${keys.map((k) => SHORT_LABELS[k]).join("·")}이 한 계산에 함께 있어`;

/**
 * 병존일 때 서식별로 나눌 수 없는 입력이 있으면 차단 사유. 없으면 null.
 * ⑧·⑩·엔진이 모두 이 함수를 쓴다(3중 패턴) — 병존 스트림 목록(`keys`)만 호출부가 정한다.
 */
export function giftPenaltyStreamInputIssueFor(keys: GiftPenaltyStreamKey[], f: GiftStreamGateFacts): string | null {
  if (keys.length < 2) return null;
  const head = coexistHead(keys);
  const fp = f.filingPenalty;
  if (fp) {
    if (
      (fp.filingStatus === "on_time" && fp.isUnderReported === true) ||
      fp.originalFiledTax !== undefined ||
      fp.fraudulentPortion !== undefined
    ) {
      return `${head} 과소신고 가산세(당초 신고세액·부정행위분)를 계산할 수 없습니다. ${SPLIT_GUIDE}`;
    }
    if ((fp.unpaidTax ?? 0) > 0) {
      return `${head} 납부지연가산세(미납세액·납부기한·납부일)를 계산할 수 없습니다. ${SPLIT_GUIDE}`;
    }
    if (fp.filingStatus === "late") {
      const differentDeadline =
        f.giftItems.some((i) => i.isAggregationExcludedGift === true && i.aggregationExcludedClass === "deemed_profit") ||
        (!!fp.statutoryDeadline && fp.statutoryDeadline !== filingDeadlineIsoFrom(f.giftDate, 3));
      if (differentDeadline) {
        return `${head} 신고기한이 서식마다 다를 수 있는 건(${GIFT.FILING_DEADLINE_PROVISO} — §45의3·§45의5는 법인세 신고기한, §41의3·§41의5는 정산 신고기한 기준)은 기한후신고 가산세를 계산할 수 없습니다. ${SPLIT_GUIDE}`;
      }
    }
  }
  if (f.applyInstallmentSplit === true && (f.requestedSplitAmount ?? 0) > 0) {
    return `${head} 분납 희망액을 서식별로 정할 수 없습니다. 희망액을 비우면 최대 분납액으로 계산합니다. ${SPLIT_GUIDE}`;
  }
  return null;
}

/** 입력 기준 병존 판정 + 차단 사유 — ⑧(폼)·⑩(Zod)용 */
export function giftPenaltyStreamInputIssue(f: GiftStreamGateFacts): string | null {
  return giftPenaltyStreamInputIssueFor(detectGiftPenaltyStreamKeys(f), f);
}

export interface GiftPenaltyAssessment {
  /** 스트림(신고서)이 둘 이상인가 */
  coexisting: boolean;
  /** 합계 신고불성실가산세 — 병존이면 스트림별 floor 합 */
  filingPenalty: number;
  latePaymentPenalty: number;
  totalPenalty: number;
  /** 병존이 아닐 때만 — 종전과 같은 단일 산출근거 */
  filingResult?: InheritanceGiftPenaltyResult;
  latePaymentResult?: InheritanceGiftLatePaymentResult;
  /** 병존일 때만 — 스트림별 몫 */
  shares?: GiftPenaltyStreamShare[];
  /** 가산세 확인 필요 고지 — 두 엔진 경로가 결과 경고에 싣는다 */
  notices: string[];
  /** 분납(합계 기준 — 병존이면 명의신탁 몫 제외) */
  installmentSplit: InstallmentSplitResult;
  /** (52) 분납 합계 = 합계 기준 분납 + 명의신탁 몫 분납 */
  cashDeferred: number;
}

function toInstallment(s: InstallmentSplitResult): GiftPenaltyStreamInstallment {
  return {
    eligible: s.eligible,
    applied: s.applied,
    maxSplitAmount: s.maxSplitAmount,
    splitAmount: s.splitAmount,
    firstPayment: s.firstPayment,
  };
}

/**
 * 가산세·분납 산정 — 스트림이 하나면 종전과 같은 값, 둘 이상이면 서식별.
 *
 * @param taxes 존재하는 스트림의 결정세액(존재 여부는 계산 결과로 정한다 — 결정세액이 0이어도 스트림이다)
 * @param combinedFinalTax 합계 결정세액
 */
export function assessGiftPenaltyAndSplit(args: {
  taxes: GiftStreamTaxes;
  combinedFinalTax: number;
  input: GiftStreamGateFacts;
  /** 일반 스트림의 2015.6.30. 이전분 가산세 산정 재료 — 일반 스트림만 있을 때 쓴다 */
  ordinaryEraTaxes?: FilingPenaltyEra["taxes"];
}): GiftPenaltyAssessment {
  const { taxes, combinedFinalTax, input } = args;
  const fp: InheritanceGiftPenaltyInput = input.filingPenalty
    ? (input.filingPenalty as InheritanceGiftPenaltyInput)
    : { filingStatus: "on_time" };
  const keys = KEY_ORDER.filter((k) => taxes[k] !== undefined);
  const coexisting = keys.length >= 2;
  // 분납 신설(2001.1.1.) 전 신고기한분은 분납 없음 — 화면 카드·⑧과 같은 술어 (§68① 증여일 기준 3개월)
  const filingDeadline = filingDeadlineIsoFrom(input.giftDate, 3);
  const splitOf = (payableTax: number) =>
    calcInstallmentSplit({
      payableTax,
      applyInstallmentSplit: input.applyInstallmentSplit ?? false,
      requestedSplitAmount: input.requestedSplitAmount,
      filingDeadline,
      applyLongTermInstallment: false, // 증여 연부연납 미구현 → 배타 대상 없음
    });

  if (!coexisting) {
    const filingResult = calcInheritanceGiftFilingPenalty(combinedFinalTax, fp, {
      baseDate: input.giftDate,
      taxKind: "gift",
      ...(keys[0] === "ordinary" ? { taxes: args.ordinaryEraTaxes } : {}),
    });
    const latePaymentResult = calcInheritanceGiftLatePayment(fp);
    const installmentSplit = splitOf(combinedFinalTax);
    return {
      coexisting: false,
      filingPenalty: filingResult.filingPenalty,
      latePaymentPenalty: latePaymentResult.penalty,
      totalPenalty: filingResult.filingPenalty + latePaymentResult.penalty,
      filingResult,
      latePaymentResult,
      notices: inheritanceGiftPenaltyNotices(filingResult, latePaymentResult),
      installmentSplit,
      cashDeferred: installmentSplit.splitAmount,
    };
  }

  // 실제 스트림이 둘 이상인데 서식별로 나눌 수 없는 입력이 있으면 계산하지 않는다(⑧·⑩이 먼저 막는다).
  const issue = giftPenaltyStreamInputIssueFor(keys, { ...input, filingPenalty: fp });
  if (issue) throw new TaxCalculationError(TaxErrorCode.INVALID_INPUT, issue);

  const nomineeTax = taxes.nominee_trust;
  const shares: GiftPenaltyStreamShare[] = keys.map((key) => {
    const finalTax = taxes[key] as number;
    const filing = calcInheritanceGiftFilingPenalty(finalTax, fp, { baseDate: input.giftDate, taxKind: "gift" });
    return {
      key,
      label: GIFT_PENALTY_STREAM_LABELS[key],
      finalTax,
      filingPenalty: filing.filingPenalty,
      latePaymentPenalty: 0,
      totalPenalty: filing.filingPenalty,
      ...(filing.filingPenalty > 0 || filing.exclusionApplied ? { filingPenaltyDetail: filing } : {}),
    };
  });

  // 분납 — 수증자 몫은 합계 기준, 명의신탁 몫은 그 몫 결정세액 기준
  const mainSplit = splitOf(combinedFinalTax - (nomineeTax ?? 0));
  let cashDeferred = mainSplit.splitAmount;
  if (nomineeTax !== undefined) {
    const nomineeSplit = splitOf(nomineeTax);
    cashDeferred += nomineeSplit.splitAmount;
    const nomineeShare = shares.find((s) => s.key === "nominee_trust");
    if (nomineeShare) nomineeShare.installment = toInstallment(nomineeSplit);
  }

  const filingPenalty = shares.reduce((s, x) => s + x.filingPenalty, 0);
  return {
    coexisting: true,
    filingPenalty,
    latePaymentPenalty: 0,
    totalPenalty: filingPenalty,
    // 서식별 고지는 같은 신고일에서 나온 같은 문구다 — 한 번만
    notices: [...new Set(shares.flatMap((x) => inheritanceGiftPenaltyNotices(x.filingPenaltyDetail, undefined)))],
    shares,
    installmentSplit: mainSplit,
    cashDeferred,
  };
}

/**
 * 합산배제 스트림의 결정세액을 수증자 몫(합산배제분)과 명의신탁 몫으로 가른다.
 *
 * 합산배제 스트림은 §57 할증·§69 신고세액공제를 호 전체 합계로 한 번만 산정한다 — 결정세액(`aggExcl.finalTax`)은
 * 그대로 둔다. 명의신탁(2019+)과 다른 합산배제 호가 한 스트림에 섞인 경우에만 명의신탁 항목만 따로 계산한
 * 결정세액을 명의신탁 몫으로 하고 나머지를 합산배제분 몫으로 한다(두 몫의 합 = 스트림 결정세액).
 */
export function splitAggregationExcludedTaxes(
  aggExclItems: EstateItem[],
  aggExcl: AggregationExcludedStreamResult,
  input: GiftTaxInput,
  brackets: TaxBracket[],
  mainStreamHasAppraisal: boolean,
  /** 합산배제 스트림 본 계산과 같은 2·3호 수수료 배분(calcAggregationExcludedStream의 fee23) */
  fee23: "all" | number,
): GiftStreamTaxes {
  const nomineeItems = aggExclItems.filter((i) => isSeparatelyTaxedNomineeItem(i, input.giftDate));
  if (nomineeItems.length === 0) return { aggregation_excluded: aggExcl.finalTax };
  if (nomineeItems.length === aggExclItems.length) return { nominee_trust: aggExcl.finalTax };
  const standalone = calcAggregationExcludedStream(nomineeItems, input, brackets, mainStreamHasAppraisal, fee23).finalTax;
  const nominee = Math.min(standalone, aggExcl.finalTax);
  return { aggregation_excluded: aggExcl.finalTax - nominee, nominee_trust: nominee };
}

/** 가산세·분납 산정 결과를 결과 타입 필드로 — 두 엔진 경로(gift-tax.ts · gift-tax-two-stream.ts) 공용 echo */
export function giftPenaltyResultFields(a: GiftPenaltyAssessment, combinedFinalTax: number) {
  return {
    underreportPenalty: a.filingPenalty,
    ...(a.filingResult && (a.filingPenalty > 0 || a.filingResult.exclusionApplied)
      ? { filingPenaltyDetail: a.filingResult }
      : {}),
    ...(a.totalPenalty > 0 ? { totalPayableWithPenalty: combinedFinalTax + a.totalPenalty } : {}),
    latePaymentPenalty: a.latePaymentPenalty,
    ...(a.latePaymentResult && (a.latePaymentPenalty > 0 || a.latePaymentResult.exclusionApplied)
      ? { latePaymentPenaltyDetail: a.latePaymentResult }
      : {}),
    cashDeferred: a.cashDeferred,
    ...(a.shares ? { penaltyStreams: a.shares } : {}),
  };
}
