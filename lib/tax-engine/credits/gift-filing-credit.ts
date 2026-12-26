/**
 * 증여세 신고세액공제 (상증법 §69②) — 과소신고의 신고분.
 *
 * 산출세액은 「신고기한 이내에 신고한 과세표준에 대한 산출세액」이다(상증령 §65의2 — 상속세·증여세를 한 문장으로 정한다).
 *   - 신고분 산출세액 = (산출세액 ⑦ + 할증 ⑧) × 신고한 과세표준 ÷ 결정 과세표준 — 국세상담센터 증여세 Q&A · 재산세제과-118,
 *     사용자 결정 2026-12-25. 반대 자료(조심 2025서3928 · 재삼46014-2269)는 결과에 알린다.
 *   - 할증은 앞 증여 할증 ⑪을 빼기 전 금액 ⑧에 비율을 곱하고, 신고서에 합산한 앞 증여의 할증만 뺀다. 기납부세액공제(§58)도 같다.
 *   - 외국납부·초과배당 소득세 상당액·농지 감면을 신고분으로 나누는 자료는 찾지 못했다 — 전부 빼고 알린다(확인 필요).
 *   - 원 미만은 버린다(상속세 §69①의 반올림과 다르다 — lib/tax-engine/CLAUDE.md).
 * 일반분과 합산배제분(gift-aggregation-excluded-stream.ts — 앞 증여가 없다)이 같이 쓴다. 둘이 함께 있는 신고는 과소신고가 막힌다.
 *
 * 계획서: docs/00-pm/gift-filing-credit-reported-base.plan.md · Pure Engine.
 */
import { FILING_CREDIT_RULING } from "../legal-codes";
import { GIFT } from "../legal-codes";
import { TAX_CREDIT } from "../legal-codes";
import { TaxCalculationError } from "../tax-errors";
import { TaxErrorCode } from "../tax-errors";
import { safeMultiplyThenDivide } from "../tax-utils";
import { calcFilingCredit } from "./filing-credit";
import { reportedFilingLawRef } from "./inheritance-filing-credit";
import type {
  CalculationStep,
  GenerationSkipSurchargeDetail,
  GiftTaxInput,
  GiftTaxResult,
  PriorGift,
  TaxCreditResult,
} from "../types/inheritance-gift.types";
import type { FilingCreditReportedDetail } from "../types/inheritance-tax-credit.types";

/** 정기신고 + 과소신고인가 — 신고분 입력을 읽는 유일한 상태 */
export function isUnderReportedOnTime(input: Pick<GiftTaxInput, "filingPenalty">): boolean {
  return input.filingPenalty?.filingStatus === "on_time" && input.filingPenalty.isUnderReported === true;
}

/** 이번 증여세 신고서에 합산하지 않은 앞 증여인가 */
export function isOmittedFromGiftReturn(g: Pick<PriorGift, "filedGiftTaxBase">): boolean {
  return g.filedGiftTaxBase === 0;
}

/**
 * 합산되는 앞 증여 가운데 일부만 신고서에 합산했는가 — 회차 산출세액은 앞 회차까지 합친 금액이라 신고한 몫을 나눌 근거가 없다.
 * 이때는 신고서에서 뺀 기납부세액(`reportedPriorTaxCredit`)을 직접 받는다(⑤·⑧·⑩ 공용).
 */
export function isPartlyOmittedPriors(matched: readonly PriorGift[]): boolean {
  const omitted = matched.filter(isOmittedFromGiftReturn).length;
  return omitted > 0 && omitted < matched.length;
}

/** 신고분 계산에 쓰는 값 */
export interface GiftReportedFiling {
  /** 신고기한 내 신고한 과세표준 */
  reportedTaxBase: number;
  /** 결정 과세표준 ⑤ */
  taxBase: number;
  /** 신고서에 합산한 앞 증여의 기납부세액공제. undefined = 전부 합산 — 결정 공제액 그대로 */
  priorTaxCredit?: number;
  /** 앞 증여 할증을 빼기 전 결정 할증 ⑧ */
  surchargeBase: number;
  /** 신고서에 합산한 앞 증여의 할증 */
  priorSurcharge: number;
}

/** 과소신고면 신고분 계산 값, 아니면 undefined(종전 계산) */
export function resolveGiftReportedFiling(p: {
  input: Pick<GiftTaxInput, "filingPenalty" | "creditInput">;
  /** 이 스트림에 이번 증여재산이 있는가 — 없으면(합산배제분만 있는 신고 등) 신고한 과세표준이 이 스트림의 것이 아니다 */
  hasCurrentGift: boolean;
  taxBase: number;
  matchedPriorGifts: readonly PriorGift[];
  surchargeDetail: GenerationSkipSurchargeDetail | null;
  /** 특정법인 한도(§45의5②)로 자른 할증 — 한도가 걸렸을 때만 */
  cappedSurcharge?: number;
}): GiftReportedFiling | undefined {
  const reportedTaxBase = p.input.creditInput.reportedTaxBase;
  // 결정 과세표준이 0원(과세최저한 미만 포함)이면 산출세액도 공제도 0이다
  if (!isUnderReportedOnTime(p.input) || reportedTaxBase === undefined || !p.hasCurrentGift || p.taxBase <= 0) return undefined;
  const kept = p.matchedPriorGifts.filter((g) => !isOmittedFromGiftReturn(g));
  const allKept = kept.length === p.matchedPriorGifts.length;
  // 부과제척기간 만료 회차의 할증은 「납부한」 할증이 아니다(gift-prior-aggregation.ts paidAdditionalSurcharge와 같은 규칙)
  const keptSurcharge = kept
    .filter((g) => g.giftTaxTimeBarred !== true)
    .reduce((s, g) => s + (g.additionalGenerationSkipSurcharge ?? 0), 0);
  const priorCredit = p.surchargeDetail?.priorSurchargeCredit ?? 0;
  return {
    reportedTaxBase,
    taxBase: p.taxBase,
    ...(allKept ? {} : { priorTaxCredit: kept.length === 0 ? 0 : p.input.creditInput.reportedPriorTaxCredit }),
    // 자른 할증은 앞 증여 할증을 이미 뺀 금액이라 되더한다 — 아래 계산이 앞 증여 할증을 한 번 뺀다
    surchargeBase: p.cappedSurcharge !== undefined ? p.cappedSurcharge + priorCredit : (p.surchargeDetail?.surchargeBase ?? 0),
    priorSurcharge: Math.min(priorCredit, keptSurcharge),
  };
}

export interface GiftFilingCreditParams {
  isFiledOnTime: boolean;
  giftDate: string;
  /** 산출세액 ⑦ */
  computedTax: number;
  /** 결정 전체 기준 — 산출세액 + 할증에서 공제·감면을 모두 뺀 금액 */
  filingCreditBase: number;
  /** 결정 기납부세액공제(§58) */
  priorTaxCredit: number;
  /** 외국납부 + 초과배당 소득세 상당액 + 농지 감면 — 전부 뺀다 */
  otherCredits: number;
  /** 과소신고일 때만 */
  reported?: GiftReportedFiling;
}

export interface GiftFilingCreditResult {
  filingCredit: number;
  appliedRate: number;
  reportedDetail?: FilingCreditReportedDetail;
  breakdown: CalculationStep[];
}

export function calcGiftFilingCredit(p: GiftFilingCreditParams): GiftFilingCreditResult {
  const breakdown: CalculationStep[] = [];
  let reportedDetail: FilingCreditReportedDetail | undefined;
  if (p.isFiledOnTime && p.reported) {
    const r = p.reported;
    // 대납 반복 중에는 결정 과세표준이 아직 작을 수 있다 — 비율은 1까지만 쓰고, 마지막 결과를 assertGiftReportedFiling이 검사한다
    const filed = Math.min(r.reportedTaxBase, r.taxBase);
    const wholeTax = p.computedTax + r.surchargeBase;
    const reportedComputedTax = safeMultiplyThenDivide(wholeTax, filed, r.taxBase);
    // 앞 증여 할증은 신고분 할증까지만 뺀다 — 결정 할증 ⑫ = max(0, ⑧ − ⑪)과 같은 규칙
    const priorSurchargeCredit = Math.min(
      r.priorSurcharge,
      reportedComputedTax - safeMultiplyThenDivide(p.computedTax, filed, r.taxBase),
    );
    const giftTaxCredit = r.priorTaxCredit ?? p.priorTaxCredit;
    const reportedBase = Math.max(0, reportedComputedTax - priorSurchargeCredit - giftTaxCredit - p.otherCredits);
    reportedDetail = {
      reportedTaxBase: r.reportedTaxBase,
      taxBase: r.taxBase,
      reportedComputedTax,
      giftTaxCredit,
      specialTreatmentCredit: 0,
      corporateExemption: 0,
      ...(r.surchargeBase > 0 ? { wholeComputedTax: wholeTax, priorSurchargeCredit } : {}),
      // 결정 전체를 넘지 않게 한다 — 합산하지 않은 앞 증여가 있는데 신고한 과세표준을 크게 넣은 경우
      base: Math.min(reportedBase, p.filingCreditBase),
      ...(reportedBase > p.filingCreditBase ? { uncappedBase: reportedBase } : {}),
    };
    const won = (n: number) => n.toLocaleString("ko-KR");
    breakdown.push({
      label: "신고한 과세표준에 대한 산출세액",
      amount: reportedComputedTax,
      lawRef: reportedFilingLawRef(p.giftDate),
      note: `${won(wholeTax)} × ${won(filed)} / ${won(r.taxBase)}`,
    });
    const minus: [string, number, string][] = [
      ["신고한 과세표준분에서 뺀 앞 증여의 할증과세액 (신고서에 합산한 증여)", priorSurchargeCredit, GIFT.GENERATION_SKIP],
      ["신고한 과세표준분에서 뺀 기납부세액공제 (신고서에 합산한 증여)", giftTaxCredit, GIFT.PRIOR_TAX_CREDIT],
      ["신고한 과세표준분에서 뺀 그 밖의 공제·감면", p.otherCredits, TAX_CREDIT.FILING_CREDIT],
    ];
    for (const [label, amount, lawRef] of minus) if (amount > 0) breakdown.push({ label, amount: -amount, lawRef });
    if (reportedDetail.uncappedBase !== undefined) {
      breakdown.push({ label: "신고세액공제 기준 상한 (결정된 세액 전체 기준)", amount: p.filingCreditBase, lawRef: TAX_CREDIT.FILING_CREDIT });
    }
  }
  const result = calcFilingCredit({
    isFiledOnTime: p.isFiledOnTime,
    taxBeforeFilingCredit: reportedDetail?.base ?? p.filingCreditBase,
    referenceDate: p.giftDate,
  });
  breakdown.push(...result.breakdown);
  return {
    filingCredit: result.creditAmount,
    appliedRate: result.appliedRate,
    ...(reportedDetail ? { reportedDetail } : {}),
    breakdown,
  };
}

/**
 * 신고한 과세표준 > 결정 과세표준이면 계산하지 않는다 — 과다신고분을 빼지 않은 값이다. 신고서에서 뺀 기납부세액이 결정 공제액보다
 * 커도 같다(합산한 앞 증여의 몫은 전체를 넘지 않는다). 결정 금액은 계산해야 나와 ⑧·⑩이 볼 수 없다.
 * 대납 반복·동시증여 1차 계산의 과세표준은 확정 전이라, 마지막 결과에만 건다(gift-tax-grossup.ts · gift-simultaneous.ts).
 */
export function assertGiftReportedFiling(
  result: Pick<GiftTaxResult, "creditDetail" | "aggregationExcludedDetail" | "appliedLawDate">,
): void {
  const d = result.creditDetail.filingCreditReported ?? result.aggregationExcludedDetail?.filingCreditReported;
  if (!d) return;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  if (d.giftTaxCredit > result.creditDetail.giftTaxCredit) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      `신고서에서 뺀 기납부세액 ${won(d.giftTaxCredit)}이 계산된 기납부세액공제 ${won(result.creditDetail.giftTaxCredit)}보다 큽니다. ` +
        `신고서에 합산한 앞 증여의 몫 가운데 공제받을 수 있는 금액을 넣으세요(${GIFT.PRIOR_TAX_CREDIT}).`,
    );
  }
  if (d.reportedTaxBase <= d.taxBase) return;
  throw new TaxCalculationError(
    TaxErrorCode.INVALID_INPUT,
    `신고한 과세표준 ${won(d.reportedTaxBase)}이 계산된 증여세 과세표준 ${won(d.taxBase)}보다 큽니다. ` +
      `재산을 높게 평가했거나 채무·공제를 빠뜨려 많이 신고한 금액을 뺀 과세표준을 넣으세요(${reportedFilingLawRef(result.appliedLawDate)} · ${FILING_CREDIT_RULING.OVER_REPORTED}).`,
  );
}

/** 신고분 계산에서 자료가 갈리거나 찾지 못한 것 — 결과 화면 「주의 사항」 */
export function giftReportedFilingWarnings(
  credit: TaxCreditResult,
  other: { giftDate: string; farmlandReduction: number },
): string[] {
  const detail = credit.filingCreditReported;
  if (!detail) return [];
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  const out: string[] = [];
  // 신고 = 결정(세액만 적게 신고)이면 비율이 1이라 산식의 다툼이 없다
  const partial = detail.reportedTaxBase > 0 && detail.reportedTaxBase < detail.taxBase;
  if (partial) {
    out.push(
      `과소신고라 신고세액공제를 결정된 산출세액 중 신고한 과세표준의 비율만큼에 적용했습니다(${reportedFilingLawRef(other.giftDate)} · ${FILING_CREDIT_RULING.GIFT_RATIO}). ` +
        `이 비율 산식을 받지 않은 증여세 재결(${FILING_CREDIT_RULING.RATIO_NOT_FOLLOWED} — 가업승계 특례 신청분을 기본세율로 바꾼 사건)과, 신고한 산출세액을 기준으로 적은 회신(${FILING_CREDIT_RULING.GIFT_REPORTED_TAX})도 있습니다(확인 필요).`,
    );
  }
  if (detail.uncappedBase !== undefined) {
    out.push(
      `신고한 과세표준에 대한 세액 ${won(detail.uncappedBase)}이 결정된 세액 전체의 신고세액공제 기준 ${won(detail.base)}보다 커서 작은 금액으로 공제를 계산했습니다. ` +
        `신고한 과세표준에 신고서에 합산하지 않은 앞 증여가 들어 있지 않은지 확인하세요(확인 필요).`,
    );
  }
  const whole = [
    credit.foreignTaxCredit > 0 ? `외국납부세액공제(${TAX_CREDIT.GIFT_FOREIGN})` : "",
    (credit.excessDividendIncomeTaxCredit ?? 0) > 0 ? "초과배당 소득세 상당액" : "",
    other.farmlandReduction > 0 ? `농지 감면세액(${GIFT.FARMLAND_REDUCTION})` : "",
  ].filter(Boolean);
  if (whole.length > 0) {
    out.push(
      `과소신고의 신고세액공제 기준에서 ${whole.join("·")}을(를) 신고한 재산의 것으로 보고 전부 뺐습니다. 신고 때 빠뜨린 재산의 것이면 빼지 않아 공제가 커질 수 있습니다 — 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  if (detail.giftTaxCredit < credit.giftTaxCredit) {
    out.push(
      `신고서에 합산하지 않은 앞 증여의 기납부세액공제(${GIFT.PRIOR_TAX_CREDIT})와 할증과세액은 신고세액공제 기준에서 빼지 않았습니다 — 상속세 회신(${FILING_CREDIT_RULING.OMITTED_GIFT})을 따른 것으로, 증여세를 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  if (partial && detail.wholeComputedTax !== undefined) {
    out.push(
      `세대생략 할증(${GIFT.GENERATION_SKIP})도 산출세액과 같은 비율(신고한 과세표준 ÷ 결정 과세표준)로 나눠 신고세액공제 기준에 넣었습니다 — 할증을 신고분으로 나누는 방법을 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  return out;
}

/**
 * 합산배제분만 있는 과소신고 — 일반 스트림에 따로 남은 과세표준(증여자가 대납한 세액 등)의 신고세액공제는 전부 신고한 것으로 준다.
 * 신고한 과세표준은 합산배제분의 것이라 이 몫을 나눌 입력이 없다.
 */
export function ordinaryRemainderReportNotice(): string {
  return "합산배제증여재산과 따로 과세한 금액(증여자가 대신 낸 세액 등)의 신고세액공제는 전부 신고기한 안에 신고한 것으로 계산했습니다. 신고하지 않았으면 공제가 줄어듭니다(확인 필요).";
}
