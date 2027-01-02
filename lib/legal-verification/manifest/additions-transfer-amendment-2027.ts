/**
 * 검증 매니페스트 추가분 — 2026.12.22. 공포 개정세법 중 「개정 미반영」 고지가 인용하는 조문
 *
 * 상수: `TRANSFER_AMENDMENT_2027.*`(`legal-codes/transfer-amendment-2027.ts`).
 * 2027.1.1. 시행분은 시행본(enforced)과 대조한다(PR-8에서 환원). 2028.1.1. 시행분(§95 ②④⑩⑪ · §104①8호 세율표)만 `basis: "announced"`(공포본 대조)이고,
 * PR-16b에서 `basis`·`announcedMst`를 지워 enforced로 되돌린다.
 * 키워드는 법제처 공포본(소득세법 lsiSeq 292829 · 조특법 lsiSeq 292831) 본문의 verbatim 표현이다(2026-12-23 확인).
 *
 * 계획서: docs/00-pm/transfer-2027-amendment.plan.md §6
 */

import type { VerificationRule } from "../verifier-types";

/** 법령일련번호 — 시행 전 공포본은 검색으로 닿지 않아 직접 지정한다(`verifier-types.ts` `announcedMst`) */
const INCOME_TAX_ACT_22151 = "292829";
const SPECIAL_TAX_ACT_22152 = "292831";
const LOCAL_SPECIAL_ACT_22178 = "294285";

export const TRANSFER_AMENDMENT_2027_ADDITIONS: VerificationRule[] = [
  {
    id: "TRANSFER_AMENDMENT_2027.LONG_RESIDENCE_DEDUCTION",
    citation: "소득세법 §95 ②",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: [
      "장기거주 소득공제액",
      "표 1에 따른 거주기간별 공제율과 보유기간별 공제율 중 높은 것으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LONG_HOLDING_DEDUCTION",
    citation: "소득세법 §95 ③",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["장기보유 소득공제액", "조합원으로부터 취득한 것은 제외한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION",
    citation: "소득세법 §95 ④",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: [
      "제104조의3에 따른 비사업용 토지",
      "납세자별 연간 한도액: 10억원(2028년 과세기간은 20억원)",
    ],
    keywordMode: "ALL",
  },
  {
    // SR1225-63 — 배제 사유 문구의 근거(2026-12-25 공포본 확인). 호 번호는 파서가 항까지만 읽어 키워드로 고정한다.
    id: "TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_UNREGISTERED",
    citation: "소득세법 §95 ④1호",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["제2항 및 제3항을 적용하지 아니한다", "제104조제3항에 따른 미등기양도자산"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE",
    citation: "소득세법 §95 ④2호",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["제2항 및 제3항을 적용하지 아니한다", "제104조제7항 각 호에 따른 자산"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_NBL",
    citation: "소득세법 §95 ④3호",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["제2항 및 제3항을 적용하지 아니한다", "제104조의3에 따른 비사업용 토지"],
    keywordMode: "ALL",
  },
  {
    // 지정지역 비사업용 토지 추가 가산 — 현행 규정(계산 미반영 고지의 근거)
    id: "TRANSFER_AMENDMENT_2027.DESIGNATED_AREA_NBL_RATE",
    citation: "소득세법 §104 ④3호",
    keywords: ["제104조의2제2항에 따른 지정지역에 있는 부동산으로서 제104조의3에 따른 비사업용 토지"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LOCAL_DESIGNATED_AREA_NBL_RATE",
    citation: "지방세법 §103의3 ⑤3호",
    keywords: ["지정지역에 있는 부동산으로서 같은 법 제104조의3에 따른 비사업용 토지", "1천분의 10을 더한 세율"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.HOLDING_PERIOD",
    citation: "소득세법 §95 ⑩",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["제2항 및 제3항에서 규정하는 자산의 보유기간은 그 자산의 취득일부터 양도일까지로 한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.HOUSE_TO_NON_HOUSE",
    citation: "소득세법 §95 ⑪",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["양도일 기준으로 용도변경 전 주택이 제104조제7항 각 호의 주택에 해당하는 경우"],
    keywordMode: "ALL",
  },
  {
    // 비사업용 토지(8호) 세율표의 첫 칸 — 종전 100분의 16에서 오른다(+10%p → +20%p). 9호는 8호 세율을 따른다.
    id: "TRANSFER_AMENDMENT_2027.NON_BUSINESS_LAND_RATE",
    citation: "소득세법 §104 ①",
    basis: "announced",
    announcedMst: INCOME_TAX_ACT_22151,
    keywords: ["100분의 26"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LONG_RESIDENCE_BASIC_DEDUCTION",
    citation: "소득세법 §103 ①",
    keywords: [
      "보유기간 중 거주기간이 10년 이상이고 양도가액이 30억원 이하인 주택",
      "연 2천500만원을 공제하되",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.SURCHARGE_RELIEF",
    citation: "소득세법 §104 ⑧",
    keywords: [
      "보유기간 등을 고려하여 대통령령으로 정하는 주택을 양도하는 경우에는 다음 각 호의 구분에 따른 세율을 적용한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.SURCHARGE_SHORT_TERM_COMPARE",
    citation: "소득세법 §104 ⑨",
    keywords: ["보유기간이 2년 미만"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.TREASURY_STOCK",
    citation: "소득세법 §94 ①",
    keywords: [
      "해당 주식등의 양도가 법인의 자기주식등의 취득으로 인한 경우에는",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.CAPITAL_AREA_RELOCATION",
    citation: "조특법 §71의3",
    keywords: [
      "2027년 1월 1일부터 2028년 12월 31일까지 대통령령으로 정하는 특수관계인 외의 자에게 양도하는 거주자",
      "60세 이상일 것",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.PUBLIC_RENTAL_LAND",
    citation: "조특법 §97의10",
    keywords: [
      "2028년 12월 31일까지 주택 건설을 위한 토지를 양도함으로써 발생하는 소득에 대해서는 양도소득세의 100분의 15",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.PURCHASED_RENTAL_APARTMENT",
    citation: "조특법 §97의11",
    keywords: [
      "매입임대아파트",
      "제8항에 따른 적용기간 중에 양도하는 경우에는",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.COMPENSATION_PRESALE_RIGHT",
    citation: "조특법 §97의12",
    keywords: [
      "공공주택 현물보상분양권",
    ],
    keywordMode: "ALL",
  },
  {
    // 현행 시행 조문이라 basis 없음. 본문만 대조한다 — 유효기간(법률 제12955호 부칙 §2 · 제22178호로 2029.12.31.)은 조문 API 대상이 아니라
    // 다음 기한이 끝나는 2029년 말에 직접 확인한다.
    id: "TRANSFER_AMENDMENT_2027.LOCAL_TAX_REDUCTION",
    citation: "지방세특례제한법 §167의2",
    keywords: ["100분의 10에 해당하는 개인지방소득세를 공제ㆍ감면한다"],
    keywordMode: "ALL",
  },
  {
    // 지방세법 §103의3⑪ — 2027.1.1. 시행 본문(법률 제22177호). 부칙 §10②는 조문 API 대상이 아니다(coverage.ts 참조)
    id: "TRANSFER_AMENDMENT_2027.LOCAL_SURCHARGE_RELIEF",
    citation: "지방세법 §103의3",
    keywords: [
      "보유기간 등을 고려하여 대통령령으로 정하는 주택을 양도하는 경우에는 다음 각 호의 구분에 따른 세율을 적용한다",
      "1천분의 5(제10항제3호 및 제4호의 경우 1천분의 10)를 더한 세율",
      "1천분의 10(제10항제3호 및 제4호의 경우 1천분의 15)을 더한 세율",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LOCAL_SURCHARGE_SHORT_TERM_COMPARE",
    citation: "지방세법 §103의3",
    keywords: ["제10항 또는 제11항에 따른 세율을 적용하여 계산한"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.BUSINESS_SUCCESSION",
    citation: "조특법 §30의8",
    basis: "announced",
    announcedMst: SPECIAL_TAX_ACT_22152,
    keywords: ["2028년 1월 1일부터 2030년 12월 31일까지", "양도소득세의 100분의 20에 상당하는 세액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.LOCAL_PURCHASED_RENTAL_APARTMENT",
    citation: "지방세특례제한법 §167의7",
    basis: "announced",
    announcedMst: LOCAL_SPECIAL_ACT_22178,
    keywords: ["제97조의11제1항에 따라 매입임대아파트를 양도하는 경우로서", "1천분의 15)을 더한 세율을 적용한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_AMENDMENT_2027.TREASURY_STOCK_DEEMED_DIVIDEND",
    citation: "소득세법 §17 ②",
    keywords: ["법인이 자기주식등을 취득함에 따라 주주ㆍ사원이나 출자자가 해당 법인으로부터 취득하는 금전"],
  },
  {
    // 개정 문언은 2029.1.1. 시행 — 공포본과 대조한다(「거주자 또는 비거주자가」 → 「거주자가」)
    id: "TRANSFER_AMENDMENT_2027.RENTAL_LTHD_EXTRA_RESIDENT",
    citation: "조특법 §97의4",
    basis: "announced",
    announcedMst: SPECIAL_TAX_ACT_22152,
    keywords: ["거주자가 「민간임대주택에 관한 특별법」 제2조제2호에 따른 민간건설임대주택"],
    keywordMode: "ALL",
  },
];
