/**
 * 검증 매니페스트 추가분 — 종합부동산세법 토지분 (KoreanLaw 실측)
 *
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";

export const COMPREHENSIVE_ADDITIONS: VerificationRule[] = [
  {
    id: "COMPREHENSIVE.ASSESSMENT_BASE_DATE",
    citation: "종합부동산세법 §3",
    keywords: ["과세기준일", "재산세의 과세기준일"],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE.LAND_TAXATION_METHOD",
    citation: "종합부동산세법 §11",
    keywords: ["종합합산과세대상", "별도합산과세대상", "구분하여 과세"],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE.LAND_TAXPAYER",
    citation: "종합부동산세법 §12",
    keywords: ["5억원을 초과하는 자", "80억원을 초과하는 자", "토지분 재산세의 납세의무자"],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE.LAND_TAX_BASE",
    citation: "종합부동산세법 §13",
    // 법률 제22153호(2026.12.22. 공포, 2027.1.1. 시행) — 하한 60% → 70%. 토지는 시행령이 100%라 계산은 그대로다.
    keywords: ["5억원을 공제한 금액", "80억원을 공제한 금액", "100분의 70부터 100분의 100까지", "공정시장가액비율"],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  /** 2027 귀속 주택분 공정시장가액비율 70% — 시행 전 선반영(comprehensive-historical.ts 2027·2028 행) */
  {
    id: "COMPREHENSIVE.HOUSING_FAIR_MARKET_RATIO_2027",
    citation: "종합부동산세법 §8",
    keywords: ["100분의 70부터 100분의 100까지", "공정시장가액비율"],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  /** 2027 귀속 납세의무 기준 — comprehensive-basic-deduction.ts */
  {
    id: "COMPREHENSIVE.HOUSING_TAXPAYER_THRESHOLD_2027",
    citation: "종합부동산세법 §7",
    keywords: ["다음 각 호의 구분에 따른 금액을 초과하는 자", "14억원", "0원", "9억원"],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  /** 2027 귀속 거주별 기본공제 — 4호 계산식(4억 + 5억 × 거주주택가액 ÷ 주택가액합계액)은 그림이라 키워드로 대조할 수 없다 */
  {
    id: "COMPREHENSIVE.HOUSING_DEDUCTION_BY_RESIDENCE_2027",
    citation: "종합부동산세법 §8",
    keywords: ["소유한 주택에 거주하는 자", "14억원", "12억원", "6억원", "공동명의 1주택", "총 4회를 초과할 수 없다"],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  /** 2027 귀속 1세대 1주택 세액공제 — comprehensive-period-credit.ts */
  {
    id: "COMPREHENSIVE.ONE_HOUSE_CREDIT_2027",
    citation: "종합부동산세법 §9",
    keywords: [
      "600만원(2027년에 납세의무가 성립하는 경우에는 800만원)을 초과하는 경우",
      "거주기간별 공제율",
      "보유기간 중 거주한 기간을 합산",
      "다음 각 호에 따른 금액 중 더 큰 금액을 공제액으로 한다",
      "합산하여 4년 이내",
      "해당 연도 9월 16일부터 9월 30일까지",
    ],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  /** 조특법 의제 2종의 세액공제 안분(§9⑦5·6호, 2027 귀속부터) — comprehensive-special-act-house.ts */
  {
    id: "COMPREHENSIVE.ONE_HOUSE_CREDIT_SPECIAL_ACT_APPORTION_2027",
    citation: "종합부동산세법 §9",
    keywords: ["인구감소지역등주택분에 해당하는 산출세액", "준공후미분양주택분에 해당하는 산출세액"],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  /** 조특법 §71의2② — 1채 취득 · 취득기간 · 1세대 1주택자 의제 문언(§7①1호 인용은 2027.1.1. 이후 취득분) */
  {
    id: "COMPREHENSIVE.SPECIAL_ACT_POP_DECLINE_71_2",
    citation: "조특법 §71의2",
    keywords: [
      "2024년 1월 4일부터 2029년 12월 31일까지의 기간 중에 인구감소지역등주택 1채를 취득한 경우",
      "제7조제1항제1호에 따른 1세대 1주택자로 본다",
      "해당 연도 9월 16일부터 9월 30일까지",
    ],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292831",
  },
  /** 조특법 §98의9② — 채수 제한 문구가 없다 */
  {
    id: "COMPREHENSIVE.SPECIAL_ACT_UNSOLD_98_9",
    citation: "조특법 §98의9",
    keywords: ["2024년 1월 10일부터 2027년 12월 31일까지의 기간 중에 준공후미분양주택을 취득한 경우", "제7조제1항제1호에 따른 1세대 1주택자로 본다"],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292831",
  },
  /** 조특령 §68의2 — 종부세는 취득일과 과세기준일 두 시점의 가액을 본다 */
  {
    id: "COMPREHENSIVE.SPECIAL_ACT_POP_DECLINE_DECREE_68_2",
    citation: "조특령 §68의2",
    keywords: ["해당 주택 취득일 및 「종합부동산세법」 제3조에 따른 과세기준일", "다음 연도부터는 그 신청 내용에 변동이 없으면 신청하지 않을 수 있다"],
    keywordMode: "ALL",
  },
  /** 2027·2028 귀속 주택분 세율 — 표의 구간별 기초세액으로 누진공제를 역산했다 */
  {
    id: "COMPREHENSIVE.HOUSING_TAX_RATE_2027",
    citation: "종합부동산세법 §9",
    keywords: [
      "2027년에 납세의무가 성립하는 경우", "2028년 이후에 납세의무가 성립하는 경우",
      "1천140만원", "3천90만원", "8천90만원", "1억9천970만원",
      "3천740만원", "1억1천240만원", "2억8천840만원", "1천분의 35", "1천분의 50",
    ],
    keywordMode: "ALL",
    basis: "announced",
    announcedMst: "292835",
  },
  {
    id: "COMPREHENSIVE.LAND_TAX_RATE_AND_AMOUNT",
    citation: "종합부동산세법 §14",
    keywords: ["토지분 종합합산세액", "토지분 별도합산세액", "토지분 재산세로 부과된 세액", "이를 공제한다"],
    keywordMode: "ALL",
  },
  /** 2028 귀속 종합합산 최고세율 4% — §14 개정규정은 2028.1.1. 시행(부칙 §1 단서) */
  {
    id: "COMPREHENSIVE.LAND_TAX_RATE_2028",
    citation: "종합부동산세법 §14",
    keywords: ["45억원을 초과하는 금액의 1천분의 40"],
    basis: "announced",
    announcedMst: "292835",
  },
  {
    id: "COMPREHENSIVE.LAND_TAX_BURDEN_CEILING",
    citation: "종합부동산세법 §15",
    keywords: ["100분의 150을 초과하는 경우", "이를 없는 것으로 본다", "직전년도에 해당 토지에 부과된"],
    keywordMode: "ALL"  },
  /** §6③ — 재산세 감면대상 주택·토지 공시가격 = 공시가격 − 공시가격 × 감면비율 (집행기준 6-0-1) */
  {
    id: "COMPREHENSIVE.PROPERTY_TAX_REDUCTION_PRICE",
    citation: "종합부동산세법 §6",
    keywords: ["재산세의 감면규정", "재산세 감면비율", "100분의 100으로 본다", "공제한 금액을 공시가격으로 본다"],
    keywordMode: "ALL",
  },

  // ── 🆕 2026-08-05 시행령 커버리지 개방분 ────────────────────────────
  /** §1의2④⑤ — 혼인 10년(제34994호 부칙 §2 2024년분부터)·동거봉양 합가 10년 각각 1세대(집행기준 2-1의2-4) */
  {
    id: "COMPREHENSIVE_DECREE.HOUSEHOLD_MARRIAGE_COHABIT",
    citation: "종합부동산세법 시행령 §1의2",
    keywords: ["혼인한 날부터 10년 동안은", "동거봉양(同居奉養)하기 위하여 합가(合家)함으로써", "합가한 날부터 10년 동안", "각각 1세대로 본다"],
    keywordMode: "ALL",
  },
  /** §4의5①② — 보유기간별 공제 보유기간 기산일 특례: 멸실 재건축·재개발(멸실 주택 취득일)·배우자 상속(피상속인 취득일). 집행기준 9-4의5-1 */
  {
    id: "COMPREHENSIVE_DECREE.HOLDING_PERIOD_START",
    citation: "종합부동산세법 시행령 §4의5",
    keywords: [
      "주택 보유기간의 산정",
      "멸실되어 재건축 또는 재개발하는 주택에 대하여는 그 멸실된 주택을 취득한 날부터 보유기간을 계산한다",
      "배우자로부터 상속받은 주택에 대하여는 피상속인이 해당 주택을 취득한 날부터 보유기간을 계산한다",
    ],
    keywordMode: "ALL",
  },
  /** §5의2 — 부부 공동명의 1주택자 특례: 거주자 요건·납세의무자(2026.2.27. 개정 = 합의)·변경신청·배우자 지분 합산. 집행기준 10의2-5의2-1 */
  {
    id: "COMPREHENSIVE_DECREE.JOINT_OWNERSHIP_ONE_HOUSE",
    citation: "종합부동산세법 시행령 §5의2",
    keywords: [
      "공동 소유자간 합의로 정한 사람",
      "변경된 경우 법 제10조의2제2항에서 정한 기간에 변경신청을 해야 한다",
      "그 배우자 소유의 주택지분을 합산하여 계산한다",
      "해당 과세대상 1주택 지분 전체에 대하여 계산한 금액으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_RENTAL_HOUSE",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["합산배제 임대주택", "공공주택사업자", "임대사업자", "사업자등록"],
    keywordMode: "ALL",
  },
  /** §3① 각 호 외의 부분 후단 — 보유현황 신고기간 종료일까지 사업자등록하면 과세기준일 현재 한 것으로 봄 */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_RENTAL_FILING_DEADLINE_DEEMED",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["과세기준일 현재 임대를 개시한 자가", "보유현황 신고기간 종료일까지 임대사업자로서 사업자등록을 하는 경우"],
    keywordMode: "ALL",
  },
  /** §3⑥ — 다가구주택은 1구를 1호의 주택으로 본다(T-14 의제 다가구 구별 판정 · 부칙<제30404호> 제6조 경과조치와 함께 인용) */
  {
    id: "COMPREHENSIVE_DECREE.MULTIFAMILY_ONE_GU_ONE_HO",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["다가구주택은", "1구를 1호의 주택으로 본다"],
    keywordMode: "ALL",
  },
  /** §3⑦4호 — 공실 2년 이내 계속 임대 간주(T-12) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_RENTAL_VACANCY_2Y",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["기존 임차인의 퇴거일부터 다음 임차인의 입주일까지의 기간이 2년 이내인 경우에는 계속 임대하는 것으로 본다"],
    keywordMode: "ALL",
  },
  /** §3⑧ — 5% 요건 위반 뒤 연속 2개 과세연도 제외(T-07b) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_RENTAL_RENT_VIOLATION_2Y",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["해당 과세연도를 포함하여 연속하는 2개 과세연도까지는 합산배제 임대주택에서 제외한다"],
    keywordMode: "ALL",
  },
  /** 법 §8③ — 합산배제 주택 보유현황 신고기간 9.16.~9.30. */
  {
    id: "COMPREHENSIVE.HOLDING_STATUS_REPORT_PERIOD",
    citation: "종합부동산세법 §8",
    keywords: ["9월 16일부터 9월 30일까지", "보유현황을 신고하여야 한다"],
    keywordMode: "ALL",
  },
  /** §3①1호·2호 단서 — 민간건설·민간매입임대는 2018.3.31. 이전 사업자등록등 주택으로 한정(대통령령 제28645호) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_RENTAL_REG_CAP_2018",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["2018년 3월 31일 이전에", "사업자등록등", "민간매입임대주택의 경우에는"],
    keywordMode: "ALL",
  },
  /** §3①8호 나목1) — 1주택 이상 보유 세대의 세대원이 새로 취득한 조정대상지역 장기일반민간임대주택 제외(대통령령 제29243호·제30921호) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_8NA1_REGULATED_NEW_ACQ",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["세대원이 새로 취득", "조정대상지역의 공고가 있은 날 이전에"],
    keywordMode: "ALL",
  },
  /** §3①8호 나목2) — 법인이 공고 후 사업자등록등을 신청한 조정대상지역 장기일반민간임대주택 제외(대통령령 제30921호) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_8NA2_CORP_REGULATED_APP",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["법인 또는 법인으로 보는 단체가", "이미 공고된 조정대상지역의 경우 2020년 6월 17일을 말한다"],
    keywordMode: "ALL",
  },
  /** §3①8호 나목3) — 2020.7.11. 이후 등록 신청한 아파트 장기일반 민간매입임대주택 제외(대통령령 제31085호) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_8NA3_APARTMENT_AFTER_0711",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["2020년 7월 11일 이후 종전의", "아파트를 임대하는 민간매입임대주택"],
    keywordMode: "ALL",
  },
  /** §3①7호 단서·8호 나목4) — 2020.7.11. 이후 단기 → 장기일반·공공지원 변경신고 주택 제외(대통령령 제31085호) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_SHORT_TO_LONG_AFTER_0711",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["2020년 7월 11일 이후 같은 법 제5조제3항에 따라", "장기일반민간임대주택으로 변경신고한 주택"],
    keywordMode: "ALL",
  },
  /** §3①11호 나목1) — 이미 공고된 조정대상지역은 2018.9.13. 기준(대통령령 제35352호 · 2025.6.4. 시행) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_11NA1_REGULATED_NEW_ACQ",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["이미 공고된 조정대상지역의 경우 2018년 9월 13일을 말한다", "제2조제6호의2에 따른 단기민간임대주택"],
    keywordMode: "ALL",
  },
  /** §3①11호 나목2) — 법인이 공고 후 사업자등록등을 신청한 조정대상지역 단기민간임대주택(대통령령 제35352호) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_11NA2_CORP_REGULATED_APP",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["법인 또는 법인으로 보는 단체가", "제2조제6호의2에 따른 단기민간임대주택"],
    keywordMode: "ALL",
  },
  /** §3①1·2·7·8호 가목 — 30호 이상 상향 가격 구간(대통령령 제35352호 · 2025.2.28. 신설, 부칙 §2① 2025 과세연도부터) */
  {
    id: "COMPREHENSIVE_DECREE.THIRTY_PLUS_PRICE_TIER",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["30호 이상의 주택을 임대하는 경우", "30호 이상의 주택의 임대를 개시한 날", "12억원"],
    keywordMode: "ALL",
  },
  /** §3①7호 나목·8호 가목2) — 장기일반민간임대주택등 의무임대기간 10년(2020.8.18. 이후 등록 신청분 · 부칙<제31085호> §3·§4) */
  {
    id: "COMPREHENSIVE_DECREE.MANDATORY_PERIOD_LONG_10Y",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["10년 이상 계속하여 임대하는 것일 것", "같은 법 시행령 제34조제1항제3호에 따른 시점부터 그 기간을 계산한다"],
    keywordMode: "ALL",
  },
  /** §3①1·3·7·10호 「요건을 모두 갖춘 주택이 2호 이상」 · §3⑤ 1·6·7·10호 호수는 같은 시·도별 합산(3호는 ⑤ 밖) */
  {
    id: "COMPREHENSIVE_DECREE.TWO_PLUS_UNITS",
    citation: "종합부동산세법 시행령 §3",
    keywords: [
      "요건을 모두 갖춘 주택이 2호 이상인 경우 그 주택",
      "같은 특별시ㆍ광역시 또는 도에 소재하는 주택별로 각각 합산하여 계산한다",
    ],
    keywordMode: "ALL",
  },
  /** §3①4호 — 미임대 민간건설임대주택(소유 · 사용승인 후 미임대 2년 이내 · 9억) */
  {
    id: "COMPREHENSIVE_DECREE.VACANT_CONSTRUCTION_4HO",
    citation: "종합부동산세법 시행령 §3",
    keywords: [
      "소유(제4호 또는 제9호의 주택을 소유한 경우를 말한다)",
      "임대된 사실이 없고, 그 임대되지 아니한 기간이 2년 이내일 것",
      "합산배제신고를 한 연도의 과세기준일 현재의 공시가격이 9억원 이하일 것",
    ],
    keywordMode: "ALL",
  },
  /** §3①5호 — 부동산투자회사 등 2008년 취득 매입임대(5호 이상 · 2008 공시가격 6억 · 수도권 밖) */
  {
    id: "COMPREHENSIVE_DECREE.REIT_PURCHASE_5HO",
    citation: "종합부동산세법 시행령 §3",
    keywords: [
      "2008년 1월 1일부터 2008년 12월 31일까지 취득 및 임대하는 매입임대주택",
      "2008년도 과세기준일의 공시가격이 6억원 이하일 것",
    ],
    keywordMode: "ALL",
  },
  /** §3①9호 — 분양전환공공임대 임대의무기간 만료 후 미분양전환(만료일 다음 날부터 2년 이내) */
  {
    id: "COMPREHENSIVE_DECREE.CONVERSION_PENDING_9HO",
    citation: "종합부동산세법 시행령 §3",
    keywords: [
      "임대의무기간이 만료된 후 분양전환이 이루어지지 않은 주택",
      "임대의무기간 만료일의 다음 날부터 2년 이내인 경우로 한정한다",
    ],
    keywordMode: "ALL",
  },
  /** §3①6호 — 미분양매입임대주택(2008.6.11.~2009.6.30. 최초 분양계약 · 5호 이상 · 수도권 밖 · 서류 제출) */
  {
    id: "COMPREHENSIVE_DECREE.UNSOLD_PURCHASE_RENTAL",
    citation: "종합부동산세법 시행령 §3",
    keywords: [
      "2008년 6월 11일부터 2009년 6월 30일까지 최초로 분양계약을 체결하고 계약금을 납부한 주택",
      "미분양매입임대주택",
      "미분양주택 확인서 사본",
    ],
    keywordMode: "ALL",
  },
  /** §3①6호 가목 단서 1) — 2020.7.11. 이후 단기민간임대 등록 신청(대통령령 제31085호) */
  {
    id: "COMPREHENSIVE_DECREE.UNSOLD_6HO_GA1_SHORT_AFTER_0711",
    citation: "종합부동산세법 시행령 §3",
    keywords: ["같은 법 제2조제6호에 따른 단기민간임대주택", "법률 제17482호 민간임대주택에 관한 특별법 일부개정법률로 개정되기 전의 것"],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_EMPLOYEE_HOUSE",
    citation: "종합부동산세법 시행령 §4",
    keywords: [
      "합산배제 사원용주택등",
      "종업원에게 무상이나 저가로 제공",
      "사내근로복지기금",
    ],
    keywordMode: "ALL",
  },
  /** 영 §4①1·3·8·12호 — 사원용(국민주택규모 이하이거나 공시가격 상한 이하)·미분양(사업자등록·건축 소유)·등록문화유산·노인복지주택 (2026.12.3. 시행본 실독 2026-12-16) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_SECTION4_ITEMS",
    citation: "종합부동산세법 시행령 §4",
    keywords: [
      "국민주택규모 이하이거나 과세기준일 현재 공시가격이 6억원 이하인 주택",
      "해당 법인의 주주 또는 출자자인 임원",
      "과세기준일 현재 사업자등록을 한 다음 각 목의 어느 하나에 해당하는 자가 건축하여 소유하는 주택",
      "에 따른 등록문화유산",
      "소유한 해당 노인복지주택",
    ],
    keywordMode: "ALL",
  },
  /** 영 §4①4호·③ — 어린이집용 주택: 세대원이 인가·위탁받은 어린이집 · 고유번호 부여 후 5년 · 충족 간주 (2026.12.3. 시행본 실독 2026-12-16) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_DAYCARE_4HO",
    citation: "종합부동산세법 시행령 §4",
    keywords: [
      "다음 각 목의 어린이집으로 사용하는 주택으로서 세대원이",
      "전환하기 전의 운영기간을 포함하며",
      "이상 계속하여 어린이집으로 운영하는 주택",
      "어린이집용 주택의 의무운영기간을 충족하는 것으로 본다",
    ],
    keywordMode: "ALL",
  },
  /** 영 §4①2·5·7·13·18~27호 — 요건 확인형 호(comprehensive-exclusion-checklist.ts) (2026.12.3. 시행본 실독 2026-12-16) */
  {
    id: "COMPREHENSIVE_DECREE.EXCLUDED_SECTION4_CHECKLIST",
    citation: "종합부동산세법 시행령 §4",
    keywords: [
      "「건축법 시행령」 별표 1 제2호 라목의 기숙사",
      "주택의 시공자가 제3호가목 또는 나목의 자로부터 해당 주택의 공사대금으로 받은 제3호에 따른 미분양 주택",
      "연구원에게 제공하는 주택으로서 2008년 12월 31일 현재 보유하고 있는 주택",
      "향교 또는 향교재단이 소유한 주택의 부속토지",
      "주택매수의 청구에 따라 사업자가 취득하여 보유하는 주택",
      "해당 거주자에게 매입한 주택을 5년 이상 임대하고 임대기간 종료 후에 그 주택을 재매입할 수 있는 권리를 부여할 것",
      "매입 당시 해당 주택의 공시가격이 5억원 이하일 것",
      "토지임대부 분양주택의 공공매입신청에 따라 한국토지주택공사가 취득하여 보유하는 주택",
      "주택건설사업을 위하여 멸실시킬 목적으로 취득하여 그 취득일부터 3년 이내에 멸실시키는 주택",
      "장기일반민간임대주택등의 부속토지",
      "전통사찰보존지 내 주택의 부속토지",
      "지분적립형 분양주택(주택지분의 일부를 소유하는 경우에는 해당 지분을 말한다)",
      "구분소유권의 매수청구에 따라",
    ],
    keywordMode: "ALL",
  },
  /** 시행규칙 §4의4 — 주택을 멸실시키지 못한 정당한 사유 (영 §4①21호) */
  {
    id: "COMPREHENSIVE_RULE.DEMOLITION_JUSTIFIED_REASON",
    citation: "종합부동산세법 시행규칙 §4의4",
    keywords: [
      "법령에 따른 제한으로 주택의 멸실이 지연되거나 주택을 멸실시킬 수 없는 경우",
      "천재지변이나 이에 준하는 재해로 주택의 멸실이 지연되거나 주택을 멸실시킬 수 없는 경우",
    ],
    keywordMode: "ALL",
  },
  /** 시행규칙 §2의3 — 「저가로 제공」 = 전세금·임대보증금이 공시가격의 10% 이하 */
  {
    id: "COMPREHENSIVE_RULE.EMPLOYEE_LOW_PRICE",
    citation: "종합부동산세법 시행규칙 §2의3",
    keywords: ["저가로 제공하는 사용자 소유의 주택", "해당 주택 공시가격의 100분의 10 이하인 주택"],
    keywordMode: "ALL",
  },
  /** 시행규칙 §4 — 미분양 주택의 범위: 재산세 납세의무 최초 성립일부터 5년 · 2025 과세기준일 경과조치 6·7년 */
  {
    id: "COMPREHENSIVE_RULE.UNSOLD_HOUSING_SCOPE",
    citation: "종합부동산세법 시행규칙 §4",
    keywords: [
      "주택을 신축하여 판매하는 자가 소유한",
      "납세의무가 최초로 성립하는 날부터 5년이 경과하지 않은 주택",
      "5년은 경과했으나 7년은 경과하지 않은 경우: 7년",
      "4년은 경과했으나 5년은 경과하지 않은 경우: 6년",
    ],
    keywordMode: "ALL",
  },
  /**
   * 🔴 G-21 — 합산배제 사후관리 위반 추징의 **진짜 근거**.
   *
   * 종전 `legal-codes/comprehensive.ts`는 이를 「§8③」(9/16~9/30 보유현황 신고의무)으로
   * 인용해 두어 조문 링크가 추징 요건에 닿지 않았다. 추징을 명하는 것은 §17⑤이고,
   * 붙는 금액은 「가산세」가 아니라 「이자상당가산액」이다.
   */
  {
    id: "COMPREHENSIVE.DECISION_CORRECTION_RECAPTURE",
    citation: "종합부동산세법 §17",
    keywords: [
      "경감받은 세액과 이자상당가산액을 추징",
      "과세표준 합산의 대상이 되는 주택에서 제외된 주택",
      "1세대 1주택자로 본 납세의무자",
    ],
    keywordMode: "ALL",
  },
  /**
   * 🔴 G-21 — 이자상당가산액의 기간·율. 국세기본법 §47의4(납부지연가산세)가 아니다.
   * 「1일당 10만분의 22」와 「납부기한 다음 날부터 … 고지일까지」가 이 항에 있다.
   */
  {
    id: "COMPREHENSIVE_DECREE.RECAPTURE_INTEREST",
    citation: "종합부동산세법 시행령 §10",
    keywords: [
      "추징해야 하는 이자상당가산액",
      "납부기한 다음 날부터",
      "1일당 10만분의 22",
      "임대사업자 등록이 말소된 경우",
    ],
    keywordMode: "ALL",
  },
  /**
   * 추징 계산기 §10③ 각 호 — 추징하지 않는 경우(2020.10.7. 신설 · 2025.2.28. 개정 · 2026.10.1. 시행본 2026-11-17 조회).
   * 계획서 comprehensive-rental-excl-recapture-calculator.plan.md §2·§5.2. 호마다 규칙을 따로 둔다(한 호가 개정돼도 어느 호인지 보이도록).
   */
  {
    id: "COMPREHENSIVE_DECREE.RECAPTURE_EXEMPT_1HO",
    citation: "종합부동산세법 시행령 §10",
    keywords: [
      "경감받은 세액과 이자상당가산액을 추징하지 않는다",
      "최소 임대의무기간이 지난 후에",
      "요건을 충족하지 않게 된 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE_DECREE.RECAPTURE_EXEMPT_2HO",
    citation: "종합부동산세법 시행령 §10",
    keywords: ["제6조제1항제11호 또는 같은 조 제5항에 따라 임대사업자 등록이 말소된 경우"],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE_DECREE.RECAPTURE_EXEMPT_3HO",
    citation: "종합부동산세법 시행령 §10",
    keywords: [
      "소규모주택정비사업으로 당초의 합산배제 임대주택이 멸실되어 새로 취득하거나",
      "리모델링으로 새로 취득한 주택",
      "새로 취득한 주택의 준공일부터 6개월이 되는 날이 2020년 7월 10일 이전인 경우는 제외한다",
      "해당 주택에 대하여 임대사업자 등록을 하지 않았을 것",
    ],
    keywordMode: "ALL",
  },
  /**
   * 추징 §10③3호 가목 신청 가능 기간(V-12 · 2026-11-17 현행 MST 276995 실독) — 2020.8.18. 개정으로 §2 6호(종전 단기) 삭제,
   * 5호에서 아파트 민간매입임대 제외. 현행 6의2호(6년 단기 · 아파트 제외)는 종전 단기가 아니다. 이 문언이 바뀌면 가목 상한(2020-08-17)을 다시 본다.
   */
  {
    id: "PRIVATE_RENTAL.RECAPTURE_3HO_GA_KINDS_ABOLISHED",
    citation: "민간임대주택에 관한 특별법 §2",
    keywords: [
      "를 임대하는 민간매입임대주택은 제외한다",
      "6년 이상 임대할 목적으로 취득하여 임대하는 민간임대주택",
    ],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE_DECREE.PROPERTY_TAX_DEDUCTION_CALC",
    citation: "종합부동산세법 시행령 §4의3",
    keywords: [
      "주택분 종합부동산세에서 공제되는 재산세액의 계산",
      "공정시장가액비율",
      "표준세율",
    ],
    keywordMode: "ALL",
  },
  /** §4의2 — §8④2~4호 1세대 1주택자 의제 요건(일시적 2주택 기간·상속주택 3요건·지방 저가주택 공시가격·지역). 집행기준 8-4의2-1 */
  {
    id: "COMPREHENSIVE_DECREE.ONE_HOUSE_DEEMED_SCOPE",
    citation: "종합부동산세법 시행령 §4의2",
    keywords: [
      "신규주택을 취득한 날부터 다음 각 호의 구분에 따른 기간이 경과하지 않은 경우",
      "과세기준일 현재 상속개시일부터 5년이 경과하지 않은 주택",
      "지분율이 100분의 40 이하인 주택",
      "공시가격이 4억원 이하일 것",
      "서울특별시를 제외한 수도권 중",
    ],
    keywordMode: "ALL",
  },
  /** 칙 §4의6 — 영 §4의2③2호 라목 수도권 지방 저가주택 지역(가평·연천·강화·옹진) */
  {
    id: "COMPREHENSIVE_RULE.METRO_REGIONAL_LOW_PRICE_AREA",
    citation: "종합부동산세법 시행규칙 §4의6",
    keywords: ["경기도 가평군 및 연천군", "인천광역시 강화군 및 옹진군"],
    keywordMode: "ALL",
  },
  /** §4의3③3호 다목·바목 — 세율 적용 주택 수 제외(무허가 부속토지·소형 신축·준공 후 미분양·인구감소·관심지역). 집행기준 9-4의3-7 */
  {
    id: "COMPREHENSIVE_DECREE.RATE_HOUSE_COUNT_EXCLUSION",
    citation: "종합부동산세법 시행령 §4의3",
    keywords: [
      "토지를 사용할 수 있는 권원이 없는 자가",
      "전용면적이 60제곱미터 이하일 것",
      "취득가액이 7억원 이하일 것",
      "2026년 1월 1일 이후 취득하는 주택으로서",
      "인구감소관심지역",
    ],
    keywordMode: "ALL",
  },
  /** 칙 §4의8 — 바목1)마)·2)라) 요건(사업주체·분양사업자에게서 최초 계약 · 입주 사실 없음 · 준공 후 미분양 확인) */
  {
    id: "COMPREHENSIVE_RULE.SMALL_NEW_UNSOLD_REQUIREMENTS",
    citation: "종합부동산세법 시행규칙 §4의8",
    keywords: ["최초로 체결한 자일 것", "다른 자가 해당 주택에 입주한 사실이 없을 것", "준공 후 미분양주택이라는 확인을 받은 주택일 것"],
    keywordMode: "ALL",
  },
  /** §4의4① — 일반 누진세율 법인(5의2호 도시개발·6호 사회적기업등·7호 종중 포함). 집행기준 9-4의4-1 */
  {
    id: "COMPREHENSIVE_DECREE.GENERAL_RATE_CORPORATIONS",
    citation: "종합부동산세법 시행령 §4의4",
    keywords: ["일반 누진세율이 적용되는 법인 등", "「도시개발법」 제21조의3제1항", "사회적협동조합", "종중(宗中)"],
    keywordMode: "ALL",
  },
];
