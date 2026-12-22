/**
 * 검증 매니페스트 추가분 — 조특법 §99·§99의3·§99의4(신축주택·농어촌주택등)의 **하위 법령·같은 조 다른 항**
 *
 * 리뷰 NH-43·NH-48·NH-69(`docs/reviews/new-housing-99-review-2026-11.md`): 감면 판정 사유가 인용하는
 * 조특령 §99①②·§99의3②④·§99의4②③⑥·조특칙 §44의4·§45①·조특법 §99의4③이 `transfer-reductions/` 리터럴로만 있어
 * 커버리지 모수와 `npm run verify:legal` 밖이었다. 상수는 `legal-codes/transfer-house.ts`
 * `NEW_HOUSING_SUB_ARTICLE`.
 *
 * `additions-transfer-decree.ts`(741줄)에 넣지 않고 따로 둔 것은 800줄 정책 때문이다.
 *
 * 키워드는 모두 KoreanLaw MCP로 실독한 현행 본문의 verbatim 표현이다(2026-11-05 —
 * 조특법 MST 284389 · 조특령 MST 288915 · 조특칙 MST 289267). 2025.12.30.·2026.1.2. 개정으로
 * 「기획재정부령」이 「재정경제부령」으로 바뀐 문언은 부처 명칭이라 키워드에서 뺐다.
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_NEW_HOUSING_ADDITIONS: VerificationRule[] = [
  {
    // ① 감면대상 양도소득금액 계산(1호 5년 이내·재개발 단서 / 2호 5년 후) · ② 재분양·대체취득 배제(법 §99①2호 단서)
    id: "TRANSFER_DECREE.NEW_99_INCOME_AND_RECONTRACT",
    citation: "조특령 §99",
    keywords: [
      "법 제99조제1항에 따른 양도소득세 과세대상소득금액에서 빼는 양도소득금액",
      "취득일부터 5년 후에 양도하는 경우 감면대상 양도소득금액은 다음 계산식에 따라 계산한 금액으로 한다",
      "법 제99조제1항제2호 단서에서",
      "1998년 5월 21일이전에 주택건설사업자와 주택분양계약을 체결한 분양계약자가 당해 계약을 해제하고",
    ],
    keywordMode: "ALL",
  },
  {
    // ② 감면대상 양도소득금액 계산 · ④ 재분양·대체취득 배제(법 §99의3①1호)
    id: "TRANSFER_DECREE.NEW_99_3_INCOME_AND_RECONTRACT",
    citation: "조특령 §99의3",
    keywords: [
      "법 제99조의3제1항에 따른 양도소득세 과세대상소득금액에서 빼는 양도소득금액",
      "취득일부터 5년 후에 양도하는 경우 감면대상 양도소득금액은 다음 계산식에 따라 계산한 금액으로 한다",
      "2001년 5월 23일전에 주택건설사업자와 주택분양계약을 체결한 분양계약자가 당해 계약을 해제하고",
    ],
    keywordMode: "ALL",
  },
  {
    // ③2호 — 조합원 주택 기간 경과 후 사용승인 + 조합의 기간 내 잔여주택 직접 계약 사실(리뷰 NH-27 · `NEW_99_MEMBER_REMAINDER`)
    id: "TRANSFER_DECREE.NEW_99_MEMBER_REMAINDER",
    citation: "조특령 §99",
    keywords: [
      "조합원이 주택조합등으로부터 취득하는 주택으로서 신축주택취득기간 경과후에 사용승인 또는 사용검사를 받는 주택",
      "주택조합등이 조합원외의 자와 신축주택취득기간내에 잔여주택에 대한 매매계약",
    ],
    keywordMode: "ALL",
  },
  {
    // ③2호 — 인가일 현재 조합원 주택 기간 경과 후 사용승인 + 조합의 기간 내 잔여주택 직접 계약 사실(리뷰 NH-16 · `NEW_99_3_MEMBER_REMAINDER`)
    id: "TRANSFER_DECREE.NEW_99_3_MEMBER_REMAINDER",
    citation: "조특령 §99의3",
    keywords: [
      "이 주택조합등으로부터 취득하는 주택으로서 신축주택취득기간 경과후에 사용승인 또는 사용검사를 받는 주택",
      "주택조합등이 조합원외의 자와 신축주택취득기간내에 잔여주택에 대한 매매계약",
    ],
    keywordMode: "ALL",
  },
  {
    // ⑤ 법 §99의3①2호 「대통령령으로 정하는 조합원」 = 관리처분계획 인가일 또는 사업계획 승인일 현재의 조합원 (L16 — 이 ⑤의 적용 개시는
    //    대통령령 제17458호 부칙 제11조: 2002.1.1. 이후 최초로 조합원 지위를 취득하는 분부터 · 그 전 승계는 종전 규정). 상수 `NEW_HOUSING_ACQUISITION_ARTICLE.NEW_99_3_MEMBER_AT_APPROVAL`
    id: "TRANSFER_DECREE.NEW_99_3_MEMBER_AT_APPROVAL",
    citation: "조특령 §99의3",
    keywords: [
      '법 제99조의3제1항제2호에서 "대통령령으로 정하는 조합원"이란',
      "관리처분계획의 인가일 또는 「주택법」 제15조에 따른 사업계획의 승인일 현재의 조합원을 말한다",
    ],
    keywordMode: "ALL",
  },
  {
    // ② 「대통령령으로 정하는 동」(농어촌주택 소재지 — 2026.2.27. 개정) · ⑥ 「대통령령으로 정하는 고향」
    id: "TRANSFER_DECREE.NEW_99_4_DONG_AND_HOMETOWN",
    citation: "조특령 §99의4",
    keywords: [
      "시 지역에 속한 동을 말한다",
      "대통령령으로 정하는 고향",
      "10년 이상 거주한 사실이 있는 지역",
    ],
    keywordMode: "ALL",
  },
  {
    // ⑪ 증축·부수토지 추가 취득분의 면적·가액 포함 · ⑫ 보유기간 당초 취득일 기산 · ⑬1호 취득기간·소재지 판정 당초 취득일 기준
    // (`NEW_99_4_EXPANSION_DECREE`·`NEW_99_4_EXPANSION_HOLDING_DECREE`, 리뷰 NH-52). 원문 MST 288915 실독 2026-11-09.
    id: "TRANSFER_DECREE.NEW_99_4_EXPANSION",
    citation: "조특령 §99의4",
    keywords: [
      "증축 또는 그 부수토지의 추가 취득이 있는 경우",
      "증가된 건물ㆍ토지의 면적 및 가액을 포함하여 계산한다",
      "당초 농어촌주택등의 취득일부터 기산하여 계산한다",
      "당초 농어촌주택등의 취득일을 기준으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    // 령 §99② 단서·§99의3④ 단서의 제외 사유 — 소득세법 시행규칙 §71③ 사유로 다른 주택 분양
    id: "TRANSFER_RULE.NEW_HOUSING_RECONTRACT_EXCEPTION",
    citation: "조특칙 §44의4",
    keywords: [
      "영 제99조제2항 단서 및 영 제99조의3제4항 단서",
      "「소득세법 시행규칙」 제71조제3항의 규정에 의한 사유로 당해주택건설업자로부터 다른 주택을 분양받아 취득하는 경우의 주택",
    ],
    keywordMode: "ALL",
  },
  {
    // 령 §99의4③(①1호가목1) 단서 수도권 제외지역의 예외)이 위임한 지역 — 리뷰 NH-20 (⑧·⑫ 수도권 행 차단의 예외 군)
    id: "TRANSFER_RULE.NEW_99_4_CAPITAL_EXCEPTION_AREAS",
    citation: "조특칙 §45",
    keywords: ["영 제99조의4제3항 각 호 외의 부분에서", "경기도 연천군 및 가평군", "인천광역시 강화군 및 옹진군"],
    keywordMode: "ALL",
  },
  {
    // ③ 같은·연접 지역 배제 (농어촌주택 = 읍·면·동, 고향주택 = 시)
    id: "SPECIAL.RURAL_HOUSE_ADJACENT_EXCLUSION",
    citation: "조특법 §99의4",
    keywords: [
      "행정구역상 같은 읍ㆍ면ㆍ동 또는 연접한 읍ㆍ면ㆍ동에 있는 경우",
      "행정구역상 같은 시 또는 연접한 시에 있는 경우에는 제1항을 적용하지 아니한다",
    ],
    keywordMode: "ALL",
  },
  {
    // §99① 본문 «이에 딸린 해당 건물 연면적의 2배 이내의 토지를 포함한다» (`NEW_99_APPURTENANT_LAND`, 리뷰 NH-22·31). 원문 MST 284389 실독 2026-11-09.
    id: "SPECIAL.NEW_HOUSING_99_APPURTENANT_LAND",
    citation: "조특법 §99",
    keywords: ["이에 딸린 해당 건물 연면적의 2배 이내의 토지를 포함한다"],
    keywordMode: "ALL",
  },
  {
    // §99의3① 본문 «그 주택에 딸린 토지로서 해당 건물 연면적의 2배 이내의 것을 포함한다» (`NEW_99_3_APPURTENANT_LAND`, 리뷰 NH-22·31). 원문 MST 284389 실독 2026-11-09.
    id: "SPECIAL.NEW_HOUSING_99_3_APPURTENANT_LAND",
    citation: "조특법 §99의3",
    keywords: ["그 주택에 딸린 토지로서 해당 건물 연면적의 2배 이내의 것을 포함한다"],
    keywordMode: "ALL",
  },
  {
    // 영 §162①8호 — 잔금 청산일까지 미완성 자산의 취득시기(`NEW_HOUSING_SUB_ARTICLE.UNFINISHED_ASSET_ACQ_DATE` · §99의3 1호·§99 2호 입력 안내). KoreanLaw MCP 실독 2026-12-22(시행 2026.12.3.).
    id: "TRANSFER_DECREE.UNFINISHED_ASSET_ACQ_DATE",
    citation: "소득세법 시행령 §162",
    keywords: [
      "완성 또는 확정되지 아니한 자산을 양도 또는 취득한 경우로서 해당 자산의 대금을 청산한 날까지 그 목적물이 완성 또는 확정되지 아니한 경우",
      "건설 중인 건물의 완성된 날에 관하여는 제4호를 준용한다",
    ],
    keywordMode: "ALL",
  },
];
