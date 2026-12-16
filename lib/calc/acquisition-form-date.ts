/**
 * 화면 입력으로 정한 §20 취득일 — ④(`buildAcquisitionTaxBody`)가 보내는 날짜 칸을 엔진
 * `determineAcquisitionTiming`에 그대로 넣는다(화면이 취득일을 따로 정하지 않는다).
 * 사이드바(§13의2·§11①8호 연혁)와 Step5(생애최초 §36의3 연혁)가 같이 쓴다.
 */
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import type { AcquisitionCause } from "@/lib/tax-engine/types/acquisition.types";
import type { FormState } from "@/components/calc/acquisition/shared";

/** 주택 취득만 · 날짜 칸이 비면 null (엔진은 오늘을 쓰므로 현행 체계) */
export function formAcquisitionDate(form: FormState): string | null {
  if (form.propertyType !== "housing") return null;
  return formAcquisitionDateAnyProperty(form);
}

/** 물건 유형 무관 — 오피스텔(건물)·토지 취득의 연혁 판정용(민간임대사업자 감면). 날짜 칸이 비면 null */
export function formAcquisitionDateAnyProperty(form: FormState): string | null {
  if (!hasAcquisitionDateInput(form)) return null;
  const body = buildAcquisitionTaxBody(form);
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : undefined);
  const { acquisitionDate } = determineAcquisitionTiming({
    acquisitionCause: form.acquisitionCause as AcquisitionCause,
    balancePaymentDate: str("balancePaymentDate"),
    registrationDate: str("registrationDate"),
    contractDate: str("contractDate"),
    usageApprovalDate: str("usageApprovalDate"),
    actualUsageDate: str("actualUsageDate"),
    installments: body.installments as Parameters<typeof determineAcquisitionTiming>[0]["installments"],
  });
  return acquisitionDate;
}
