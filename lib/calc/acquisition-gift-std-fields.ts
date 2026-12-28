/**
 * 조정대상지역 증여 중과의 3억 판정 — 화면 입력으로 본다. ④가 보내는 body에 ⑫와 같은 술어를 건다.
 */
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { giftSurchargeNeedsStandardValue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { giftSurchargeStandardValueIssue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { giftSurchargeNeedsWholeValue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { giftSurchargeWholeValueIssue } from "@/lib/tax-engine/acquisition-gift-std-value";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import type { FormState } from "@/components/calc/acquisition/shared";

const bodyOf = (form: FormState) => buildAcquisitionTaxBody(form) as unknown as AcquisitionTaxInput;

export const formNeedsGiftStandardValue = (form: FormState) => giftSurchargeNeedsStandardValue(bodyOf(form));
export const formGiftStandardValueIssue = (form: FormState) => giftSurchargeStandardValueIssue(bodyOf(form));
export const formNeedsGiftWholeValue = (form: FormState) => giftSurchargeNeedsWholeValue(bodyOf(form));
export const formGiftWholeValueIssue = (form: FormState) => giftSurchargeWholeValueIssue(bodyOf(form));
/** 부속토지만 선택한 경우 — 칸이 「물건 상세」에 있어 1·4단계에서 막는다 */
export const formGiftHouseLandIssue = (form: FormState) => {
  const body = bodyOf(form);
  return body.isHouseLandOnly ? giftSurchargeWholeValueIssue(body) : null;
};
