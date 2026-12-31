/**
 * 가업·영농 사후관리 계산기의 「당초 상속세 신고 내용」 — 결과 화면 링크와 두 계산기 화면의 단일 소스.
 *
 * 추징세액은 산입액을 과세가액에 더하고 §24 한도를 다시 계산해 구하므로(`recalcAfterAddback`)
 * 과세표준 한 값이 아니라 과세가액·공제 합계(한도 적용 전)·공제적용한도액·감정평가수수료 공제액이 필요하다.
 */
import { familyBusinessReportArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { parseAmount } from "@/lib/calc/number-parse";
import type { OriginalReturnForRecapture } from "@/lib/tax-engine/types/inheritance-deduction-detail.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { farmingReportArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

export interface OriginalReturnForm {
  taxableEstateValue: string;
  rawTotalDeduction: string;
  deductionLimit: string;
  appraisalFee: string;
}

/** 폼 키 → 링크 querystring 키 */
const PARAM_KEYS: Record<keyof OriginalReturnForm, string> = {
  taxableEstateValue: "estateValue",
  rawTotalDeduction: "rawDeduction",
  deductionLimit: "deductionLimit",
  appraisalFee: "appraisalFee",
};

export const RECAPTURE_LIMIT_RECALC_NOTICE = "산입한 과세가액으로 §24 공제 한도를 다시 계산했습니다.";

export const RECAPTURE_SECTION24_THRESHOLD_NOTICE =
  "확인 필요 — 당초 상속세 과세가액이 5억원 이하였는데 산입 후 5억원을 넘습니다. §24 3호(사전증여 가산가액 차감)는 당초 판정대로 두고 계산했습니다. 가산한 사전증여가 있으면 확인하세요.";

export const RECAPTURE_ZERO_LIMIT_NOTICE =
  "당초 신고의 공제적용한도액이 0원이어서 이 공제로 줄어든 세액이 없습니다. 공제받은 금액이 없는 것으로 보아 추징세액을 0원으로 했습니다. 이 경우를 직접 다룬 해석례는 확인하지 못했습니다(확인 필요).";

/** 다시 계산한 추징세액이 0원인 위반 — 신고 의무를 단정하지 않는다 */
const recaptureZeroAmountNotice = (familyClause: string | undefined, farmingClause: string) =>
  `추징세액이 0원입니다. 사후관리 위반의 신고 조항인 ${familyClause ?? "당시 조문 없음·확인 필요"}(영농은 ${farmingClause}, 사유가 생긴 날이 속하는 달의 말일부터 6개월 이내)에는 추징세액이 0원인 경우를 따로 정한 문언이 없습니다. 0원인 경우에도 신고해야 하는지 직접 다룬 해석례는 확인하지 못했습니다(확인 필요).`;

export const RECAPTURE_ZERO_AMOUNT_FILING_NOTICE = recaptureZeroAmountNotice("상증법 §18의2⑨", "§18의3⑦");

/** 가업 — 신고 조항 번호는 상속개시일·사유발생일로 고른다 */
export function familyRecaptureZeroAmountNotice(deathDate: string | undefined, violationDate?: string): string {
  const farmingReport = farmingReportArticle(deathDate, violationDate);
  return recaptureZeroAmountNotice(
    familyBusinessReportArticle(deathDate, violationDate),
    farmingReport ? shortArticle(farmingReport) : "당시 조문 없음·확인 필요",
  );
}

/** 영농 — 신고 조항 번호는 상속개시일·사유발생일로 고른다 */
export function farmingRecaptureZeroAmountNotice(deathDate: string | undefined, violationDate?: string): string {
  const farmingReport = farmingReportArticle(deathDate, violationDate);
  return recaptureZeroAmountNotice(
    familyBusinessReportArticle(deathDate, violationDate),
    farmingReport ? shortArticle(farmingReport) : "당시 조문 없음·확인 필요",
  );
}

/** 입력 화면에 0원 안내를 띄우는 조건 — 한도액을 0으로 입력했을 때(빈칸 제외) */
export function isZeroLimitForm(form: OriginalReturnForm): boolean {
  return form.deductionLimit.trim() !== "" && parseAmount(form.deductionLimit) === 0;
}

/** 본 계산 결과 → 사후관리 링크에 붙이는 querystring. §24 한도 내역이 없으면 빈 문자열(직접 입력). */
export function originalReturnQuery(result: InheritanceTaxResult): string {
  const limit = result.deductionDetail.deductionLimitDetail;
  if (!limit) return "";
  const values: Record<keyof OriginalReturnForm, number> = {
    taxableEstateValue: limit.taxableEstateValue,
    rawTotalDeduction: limit.rawTotalDeduction,
    deductionLimit: limit.ceiling,
    appraisalFee: result.appraisalFeeDeduction ?? 0,
  };
  return (Object.keys(PARAM_KEYS) as (keyof OriginalReturnForm)[])
    .map((key) => `&${PARAM_KEYS[key]}=${values[key]}`)
    .join("");
}

/** 링크 querystring → 폼 문자열. 0 이상의 정수만 받고 그 밖은 빈칸. */
export function originalReturnFormFromParams(params: { get(name: string): string | null }): OriginalReturnForm {
  const read = (key: keyof OriginalReturnForm) => {
    const raw = params.get(PARAM_KEYS[key]);
    return raw && /^\d+$/.test(raw) ? raw : "";
  };
  return {
    taxableEstateValue: read("taxableEstateValue"),
    rawTotalDeduction: read("rawTotalDeduction"),
    deductionLimit: read("deductionLimit"),
    appraisalFee: read("appraisalFee"),
  };
}

/**
 * 폼 → 엔진 입력. 빈칸을 0으로 읽지 않는다(감정평가수수료만 빈칸 = 0).
 * @param originalDeduction 공제받은 가업·영농 공제액 — 공제 합계(한도 적용 전)에 포함된 금액이어야 한다
 */
export function buildOriginalReturn(
  form: OriginalReturnForm,
  originalDeduction: number,
): { value: OriginalReturnForRecapture; error?: undefined } | { value?: undefined; error: string } {
  const taxableEstateValue = parseAmount(form.taxableEstateValue);
  const rawTotalDeduction = parseAmount(form.rawTotalDeduction);
  const deductionLimit = parseAmount(form.deductionLimit);
  // 과세가액 0원(채무가 재산보다 큰 신고 등)은 값이다 — 빈칸만 미입력
  if (form.taxableEstateValue.trim() === "") return { error: "상속세 과세가액을 입력하세요." };
  if (rawTotalDeduction <= 0) return { error: "상속공제 항목 금액 합계를 입력하세요." };
  if (form.deductionLimit.trim() === "") return { error: "공제적용한도액을 입력하세요." };
  if (deductionLimit > taxableEstateValue) {
    return { error: "공제적용한도액은 상속세 과세가액을 넘을 수 없습니다." };
  }
  if (originalDeduction > rawTotalDeduction) {
    return {
      error: "공제받은 금액이 상속공제 항목 금액 합계보다 큽니다. 합계는 이 공제를 포함한 각 공제 항목 금액을 더한 값입니다.",
    };
  }
  return {
    value: {
      taxableEstateValue,
      rawTotalDeduction,
      deductionLimit,
      appraisalFee: parseAmount(form.appraisalFee),
    },
  };
}
