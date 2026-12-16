/**
 * ④ body의 날짜 칸으로 엔진 §20 취득일을 정한다 — `acquisition-form-date.ts`(폼 → body → 취득일)와
 * ④ 대체취득 변환(`acquisition-tax-api-replacement.ts`, body 조립 도중)이 같이 쓴다.
 * 변환이 폼 전체 body를 다시 만들면(`buildAcquisitionTaxBody`) 순환이 되므로 body만 받는 순수 함수로 둔다.
 */
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import type { AcquisitionCause } from "@/lib/tax-engine/types/acquisition.types";

export function acquisitionDateFromBody(cause: string, body: Record<string, unknown>): string {
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : undefined);
  const { acquisitionDate } = determineAcquisitionTiming({
    acquisitionCause: cause as AcquisitionCause,
    balancePaymentDate: str("balancePaymentDate"),
    registrationDate: str("registrationDate"),
    contractDate: str("contractDate"),
    usageApprovalDate: str("usageApprovalDate"),
    actualUsageDate: str("actualUsageDate"),
    installments: body.installments as Parameters<typeof determineAcquisitionTiming>[0]["installments"],
  });
  return acquisitionDate;
}
