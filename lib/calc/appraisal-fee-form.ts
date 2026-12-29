/**
 * 감정평가수수료 폼 필드 ↔ 엔진 입력(AppraisalFeeInput) 변환 (상속·증여 공용 순수 헬퍼).
 * AppraisalFeeSection(client) 과 InheritanceTaxForm·gift-api(빌더)가 공유.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { giftAppraisalFeeDateNeeds } from "@/lib/calc/gift-required-inputs";
import { unlistedAppraisalFeeSum } from "@/lib/tax-engine/deductions/appraisal-fee-deduction";
import type { AppraisalFeeInput } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface AppraisalFeeFormFields {
  appraisalRealEstateFee: string;
  /** 2호 첫 번째 법인·기관 조합의 수수료 */
  appraisalUnlistedFee: string;
  /** 2호 두 번째 조합부터 — 조합마다 1천만원 한도 */
  appraisalUnlistedMoreFees: string[];
  /** 옛 저장분에만 있는 칸(합계 1칸 + 법인 수·기관 수) — 화면이 다시 나눠 입력하라고 알리는 데만 쓴다 */
  appraisalUnlistedTargetCount?: string;
  appraisalUnlistedAgencyCount?: string;
  appraisalTangibleFee: string;
  /** 2호 평가심의위원회 평가 신청일 — 증여세의 옛 한도 구간에서만 화면에 보인다 */
  appraisalUnlistedApplyDate: string;
  /** 3호 감정평가를 한 날 — 위와 같다 */
  appraisalTangibleDate: string;
}

export const INITIAL_APPRAISAL_FEE_FIELDS: AppraisalFeeFormFields = {
  appraisalRealEstateFee: "",
  appraisalUnlistedFee: "",
  appraisalUnlistedMoreFees: [],
  appraisalTangibleFee: "",
  appraisalUnlistedApplyDate: "",
  appraisalTangibleDate: "",
};

/** 2호 조합별 지급액(원) — 빈 행 제외 */
export function unlistedFeeRows(
  form: Pick<AppraisalFeeFormFields, "appraisalUnlistedFee" | "appraisalUnlistedMoreFees">,
): number[] {
  return [form.appraisalUnlistedFee, ...(form.appraisalUnlistedMoreFees ?? [])]
    .map((v) => parseAmount(v ?? ""))
    .filter((n) => n > 0);
}

/** flat 폼 → AppraisalFeeInput. 3종 금액 모두 빈값이면 undefined (회귀 0). */
export function buildAppraisalFee(
  form: AppraisalFeeFormFields,
): AppraisalFeeInput | undefined {
  const re = parseAmount(form.appraisalRealEstateFee) || undefined;
  const rows = unlistedFeeRows(form);
  const un = rows.length > 0 ? rows : undefined;
  const tg = parseAmount(form.appraisalTangibleFee) || undefined;
  if (!re && !un && !tg) return undefined;
  return {
    realEstateAppraisalFee: re,
    unlistedStockAppraisalFees: un,
    tangibleAppraisalFee: tg,
  };
}

/** 증여 ④ — 위 입력에, 옛 한도 구간의 날짜만 싣는다(증여일을 바꾼 뒤 남은 값은 보내지 않는다). 상속은 `buildAppraisalFee`. */
export function buildGiftAppraisalFee(
  form: AppraisalFeeFormFields & { giftDate: string },
): AppraisalFeeInput | undefined {
  const fee = buildAppraisalFee(form);
  if (!fee) return undefined;
  const needs = giftAppraisalFeeDateNeeds(form.giftDate, {
    unlisted: unlistedAppraisalFeeSum(fee),
    tangible: fee.tangibleAppraisalFee ?? 0,
  });
  return {
    ...fee,
    // 옛 저장분에는 두 칸이 없다 — 빈 값과 같이 본다
    ...(needs.applicationDate && form.appraisalUnlistedApplyDate
      ? { unlistedStockAppraisalApplicationDate: form.appraisalUnlistedApplyDate }
      : {}),
    ...(needs.appraisalDate && form.appraisalTangibleDate ? { tangibleAppraisalDate: form.appraisalTangibleDate } : {}),
  };
}
