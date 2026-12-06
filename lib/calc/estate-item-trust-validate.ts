/**
 * 신탁수익권(상증령 §61①2호나) 첫 수익 지급일 — ⑧(inheritance-validate·gift-tax-form-validate)·
 * ⑫(inheritance-gift-required-refines) 공용 leaf. 평가기준일(상속개시일·증여일)이 필요해 자산 스키마가 아니라 루트에서 본다.
 *
 * n = 평가기준일부터 수익시기까지의 연수 — 첫 지급일을 모르면 할인 기점이 정해지지 않는다(미입력=검증 오류).
 * 수익권 현가를 쓰는 분기(원본권·수익권 — 수익자 다름)·수익시기 확정(유기)·잔존연수 직접입력 없음일 때만 묻는다.
 */
import { parseISO } from "@/lib/tax-engine/utc-date";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface TrustFirstIncomeIssue {
  field: "trustFirstIncomeDate";
  message: string;
}

const toUtc = (d: Date | string): Date => (d instanceof Date ? d : parseISO(d));

export function trustFirstIncomeIssue(
  item: EstateItem,
  valuationDate?: Date | string,
): TrustFirstIncomeIssue | undefined {
  if (item.category !== "trust_benefit") return undefined;
  const t = item.trustBeneficiaryType;
  if (t !== "diff_principal" && t !== "diff_income") return undefined;
  if ((item.trustAnnuityType ?? "finite") !== "finite") return undefined;
  if (item.trustRemainingYearsOverride != null) return undefined;
  const field = "trustFirstIncomeDate" as const;
  if (!item.trustFirstIncomeDate) {
    return { field, message: "신탁수익권: 평가기준일 이후 첫 수익 지급일을 입력하세요 (상속세 및 증여세법 시행령 §61①2호나 — 평가기준일부터 수익시기까지의 연수)." };
  }
  const first = toUtc(item.trustFirstIncomeDate);
  if (valuationDate && first < toUtc(valuationDate)) {
    return { field, message: "신탁수익권: 첫 수익 지급일은 평가기준일(상속개시일·증여일)보다 빠를 수 없습니다. 평가기준일 이후 첫 지급일을 입력하세요." };
  }
  if (item.trustIncomeMaturityDate && first > toUtc(item.trustIncomeMaturityDate)) {
    return { field, message: "신탁수익권: 첫 수익 지급일은 수익 만기일보다 늦을 수 없습니다." };
  }
  return undefined;
}
