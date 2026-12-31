/**
 * 종합부동산세 법인 주택분 §9② class 도출 (시행령 §4의4 자동판정)
 *
 * 법령: 종부세법 §9② · 시행령 §4의4① (KoreanLaw 본문 검증 2026-06-16)
 *   §9②1호 = ⓐ 공익법인등 공익목적주택만 OR ⓑ §4의4①(공공주택사업자 등) → §9①1호 세율
 *   §9②2호 = 공익법인등이나 1호 미해당 → §9① 각호 세율
 *   §9②3호 = 1·2호 외 → 단일세율(2.7%/5.0%, 2027 귀속 3.5%/5.0%, 2028부터 5.0%)
 *
 * 단일 진실: 엔진·API·UI 모두 이 헬퍼로 class 도출 (dual-truth 차단).
 */

import type {
  CorporateHousingClass,
  CorporateHousingType,
  CorporateHousingReqs,
} from "./types/comprehensive-corporate.types";

/**
 * 시행령 §4의4 세부유형 + 조건 → §9② class 도출.
 * 조건부 유형의 플래그가 미응답(undefined)이면 falsy → 보수적(불리) class.
 * (미응답 차단은 검증 계층의 책임 — 여기서는 안전 기본값으로 동작)
 */
export function resolveCorporateHousingClass(
  type: CorporateHousingType,
  reqs: CorporateHousingReqs = {},
  assessmentYear?: number,
): CorporateHousingClass {
  if (assessmentYear !== undefined && assessmentYear <= 2022) return resolveLegacyCorporateClass(type, reqs, assessmentYear);
  switch (type) {
    // §4의4①1·3·4·7호 — 무조건 §9②1호
    case "public_housing_operator":
    case "housing_association":
    case "redevelopment_operator":
    case "clan":
      return "corporate_general";
    // §4의4①5·5의2호 — 적격(2호↑ + 가·나·다목 주택만) 시 §9②1호, 미충족 시 §9②3호
    case "private_rental_operator":
    case "urban_dev_operator":
      return reqs.corpHoldsQualifyingRentalHousingOnly
        ? "corporate_general"
        : "corporate_special";
    // §4의4①6호 — 설립목적·적격주택 충족 시 §9②1호, 미충족 시 §9②3호
    case "social_enterprise":
      return reqs.corpMeetsSocialEnterpriseRequirements
        ? "corporate_general"
        : "corporate_special";
    // 공익법인등(상증법§16) — 공익목적주택만 §9②1호ⓐ, 아니면 §9②2호
    case "public_interest_corp":
      return reqs.corpHoldsOnlyPublicPurposeHousing
        ? "corporate_general"
        : "corporate_public";
    // 그 외 일반법인 — §9②3호
    case "general_corp":
      return "corporate_special";
  }
}

/**
 * 해당 세부유형이 요구하는 조건 플래그 키 (검증·UI 가시성 단일원천).
 * 무조건 유형(1·3·4·7호)·일반법인은 null (조건 입력 불필요).
 * 반환 키는 FormData·엔진 input·CorporateHousingReqs 공용 (E1 단일키).
 */
export function requiredCorporateReqKey(
  type: CorporateHousingType,
  assessmentYear?: number,
): keyof CorporateHousingReqs | null {
  if (assessmentYear !== undefined && assessmentYear <= 2022) {
    // 구 목록: 공익법인등은 무조건(2호) · 도시개발(5의2호)은 목록 밖 · 사회적기업(6호)은 2022부터
    if (type === "private_rental_operator") return "corpHoldsQualifyingRentalHousingOnly";
    if (type === "social_enterprise" && assessmentYear >= 2022) return "corpMeetsSocialEnterpriseRequirements";
    return null;
  }
  if (type === "private_rental_operator" || type === "urban_dev_operator")
    return "corpHoldsQualifyingRentalHousingOnly";
  if (type === "social_enterprise") return "corpMeetsSocialEnterpriseRequirements";
  if (type === "public_interest_corp") return "corpHoldsOnlyPublicPurposeHousing";
  return null;
}

/**
 * 2021·2022 귀속 — 구 법 §9②(2020.8.18.·2021.9.14. 본) 괄호 「대통령령으로 정하는 경우는 제외」.
 *   목록 법인은 §9② 법인 세율에서 빠져 §9① 각호(주택 수·조정 2주택 중과 분기)를 적용받는다 → corporate_public 경로
 *   (기본공제 6억·세부담상한 적용 — 구 §8①·§10도 §9② 세율 적용 법인만 배제).
 *   목록 밖 법인은 §9② 단일세율(3%/6%) → corporate_special.
 * 목록 (KoreanLaw 실독):
 *   - 2021 귀속: 구 영 §4의3①(2021.2.17. 본) 1~5호 — 공공주택사업자·공익법인등·주택조합·정비사업시행자·민간건설임대(요건)
 *   - 2022 귀속: 2022.2.15. 개정으로 6호 사회적기업등(요건)·7호 종중 추가(부칙 §2 — 시행 뒤 납세의무 성립분)
 *   - 5의2호 도시개발·재정비 시행자는 2023.2.28. 개정(부칙 §5 — 시행 뒤 신고·결정·경정분) → 2022 귀속은 목록 밖으로 본다
 */
function resolveLegacyCorporateClass(
  type: CorporateHousingType,
  reqs: CorporateHousingReqs,
  assessmentYear: number,
): CorporateHousingClass {
  switch (type) {
    case "public_housing_operator":
    case "public_interest_corp":
    case "housing_association":
    case "redevelopment_operator":
      return "corporate_public";
    case "private_rental_operator":
      return reqs.corpHoldsQualifyingRentalHousingOnly ? "corporate_public" : "corporate_special";
    case "social_enterprise":
      return assessmentYear >= 2022 && reqs.corpMeetsSocialEnterpriseRequirements ? "corporate_public" : "corporate_special";
    case "clan":
      return assessmentYear >= 2022 ? "corporate_public" : "corporate_special";
    case "urban_dev_operator":
    case "general_corp":
      return "corporate_special";
  }
}

/** 2021·2022 귀속에서 현행 목록과 달라 단일세율이 되는 유형의 안내 (없으면 null) */
export function legacyCorporateTypeNotice(type: CorporateHousingType, assessmentYear: number): string | null {
  if (assessmentYear > 2022) return null;
  if (type === "urban_dev_operator") {
    return "도시개발·재정비 사업시행자(시행령 §4의4①5의2호)는 2023.2.28. 개정으로 추가돼 2022 귀속 이전에는 법인 단일세율로 계산했습니다. 부칙상 2023.2.28. 이후 경정하는 경우에는 적용될 수 있습니다 — 확인 필요.";
  }
  if (assessmentYear <= 2021 && (type === "clan" || type === "social_enterprise")) {
    return "종중·사회적기업등은 2022.2.15. 개정으로 일반 누진세율 법인에 추가돼 2021 귀속은 법인 단일세율로 계산했습니다.";
  }
  return null;
}
