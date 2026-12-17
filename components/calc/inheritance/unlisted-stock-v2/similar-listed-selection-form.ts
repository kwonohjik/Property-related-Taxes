/**
 * 유사상장법인 자동 선정 — 입력 폼 기본값·입력 여부 판정 (운영규정 §19·§20)
 *
 * 컴포넌트(SimilarListedComparisonFields·SimilarListedSelectionFields) 사이의 순환 import를 피하려고
 * 상수·순수 함수만 이 파일에 둔다. 폼 값은 엔진 입력 객체(`SimilarListedComparisonInput.selection`) 그대로다.
 */

import type { SimilarListedCompany } from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import type {
  SimilarListedCandidate,
  SimilarListedSelectionInput,
  SimilarListedSelectionTarget,
} from "@/lib/tax-engine/property-valuation/similar-listed-selection";

/** 평가대상 사업연도 월수 초기값 — 1년 */
export const DEFAULT_FISCAL_MONTHS = 12;

export function makeEmptyCandidate(): SimilarListedCandidate {
  return {
    name: "",
    industryCode: "",
    roe: "",
    totalAssets: 0,
    sales: 0,
    perShareOrdinaryIncome: 0,
    perShareNetAsset: 0,
    avgClosingPrice: 0,
    generalCriteriaMet: false,
    excludedEntity: false,
  };
}

export function makeEmptyTarget(): SimilarListedSelectionTarget {
  return { industryCode: "", totalAssets: 0, sales: 0, netIncome: 0, fiscalMonths: DEFAULT_FISCAL_MONTHS };
}

export function makeEmptySelection(): SimilarListedSelectionInput {
  return { target: makeEmptyTarget(), candidates: [makeEmptyCandidate()] };
}

/** 직접 입력 방식 법인 목록에 입력이 하나라도 있는지 */
export function hasCompaniesData(companies: SimilarListedCompany[]): boolean {
  return companies.some(
    (c) => c.name.trim() !== "" || c.avgClosingPrice > 0 || c.perShareOrdinaryIncome > 0 || c.perShareNetAsset > 0,
  );
}

function hasCandidateData(c: SimilarListedCandidate): boolean {
  return (
    c.name.trim() !== "" ||
    c.industryCode.trim() !== "" ||
    c.roe.trim() !== "" ||
    c.totalAssets !== 0 ||
    c.sales !== 0 ||
    c.perShareOrdinaryIncome !== 0 ||
    c.perShareNetAsset !== 0 ||
    (c.avgClosingPrice ?? 0) !== 0 ||
    c.generalCriteriaMet ||
    c.excludedEntity
  );
}

/** 자동 선정 방식 입력(평가대상 5칸·후보)이 하나라도 있는지 — 폐기 확인 Dialog 판정 */
export function hasSelectionData(s: SimilarListedSelectionInput): boolean {
  const t = s.target;
  return (
    t.industryCode.trim() !== "" ||
    t.totalAssets !== 0 ||
    t.sales !== 0 ||
    t.netIncome !== 0 ||
    t.fiscalMonths !== DEFAULT_FISCAL_MONTHS ||
    s.candidates.some(hasCandidateData)
  );
}
