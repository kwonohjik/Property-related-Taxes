/**
 * 판정 메뉴에만 있고 계산기로 넘어가지 않는 사실의 이름 — 출처 줄이 「판정 결과와 다름」의 원인을 바로 말하게 한다.
 *
 * 목록은 `toTransferFormPatch`가 빼는 두 묶음(비거주자 · 잔금 전 멸실·용도변경·주택 외 용도 사용)이고, 술어는 ④가 본문에 싣는 것과 같다
 * (숨은 칸에 남은 값은 세지 않는다).
 */
import { normalizeOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { judgmentDemolishedDeclared } from "./one-house-demolished";
import { judgmentNonHousingUseDeclared } from "./one-house-non-housing-use";
import { judgmentNonResidentPeriodVisible } from "./one-house-non-resident";
import { judgmentUsageChangedDeclared } from "./one-house-usage-changed";

/** @param inputData 원본 판정 record의 `inputData`(직렬화된 판정 폼) */
export function judgmentMenuOnlyFactLabels(inputData: Record<string, unknown> | null | undefined): string[] {
  if (!inputData) return [];
  const form = normalizeOneHouseJudgmentForm(inputData);
  return [
    form.transferorNonResident ? "양도일 현재 비거주자" : undefined,
    judgmentNonResidentPeriodVisible(form) ? "보유 중 비거주 기간" : undefined,
    judgmentDemolishedDeclared(form) ? "잔금 전 주택 멸실" : undefined,
    judgmentUsageChangedDeclared(form) ? "잔금 전 용도변경" : undefined,
    judgmentNonHousingUseDeclared(form) ? "보유 중 주택 외 용도 사용 기간" : undefined,
  ].filter((x): x is string => x !== undefined);
}
