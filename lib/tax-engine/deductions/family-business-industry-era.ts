/**
 * 가업 업종 요건(상증령 §15①)의 시기별 문구 — 판정은 사용자 확인 칸(`isEligibleIndustry`) 하나이고 묻는 내용만 다르다.
 *
 * KoreanLaw MCP 본문 확인 (시행본별 §15):
 *   - 2015.6.4. 시행(MST 171442) §15①: 조특법 §5① 중소기업. 법 §18②2(영농상속) 적용 사업이 주된 사업이면 제외
 *   - 2016.2.5. 시행(MST 180919) §15①: 조특법 §5① 중소기업. 작물재배업(가업용 자산 중 토지·건물 비율 50% 미만인
 *     종자·묘목생산업은 제외 대상에서 빠진다)·축산업·어업 제외
 *   - 2017.2.7. 시행(MST 191562) §15①1호·②1호: 별표에 따른 업종
 * 2016.1.1. 전 상속은 앱이 가업상속공제를 계산하지 않는다.
 */

/** 별표 업종 요건 시행일 — 상속개시분부터 */
const INDUSTRY_SCHEDULE_FROM = "2017-02-07";
/** 작물재배·축산·어업 제외로 바뀐 시행일 */
const EXCLUDED_PRIMARY_INDUSTRY_FROM = "2016-02-05";

export interface FamilyBusinessIndustryText {
  /** 조문 배지를 붙일 법령 — 배지는 현행 본문을 열므로 당시 시행본이 다른 시기에는 없다 */
  lawLinks?: string;
  /** 확인 칸 제목 */
  title: string;
  /** 확인 칸 설명 */
  description: string;
  /** 미충족 사유 (입력 화면 미리보기·결과 카드) */
  reasonLabel: string;
  /** 계산 단계의 제외 사유 */
  stepText: string;
  /** 부표 1 주석의 제외 사유 */
  besshiNote: string;
}

export function familyBusinessIndustryText(deathDate: string | undefined): FamilyBusinessIndustryText {
  if (!deathDate || deathDate >= INDUSTRY_SCHEDULE_FROM) {
    return {
      lawLinks: "상증법",
      title: "별표 업종 해당 (상증령 §15①1·②1)",
      description: "상증령 별표에 열거된 업종 영위 자기 확인",
      reasonLabel: "별표 업종 외 사업 (상증령 §15①1호·②1호)",
      stepText: "별표 업종이 아니어서 공제에서 제외 (상증령 §15①1호·②1호)",
      besshiNote: "별표 업종이 아니라 빼고 적었습니다(상증령 §15①1호·②1호).",
    };
  }
  const excluded =
    deathDate >= EXCLUDED_PRIMARY_INDUSTRY_FROM
      ? "작물재배업·축산업·어업이 주된 사업이면 제외합니다. 종자·묘목생산업은 가업용 자산 중 토지·건물 비율이 50% 미만이면 제외하지 않습니다."
      : "영농상속공제를 적용받는 사업이 주된 사업이면 제외합니다.";
  return {
    title: "당시 중소기업 업종 해당 (상증령 §15①)",
    description: `상속개시일이 속하는 과세연도의 직전 과세연도 말 현재 조세특례제한법 §5① 중소기업의 업종인지 확인합니다. ${excluded}`,
    reasonLabel: "당시 업종 요건 외 사업 (상증령 §15①)",
    stepText: "당시 업종 요건 미충족으로 공제에서 제외 (상증령 §15①)",
    besshiNote: "당시 업종 요건을 갖추지 않아 빼고 적었습니다(상증령 §15①).",
  };
}
