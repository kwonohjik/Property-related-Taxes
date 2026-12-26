/**
 * 검증 매니페스트 추가분 — 소득세법 **시행령** 다주택 중과(§167의3·§167의4·§167의10·§167의11)
 *
 * `additions-transfer-decree.ts`가 800줄을 넘어 「다주택 중과」 절을 옮겼다(2026-10-20). 규칙 내용은 그대로이고,
 * 중과 한시 배제·경과규정(12의2)과 12호 가~라목 항목을 이때 새로 등록했다.
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";

/**
 * 중과 한시 배제·경과규정(legal-codes `SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW`·`SURCHARGE_TRANSITION`) —
 * §167의3①12의2 · §167의4③6의2 · §167의10①12의2 · §167의11①12. 네 호 문언이 같다(MST 290841 실독 2026-10-20).
 * 2026.2.27.(제36129호) 가·나·다목 신설 · 2026.4.23.(제36276호) 나목 「허가 신청」 완화를 거쳤다 — 또 바뀌면 여기서 잡힌다.
 */
const SURCHARGE_SUSPENSION_KEYWORDS = [
  "법 제95조제4항에 따른 보유기간이 2년",
  // MHS2612-MS-16 — 정비사업조합 조합원 괄호(기존건물과 그 부수토지의 취득일부터 기산) — MST 292131 §167의3①12의2 실독 2026-12-07
  "기존건물과 그 부수토지를 제공하고 관리처분계획등에 따라 취득한 신축주택 및 그 부수토지를 양도하는 경우의 보유기간은 기존건물과 그 부수토지의 취득일부터 기산한다",
  "2026년 5월 9일까지 양도하는 주택",
  "해당 주택을 양도하기 위해 2026년 5월 9일까지 그 주택부수토지의 거래에 대한 토지거래허가를 신청하였을 것",
  "2026년 5월 10일 이후에 매매계약을 체결한 경우에는 2026년 9월 9일까지(다음 표에 따른 지역에 소재한 주택의 경우 2026년 11월 9일까지) 양도해야 한다",
  "해당 주택을 양도하기 위해 2026년 5월 9일까지 매매계약을 체결하고 계약금을 지급받은 사실이 증빙서류에 의해 확인될 것",
  "매매계약 체결일부터 4개월[나목4)의 표에 따른 지역에 소재한 주택의 경우 6개월] 이내에 양도할 것",
];

export const TRANSFER_DECREE_SURCHARGE_ADDITIONS: VerificationRule[] = [
  {
    // SR1225-140 — 「토지만 양도」 주택에서 건물을 함께 양도하지 않은 부수토지(본문) · 수용 예외(후단). 엔진 `land-only-building-not-sold.ts` · `LAND_SPLIT_SALE_RULE`.
    //   원문 소득세법 시행규칙(시행 2026.7.1.) §72② KoreanLaw MCP 실독 2026-12-26 — 후단 기한 「5년」(2013.2.23. 전 「3년」 · `data/land-split-sale-remnant-era.ts`).
    id: "TRANSFER_RULE.LAND_SPLIT_SALE_72_2",
    citation: "소득세법 시행규칙 §72",
    keywords: [
      "1세대1주택에 부수되는 토지로 보지 아니하며",
      "그 양도일 또는 수용일부터 5년 이내에 양도하는 잔존토지 및 잔존주택",
    ],
    keywordMode: "ALL",
  },
  {
    // SR1225-01 — 장기일반 · 단기민간임대주택의 아파트 괄호(도시형 생활주택이 아닌 것). 엔진 `isApartmentRestrictedForArticle` ·
    //   `RENTAL_2HO_C1.URBAN_APT_PAREN`. 원문 민간임대주택에 관한 특별법(시행 2026.1.2.) §2 KoreanLaw MCP 실독 2026-12-26.
    id: "PRIVATE_RENTAL.URBAN_APT_PAREN_2_5_6_2",
    citation: "민간임대주택에 관한 특별법 §2",
    keywords: [
      "아파트(「주택법」 제2조제20호의 도시형 생활주택이 아닌 것을 말한다)를 임대하는 민간매입임대주택은 제외한다",
      "아파트(「주택법」 제2조제20호의 도시형 생활주택이 아닌 것을 말한다)는 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    // SR1225-100 — 양도 주택 자체의 배제 근거 §167의3①6호(국가유산주택)·8호(저당권 실행·채권변제 취득 3년). 엔진 `CULTURAL_HERITAGE_6HO`·`MORTGAGE_EXECUTION_8HO`.
    //   원문 소득세법 시행령(시행 2026.12.3.) §167의3① 실독 2026-12-26.
    id: "TRANSFER_DECREE.CULTURAL_HERITAGE_6HO_AND_MORTGAGE_8HO_167_3",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "제155조제6항제1호에 해당하는 국가유산주택",
      "저당권의 실행으로 인하여 취득하거나 채권변제를 대신하여 취득한 주택으로서 취득일부터 3년이 경과하지 아니한 주택",
    ],
    keywordMode: "ALL",
  },
  {
    // MHS2612-MS-23 — §167의3①4호 장기사원용주택(「제공하는」 현재시제 · 무상제공기간 10년 이상)과 ④ 의무무상기간 충족 전 의제.
    // 엔진 `dutyPeriodPendingReason`·`EMPLOYEE_HOUSING_4HO`. 원문 MST 292131(시행 2026.12.3.) 실독 2026-12-07.
    id: "TRANSFER_DECREE.EMPLOYEE_HOUSING_4HO_AND_DUTY_PENDING_167_3",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "무상으로 제공하는 사용자 소유의 주택으로서 당해 무상제공기간이 10년 이상",
      "요건을 충족하기 전에 일반주택을 양도하는 경우에도",
    ],
    keywordMode: "ALL",
  },
  {
    // MHS2612-MS-05 — 주택 + 조합원입주권·분양권 각 1개 세대의 §167의11①9호(양도 당시 기준시가 1억 이하) 본문·단서(정비구역·사업시행구역 소재 제외).
    // §167의10①9호와 같은 문언이다. 엔진 `HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE`·`redevelopmentZoneUnknown`. 원문 MST 292131(시행 2026.12.3.) 실독 2026-12-07.
    id: "TRANSFER_DECREE.HOUSE_RIGHT_ONE_EACH_TWO_REGIME_CLAUSES",
    citation: "소득세법 시행령 §167의11",
    keywords: [
      "주택의 양도 당시 법 제99조에 따른 기준시가가 1억원 이하인 주택",
      "사업시행구역에 소재하는 주택(주거환경개선사업의 경우 해당 사업시행자에게 양도하는 주택은 제외한다)은 제외한다",
      // MHS2612-MS-41 — ①4호·5호·8호(엔진 `HOUSE_RIGHT_ONE_EACH_UNAVOIDABLE`·`_OUTSIDE_CAPITAL`·`_LITIGATION`). MST 292131 실독 2026-12-08.
      "1주택과 1조합원입주권 또는 1주택과 1분양권을 소유하게 된 경우 해당 주택(취득 후 1년 이상 거주하고 해당 사유가 해소된 날부터 3년이 경과하지 않은 경우로 한정한다)",
      "제155조제8항에 따른 수도권 밖에 소재하는 주택",
      "주택의 소유권에 관한 소송이 진행 중이거나 해당 소송결과로 취득한 주택(소송으로 인한 확정판결일부터 3년이 경과하지 아니한 경우에 한정한다)",
    ],
    keywordMode: "ALL",
  },
  {
    // MHS2612-MS-05 — 2주택 세대의 §167의10①9호(양도 당시 기준시가 1억 이하) 본문·단서(정비구역·사업시행구역 소재 제외). 엔진 경고·⑧ 문구 `TWO_HOUSE_SMALL_HOUSE 단서`가 인용한다.
    // 원문 MST 292131(시행 2026.12.3.) 실독 2026-12-07.
    id: "TRANSFER_DECREE.TWO_HOUSE_SMALL_HOUSE_ZONE_PROVISO",
    citation: "소득세법 시행령 §167의10",
    keywords: [
      "주택의 양도 당시 법 제99조에 따른 기준시가가 1억원 이하인 주택",
      "사업시행구역에 소재하는 주택(주거환경개선사업의 경우 해당 사업시행자에게 양도하는 주택은 제외한다)은 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    // MHS2612-MS-05 — §167의3①12호 가·나목의 재정경제부령 요건(사업주체·분양사업자로부터 최초 매매계약 · 준공 후 미분양 확인). 12호 칸 안내문 `SMALL_NEW_HOUSE_RULE_REQUIREMENTS`.
    // 원문 소득세법 시행규칙 MST 286379(시행 2026.5.22.) 실독 2026-12-07.
    id: "TRANSFER_RULE.SMALL_NEW_HOUSE_REQUIREMENTS_82",
    citation: "소득세법 시행규칙 §82",
    keywords: [
      "양수자가 해당 주택에 대한 매매계약",
      "해당 주택이 준공 후 미분양주택이라는 확인을 받은 주택일 것",
    ],
    keywordMode: "ALL",
  },
  {
    // S-3 — §167의3⑤ 추징 사유(6개월 미임대 포함)·2호 의무임대기간등 산정특례. 엔진 `DUTY_PERIOD_PENDING_WARNING`.
    // 원문: `.legal-cache/article_ef_003956_제167조의3_v3.json`(2026-10-26 저장) 실독 2026-11-14.
    id: "TRANSFER_DECREE.DUTY_PERIOD_CALC_SPECIAL_167_3_5",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "임대의무호수를 임대하지 않은 기간이 6개월을 지난 경우를 포함한다",
      "제2호의 의무임대기간등 산정특례에 해당하는 경우에는 해당 규정에 따른다",
      "그 등록이 말소된 날에 해당 임대기간요건을 갖춘 것으로 본다",
    ],
    keywordMode: "ALL",
  },
  {
    // 재고주택(`isInventoryHouse`) — 부동산매매업자 재고자산인 주택은 중과 주택 수에 포함(②3호). 엔진은 이 주택을 중과 주택 수에서 빼지 않는다(비과세 판정 한정 제외).
    // 주택신축판매업자 재고는 이 호에 문언이 없다 — 집행기준 104-167의3-6(행정해석)에 따라 클라이언트 명부가 그 행을 서버로 보내지 않는다. 원문 MST 292131(시행 2026.12.3.) KoreanLaw MCP 실독 2026-12-12. 상수 `INVENTORY_HOUSE.SURCHARGE_COUNT_INCLUDED`.
    id: "TRANSFER_DECREE.INVENTORY_HOUSE_COUNT_INCLUDED_167_3_2",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "부동산매매업자가 보유하는 재고자산인 주택",
      "주택수의 계산에 있어서 이를 포함한다",
    ],
    keywordMode: "ALL",
  },
  {
    // US-82 · US-85 — 감면주택 중과 배제의 정의 조항: ①3호(조특법 §97·§97의2·§98 감면 임대주택 5년 이상 임대 국민주택) ·
    // ①5호(조특법 §77·§98의2~§98의8·§99~§99의3 감면주택). 엔진 `surchargeExclusionBasis` · `SURCHARGE_EXCLUDED_INCOME_DEDUCTION_IDS`.
    // 원문 MST 290841 실독 2026-11-09.
    id: "TRANSFER_DECREE.TAX_INCENTIVE_HOUSE_167_3",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "제97조ㆍ제97조의2 및 제98조에 따라 양도소득세가 감면되는 임대주택으로서 5년 이상 임대한 국민주택",
      "제77조, 제98조의2, 제98조의3, 제98조의5부터 제98조의8까지, 제99조, 제99조의2 및 제99조의3에 따라 양도소득세가 감면되는 주택",
    ],
    keywordMode: "ALL",
  },
  {
    // US-85 — 2주택 세대는 §167의10①2호가 §167의3①2호~8호의2 주택을 준용한다. 원문 MST 290841 실독 2026-11-09.
    id: "TRANSFER_DECREE.TWO_HOUSE_167_10_REFERENCE",
    citation: "소득세법 시행령 §167의10",
    keywords: ["제167조의3제1항제2호부터 제8호까지 및 제8호의2 중 어느 하나에 해당하는 주택"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.THREE_HOUSE_SCOPE",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "1세대 3주택 이상에 해당하는 주택",
      "주택을 3개 이상",
      "기준시가의 합계액",
      "3억원을 초과하지 않는 주택",
      // ⑪ 가목2)·나목2)·라목8)·마목4) 아파트 양도기한 — Q-1(대통령령 제36737호, 2026.9.30. 공포) 신설
      "제11항에 따른 기한까지 양도할 것",
      "2027년 12월 31일과 해당 호에서 정하는 날 중 가장 늦은 날",
      "임대주택 등록이 말소되는 날부터 1년이 되는 날",
      "조정대상지역의 공고일부터 1년이 되는 날",
      "이전고시일부터 1년이 되는 날",
      // 3호 후단(조특법 §97·§97의2·§98 감면대상장기임대주택) 아파트 양도기한 — Q-3(대통령령 제36737호) 신설
      "장기일반민간임대주택 중 아파트",
      "도시형 생활주택인 아파트는 제외한다",
      "단기민간임대주택 중 아파트를 임대하는 민간매입임대주택인 경우",
      "제11항에 따른 기한까지 양도하는 주택으로 한정한다",
      // ⑥ 같은 날 2개 이상 주택 양도 — 결정방법은 §154⑨ 준용(결정 #40 · 중과도 같은 명부 술어를 쓴다, MST 290841 실독 2026-10-11)
      "2개 이상의 주택을 같은 날에 양도하는 경우 그 결정방법에 대하여는 제154조제9항의 규정을 준용한다",
      // ①2호 가·다목 괄호 — 1년 이내 재증액 금지. 조특령 §97의4①이 가·다목을 인용해 §97의4 요건이 된다
      // (`rental-97-4.ts` RENT_INCREASE_WITHIN_1_YEAR · 대통령령 제30395호 신설, MST 290841 실독 2026-11-01)
      "임대료등의 증액 청구는 임대차계약의 체결 또는 약정한 임대료등의 증액이 있은 후 1년 이내에는 하지 못하고",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.TWO_HOUSE_SCOPE",
    citation: "소득세법 시행령 §167의10",
    keywords: [
      "1세대 2주택에 해당하는 주택",
      "주택을 2개",
      "취학, 근무상의 형편, 질병의 요양",
    ],
    keywordMode: "ALL",
  },
  {
    // 2주택 §167의10①10호(엔진 `TWO_HOUSE_ONLY_GENERAL` — 다른 주택이 1~7호라 1주택만 소유하는 경우의 배제 문구·`only_general_two_house`). 원문 MST 292131(시행 2026.12.3.) 실독 2026-12-08.
    //   P-06-V3의 주택·권리 각 1개 세대 유추 중 배제 경로 분기는 #4122 뒤 도달 불가라 삭제했다. 오케스트레이터의 부득이 기준시가 미입력 경고
    //   (`otherAnalogy`)는 엔진 직접 호출에서 닿아 남겼고 이 호를 유추 근거로 인용한다 — §167의11①(`HOUSE_RIGHT_ONE_EACH_EXCLUSION_ITEMS`)에는
    //   대응 호가 없다(2·3·4·5·8·9·10·11·12·13호 · 1·6·7호 삭제). 「없음」은 키워드로 잡히지 않으므로 §167의11 개정 시 대응 호 신설 여부를 따로 본다.
    id: "TRANSFER_DECREE.TWO_HOUSE_ONLY_GENERAL_10HO",
    citation: "소득세법 시행령 §167의10",
    keywords: ["1세대가 제1호부터 제7호까지의 규정에 해당하는 주택을 제외하고 1개의 주택만을 소유하고 있는 경우 그 해당 주택"],
    keywordMode: "ALL",
  },
  {
    // E-14c — 주택 + 조합원입주권·분양권 **각각 1개** 세대(법 §104⑦2호)의 중과 배제. 13호가 §156의2·§156의3·
    // 조특법 의제를 받는다(제155조는 인용하지 않는다 — 15호와 다르다).
    id: "TRANSFER_DECREE.HOUSE_RIGHT_ONE_EACH_SURCHARGE_EXCLUSION",
    citation: "소득세법 시행령 §167의11",
    keywords: [
      "주택과 조합원입주권 또는 분양권을 각각 1개씩 소유하고 있는 1세대",
      "제156조의2, 제156조의3 또는",
      // ①2호 — 감면주택 등 §167의3①2호~8호의2 주택을 준용(US-85 · 엔진 `surchargeExclusionBasis`)
      "제167조의3제1항제2호부터 제8호까지 및 제8호의2 중 어느 하나에 해당하는 주택",
      "같은 항의 요건을 모두 충족하는 주택",
    ],
    keywordMode: "ALL",
  },
  {
    // E-14c — 주택 + 권리 합 3 이상 세대(법 §104⑦4호)의 중과 배제. ③7호가 제155조·§156의2·§156의3·조특법 의제를 받는다.
    id: "TRANSFER_DECREE.HOUSE_RIGHT_3PLUS_SURCHARGE_EXCLUSION",
    citation: "소득세법 시행령 §167의4",
    keywords: [
      "주택과 조합원입주권 또는 분양권 수의 합이 3개 이상인 1세대",
      "제155조, 제156조의2, 제156조의3 또는",
      // ③2호 — 문언이 §167의11①2호와 다르다(「내지」) — US-85
      "제167조의3제1항제2호 내지 제8호 및 제8호의2 중 어느 하나에 해당하는 주택",
      "같은 항의 요건을 모두 충족하는 주택",
    ],
    keywordMode: "ALL",
  },
  {
    // 주택 + 권리 합 3 이상(법 §104⑦4호)의 수 계산 ②1호(수도권 밖 3억 이하 미산입)·③4호(유일한 일반주택).
    // 명부 없는 직접 API의 권리 수 산입(`noRosterCountedRightCount` · `HOUSE_RIGHT_3PLUS_RULE` · #3607)과 그 고지가
    // 이 문언에 기댄다. KoreanLaw MST 290841 실독 2026-11-23.
    // MHS2612-MS-41 — ③4호 문언에 `HOUSE_RIGHT_3PLUS_ONLY_GENERAL`도 기대고, ④ 키워드에 `HOUSE_RIGHT_3PLUS_167_3_REFERENCE`가 기댄다(MST 292131 실독 2026-12-08).
    id: "TRANSFER_DECREE.HOUSE_RIGHT_3PLUS_COUNT_RULE",
    citation: "소득세법 시행령 §167의4",
    keywords: [
      "법 제104조제7항제4호에서 1세대가 소유한 주택(주택에 딸린 토지를 포함한다. 이하 이 조에서 같다)과 조합원입주권 또는 분양권의 수를 계산할 때 다음 각 호의 주택, 조합원입주권 또는 분양권은 이를 산입하지 않는다",
      "분양권의 가액[주택에 대한 공급계약서상의 공급가격(선택품목에 대한 가격은 제외한다)을 말한다]이 해당 주택 또는 그 밖의 주택의 양도 당시 3억원을 초과하지 않는 주택, 조합원입주권 또는 분양권",
      "1세대가 제1호 및 제2호에 해당하는 주택을 제외하고 1개의 주택만을 소유하고 있는 경우의 당해 주택",
      "제2항 및 제3항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다",
    ],
    keywordMode: "ALL",
  },
  {
    // 주택 + 권리 각 1개(법 §104⑦2호)의 수 계산 ②1호(수도권 밖 3억 이하 미산입).
    // `noRosterCountedRightCount` · `HOUSE_RIGHT_ONE_EACH_RULE`(#3607)이 기댄다. KoreanLaw MST 290841 실독 2026-11-23.
    id: "TRANSFER_DECREE.HOUSE_RIGHT_ONE_EACH_COUNT_RULE",
    citation: "소득세법 시행령 §167의11",
    keywords: [
      "법 제104조제7항제2호에서 1세대가 보유한 주택(주택에 딸린 토지를 포함한다. 이하 이 조에서 같다)과 조합원입주권 또는 분양권의 수를 계산할 때 다음 각 호의 주택, 조합원입주권 또는 분양권은 이를 산입하지 않는다",
      "분양권의 가액[주택에 대한 공급계약서상의 공급가격(선택품목에 대한 가격은 제외한다)을 말한다]이 해당 주택 또는 그 밖의 주택의 양도 당시 3억원을 초과하지 않는 주택, 조합원입주권 또는 분양권",
    ],
    keywordMode: "ALL",
  },
  {
    // 결정 #47 — 혼인 5년 내 「양도일 현재」 배우자 보유 차감. 응답 질문·엔진 차감·확인 필요 고지가 이 문언에 기댄다(MST 290841 실독 2026-10-11).
    id: "TRANSFER_DECREE.MARRIAGE_SUBTRACT_THREE_HOUSE",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "혼인한 날 현재 제1항에 따른 1세대3주택 이상에 해당하는 주택을 보유하게 된 경우로서 그 혼인한 날부터 5년 이내에 해당 주택을 양도하는 경우에는 양도일 현재 양도자의 배우자가 보유한 주택 수",
      "혼인한 날부터 5년 이내에 새로운 주택을 취득한 경우 해당 주택의 취득일 이후 양도하는 주택에 대해서는 이를 적용하지 아니한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.MARRIAGE_SUBTRACT_HOUSE_RIGHT_3PLUS",
    citation: "소득세법 시행령 §167의4",
    keywords: [
      // MHS2612-MS-14 — 혼인한 날 현재 주택+권리 수의 합 요건(KoreanLaw MCP MST 292131 실독 2026-12-07)
      "혼인한 날 현재 법 제104조제7항제4호에 따른 주택과 조합원입주권 또는 분양권의 수의 합이 3 이상이 된 경우",
      "양도일 현재 배우자가 보유한 제2항에 따른 주택, 조합원입주권 또는 분양권의 수를 차감하여 해당 1세대가 보유한 주택, 조합원입주권 또는 분양권의 수를 계산한다",
      "혼인한 날부터 5년 이내에 새로운 주택, 조합원입주권 또는 분양권을 취득한 경우",
    ],
    keywordMode: "ALL",
  },
  // 공고 전 매매계약 중과 배제(legal-codes `PRE_DESIGNATION_CONTRACT_EXCLUSION` — 계획서 regulated-area-region-code-match).
  // 네 호 문언이 같다(MST 286211 실독 2026-09-29). 호가 옮겨지거나 문언이 바뀌면 여기서 잡힌다.
  {
    id: "TRANSFER_DECREE.PRE_DESIGNATION_CONTRACT_THREE_HOUSE",
    citation: "소득세법 시행령 §167의3",
    keywords: ["조정대상지역의 공고가 있은 날 이전에 해당 지역의 주택을 양도하기 위하여 매매계약을 체결하고 계약금을 지급받은 사실이 증빙서류에 의하여 확인되는 주택"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.PRE_DESIGNATION_CONTRACT_TWO_HOUSE",
    citation: "소득세법 시행령 §167의10",
    keywords: ["조정대상지역의 공고가 있은 날 이전에 해당 지역의 주택을 양도하기 위하여 매매계약을 체결하고 계약금을 지급받은 사실이 증빙서류에 의하여 확인되는 주택"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.PRE_DESIGNATION_CONTRACT_HOUSE_RIGHT_ONE_EACH",
    citation: "소득세법 시행령 §167의11",
    keywords: ["조정대상지역의 공고가 있은 날 이전에 해당 지역의 주택을 양도하기 위하여 매매계약을 체결하고 계약금을 지급받은 사실이 증빙서류에 의하여 확인되는 주택"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.PRE_DESIGNATION_CONTRACT_HOUSE_RIGHT_3PLUS",
    citation: "소득세법 시행령 §167의4",
    keywords: ["조정대상지역의 공고가 있은 날 이전에 해당 지역의 주택을 양도하기 위하여 매매계약을 체결하고 계약금을 지급받은 사실이 증빙서류에 의하여 확인되는 주택"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.SURCHARGE_SUSPENSION_THREE_HOUSE",
    citation: "소득세법 시행령 §167의3",
    keywords: SURCHARGE_SUSPENSION_KEYWORDS,
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.SURCHARGE_SUSPENSION_HOUSE_RIGHT_3PLUS",
    citation: "소득세법 시행령 §167의4",
    keywords: SURCHARGE_SUSPENSION_KEYWORDS,
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.SURCHARGE_SUSPENSION_TWO_HOUSE",
    citation: "소득세법 시행령 §167의10",
    keywords: SURCHARGE_SUSPENSION_KEYWORDS,
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.SURCHARGE_SUSPENSION_HOUSE_RIGHT_ONE_EACH",
    citation: "소득세법 시행령 §167의11",
    keywords: SURCHARGE_SUSPENSION_KEYWORDS,
    keywordMode: "ALL",
  },
  {
    // §167의3①12호 가~라목(소형 신축·준공 후 미분양·인구감소지역·관심지역) — 주택 수 산정 제외 + 중과 배제.
    // 나목 7억(2026.2.27.)·취득기간 2027.12.31.(2026.9.30.)·다·라목(2026.2.27. 신설)을 엔진이 상수로 들고 있다
    // (`multi-house-surcharge-count.ts`). 다·라목에 등록·신청 요건이 없다는 판단도 이 문언에 기댄다. MST 290841 실독 2026-10-20.
    id: "TRANSFER_DECREE.THREE_HOUSE_12_SPECIAL_HOUSES",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "2024년 1월 10일부터 2027년 12월 31일까지 취득하는 주택으로서 다음의 요건을 모두 갖춘 소형 신축주택",
      "2024년 1월 10일부터 2027년 12월 31일까지 취득하는 주택으로서 다음의 요건을 모두 갖춘 준공 후 미분양주택",
      "취득가액이 7억원 이하일 것",
      "2026년 1월 1일 이후 취득하는 주택으로서 다음의 요건을 모두 갖춘 주택",
      "해당 주택 취득일 현재 4억원(수도권 밖의 인구감소지역인 경우 9억원)을 초과하지 않을 것",
      "취득 당시 수도권 밖의 지역으로서 인구감소관심지역에 소재할 것",
      "동일한 시ㆍ군ㆍ구에 소재하는 주택이 아닐 것",
      // SR1225-98·137·44 — 다목 2)·라목 2) 괄호(권리로 공급하는 주택 포함). 상수 `SECOND_HOME_PRIOR_HOLDING_BASIS`. 시행 2026.12.3. 본문 KoreanLaw MCP 실독 2026-12-26.
      "해당 주택 취득 전에 보유한 주택(해당 주택 취득 전에 조합원 입주권 또는 분양권을 보유한 경우에는 해당 조합원 입주권 또는 분양권을 통해 공급하는 주택을 말한다)",
    ],
    keywordMode: "ALL",
  },
  {
    // MHS2612-COINH — 양도 주택 자체가 공동상속주택 소수지분이면 법 §104⑦ 세율 비적용(재산세제과-1188). 엔진 `CO_INHERITED_SELF`·`isCoInheritedMinorShare`.
    // §167의3②2호: 소수지분 상속인은 소유자로 보지 않는다. 원문 시행 2026.12.3. KoreanLaw MCP 실독 2026-12-08.
    id: "TRANSFER_DECREE.CO_INHERITED_COUNT_167_3_2_2HO",
    citation: "소득세법 시행령 §167의3",
    keywords: [
      "상속지분이 가장 큰 상속인의 소유로 하여 주택수를 계산하되",
      "제155조제3항 각호의 순서에 의한 자가 당해 공동상속주택을 소유한 것으로 본다",
    ],
    keywordMode: "ALL",
  },
  {
    // MHS2612-COINH — 2주택(법 §104⑦1호)은 §167의10②가 §167의3②를 준용한다.
    id: "TRANSFER_DECREE.TWO_HOUSE_167_3_2_REFERENCE_167_10_2",
    citation: "소득세법 시행령 §167의10",
    keywords: ["제1항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다"],
    keywordMode: "ALL",
  },
  {
    // MHS2612-COINH — 주택·권리 각 1개(법 §104⑦2호)는 §167의11③이 준용한다. §167의4④(「제2항 및 제3항을」)와 뒤 절반이 같아 앞머리까지 키워드로 둔다.
    id: "TRANSFER_DECREE.HOUSE_RIGHT_ONE_EACH_167_3_2_REFERENCE_167_11_3",
    citation: "소득세법 시행령 §167의11",
    keywords: ["제1항 및 제2항을 적용할 때 제167조의3제2항부터 제8항까지 및 제10항을 준용한다"],
    keywordMode: "ALL",
  },
];
