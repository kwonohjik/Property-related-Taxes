/**
 * 검증 매니페스트 추가분 — 지방세법(취득·재산) + 지방세특례제한법 (KoreanLaw 실측)
 *
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";

export const LOCAL_ADDITIONS: VerificationRule[] = [
  // ── 지방세법 — 취득세 계열 ────────────────────────────────────────
  {
    id: "ACQUISITION.STANDARD_PRICE",
    citation: "지방세법 §4",
    keywords: ["시가표준액", "부동산 가격공시에 관한 법률", "공시된 가액", "개별공시지가"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.DEFINITION",
    citation: "지방세법 §6",
    keywords: ["취득", "원시취득", "승계취득", "중과기준세율"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.TAXPAYER",
    citation: "지방세법 §7",
    keywords: [
      "사실상 취득",
      "과점주주",
      "부담부",
      "지목을 사실상 변경",
      // `ACQUISITION.BURDENED_GIFT_FAMILY`(§7⑫ 단서 → §7⑪) — 교재 대조 U7
      "배우자 또는 직계존비속으로부터의 부동산등의 부담부 증여의 경우에는 제11항을 적용한다",
      "배우자 또는 직계존비속의 부동산등을 취득하는 경우에는 증여로 취득한 것으로 본다",
      // `ACQUISITION_BURDENED_FAMILY.PAYMENT_PROOF`(§7⑪4호)
      "그 대가를 지급하기 위한 취득자의 소득이 증명되는 경우",
      "소유재산을 처분 또는 담보한 금액으로 해당 부동산을 취득한 경우",
      // `ACQUISITION_FAMILY_SALE.PAYMENT_PROOF`(§7⑪ 단서·4호 단서 — 2026.1.1. 이후 취득)
      "그 취득한 부동산등 전체를 유상으로 취득한 것으로 본다",
      "차액이 3억원 이상이거나 시가인정액의 100분의 30 이상인 범위에서 대통령령으로 정하는 경우는 제외한다",
    ],
    keywordMode: "ALL",
  },
  // 간주취득(구 "지방세법 §7의2" 인용)은 현행 §7로 통합 → ACQUISITION.TAXPAYER(§7)가 검증 커버.
  {
    id: "ACQUISITION.NON_TAXABLE",
    citation: "지방세법 §9",
    keywords: ["취득세를 부과하지 아니한다", "신탁재산의 취득", "임시건축물"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.TAX_BASE_STANDARD",
    citation: "지방세법 §10",
    keywords: ["취득 당시의 가액", "연부금액"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `INSTALLMENT` — 연부 과세표준(연부금액). 본문 실측 2026-12-24(시행 2026-07-01). */
    id: "ACQUISITION.INSTALLMENT_TAX_BASE",
    citation: "지방세법 §10 단서",
    keywords: ["연부로 취득하는 경우 취득세의 과세표준은 연부금액", "매회 사실상 지급되는 금액"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `LINEAR_RATE` — 6억 초과 9억 이하 주택 세율 산식(§11①8호 나목, MST 282559 실독 2026-11-28) */
    id: "ACQUISITION.LINEAR_RATE",
    citation: "지방세법 §11①8호 나목",
    keywords: ["취득당시가액이 6억원을 초과하고 9억원 이하인 주택", "소수점이하 다섯째자리에서 반올림하여 소수점 넷째자리까지 계산한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `HOUSING_SHARE_RATE_BASIS` — 지분 취득 주택 세율 판정 전체가액 환산(교재 대조 T6, MST 282559 실독 2026-11-28) */
    id: "ACQUISITION.HOUSING_SHARE_RATE_BASIS",
    citation: "지방세법 §11①8호 후단",
    keywords: ["지분으로 취득한 주택의 취득당시가액", "전체 주택의 취득당시가액", "취득 지분의"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `NONPROFIT_GRATUITOUS_RATE` — 비영리사업자 상속 외 무상취득 2.8%(MST 282559 실독 2026-12-14) */
    id: "ACQUISITION.NONPROFIT_GRATUITOUS_RATE",
    citation: "지방세법 §11①2호 단서",
    keywords: ["제1호 외의 무상취득: 1천분의 35", "대통령령으로 정하는 비영리사업자의 취득은 1천분의 28로 한다"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `RATE_CO_OWNERSHIP_SPLIT` — 공유물 분할 취득 표준세율 1천분의 23(MST 282559 실독 2026-12-24 · 2011.1.1. 시행본부터 같은 문언) */
    id: "ACQUISITION.RATE_CO_OWNERSHIP_SPLIT",
    citation: "지방세법 §11①5호",
    keywords: ["공유물의 분할 또는", "공유권 해소를 위한 지분이전으로 인한 취득", "1천분의 23"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `RATE_STANDING_TREE` — 입목 표준세율(시행 2026.7.1. 본문 실독 2026-12-25) */
    id: "ACQUISITION.RATE_STANDING_TREE",
    citation: "지방세법 §12①5호",
    keywords: ["입목: 1천분의 20"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `RATE_JOINT_OWNERSHIP_SPLIT` — 합유물·총유물 분할 취득 표준세율 1천분의 23 */
    id: "ACQUISITION.RATE_JOINT_OWNERSHIP_SPLIT",
    citation: "지방세법 §11①6호",
    keywords: ["합유물 및 총유물의 분할로 인한 취득", "1천분의 23"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.TAX_BASE_GRATUITOUS",
    citation: "지방세법 §10의2",
    keywords: ["무상취득", "시가인정액", "상속에 따른 무상취득", "시가불인정 감정기관"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.TAX_BASE_ONEROUS",
    citation: "지방세법 §10의3",
    keywords: ["유상거래", "사실상취득가격", "부당행위계산"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.TAX_BASE_ORIGINAL",
    citation: "지방세법 §10의4",
    keywords: ["원시취득", "사실상취득가격", "사실상취득가격을 확인할 수 없는 경우"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.TAX_BASE_SPECIAL",
    citation: "지방세법 §10의5",
    keywords: ["차량 또는 기계장비", "시가표준액", "대물변제", "법인의 합병"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.HOUSING_COUNT",
    citation: "지방세법 §13의3",
    keywords: ["주택 수에 가산", "조합원입주권", "주택분양권", "신탁된 주택"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.RATE_SPECIAL",
    citation: "지방세법 §15",
    keywords: ["중과기준세율을 뺀 세율", "환매등기", "공유물", "재산분할", "합병등기일부터 3년 이내에"],
    keywordMode: "ALL",
  },
  {
    /**
     * acquisition.ts `RATE_APPLICATION_HIGHEST` — §13① 중과와 §15① 세율특례가 함께 해당할 때
     * 높은 세율이 채택되는 근거. 종전에는 이 동작을 「§15 단서」로 잘못 인용해 §16이 인용
     * 모수에 아예 없었다(2026-09-12 등록). 키워드는 KoreanLaw 실측(MST 282559).
     */
    id: "ACQUISITION.RATE_APPLICATION_HIGHEST",
    citation: "지방세법 §16",
    keywords: [
      "둘 이상의 세율이 해당되는 경우에는 그중 높은 세율을 적용한다",
      "본점이나 주사무소의 사업용 부동산",
      "공장의 신설용 또는 증설용 부동산",
      "고급주택, 골프장 또는 고급오락장",
    ],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.FILING_PAYMENT",
    citation: "지방세법 §20",
    keywords: ["60일", "신고하고 납부", "상속개시일이 속하는 달의 말일", "3개월", "외국에 주소를 둔 피상속인이나 상속인이 있는 경우에는 각각 9개월"],
    keywordMode: "ALL",
  },

  {
    /**
     * 🔴 G-09 · G-23 — 취득세 가산세의 근거. 이 엔진은 가산세를 계산하지 않으므로 결과 화면·
     * 도움말이 「미포함」을 고지하는 데 쓰인다. ②의 미신고 매각 80% 중가산은 §53·§55를
     * **배제하고** 산출세액의 180%를 보통징수하는 별도 국면이라 반드시 함께 안내해야 한다.
     */
    id: "ACQUISITION.SHORTFALL_PENALTY",
    citation: "지방세법 §21",
    keywords: [
      "부족세액의 추징 및 가산세",
      "보통징수의 방법으로 징수",
      "신고를 하지 아니하고 매각하는 경우",
      "산출세액에 100분의 80을 가산한 금액",
    ],
    keywordMode: "ALL",
  },

  // ── 지방세법 — 재산세 계열 ────────────────────────────────────────
  {
    /**
     * 🔴 G-29 — 양도소득분 개인지방소득세의 **과세표준** 조항.
     * §103의3(세율)이 곱하는 대상이 이것이다 — 「결정세액 + 가산세」가 아니다.
     */
    id: "TRANSFER.LOCAL_TAX_BASE",
    citation: "지방세법 §103",
    keywords: [
      "양도소득에 대한 개인지방소득세 과세표준",
      "소득세법",
      "제92조에 따라 계산한 소득세의 과세표준",
      "동일한 금액으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * 🔴 G-29 — 세액계산의 순서. 결정세액에 더하는 가산세를 **열거**하는 항이며
     * 「국세기본법」 §47의2~§47의4는 그 열거에 없다(그래서 지방소득세 대상이 아니다).
     */
    id: "TRANSFER.LOCAL_TAX_CALC_ORDER",
    citation: "지방세법 §103의2",
    keywords: [
      "세액계산의 순서",
      "산출세액",
      "결정세액",
      "총결정세액",
      "지방세기본법",
      "제53조부터 제55조까지",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.LOCAL_INCOME_TAX_RATE",
    citation: "지방세법 §103의3",
    keywords: [
      "양도소득에 대한 개인지방소득세", "양도소득과세표준", "보유기간", "비사업용 토지",
      // ⑩ 다주택 중과 · ①8호 비사업용 토지 — 문언이 바뀌면 여기서 알린다. ⑪ · ⑫(2026.12.31. 신설)는 `TRANSFER_AMENDMENT_2027.LOCAL_SURCHARGE_*`가 따로 대조한다.
      "제92조제1항에 따른 세율에 1천분의 20(제3호 또는 제4호에 해당하는 주택은 1천분의 30)을 더한 세율을 적용한다",
      "과세표준의 1천분의 16",
    ],
    keywordMode: "ALL",
  },
  {
    // SR1225-58 — `LOCAL_CRISIS_HOUSE.RATE`(위기 취득 주택의 지방소득세 병기 근거)
    id: "LOCAL_CRISIS_HOUSE.RATE",
    citation: "지방세법 §103의3 ⑩",
    keywords: [
      "조정대상지역에 있는 주택으로서 대통령령으로 정하는 1세대 2주택에 해당하는 주택",
      "제92조제1항에 따른 세율에 1천분의 20(제3호 또는 제4호에 해당하는 주택은 1천분의 30)을 더한 세율을 적용한다",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * 결과탭 「지방세 감면세액」·「지방세 결정세액」 행의 근거
     * (`DetailedStatementFormulaBuilders.ts` — 결과탭 코드리뷰 Lane 1 · L2).
     * 조문 전체가 한 문장이라 키워드도 그 문장에서 뽑는다.
     */
    id: "TRANSFER.LOCAL_TAX_CREDIT_REDUCTION",
    citation: "지방세법 §103의4",
    keywords: [
      "세액공제 및 세액감면",
      "양도소득에 대한 개인지방소득세",
      "지방세특례제한법",
      "산출세액을 초과하는 경우",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * 🔴 G-29 — 「소득세법」 §114조의2 환산가액적용가산세분이 지방소득세에 반영되는 근거.
     *
     * 저장소는 이를 「§103의3의 과세표준 = 결정세액 + §114조의2 가산세」로 서술해 왔으나,
     * §103의3은 **세율** 조항이고 그 과세표준은 §103②(=「소득세법」 §92 과세표준)이다.
     * §114조의2분은 이 항이 「감정가액 또는 환산취득가액의 1천분의 5 … 결정세액에 더한다」로
     * 따로 정한다 — 소득세 5%의 10분의 1이라 값이 같을 뿐 근거 조문이 다르다.
     */
    id: "TRANSFER.LOCAL_TAX_CONVERTED_ACQ_ADD",
    citation: "지방세법 §103의9",
    keywords: [
      "1천분의 5에 해당하는 금액",
      "감정가액 또는 환산취득가액",
      "결정세액에 더한다",
      "85제곱미터를 초과하는 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.TAXABLE_OBJECT",
    citation: "지방세법 §105",
    keywords: ["토지", "건축물", "주택", "항공기", "선박", "과세대상"],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.LAND_CLASSIFICATION",
    citation: "지방세법 §106",
    keywords: [
      "종합합산과세대상",
      "별도합산과세대상",
      "분리과세대상",
      "과세기준일 현재 납세의무자",
      // NBL2611-V1-A — 기타토지 «재산세 분류 근거» 선택지(`NBL.PTAX_BASIS_VACANT_STATE`·`NBL.PTAX_BASIS_DEMOLISHED`)가 기댄 법 §106①2호 나목·다목 문언.
      "업무 또는 경제활동에 활용되는 토지로서 대통령령으로 정하는 토지",
      "철거ㆍ멸실된 건축물 또는 주택의 부속토지로서 대통령령으로 정하는 부속토지",
      // PSE-E1 — 분리과세 면적 한도 초과분의 종합합산 귀속(`PROPERTY_LAND_SPLIT.SEPARATED_EXCESS_TO_COMPREHENSIVE`) 문언.
      "별도합산과세대상 또는 분리과세대상이 되는 토지를 제외한 토지",
      // RO2612 별건 3 — 도시지역분 지목(시행령 §111 1호) 판정 기준(`PROPERTY.ACTUAL_STATUS_TAXATION`): ③ 본문(사실상의 현황)·단서(공부상 등재현황). 2026.7.1. 시행본 실독.
      "공부상 등재현황과 사실상의 현황이 다른 경우에는 사실상의 현황에 따라 재산세를 부과한다",
      "재산세 부담이 낮아지는 경우 등 대통령령으로 정하는 경우에는 공부상 등재현황에 따라 재산세를 부과한다",
      // 겸용 NBL «1동/1구의 건물» 칸(`MIXED_USE.HOUSE_RANGE_106_2_DONG`·`_GU`) — 법 §104의3①5호가 가리키는 §106② 1호·2호 문언(2026.7.1. 시행본 2026-12-16 실독).
      "1동(棟)의 건물이 주거와 주거 외의 용도로 사용되고 있는 경우에는 주거용으로 사용되는 부분만을 주택으로 본다",
      "1구(構)의 건물이 주거와 주거 외의 용도로 사용되고 있는 경우에는 주거용으로 사용되는 면적이 전체의 100분의 50 이상인 경우에는 주택으로 본다",
      // 겸용 상가 토지분 판정(계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §3-1) — 법 §104의3①4호 나목이 가리키는 §106①2호 가목(2026-12-16 실독).
      "공장용 건축물의 부속토지 등 대통령령으로 정하는 건축물의 부속토지",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.TAXPAYER",
    citation: "지방세법 §107",
    keywords: ["재산세 과세기준일 현재", "사실상 소유하고 있는 자", "납부할 의무", "수탁자"],
    keywordMode: "ALL",
  },
  {
    // A-5 — 영 §101①2호 다목의 「사업장」 정의(`PROPERTY_SEPARATE.WORKPLACE`). 2027.1.1. 시행본 본문 대조(MST 294261).
    id: "PROPERTY_SEPARATE.WORKPLACE",
    citation: "지방세법 §85",
    keywords: ["인적 설비 또는 물적 설비를 갖추고 사업 또는 사무가 이루어지는 장소"],
    keywordMode: "ALL",
  },
  // 신탁재산 납세의무자(구 "지방세법 §107의2" 인용)는 현행 §107②5호 → PROPERTY.TAXPAYER(§107)가 검증 커버.
  {
    id: "PROPERTY.NON_TAXABLE",
    citation: "지방세법 §109",
    keywords: [
      "재산세를 부과하지 아니한다",
      "국가",
      "지방자치단체",
      "공용 또는 공공용",
      // E3-⑤ E3f-3 — §109② 단서(`PTAX_NON_TAXABLE_PUBLIC_USE`): 유료 사용·유상이전 약정 선사용은 재산세 부과 → 영 §103의2 2호 단서의 «부과대상».
      "유료로 사용하는 경우",
      "소유권의 유상이전을 약정한 경우로서 그 재산을 취득하기 전에 미리 사용하는 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.TAX_BASE",
    citation: "지방세법 §110",
    keywords: [
      "시가표준액", "공정시장가액비율", "과세표준", "과세표준상한액",
      // RO2612 — `PROPERTY.FAIR_MARKET_RATIO_LAND`(§110①1호) · `PROPERTY.VESSEL_AIRCRAFT_TAX_BASE`(§110②: 선박·항공기는 비율 미적용)
      "토지 및 건축물: 시가표준액의 100분의 50부터 100분의 90까지",
      "선박 및 항공기에 대한 재산세의 과세표준은 제4조제2항에 따른 시가표준액으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.URBAN_AREA_RATE",
    citation: "지방세법 §112",
    // RO2612 prop-118-installment — §118 분할납부 기준 세액이 도시지역분을 포함하는 근거(「합산하여 산출한 세액을 재산세액으로 부과」).
    keywords: [
      "재산세 도시지역분", "도시지역", "1천분의 1.4", "지방의회의 의결", "합산하여 산출한 세액을 재산세액으로 부과",
      // RO2612 별건 3 — §112③·④ 연도별 안내(`property-tax-urban-cap.ts` urbanExclusion1123Notice). 2026.1.1. 이후 납세의무 성립분(법률 제21308호 부칙 제15조). 2026.7.1. 시행본 실독.
      "과세기준일 현재 미집행된 토지",
      "개발제한구역으로 지정된 토지 중 지상건축물, 골프장, 유원지, 그 밖의 이용시설이 없는 토지",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.RATE_APPLICATION",
    citation: "지방세법 §113",
    keywords: [
      "종합합산과세대상",
      "별도합산과세대상",
      "분리과세대상",
      "가액을 모두 합한 금액을 과세표준",
      // PSA-E4 — 합산 단위(`PROPERTY_LAND_SPLIT.AGGREGATION_*`)가 기댄 §113①1호·2호 문언: 인별 전국이 아니라 해당 지방자치단체 관할구역.
      "납세의무자가 소유하고 있는 해당 지방자치단체 관할구역에 있는",
      // `PROPERTY.SEPARATE.TAX_BASE`(§113①3호) — 분리과세는 합산 없이 해당 토지 가액만.
      "분리과세대상이 되는 해당 토지의 가액을 과세표준으로",
    ],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.ASSESSMENT_DATE",
    citation: "지방세법 §114",
    keywords: ["과세기준일", "매년 6월 1일"],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.PAYMENT_PERIOD",
    citation: "지방세법 §115",
    keywords: ["토지", "9월 16일부터 9월 30일", "건축물", "7월 16일부터 7월 31일", "주택", "2분의 1"],
    keywordMode: "ALL",
  },
  {
    // RO2612 view-acq-prop-comp-07 — 비주택 재산세 분할납부(`PROPERTY.INSTALLMENT_SPLIT`). KoreanLaw 2026.7.1. 시행본 실독.
    id: "PROPERTY.INSTALLMENT_SPLIT",
    citation: "지방세법 §118",
    keywords: ["재산세의 납부세액이 250만원을 초과하는 경우", "납부기한이 지난 날부터 3개월 이내에 분할납부"],
    keywordMode: "ALL",
  },
  {
    // RO2612 prop-118-installment — 소방분 지역자원시설세의 §118 준용(`PROPERTY.INSTALLMENT_SPLIT_FIRE_SERVICE`). KoreanLaw 2026.7.1. 시행본 실독(2026-12-08).
    id: "PROPERTY.INSTALLMENT_SPLIT_FIRE_SERVICE",
    citation: "지방세법 §147",
    keywords: ["소방분 지역자원시설세는 재산세의 규정 중", "제118조(같은 조에 따라 재산세를 분할납부하는 경우에만 해당한다)"],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.REGIONAL_RESOURCE_TAX",
    citation: "지방세법 §146",
    keywords: ["소방분 지역자원시설세", "건축물", "시가표준액", "화재위험 건축물"],
    keywordMode: "ALL",
  },
  {
    id: "PROPERTY.LOCAL_EDU_TAX",
    citation: "지방세법 §151",
    keywords: [
      "재산세액",
      "100분의 20",
      "지방교육세",
      "납부하여야 할",
      // ①1호 다목1) — 감면율로 지방교육세 감면(acquisition-reduction-surtax.ts)
      "해당 취득세 감면율로 감면하고 남은 금액",
      // 1항 1호 본문 — 취득분 지방교육세의 기준은 §11·§12 세율(§15① 특례세율 아님, acquisition-tax.ts)
      "제11조제1항제1호부터 제7호까지와 제12조의 세율",
      // ①1호 라목 — 중과(가목·나목)와 감면율(다목1)) 동시 적용(acquisition-tax-edu-type.ts 확인 필요 고지)
      "가목 또는 나목과 다목1)이 동시에 적용되는 경우: 가목을 적용하여 산출한 지방교육세액을 해당 취득세 감면율로 감면하고 남은 금액",
    ],
    keywordMode: "ALL",
  },

  // ── 지방세특례제한법 ──────────────────────────────────────────────
  {
    id: "LOCAL_SPECIAL.FARMLAND_REDUCTION",
    citation: "지방세특례제한법 §6",
    // 「2029년 12월 31일까지 경감한다」 — ACQUISITION_CONST.SELF_CULTIVATION_UNTIL 일몰 게이트(연장되면 이 키워드가 깨진다)
    // 「농지를 조성하기 위하여 취득하는 임야」 — 물건 유형 「토지」의 임야 감면(acquisition-self-cultivation-reduction.ts forest)
    keywords: ["자경농민", "직접 경작", "취득세의 100분의 50", "2년 이상 영농", "2029년 12월 31일까지 경감한다", "청년창업형 후계농업경영인", "농지를 조성하기 위하여 취득하는 임야"],
    keywordMode: "ALL",
  },
  // ── 농업용 시설·귀농인·서민주택 §6②·§6④·§33② — KoreanLaw MCP 현행 본문(2026.6.2. 시행본) 실독 2026-12-18. 일몰 연도 키워드는 넣지 않는다(연장 개정 때 깨짐) ──
  {
    id: "LOCAL_SPECIAL.AGRI_FACILITY_6_2",
    citation: "지방세특례제한법 §6",
    keywords: [
      "자경농민이 다음 각 호의 어느 하나에 해당하는 시설로서 대통령령으로 정하는 기준에 적합한 시설을 농업용으로 직접 사용하기 위하여 취득하는 경우",
      "해당 농업용 시설에 대해서는 취득세의 100분의 50을",
      "양잠(養蠶) 또는 버섯재배용 건축물, 고정식 온실",
      "창고[저온창고, 상온창고(常溫倉庫) 및 농기계보관용 창고만 해당한다] 및 농산물 선별처리시설",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.RETURN_FARMER_6_4",
    citation: "지방세특례제한법 §6",
    keywords: [
      "농촌 지역으로 이주하는 귀농인",
      "대통령령으로 정하는 귀농일",
      "부터 3년 이내에 취득하는 농지",
      "그 취득일부터 60일 이내에 귀농인이 되는 경우 그 농지, 임야 및 농업용 시설을 포함한다",
      "제2항에 따른 농업용 시설",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.SEOMIN_HOUSE_33_2",
    citation: "지방세특례제한법 §33",
    keywords: [
      "상시거주(취득일 이후",
      "대통령령으로 정하는 서민주택을 취득[상속ㆍ증여로 인한 취득 및 원시취득(原始取得)은 제외한다]",
      "대통령령으로 정하는 1가구 1주택에 해당하는 경우",
      "해당 주택을 취득한 날부터 60일 이내에 종전 주택을 증여 외의 사유로 매각하여 1가구 1주택이 되는 경우를 포함한다",
    ],
    keywordMode: "ALL",
  },
  {
    // §177의2①2호 — 최소납부(85%) 제외 목록의 「제33조제2항」 (ACQUISITION_AGRI.MIN_TAX_EXCLUDED_33_2)
    id: "LOCAL_SPECIAL.MIN_TAX_EXCLUDES_33_2",
    citation: "지방세특례제한법 §177의2",
    keywords: ["제30조제3항, 제33조제2항, 제34조제8항ㆍ제9항"],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `FIRST_HOME_JOINT_CAP` — 공동취득 총 감면액 한도(현행 실독 2026-12-16) */
    id: "ACQUISITION.FIRST_HOME_JOINT_CAP",
    citation: "지방세특례제한법 §36의3②",
    keywords: ["2인 이상이 공동으로 주택등을 취득하는 경우에는 해당 주택등에 대한 제1항제1호에 따른 총 감면액은 300만원 이하로 하고"],
  },
  {
    /** acquisition.ts `SELF_CULTIVATION_CRITERIA` — 자경농민·경감 기준(2026.12.3. 시행본 실독 2026-12-16) */
    id: "ACQUISITION.SELF_CULTIVATION_CRITERIA",
    citation: "지방세특례제한법 시행령 §3",
    keywords: [
      "30킬로미터 이내의 지역에 거주할 것",
      "직전 연도 농업 외의 종합소득금액",
      "도시지역(개발제한구역과 녹지지역은 제외한다",
      "새로 취득하는 농지 및 임야를 모두 합한 면적이 논, 밭, 과수원은 3만제곱미터",
      "농업진흥지역 안의 논, 밭, 과수원은 20만제곱미터로 한다",
      // `SELF_CULTIVATION_MAX_AREA_PASTURE`·`_FOREST` — 지목별 한도
      "목장용지는 25만제곱미터, 임야는 30만제곱미터 이내일 것",
      "그 초과부분만을 경감대상에서 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    /** acquisition.ts `RELIGIOUS_ORG_EXEMPTION` — Step0 비영리법인 안내 (RO2612 X-acq-nontax, KoreanLaw 2026.6.2. 시행본 실독 2026-12-08) */
    id: "ACQUISITION.RELIGIOUS_ORG_EXEMPTION",
    citation: "지방세특례제한법 §50",
    keywords: ["종교단체 또는 향교", "종교행위 또는 제사를 목적으로 하는 사업에 직접 사용하기 위하여 취득하는 부동산", "취득세를 면제한다"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.DISABLED_VEHICLE",
    citation: "지방세특례제한법 §17",
    keywords: ["장애인", "보철용", "생업활동용", "취득세 및 자동차세를 각각"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.PUBLIC_RENTAL",
    citation: "지방세특례제한법 §31",
    keywords: ["공공주택사업자", "임대할 목적", "전용면적 60제곱미터 이하", "취득세를 면제"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.LONG_TERM_PRIVATE_RENTAL",
    citation: "지방세특례제한법 §31의3",
    keywords: ["장기일반민간임대주택", "공공지원민간임대주택", "임대사업자", "임대의무기간"],
    keywordMode: "ALL",
  },
  // ── 민간임대사업자 취득세 감면 §31①②(~2024.12.31.) · §31의3①②(2025.1.1.~) · §177의2 최소납부 — KoreanLaw MCP 본문 실독 2026-12-16 ──
  {
    id: "LOCAL_SPECIAL.PRIVATE_RENTAL_31_3_CORE",
    citation: "지방세특례제한법 §31의3",
    keywords: ["임대형기숙사 또는 공동주택을 건축하기 위하여 취득하는 토지", "최초로 유상거래", "임차인이 입주한 사실은 제외한다", "3억원(수도권은 6억원으로 한다)을 초과하는 공동주택과 오피스텔은 감면 대상에서 제외한다", "2027년 12월 31일까지"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.PRIVATE_RENTAL_31_3_LAND_DEADLINE",
    citation: "지방세특례제한법 §31의3",
    keywords: ["사업계획승인을 받은 날 또는", "건축허가를 받은 날부터 60일 이내로서 토지 취득일부터 1년 6개월 이내"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.MIN_TAX_177_2",
    citation: "지방세특례제한법 §177의2",
    keywords: ["100분의 85에 해당하는 감면율", "제13조제1항부터 제4항까지의 세율은 적용하지 아니한 감면율", "취득세: 200만원 이하"],
    keywordMode: "ALL",
  },
  // ── 토지수용 등 대체취득 §73 · 영 §34 · §177의2①2호 — KoreanLaw MCP 본문 실독 2026-12-17 (현행 2026.6.2.·영 2026.12.3. 시행본) ──
  {
    id: "LOCAL_SPECIAL.REPLACEMENT_73_1",
    citation: "지방세특례제한법 §73",
    keywords: [
      "대체취득할 부동산등에 관한 계약을 체결하거나 건축허가를 받고",
      "그 보상금을 마지막으로 받은 날",
      "건축 중인 주택을 분양받는 경우에는 분양계약을 체결한 때를 말한다",
      "그 초과액에 대해서는 취득세를 부과하며",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.REPLACEMENT_73_2_3",
    citation: "지방세특례제한법 §73",
    keywords: [
      "「지방세법」 제13조제5항에 따른 과세대상을 취득하는 경우",
      "대통령령으로 정하는 부재부동산 소유자가 부동산을 대체취득하는 경우에는 취득세를 부과한다",
      "환매권을 행사하여 매수하는 부동산에 대해서는 취득세를 면제한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.REPLACEMENT_73_DECREE_34",
    citation: "지방세특례제한법 시행령 §34",
    keywords: [
      "매수ㆍ수용ㆍ철거된 부동산등의 보상금액을 뺀 금액",
      "계약일(사업인정고시일 전에 체결된 경우로 한정한다) 또는 사업인정고시일 현재 1년 전부터 계속하여",
      "농지의 소재지로부터 30킬로미터 이내의 지역",
    ],
    keywordMode: "ALL",
  },
  {
    // §180 본문(큰 1건)·단서(§73은 다른 특례와 모두 적용) — 2023.12.29. 개정본 시행 이후 현행. KoreanLaw MCP 본문 실독 2026-12-17
    id: "LOCAL_SPECIAL.DUPLICATE_EXCLUSION_180",
    citation: "지방세특례제한법 §180",
    keywords: [
      "감면되는 세액이 큰 것 하나만을 적용한다",
      "제66조제1항, 제73조, 제74조의2제1항, 제92조 및 제92조의2와 다른 지방세 특례 규정이 함께 적용되는 경우에는 해당 특례 규정을 모두 적용하되",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.REPLACEMENT_73_MIN_TAX_EXCLUDED",
    citation: "지방세특례제한법 §177의2",
    keywords: ["제66조, 제73조, 제74조의2제1항"],
    keywordMode: "ALL",
  },
  // ── 주거환경개선·재개발사업 §74④⑤ · 영 §35 — KoreanLaw MCP 본문 실독 2026-12-17 (현행 2026.6.2.·영 2026.12.3. 시행본) ──
  // 종전 §74①③(2019.12.25.·2020.1.15. 시행본)·종전 영 §35①②는 과거 시행본이라 현행 대조 대상이 아니다 — 현행 ①②는 「삭제」 문언만 확인한다
  {
    id: "LOCAL_SPECIAL.URBAN_REDEV_74_4",
    citation: "지방세특례제한법 §74",
    keywords: [
      "주거환경개선사업의 시행자가 주거환경개선사업의 대지조성을 위하여 취득하는 주택에 대해서는 취득세의 100분의 75를 경감한다",
      "주거환경개선사업의 시행자가 「도시 및 주거환경정비법」 제74조에 따라 해당 사업의 시행으로 취득하는 체비지 또는 보류지에 대해서는 취득세의 100분의 75를 경감한다",
      "같은 법 제23조제1항제1호에 따라 스스로 개량하는 방법으로 취득하는 주택",
      "전용면적 85제곱미터 이하의 주택에 대해서는 취득세를 면제한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.URBAN_REDEV_74_5",
    citation: "지방세특례제한법 §74",
    keywords: [
      "재개발사업의 시행자가 재개발사업의 대지 조성을 위하여 취득하는 부동산에 대해서는 취득세의 100분의 50을 경감한다",
      "관리처분계획에 따라 취득하는 주택에 대해서는 취득세의 100분의 50을 경감한다",
      "정비구역지정 고시일 현재 부동산의 소유자(상속인을 포함한다)가 재개발사업의 시행으로 주택을 취득함으로써",
      "전용면적 60제곱미터 이하의 주택을 취득하는 경우에는 취득세의 100분의 75를 경감한다",
      "전용면적 60제곱미터 초과 85제곱미터 이하의 주택을 취득하는 경우에는 취득세의 100분의 50을 경감한다",
      "2028년 12월 31일까지",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.URBAN_REDEV_74_1_2_DELETED",
    citation: "지방세특례제한법 §74",
    keywords: ["① 삭제 <2023.3.14>", "② 삭제 <2023.3.14>"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_DECREE.URBAN_REDEV_35",
    citation: "지방세특례제한법 시행령 §35",
    keywords: [
      "취득일 현재 같은 항 제3호에 따른 재개발사업의 시행으로 취득하는 주택을 포함하여 2개의 주택을 소유한 자",
      "상속으로 인하여 주택의 공유지분을 소유한 경우(주택 부속토지의 공유지분만을 소유하는 경우를 포함한다)에는 주택을 소유한 것으로 보지 않는다",
      "주택 취득자와 같은 세대별 주민등록표에 기재되어 있는 가족(동거인은 제외한다)으로 구성된 1가구",
      "국내에 1개의 주택을 소유하고",
      "「도시 및 주거환경정비법」 제2조제2호나목에 따른 재개발사업의 시행에 따라 취득한 주택일 것",
      "제3항에 해당하게 되는 경우를 말한다",
      "① 삭제 <2023.3.14>",
      "② 삭제 <2023.3.14>",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_TAX.CORP_SURCHARGE_13",
    citation: "지방세법 §13",
    keywords: ["과밀억제권역", "대도시", "중과기준세율"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.FIRST_HOME_NEWLYWED",
    citation: "지방세특례제한법 §36의2",
    keywords: ["혼인한 날", "신혼부부", "취득세의 100분의 50", "합산 소득이 7천만원"],
    keywordMode: "ALL",
  },
  {
    /**
     * 생애최초 300만원 한도(①1호) — 가~다목 60㎡·3억(수도권 6억) 요건, 마목 인구감소지역, 바목 40세 미만
     * (`acquisition-first-home-era.ts` `smallHouseRequirementIssue` · 계획 acquisition-first-home-small-house-check.plan.md).
     * 면적·가액이나 마·바목이 개정되면 ⑧·⑫·엔진 대조가 조용히 어긋난다.
     */
    id: "ACQUISITION.FIRST_HOME_SMALL_TIER",
    citation: "지방세특례제한법 §36의3①1호",
    keywords: [
      "전용면적이 60제곱미터 이하이고 취득당시가액이 3억원(수도권은 6억원으로 한다) 이하인 공동주택(아파트는 제외한다)",
      "인구감소지역에 소재하는 주택등",
      "40세 미만인 사람이 취득하는 주택등",
      "취득당시가액이 3억원(수도권은 6억원으로 한다) 이하인 「주택법」 제2조제4호에 따른 준주택 중 오피스텔",
      "제11조제1항제7호나목 또는 같은 항 제8호의 세율",
    ],
    keywordMode: "ALL",
  },
  {
    /** 사치성 재산(고급주택 등)에 생애최초 감면을 적용하지 않는 근거 — `acquisition-surcharge/index.ts` 사치성 분기 고지 */
    id: "ACQUISITION.REDUCTION_EXCLUDED_PROPERTY",
    citation: "지방세특례제한법 §177",
    keywords: ["감면대상에서 제외한다", "고급주택", "고급오락장", "고급선박", "5년 이내에 해당 부동산 등이"],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.FIRST_HOME_CLAWBACK",
    citation: "지방세특례제한법 §36의3④",
    keywords: ["감면받은 사람이 해당 주택등을 취득한 날", "3년 이내에 해당 주택등을 매각ㆍ증여", "감면된 취득세를 추징한다"],
    keywordMode: "ALL",
  },
  {
    /** 출산·양육 감면(§36의5①) — 500만원 한도 · 12억 · 유상거래 주택 · 신본문 「1개의 주택」 (2025.12.31. 개정본, 조회 2026-12-10) */
    id: "ACQUISITION.BIRTH_CHILDCARE_REDUCTION",
    citation: "지방세특례제한법 §36의5",
    keywords: [
      "자녀를 출산한 부모(미혼모 또는 미혼부를 포함한다)",
      "자녀 1명당 먼저 감면을 신청하는 1개의 주택으로 한정한다",
      "500만원 이하인 경우에는 취득세를 면제하고",
      "산출세액에서 500만원을 공제한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "ACQUISITION.BIRTH_CHILDCARE_CLAWBACK",
    citation: "지방세특례제한법 §36의5②",
    keywords: ["감면받은 사람이 해당 주택을 취득한 날", "3년 이내에 해당 주택을 매각ㆍ증여", "감면된 취득세를 추징한다"],
    keywordMode: "ALL",
  },
  {
    /** 전세사기피해자 감면(§36의4①) — 200만원 한도 · 2029.12.31.까지 · ② 결정 취소 추징(2027.1.1. 시행본 MST 294285 조회 2027-01-01) */
    id: "ACQUISITION.JEONSE_FRAUD_REDUCTION",
    citation: "지방세특례제한법 §36의4",
    keywords: [
      "전세사기피해자 지원을 위한 감면",
      "2029년 12월 31일까지 취득세를 감면한다",
      "제15조의2제1항제1호 또는 제3호에 해당하여 전세사기피해자 결정이 취소된 경우에는 감면된 취득세를 추징한다",
      "200만원 이하인 경우에는 취득세를 면제한다",
      "산출세액에서 200만원을 공제한다",
    ],
    keywordMode: "ALL",
  },
  {
    /** §111의2④ — 특례세율과 지특법 재산세 경감 중복 배제 (MST 294261, 조회 2027-01-01) */
    id: "PROPERTY.ONE_HOUSE_SPECIAL_NO_DUPLICATE",
    citation: "지방세법 §111의2",
    keywords: ["중복하여 적용하지 아니하고 둘 중 경감 효과가 큰 것 하나만을 적용한다"],
  },
  {
    /** 전세사기피해주택 재산세 경감(§36의4③ · 2026년 시행본은 ②) — 최초 납세의무 성립일부터 3년 · 전용 60㎡ 이하 50% / 초과 25% (조회 2026-12-10) */
    id: "PROPERTY.JEONSE_FRAUD_VICTIM_HOUSE",
    citation: "지방세특례제한법 §36의4",
    keywords: [
      "재산세 납세의무가 최초로 성립하는 날부터 3년간",
      "전용면적 60제곱미터 이하인 전세사기피해주택에 대해서는 재산세의 100분의 50을 경감한다",
      "전용면적 60제곱미터 초과인 전세사기피해주택에 대해서는 재산세의 100분의 25를 경감한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.CULTURE_ARTS",
    citation: "지방세특례제한법 §52",
    keywords: ["문화예술단체", "문화예술사업에 직접 사용", "체육단체", "취득세를"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.VENTURE_ENTERPRISE",
    citation: "지방세특례제한법 §58",
    keywords: ["벤처기업집적시설", "신기술창업집적지역", "취득세 및 재산세", "100분의 35"],
    keywordMode: "ALL",
  },
  // ── 🆕 2026-08-03 커버리지 갭 해소 (E2E `legal-coverage-button`이 드러낸 미등록분) ──
  {
    // acquisition.ts DEEMED_TAX_BASE — 간주취득(지목변경·개수·과점주주) 과세표준
    id: "ACQUISITION.DEEMED_TAX_BASE",
    citation: "지방세법 §10의6",
    keywords: [
      "토지의 지목을 사실상 변경한 경우",
      "그 변경으로 증가한 가액에 해당하는 사실상취득가격",
      "과점주주가 취득한 것으로 보는 해당 법인의 부동산등의 취득당시가액",
    ],
    keywordMode: "ALL",
  },
  // ── 개인지방소득세 특별징수 — `legal-codes/local-tax.ts` 가 인용한다(F-39 로 모수 편입).
  //    키워드는 KoreanLaw 실측 본문(MST 282559, 시행 2026-07-01).
  {
    id: "LOCAL_TAX.SPECIAL_COLLECTION",
    citation: "지방세법 §103의13",
    keywords: [
      "특별징수의무",
      "100분의 10에 해당하는 금액을 소득세 원천징수와 동시에 개인지방소득세로 특별징수",
      "특별징수의무자",
    ],
    keywordMode: "ALL",
  },
  // US-69 — 양도소득 개인지방소득세 경정청구 환급 단계 근거(`TRANSFER.LOCAL_INCOME_TAX_CLAIM`).
  //   §103의9① → §96① → 지방세기본법 §50. 원문 지방세법 MST 282559 · 지방세기본법 MST 290139 실독 2026-11-09.
  {
    id: "LOCAL_TAX.TRANSFER_CLAIM_103_9_1",
    citation: "지방세법 §103의9",
    keywords: ["양도소득에 대한 개인지방소득세의 수정신고ㆍ결정ㆍ경정ㆍ수시부과ㆍ징수 및 환급에 관하여는 제96조부터 제98조까지 및 제100조의 규정을 준용한다"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_TAX.AMENDMENT_CLAIM_96",
    citation: "지방세법 §96",
    keywords: ["「국세기본법」 제45조 및 제45조의2에 따라", "납세지를 관할하는 지방자치단체의 장에게", "제49조 및 제50조에 따른 수정신고 또는 경정 등의 청구를 하여야 한다"],
    keywordMode: "ALL",
  },
  // ── 양도소득분 개인지방소득세 신고기한·기장 불성실가산세 (US-29 · common.ts LOCAL_PENALTY) ──
  // 원문 지방세법 MST 282559(시행 2026-01-01) 2026-11-10 실독.
  {
    id: "LOCAL_TAX.PRELIMINARY_DEADLINE_103_5",
    citation: "지방세법 §103의5",
    keywords: ["과세표준 예정신고와 납부", "해당 신고기한에 2개월을 더한 날", "예정신고기한"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_TAX.FINAL_DEADLINE_103_7",
    citation: "지방세법 §103의7",
    keywords: ["과세표준 확정신고와 납부", "해당 신고기한에 2개월을 더한 날", "확정신고기한"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_TAX.BOOKKEEPING_PENALTY_103_8",
    citation: "지방세법 §103의8",
    keywords: ["기장 불성실가산세", "그 더하는 금액의 100분의 10에 해당하는 금액", "그 중 큰 가산세액만 적용"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_TAX.CORRECTION_CLAIM_BASIC_50",
    citation: "지방세기본법 §50",
    keywords: ["법정신고기한이 지난 후 5년 이내", "결정 또는 경정을 지방자치단체의 장에게 청구할 수 있다"],
    keywordMode: "ALL",
  },
];
