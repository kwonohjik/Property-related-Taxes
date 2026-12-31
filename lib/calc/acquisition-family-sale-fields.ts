/**
 * 배우자·직계존비속 매매(「지방세법」 §7⑪) — 화면 입력의 노출 술어·변환·검증 (⑤ 카드 · ④ body · ⑧ validate의 단일 소스)
 *
 * 판정은 엔진 `resolveFamilySale`을 그대로 부른다(화면이 증여·유상을 따로 정하지 않는다).
 * 매매·개인이 아니면 남은 관계·금액 값은 읽지도 보내지도 않는다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { isOnerousCause } from "@/lib/calc/acquisition-cause-group";
import { parseAmount } from "@/lib/calc/number-parse";
import { relatedPartyVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { taxBaseBody } from "@/lib/calc/acquisition-tax-base-fields";
import {
  familySaleInputIssue,
  familySaleQuestionApplies,
  isFamilySale,
  isSaleSellerRelation,
  resolveFamilySale,
  type FamilySaleResolution,
} from "@/lib/tax-engine/acquisition-family-sale";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 매도인 관계 카드 노출 */
export function saleSellerRelationVisible(form: FormState): boolean {
  return familySaleQuestionApplies(form);
}

/** 배우자·직계존비속에게서 매매로 취득 */
export function isFormFamilySale(form: FormState): boolean {
  return isFamilySale(form);
}

/** 주택이 아닌 취득의 지분율 칸 — 저가 거래 차액의 지분 환산(영 §11의3·§18의2)에만 쓴다. 주택은 「감면 확인」 단계 지분 칸 */
export function priceGapShareVisible(form: FormState): boolean {
  if (form.propertyType === "housing" || !isOnerousCause(form.acquisitionCause)) return false;
  return isFormFamilySale(form) || (relatedPartyVisible(form) && form.isRelatedParty);
}

function formShare(form: FormState): number | undefined {
  if (form.propertyType !== "housing" && !priceGapShareVisible(form)) return undefined;
  const share = parseFloat(form.acquisitionOwnershipShare);
  return share > 0 && share < 1 ? share : undefined;
}

/** ④ body — 카드가 보이는 값만 */
export function familySaleBody(form: FormState): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (priceGapShareVisible(form)) {
    const share = formShare(form);
    if (share) body.acquisitionOwnershipShare = share;
  }
  if (!isFormFamilySale(form)) return body;
  body.saleSellerRelation = form.saleSellerRelation;
  const proven = parseAmount(form.saleProvenPayment);
  if (proven > 0) body.saleProvenPayment = proven;
  // 증여로 보는 부분의 무상취득 중과 제외(영 §28의6②1호) — 증여자 = 매도인
  if (form.propertyType === "housing" && form.giftorIs1HHHolder) body.giftorIs1HHHolder = true;
  return body;
}

/** 엔진 판정(전체 증여·분리·전체 유상). 해당 없거나 함께 계산하지 않는 입력이면 undefined */
export function formFamilySale(form: FormState): FamilySaleResolution | undefined {
  if (!isFormFamilySale(form) || form.isInstallmentAcquisition) return undefined;
  return resolveFamilySale({
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    propertyType: form.propertyType as AcquisitionTaxInput["propertyType"],
    reportedPrice: parseAmount(form.reportedPrice),
    saleSellerRelation: isSaleSellerRelation(form.saleSellerRelation) ? form.saleSellerRelation : undefined,
    saleProvenPayment: parseAmount(form.saleProvenPayment),
    marketValue: parseAmount(form.marketValue) || undefined,
    standardValue: parseAmount(form.standardValue) || undefined,
    specialRateType: (form.specialRateType || undefined) as AcquisitionTaxInput["specialRateType"],
    acquisitionOwnershipShare: formShare(form),
    balancePaymentDate: form.balancePaymentDate || undefined,
    registrationDate: form.registrationDate || undefined,
    wholeHouseStandardValue: parseAmount(form.wholeHouseStandardValue) || undefined,
    ...(taxBaseBody(form) as Pick<AcquisitionTaxInput, "vehiclePriceException" | "isHouseLandOnly" | "isHouseLandBuildingOwner">),
  });
}

/** ⑧ — step 1은 관계·금액·시가 기준, 세율특례와 겹치는지는 그 칸이 있는 step 4에서만 막는다 */
export function validateFamilySale(form: FormState, step: number): string | null {
  const issue = familySaleInputIssue({
    acquisitionCause: form.acquisitionCause,
    acquiredBy: form.acquiredBy,
    saleSellerRelation: form.saleSellerRelation,
    specialRateType: step === 4 ? form.specialRateType || undefined : undefined,
    hasInstallments: form.isInstallmentAcquisition === true,
    reportedPrice: parseAmount(form.reportedPrice),
    saleProvenPayment: parseAmount(form.saleProvenPayment),
    hasMarketBasis: parseAmount(form.marketValue) > 0 || parseAmount(form.standardValue) > 0,
    propertyType: form.propertyType,
    hasStandardBasis: parseAmount(form.standardValue) > 0,
  });
  return issue?.message ?? null;
}
