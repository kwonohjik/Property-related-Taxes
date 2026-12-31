/** 영농상속공제 요건 — 일괄 입력(FarmingEligibilitySection)과 상속인별 카드(HeirAssessmentCard)가 같이 쓰는 문구 */

/** 후계자 토글의 조문 배지 — 「상증칙」은 자동 추출이 읽지 못해 직접 지정한다 */
export const SUCCESSOR_LAW_REFS = [{ label: "상증칙 §7①", legalBasis: "상속세및증여세법 시행규칙 §7①" }];

/** 상증칙 §7① — 영농·영어·임업후계자 */
export const SUCCESSOR_DESCRIPTION =
  "후계농·청년창업형 농어업경영인, 임업후계자, 농업·수산계열 학교 재학·졸업자(상증칙 §7①). 18세·2년·거주 면제(피상속인 요건은 별개)";

/** 상증령 §16⑭2호 + 소득세법 시행령 §208⑤2호 가·나·다목 */
export const GROSS_RECEIPT_TEST_DESCRIPTION =
  "농업·임업·어업·부동산임대업·농어가부업을 뺀 사업소득 총수입금액이 업종별 기준(도소매 3억·제조·음식 1억5천·전문·교육·보건 등 서비스 7,500만원 — 소령 §208⑤2호 각 목) 이상. 2026.2.27 신설";

export const INCOME_EXEMPT_REASON =
  "직접 영농 종사 요건이 없어 본인 소득은 보지 않습니다 (해석례 없음 — 확인 필요)";
