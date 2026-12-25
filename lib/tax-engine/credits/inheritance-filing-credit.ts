/**
 * 상속세 신고세액공제 (상증법 §69①) — 기준세액과 신고분.
 *
 * 기준 = 산출세액(§27 할증 포함) − 징수유예(①1호) − 공제·감면(①2호, 영리법인 면제 포함). 기한 내 신고가 아니면 공제가 없다.
 *
 * 과소신고 — 산출세액은 「신고기한 이내에 신고한 과세표준에 대한 산출세액」이다(상증령 §65의2, 2003.1.1. 신설 ·
 *   그 전 개시분도 같다: 재재산46014-59, 1999.2.25.).
 *   - 신고분 산출세액 = 결정 산출세액 × 신고한 과세표준 ÷ 결정 과세표준. 당초 신고한 신고산출세액이 아니다 —
 *     기획재정부 재산세제과-118(2014.2.12.) 「신고 누락분을 포함함에 따라 누진세율 적용으로 증가한 결정산출세액 중 신고한
 *     과세표준에 대한 산출세액 기준」 · 조심 2019서3302 주문(같은 비율) · 사용자 결정 2026-12-25. 비율 산식을 받지 않은
 *     재결(조심 2025서3928, 증여세)도 있어 결과에 알린다(FILING_CREDIT_RULING).
 *   - 신고한 과세표준은 과다신고분(평가 과대·채무나 공제 누락)을 뺀 금액이라 결정 과세표준보다 클 수 없다 — 크면 입력 오류로 막는다.
 *   - 빼는 증여세액공제도 신고한 증여분만이다 — 서면4팀-144(2005.1.19.) · 대법원 2004두3625 · 기준-2016-법령해석재산-0261
 *     「증여세 결정산출세액 중 신고한 과세표준에 대한 산출세액」.
 *   - 외국납부·단기재상속·징수유예·영리법인 유증 면제를 신고분으로 나누는 자료는 찾지 못했다 — 전부 빼고 알린다(확인 필요).
 *
 * 계획서: docs/00-pm/inheritance-filing-credit-reported-base.plan.md · Pure Engine.
 */
import { FILING_CREDIT_RULING } from "../legal-codes";
import { TAX_CREDIT } from "../legal-codes";
import { INH } from "../legal-codes";
import { TaxCalculationError } from "../tax-errors";
import { TaxErrorCode } from "../tax-errors";
import { safeMultiplyThenDivide } from "../tax-utils";
import { isWithin13Cutoff } from "../inheritance-gift-common";
import { calcFilingCredit } from "./filing-credit";
import type { CalculationStep, PriorGift } from "../types/inheritance-gift.types";
import type { FilingCreditReportedDetail } from "../types/inheritance-tax-credit.types";

/** 상증령 §65의2 신설(2003.1.1.) 전 개시분은 법 조문만 적는다 */
export function reportedFilingLawRef(deathDate: string | undefined): string {
  return deathDate && deathDate < "2003-01-01" ? TAX_CREDIT.FILING_CREDIT : TAX_CREDIT.FILING_CREDIT_REPORTED_BASE;
}

/**
 * 상속세 신고에 들어 있던 부분만 남긴 사전증여 — 증여세와 과세표준을 「신고한 증여세 과세표준 ÷ 결정 증여세 과세표준」으로 줄인다.
 * `filedGiftTaxBase`가 없으면 전부 신고한 증여다.
 */
export function filedPortionOfGifts(gifts: readonly PriorGift[]): PriorGift[] {
  return gifts.map((g) => {
    if (g.filedGiftTaxBase === undefined) return g;
    const decided = g.giftTaxBase ?? g.giftAmount;
    const filed = g.filedGiftTaxBase;
    if (filed === decided && filed > 0) return g;
    const part = (amount: number) => (decided > 0 ? safeMultiplyThenDivide(amount, filed, decided) : 0);
    return {
      ...g,
      giftTaxBase: filed,
      giftAmount: part(g.giftAmount),
      giftTaxPaid: part(g.giftTaxPaid),
      ...(g.corporateGiftComputedTax !== undefined ? { corporateGiftComputedTax: part(g.corporateGiftComputedTax) } : {}),
    };
  });
}

/**
 * 신고분이 결정분보다 크면 계산하지 않는다 — 결정 과세표준은 계산해야 나와 ⑧·⑫가 볼 수 없다.
 *   - 신고한 과세표준 > 결정 과세표준: 과다신고분을 빼지 않은 값이다(뺀 값 = 결정 과세표준 − 빠뜨린 금액).
 *   - 상속세 신고에 넣은 증여세 과세표준 > 그 증여의 과세표준: 일부만 신고했다는 입력과 맞지 않는다.
 */
export function assertReportedFiling(
  reportedTaxBase: number,
  taxBase: number,
  deathDate: string,
  gifts: readonly PriorGift[],
): void {
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
  // 결정 과세표준이 0원(과세최저한 미만 포함)이면 산출세액도 신고세액공제도 0이라 비교하지 않는다
  if (taxBase > 0 && reportedTaxBase > taxBase) {
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      `신고한 과세표준 ${won(reportedTaxBase)}이 계산된 상속세 과세표준 ${won(taxBase)}보다 큽니다. ` +
        `재산을 높게 평가했거나 채무·공제를 빠뜨려 많이 신고한 금액을 뺀 과세표준을 넣으세요(${reportedFilingLawRef(deathDate)} · ${FILING_CREDIT_RULING.OVER_REPORTED}).`,
    );
  }
  for (const g of gifts) {
    const decided = g.giftTaxBase ?? g.giftAmount;
    if (g.filedGiftTaxBase === undefined || g.filedGiftTaxBase <= decided || !isWithin13Cutoff(g, deathDate)) continue;
    throw new TaxCalculationError(
      TaxErrorCode.INVALID_INPUT,
      `${g.giftDate} 사전증여(${won(g.giftAmount)})의 「상속세 신고에 넣은 증여세 과세표준」 ${won(g.filedGiftTaxBase)}이 그 증여의 증여세 과세표준 ${won(decided)}보다 큽니다. ` +
        `전부 신고한 증여이면 「신고 때 빠뜨림」을 끄세요.`,
    );
  }
}

/** 과소신고 — 신고분 계산에 쓰는 값 */
export interface ReportedFilingAmounts {
  /** 신고기한 내 신고한 과세표준 */
  reportedTaxBase: number;
  /** 결정 과세표준 */
  taxBase: number;
  /** 신고한 증여분만으로 다시 계산한 §28 공제 */
  giftTaxCredit: number;
  /** 신고한 증여분의 조특법 특례 증여세 공제 */
  specialTreatmentCredit: number;
  /** 영리법인 공제·면제 중 신고분 */
  corporateExemptionAmount: number;
  /** 외국납부(§29) + 단기재상속(§30) — 전부 뺀다 */
  otherCredits: number;
}

export interface InheritanceFilingCreditParams {
  isFiledOnTime: boolean;
  deathDate?: string;
  /** 결정 산출세액 (§27 할증 포함) */
  totalComputedTax: number;
  /** 결정 산출세액 − §28 − 특례 − §29 − §30 */
  remainingTax: number;
  corporateExemptionAmount: number;
  culturalHeritageDeferredTax: number;
  /** 과소신고일 때만 */
  reported?: ReportedFilingAmounts;
}

export interface InheritanceFilingCreditResult {
  filingCredit: number;
  appliedRate: number;
  /** 결정 전체 기준 — 요약↔배부표 정합 가드와 「전부 신고」일 때의 산식 표시용 */
  filingCreditBase: number;
  culturalDeferral: number;
  reportedDetail?: FilingCreditReportedDetail;
  breakdown: CalculationStep[];
}

export function calcInheritanceFilingCredit(p: InheritanceFilingCreditParams): InheritanceFilingCreditResult {
  const breakdown: CalculationStep[] = [];
  // 기한 내 신고가 아니면 §69 자체가 없어 징수유예를 기준에서 빼지 않는다(상속인별 배부도 징수유예 몫을 나누지 않는다)
  const culturalDeferral = p.isFiledOnTime ? p.culturalHeritageDeferredTax : 0;
  const filingCreditBase = Math.max(0, p.remainingTax - p.corporateExemptionAmount - culturalDeferral);
  if (culturalDeferral > 0) {
    breakdown.push({
      label: "신고세액공제 기준에서 뺀 문화유산 등 징수유예세액",
      amount: -culturalDeferral,
      lawRef: TAX_CREDIT.FILING_CREDIT_CULTURAL_DEFERRAL,
    });
  }

  let reportedDetail: FilingCreditReportedDetail | undefined;
  if (p.isFiledOnTime && p.reported && p.reported.taxBase > 0) {
    const r = p.reported;
    const reportedComputedTax = safeMultiplyThenDivide(
      p.totalComputedTax,
      r.reportedTaxBase,
      r.taxBase,
    );
    const reportedBase = Math.max(
      0,
      reportedComputedTax - r.giftTaxCredit - r.specialTreatmentCredit - r.corporateExemptionAmount - r.otherCredits - culturalDeferral,
    );
    reportedDetail = {
      reportedTaxBase: r.reportedTaxBase,
      taxBase: r.taxBase,
      reportedComputedTax,
      giftTaxCredit: r.giftTaxCredit,
      specialTreatmentCredit: r.specialTreatmentCredit,
      corporateExemption: r.corporateExemptionAmount,
      // 결정 전체를 넘지 않게 한다 — 할증이 붙는 수증자의 증여·특례 증여를 통째로 빠뜨리면 뺄 공제가 비율보다 크게 준다.
      //   상한을 정한 규정·해석례는 없다(걸리면 reportedFilingWarnings가 알린다)
      base: Math.min(reportedBase, filingCreditBase),
      ...(reportedBase > filingCreditBase ? { uncappedBase: reportedBase } : {}),
    };
    breakdown.push({
      label: "신고한 과세표준에 대한 산출세액",
      amount: reportedComputedTax,
      lawRef: reportedFilingLawRef(p.deathDate),
      // 결정 산출세액(할증 포함) × 신고한 과세표준 / 결정 과세표준 — 숫자 나눗셈이라 화면에서 분수로 그려진다
      note: `${p.totalComputedTax.toLocaleString("ko-KR")} × ${r.reportedTaxBase.toLocaleString("ko-KR")} / ${r.taxBase.toLocaleString("ko-KR")}`,
    });
    // 뺀 금액을 단계로 남긴다 — PDF에는 산출근거 펼침이 없어, 앞 단계의 증여세액공제 전액과 다르면 기준을 검산할 수 없다
    const minus: [string, number, string][] = [
      ["신고한 과세표준분에서 뺀 증여세액공제 (신고한 증여분)", r.giftTaxCredit, TAX_CREDIT.GIFT_TAX_CREDIT],
      ["신고한 과세표준분에서 뺀 조특법 특례 증여세 공제 (신고한 증여분)", r.specialTreatmentCredit, TAX_CREDIT.FILING_CREDIT],
      ["신고한 과세표준분에서 뺀 영리법인 공제·면제", r.corporateExemptionAmount, TAX_CREDIT.FILING_CREDIT],
      ["신고한 과세표준분에서 뺀 외국납부·단기재상속세액공제", r.otherCredits, TAX_CREDIT.INH_FOREIGN_SHORT_TERM],
    ];
    for (const [label, amount, lawRef] of minus) if (amount > 0) breakdown.push({ label, amount: -amount, lawRef });
    if (reportedDetail.uncappedBase !== undefined) {
      breakdown.push({ label: "신고세액공제 기준 상한 (결정된 세액 전체 기준)", amount: filingCreditBase, lawRef: TAX_CREDIT.FILING_CREDIT });
    }
  }

  const result = calcFilingCredit({
    isFiledOnTime: p.isFiledOnTime,
    taxBeforeFilingCredit: reportedDetail?.base ?? filingCreditBase,
    referenceDate: p.deathDate,
    // 상속세는 총액 × 율 원 미만 반올림(filing-credit.ts roundHalfUp 주석) — 상속인별 ⑭는 최대잔여법으로 이 총액을 나눈다
    roundHalfUp: true,
  });
  breakdown.push(...result.breakdown);
  return {
    filingCredit: result.creditAmount,
    appliedRate: result.appliedRate,
    filingCreditBase,
    culturalDeferral,
    ...(reportedDetail ? { reportedDetail } : {}),
    breakdown,
  };
}

/** 신고분 계산에서 자료를 찾지 못했거나 입력을 확인해야 하는 것 — 결과 화면 「주의 사항」 */
export function reportedFilingWarnings(
  detail: FilingCreditReportedDetail,
  other: {
    deathDate: string;
    foreignTaxCredit: number;
    shortTermReinheritCredit: number;
    culturalDeferral: number;
    bequestExemption: number;
    generationSkipSurcharge: number;
  },
): string[] {
  const law = reportedFilingLawRef(other.deathDate);
  const out: string[] = [];
  // 신고 = 결정(세액만 적게 신고)이면 비율이 1이라 산식의 다툼이 없다
  if (detail.reportedTaxBase > 0 && detail.reportedTaxBase < detail.taxBase) {
    out.push(
      `과소신고라 신고세액공제를 결정된 산출세액 중 신고한 과세표준의 비율만큼에 적용했습니다(${law} · ${FILING_CREDIT_RULING.RATIO}). 이 비율 산식으로 신고 당시보다 공제를 늘릴 수 없다고 본 증여세 재결(${FILING_CREDIT_RULING.RATIO_NOT_FOLLOWED})도 있습니다(확인 필요).`,
    );
  }
  if (detail.uncappedBase !== undefined) {
    out.push(
      `신고한 과세표준에 대한 세액 ${detail.uncappedBase.toLocaleString("ko-KR")}원이 결정된 세액 전체의 신고세액공제 기준 ${detail.base.toLocaleString("ko-KR")}원보다 커서 작은 금액으로 공제를 계산했습니다 — 이 상한을 정한 규정·해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  const whole = [
    other.foreignTaxCredit > 0 ? `외국납부세액공제(${TAX_CREDIT.INH_FOREIGN})` : "",
    other.shortTermReinheritCredit > 0 ? `단기재상속세액공제(${TAX_CREDIT.SHORT_TERM_REINH})` : "",
    other.culturalDeferral > 0 ? `문화유산 등 징수유예(${INH.CULTURAL_HERITAGE_DEFERRAL})` : "",
    other.bequestExemption > 0 ? "영리법인이 유증받은 재산의 면제세액" : "",
  ].filter(Boolean);
  if (whole.length > 0) {
    out.push(
      `과소신고의 신고세액공제 기준에서 ${whole.join("·")}을(를) 신고한 재산의 것으로 보고 전부 뺐습니다. 신고 때 빠뜨린 재산의 것이면, 빠뜨린 사전증여의 증여세액공제처럼(${FILING_CREDIT_RULING.OMITTED_GIFT}) 빼지 않아 공제가 커질 수 있습니다 — 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  if (other.generationSkipSurcharge > 0) {
    out.push(
      `세대생략 할증(${INH.GENERATION_SKIP})도 산출세액과 같은 비율(신고한 과세표준 ÷ 결정 과세표준)로 나눠 신고세액공제 기준에 넣었습니다 — 할증을 신고분으로 나누는 방법을 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`,
    );
  }
  return out;
}
