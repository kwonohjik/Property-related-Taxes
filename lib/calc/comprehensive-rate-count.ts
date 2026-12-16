/**
 * 종부세 세율 적용 주택 수 제외 (령 §4의3③3호 다목·바목) — ④ 본문 필드 · ⑧ 화면 검증
 *
 * 요건 판정은 엔진 쪽 단일 소스 `rateCountExclusionIssue`. ⑧은 ④가 보내는 값 그대로(`rateCountApiFields`)를
 * `rateCountRequirementInputOf`에 넣어 Zod superRefine과 같은 판정을 낸다.
 */

import { parseAmount } from "@/lib/calc/number-parse";
import {
  rateCountExclusionIssue,
  rateCountRequirementInputOf,
} from "@/lib/tax-engine/comprehensive-rate-count-requirements";
import type { RateCountExclusionType } from "@/lib/tax-engine/types/comprehensive.types";
import type { ComprehensiveFormData, PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

/**
 * ④ 주택별 본문 필드. 합산배제 신청 주택은 ⑤에 카드가 없으므로 보내지 않는다(숨은 값이 엔진 주택 수를 줄이지 않게).
 * 유형별로 쓰는 요건 칸만 보낸다.
 */
export function rateCountApiFields(p: PropertyEntry) {
  const kind = (p.rateCountExclusionType ?? "none") as RateCountExclusionType;
  if (kind === "none" || p.exclusionType !== "none") return { rateCountExclusionType: undefined };
  const isNew = kind === "small_new_build" || kind === "unsold_after_completion";
  const isDecline = kind === "population_decline" || kind === "population_interest";
  return {
    rateCountExclusionType: kind,
    rateCountAcquisitionDate: (isNew || isDecline) && p.rateCountAcquisitionDate ? p.rateCountAcquisitionDate : undefined,
    rateCountAcquisitionPrice: isNew && p.rateCountAcquisitionPrice ? parseAmount(p.rateCountAcquisitionPrice) : undefined,
    rateCountCompletionDate: kind === "small_new_build" && p.rateCountCompletionDate ? p.rateCountCompletionDate : undefined,
    rateCountAcquisitionStdPrice: isDecline && p.rateCountAcquisitionStdPrice ? parseAmount(p.rateCountAcquisitionStdPrice) : undefined,
    rateCountDeclared: p.rateCountDeclared === true,
  };
}

/** ⑧ 다목·바목 요건 — 첫 미충족 주택의 사유 (없으면 null). 개인·법인 공통. */
export function validateRateCountExclusions(formData: ComprehensiveFormData): string | null {
  const year = parseInt(formData.assessmentYear);
  if (!Number.isFinite(year)) return null;
  const baseDate = `${year}-06-01`;
  const isCorporate = (formData.taxpayerType ?? "individual") !== "individual";
  for (const [i, p] of formData.properties.entries()) {
    const fields = rateCountApiFields(p);
    if (fields.rateCountExclusionType === undefined) continue;
    const issue = rateCountExclusionIssue(
      rateCountRequirementInputOf({
        ...fields,
        // ④와 같이: 법인은 §8④ 지정을 보내지 않는다
        section8para4Type: isCorporate || p.section8para4Type === "none" ? undefined : p.section8para4Type,
        assessedValue: parseAmount(p.assessedValue),
        location: p.location,
        area: p.area ? parseFloat(p.area) : undefined,
      }),
      year,
      baseDate,
    );
    if (issue) return `주택 ${i + 1}: ${issue}`;
  }
  return null;
}
