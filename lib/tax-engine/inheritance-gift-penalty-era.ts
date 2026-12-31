/**
 * 상속·증여 신고불성실가산세의 시기 구분 — 상속개시일·증여일 기준.
 *
 * | 구간 | 내용 | 근거 |
 * |---|---|---|
 * | 2023.1.1. 전 | §47의3④1호 다목에 부정행위 단서가 없다 | 법률 제19189호 부칙 §6 |
 * | 2015.7.1. 전 | 역외거래 60%가 없다(부정행위 40%) | 법률 제12848호 부칙 §10④ |
 * | 2012.1.1.~2015.6.30. | 무신고 = 산출세액(할증 포함) − 기납부세액(일반 무신고만) · 과소 = 산출세액 × 과소신고 과세표준 ÷ 과세표준 | 국기법 §47의2①⑤·§47의3①⑤ (2014.1.1. 시행본) |
 * | 2007.1.1.~2011.12.31. | 같은 방식. 기납부세액은 부당분에서도 뺀다 — 2011.1.1. 이후 신고·결정·경정분부터 | §47의2⑧·§47의3③, 법률 제10405호 부칙 §4 |
 * | 2006.12.31. 이전 | 산출세액(할증 포함) × 미달 과세표준 ÷ 과세표준, 기납부세액 차감 없음 | 구 상증법 §78①, 법률 제8139호 부칙 §16 |
 *
 * 기납부세액은 상증법 §28·§58로 공제하는 증여세액이다(국기령 §27①4호).
 *
 * **영리법인 면제세액(§3의2)이 있으면 당시 기준으로 바꾸지 않는다** — 면제분이 당시 「산출세액」 기준에 드는지
 * 직접 근거를 확인하지 못했다. 넣으면 상속인이 낼 세액보다 큰 기준이 되므로 현행 기준 금액 + 확인 필요로 둔다.
 *
 * **2006.12.31. 이전 가운데 당시 세율이 현행과 다른 조건은 기준 금액을 바꾸지 않고 안내만 한다**(사용자 결정) —
 * 기준만 당시 방식으로 옮기고 세율을 현행으로 두면 두 규정 어느 쪽에도 없는 금액이 된다.
 *  · 부정행위: 당시 20%(가공 채무 등 포함, 현행 40%)
 *  · 신고(납부)기한 2003.12.31. 이전 과소신고: 20% — 10%는 법률 제7010호 부칙 §12(2004.1.1. 이후 납부기한 도래분)
 *  · 2003년 상속·증여분(기한 2003.12.31. 이전) 무신고 중 사전증여 가산 누락분: 10%
 */

import { inheritanceFilingMonths } from "./inheritance-gift-filing-era";
import type { InheritanceFilingAddress } from "./inheritance-gift-filing-era";
import { safeMultiplyThenDivide } from "./tax-utils";
import { PENALTY } from "./legal-codes/common";
import type { PenaltyReason, PenaltyStep } from "./transfer-tax-penalty";

/**
 * 신고(납부)기한이 2003.12.31. 이전인 상속·증여일인가 — 법률 제7010호 부칙 §12의 경계.
 * 증여 3개월(§68) · 상속 6개월, 비거주자·외국 주소 상속인 9개월(§67①④).
 */
function dueBefore2004Of(era: Pick<FilingPenaltyEra, "baseDate" | "taxKind" | "filingAddress">): boolean {
  if (era.taxKind === "gift") return era.baseDate < "2003-10-01";
  return era.baseDate < (inheritanceFilingMonths(era.filingAddress) === 9 ? "2003-04-01" : "2003-07-01");
}

/**
 * 고른 과소신고 적용제외 사유가 당시 구 상증법 §78①에 없었으면 안내 — 금액은 바꾸지 않는다(사용자 결정: 옛 가산세는 안내만).
 *   · 공제 착오(나목): 법률 제6301호 §78①2호 신설, 부칙 §2 — 2001.1.1. 이후 상속·증여분부터
 *   · 소유권 소송 미확정(가목): 법률 제7010호 §78①2호, 부칙 §12 — 2004.1.1. 이후 납부기한 도래분부터
 */
export function eraExclusionNotice(
  exclusion: string,
  era: Pick<FilingPenaltyEra, "baseDate" | "taxKind" | "filingAddress"> | undefined,
): string | undefined {
  if (!era?.baseDate) return undefined;
  const from =
    exclusion === "deduction_error" && era.baseDate < "2001-01-01"
      ? "공제 착오 제외는 2001.1.1. 이후 상속·증여분부터입니다"
      : exclusion === "ownership_dispute" && dueBefore2004Of(era)
        ? "소송 미확정 제외는 납부기한이 2004.1.1. 이후인 분부터입니다"
        : undefined;
  return from
    ? `당시 조문에 없는 적용제외입니다. ${from}(${PENALTY.PRE_2007_INH_GIFT}). 선택한 대로 계산했으므로 확인 필요입니다.`
    : undefined;
}

/** 시기 판정 재료 */
export interface FilingPenaltyEra {
  /** 상속개시일 또는 증여일 `YYYY-MM-DD` */
  baseDate: string;
  /** 신고기한 계산용 — 증여는 3개월(§68), 생략하면 상속 6개월(§67) */
  taxKind?: "gift";
  /** 상속 신고기한 9개월(§67④) 판정 — 생략하면 6개월 */
  filingAddress?: InheritanceFilingAddress;
  /** 2015.6.30. 이전분의 산정 재료 — 없으면 현행 기준 금액에 확인 필요를 붙인다 */
  taxes?: {
    /** 산출세액 */
    computedTax: number;
    /** §27·§57 할증세액 */
    surcharge: number;
    /** 상증법 §3의2 영리법인 면제세액 — 있으면 당시 기준을 계산하지 않는다 */
    corporateExemption?: number;
    /** 기납부세액 — §28·§58 증여세액공제 */
    priorGiftTaxCredit: number;
    /** 결정 과세표준 */
    taxBase: number;
    /** 신고기한 내 신고한 과세표준 (과소신고) */
    reportedTaxBase?: number;
    /** 상증법 §74 징수유예세액 — 현행과 같이 기준에서 뺀다 */
    culturalDeferredTax?: number;
  };
}

const PRE_AMENDMENT_BEFORE = "2015-07-01";

/** 다목의 부정행위 단서가 있는 구간인가. 기준일을 모르면 현행 */
export function supplementaryProvisoApplies(baseDate: string | undefined): boolean {
  return !baseDate || baseDate >= "2023-01-01";
}

/** 역외거래 60%가 없는 구간이면 부정행위(40%)로 읽는다 */
export function resolveEraPenaltyReason(
  reason: PenaltyReason,
  baseDate: string | undefined,
): { reason: PenaltyReason; notice?: string } {
  if (reason !== "offshore_fraud" || !baseDate || baseDate >= PRE_AMENDMENT_BEFORE) return { reason };
  return {
    reason: "fraudulent",
    notice: "역외거래 부정행위 60%는 2015.7.1. 이후 상속·증여분부터입니다. 부정행위 40%를 적용했습니다.",
  };
}

const NOT_COMPUTED =
  "2015.6.30. 이전 상속·증여분의 가산세는 산출세액이 기준입니다. 이 조건은 당시 규정으로 계산하지 못해 현행 기준 금액이므로 확인 필요입니다.";

const PARTIAL_FRAUD_NOT_COMPUTED =
  "2015.6.30. 이전분에서 부정행위분을 따로 넣은 경우 당시 규정으로 계산하지 못합니다. 금액을 나눠 추정하지 않고 현행 기준 금액을 썼으므로 확인 필요입니다.";

const CORPORATE_EXEMPTION_NOT_COMPUTED =
  "2015.6.30. 이전분의 영리법인 면제세액이 당시 가산세 기준(산출세액)에 드는지 확인하지 못했습니다. 현행 기준 금액을 썼으므로 확인 필요입니다.";

const OLD_RATE_DIFFERS = `2006.12.31. 이전 상속·증여분의 이 가산세는 세율이 지금과 다릅니다(${PENALTY.PRE_2007_INH_GIFT}). 현행 방식으로 계산했으므로 확인 필요입니다.`;

/** 당시 규정으로 낸 기준 금액의 산식과 조문 — 결과 카드·PDF·「신고서 항목 주석」이 쓴다 */
export interface FilingPenaltyEraBasis {
  formula: string;
  ruleRef: string;
}

/** 「신고서 항목 주석」·PDF 문구 */
export function eraBasisNote(basis: FilingPenaltyEraBasis, penaltyBase: number): string {
  return `기준 금액 ${penaltyBase.toLocaleString("ko-KR")}원 = ${basis.formula} (${basis.ruleRef})`;
}

export interface PreAmendmentBase {
  /** 당시 규정의 기준 금액 — 없으면 현행 기준을 그대로 쓴다 */
  override?: { base: number; fraudulentPortion?: number; step: PenaltyStep };
  notices: string[];
}

/**
 * 2015.6.30. 이전 상속·증여분의 가산세 기준 금액. 그 뒤 분은 undefined(현행).
 *
 * @param currentBase 현행 기준(과소신고 = 결정세액 − 당초 신고세액, 무신고 = 결정세액) — 0이면 호출하지 않는다
 */
export function resolvePreAmendmentBase(args: {
  era: FilingPenaltyEra;
  filingType: "under" | "none";
  penaltyReason: PenaltyReason;
  fraudulentPortion?: number;
  currentBase: number;
  /** 2011.1.1. 전에 기한후신고를 했는가 — 증여세액공제 차감 규정(§47의2⑧) 적용 전 */
  filedBefore2011: boolean;
}): PreAmendmentBase | undefined {
  const { era, filingType, penaltyReason, fraudulentPortion, currentBase } = args;
  const date = era.baseDate;
  if (date >= PRE_AMENDMENT_BEFORE) return undefined;

  const t = era.taxes;
  const fraud = penaltyReason !== "normal" && !(filingType === "under" && fraudulentPortion === 0);
  const partialFraud =
    filingType === "under" && fraud && fraudulentPortion !== undefined && fraudulentPortion < currentBase;
  const pre2007 = date < "2007-01-01";
  // 신고(납부)기한이 2003.12.31. 이전인 상속·증여일
  const dueBefore2004 = dueBefore2004Of(era);
  const priorGiftRateDiffers = date >= "2003-01-01" && (t?.priorGiftTaxCredit ?? 0) > 0;
  if (pre2007 && (fraud || (dueBefore2004 && (filingType === "under" || priorGiftRateDiffers)))) {
    return { notices: [OLD_RATE_DIFFERS] };
  }
  if (partialFraud) return { notices: [PARTIAL_FRAUD_NOT_COMPUTED] };
  if (!t || (filingType === "under" && (t.reportedTaxBase === undefined || t.taxBase <= 0))) {
    return { notices: [NOT_COMPUTED] };
  }
  if ((t.corporateExemption ?? 0) > 0) return { notices: [CORPORATE_EXEMPTION_NOT_COMPUTED] };
  const gross = Math.max(0, t.computedTax + t.surcharge - (t.culturalDeferredTax ?? 0));
  const credit = pre2007 || (date < "2012-01-01" && args.filedBefore2011) ? 0 : t.priorGiftTaxCredit;
  // 2012년 상속·증여분부터 부정행위분에서는 기납부세액을 빼지 않는다(§47의2⑤ 「제1항을 적용할 때」·§47의3⑤)
  const deductAfter = date >= "2012-01-01";

  let base: number;
  let formula: string;
  const won = (n: number) => n.toLocaleString("ko-KR");
  const creditText = (n: number) => (n > 0 ? ` − 증여세액공제 ${won(n)}` : "");
  if (filingType === "none") {
    const deducted = deductAfter && fraud ? 0 : credit;
    base = Math.max(0, gross - deducted);
    formula = `산출세액(할증 포함) ${won(gross)}${creditText(deducted)}`;
  } else {
    const underTaxBase = Math.max(0, t.taxBase - (t.reportedTaxBase as number));
    const ratio = (amount: number) => safeMultiplyThenDivide(amount, underTaxBase, t.taxBase);
    // 괄호로 묶은 피연산자여야 화면 `FormulaText`가 분수로 그린다
    const ratioText = `× (과소신고 과세표준 ${won(underTaxBase)}) ÷ (과세표준 ${won(t.taxBase)})`;
    if (deductAfter) {
      const deducted = fraud ? 0 : credit;
      base = Math.max(0, ratio(gross) - deducted);
      formula = `산출세액(할증 포함) ${won(gross)} ${ratioText}${creditText(deducted)}`;
    } else {
      base = ratio(Math.max(0, gross - credit));
      formula =
        credit > 0
          ? `(산출세액(할증 포함) ${won(gross)}${creditText(credit)}) ${ratioText}`
          : `산출세액(할증 포함) ${won(gross)} ${ratioText}`;
    }
  }

  const notices = [
    pre2007
      ? `2006.12.31. 이전 상속·증여분의 가산세는 ${PENALTY.PRE_2007_INH_GIFT}에 따라 산출세액을 기준으로 계산했습니다.`
      : "2015.6.30. 이전 상속·증여분의 가산세는 당시 국세기본법에 따라 산출세액을 기준으로 계산했습니다.",
  ];
  if ((t.culturalDeferredTax ?? 0) > 0) {
    notices.push(
      `기준 금액에서 문화유산 등 징수유예세액 ${won(t.culturalDeferredTax as number)}원을 뺐습니다. 당시 규정 문언은 산출세액이어서 확인 필요입니다.`,
    );
  }
  if (filingType === "none" && fraud && !deductAfter) {
    notices.push(
      "2007~2011년분 부정행위 무신고는 부정행위분 40%와 그 밖의 분 20%로 나눕니다. 전액을 부정행위분으로 계산했으므로 확인 필요입니다.",
    );
  }

  return {
    override: {
      base,
      fraudulentPortion: fraud ? undefined : fraudulentPortion,
      step: {
        label: "납부세액 (가산세 기준)",
        formula,
        amount: base,
        legalBasis: pre2007
          ? PENALTY.PRE_2007_INH_GIFT
          : `구 ${filingType === "none" ? PENALTY.NON_FILING : PENALTY.UNDER_FILING} · ${PENALTY.ADDENDUM_2015_INH_GIFT}`,
      },
    },
    notices,
  };
}
