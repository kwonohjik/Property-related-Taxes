/**
 * 검증 매니페스트 추가분 — 소득세법(양도·국외전출) + 조세특례제한법 감면 (KoreanLaw 실측)
 *
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_ADDITIONS: VerificationRule[] = [
  {
    /** §155⑯ 지역 요건을 통합특별시 구역에서 판정할 때의 두 읽기(①·⑩) — 판정 메뉴 고지 `155-16-merged-special-city-unit` · KoreanLaw 현행 MST 291147 실측(2026-11-12). */
    id: "TRANSFER.MERGED_SPECIAL_CITY_OTHER_LAWS",
    citation: "전남광주통합특별시 설치를 위한 특별법 §11",
    keywords: [
      "다른 법령에서 지방자치단체, 광역시 또는 도를 인용한 경우에는 각각 통합특별시를 포함한 것으로 보아",
      "자치구의 관할구역에 대해서는 광역시에 적용되는 법령을 적용하고",
    ],
    keywordMode: "ALL",
  },
  // ── 국외주식 이월과세 §97의2① (계획서 foreign-stock-carryover-97-2) — KoreanLaw 현행 MST 280405 실독(2026-11-26) ──
  {
    id: "TRANSFER.CARRYOVER_STOCK_3HO_ONE_YEAR",
    citation: "소득세법 §97조의2 ①",
    keywords: [
      "10년(제94조제1항제3호에 따른 자산의 경우에는 1년) 이내",
      "증여받은 제94조제1항제1호 및 제3호에 따른 자산",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.HOLDING_PERIOD_SPECIAL_NOT_12HO",
    citation: "소득세법 §104 ②",
    keywords: [
      "제1항제2호ㆍ제3호 및 제11호가목의 보유기간은 해당 자산의 취득일부터 양도일까지로 한다",
      "제97조의2제1항에 해당하는 자산은 증여자가 그 자산을 취득한 날",
    ],
    keywordMode: "ALL",
  },
  // ── 가업상속공제 자산 §95④ 후단 장특 (계획서 transfer-fb-lthd-portion-gain) — KoreanLaw 현행 MST 280405 실독(2026-11-26) ──
  {
    id: "TRANSFER_FB_LTHD.LATTER_HOLDING_START",
    citation: "소득세법 §95 ④",
    keywords: [
      "같은 조 제4항제1호에 따른 가업상속공제가 적용된 비율에 해당하는 자산의 경우에는",
      "피상속인이 해당 자산을 취득한 날부터 기산한다",
    ],
    keywordMode: "ALL",
  },
  // ── 가업상속공제 자산 취득가액 특례 §97의2④ (계획서 fb-97-2-4-fixes §2.1) — KoreanLaw 현행 MST 280405 실독(2026-11-26) ──
  {
    id: "TRANSFER.FAMILY_BUSINESS_IMPUTED_ACQUISITION",
    citation: "소득세법 §97조의2 ④",
    keywords: [
      "가업상속공제적용률",
      "상속개시일 현재 해당 자산가액",
    ],
    keywordMode: "ALL",
  },
  // ── 소득세법 ──────────────────────────────────────────────────────
  {
    /** NBL2611-B2 — 법 §104의3①4호 가·나목(재산세 비과세·면제 / 별도합산·분리과세 제외, `NBL.OTHER_LAND_PROPERTY_TAX_EXCLUSION`)과 ①6호 후단(별장 부속토지 경계 불명확 시 바닥면적 10배, 고지 `NBL_VILLA_LAND_SCOPE_NOTICE`) · KoreanLaw 현행 MST 280405 실측(2026-11-20). */
    id: "TRANSFER.NBL_OTHER_LAND_VILLA_SCOPE",
    citation: "소득세법 §104조의3",
    keywords: [
      "재산세가 비과세되거나 면제되는 토지",
      "재산세 별도합산과세대상 또는 분리과세대상이 되는 토지",
      "경계가 명확하지 아니한 경우에는 그 건축물 바닥면적의 10배에 해당하는 토지를 부속토지로 본다",
    ],
    keywordMode: "ALL",
  },
  {
    // 재고주택(`INVENTORY_HOUSE.INCOME_ACT_19`) — §19는 사업소득의 **정의 조문**이다. 「재고」·「주택 수 제외」 문언은 없다 — 제외의 직접 근거는 집행기준 89-154-5(행정해석).
    // 아래 키워드는 주택신축판매업(건설업)·부동산매매업(부동산업)이 사업소득 업종에 드는지만 대조한다. KoreanLaw MCP 현행 본문(시행 2026.7.1.) 실독 2026-12-12.
    id: "TRANSFER.INVENTORY_HOUSE_BUSINESS_INCOME_19",
    citation: "소득세법 §19",
    keywords: ["건설업에서 발생하는 소득", "부동산업에서 발생하는 소득"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.DIVIDEND_INCOME",
    citation: "소득세법 §17",
    keywords: [
      "배당소득", "의제배당", "잉여금의 배당 또는 분배금", "수익분배의 성격",
      // ②6호 분할 의제배당 — 주식 양도세 분할 취득원가(`STOCK.SECTION_17_2_6_SPLIT_DEEMED_DIVIDEND`)가 기대는 괄호 단서. KoreanLaw 현행 본문(시행 2026.7.1.) 실독 2026-12-12
      "분할대가", "분할법인이 존속하는 경우에는 소각 등으로 감소된 주식에 한정한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.DEFINITIONS",
    citation: "소득세법 §88",
    keywords: [
      "양도", "실지거래가액", "부담부증여", "1세대",
      // 6호 1세대 범위 — 증여 세대 질문 안내(`TRANSFER.ONE_HOUSEHOLD_STATUTE_88_6` · I-24)가 기대는 문언(현행 본문 2026-11-20)
      "거주자 및 그 배우자의 직계존비속(그 배우자를 포함한다) 및 형제자매를 말하며",
    ],
    keywordMode: "ALL",
  },
  {
    /** 조합원입주권 = 인가로 취득한 입주자 선정 지위 + «그 조합원으로부터 취득한 것» 포함(원조합원 vs 승계조합원 — `REDEVELOPMENT.RIGHT_DEFINITION`) · KoreanLaw 현행 본문 실측(2026-11-08). */
    id: "TRANSFER.REDEV_RIGHT_DEFINITION",
    citation: "소득세법 §88",
    keywords: [
      "관리처분계획의 인가",
      "취득한 입주자로 선정된 지위를 말한다",
      "그 조합원으로부터 취득한 것을 포함한다",
    ],
    keywordMode: "ALL",
  },
  {
    /** 재개발 §166③ 환산 개산공제 근거 — 토지 1호(`REDEVELOPMENT.LUMP_DEDUCTION_LAND`) · 주택 2호 가목(`REDEVELOPMENT.LUMP_DEDUCTION_HOUSE`) · KoreanLaw 현행 MST 290841 실측(2026-11-21). */
    id: "TRANSFER.REDEV_LUMP_DEDUCTION_163_6",
    citation: "소득세법 시행령 §163",
    keywords: [
      "취득당시의 법 제99조제1항제1호 가목의 규정에 의한 개별공시지가",
      "동호 라목의 규정에 의한 주택 취득당시의 법 제99조제1항제1호 다목 또는 라목의 가액",
    ],
    keywordMode: "ALL",
  },
  {
    /** 이월과세 × 당초 증여 채무 부분(매입분) — 「양도로 보는 부분」만 법문이 정한다(KoreanLaw 현행 본문 2026-10-27). */
    id: "TRANSFER.CARRYOVER_DEBT_PURCHASED_PART",
    citation: "소득세법 §88",
    keywords: ["부담부증여 시 수증자가 부담하는 채무액에 해당하는 부분은 양도로 보며"],
    keywordMode: "ALL",
  },
  {
    /** 비거주자 1세대1주택·1입주권 비과세 배제(판정 메뉴 `one-house/non-resident.ts`) — KoreanLaw 현행 본문 실측(2026-10-08). */
    id: "TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION",
    citation: "소득세법 §121",
    keywords: ["비거주자에 대한 과세방법", "대통령령으로 정하는 비거주자", "제95조제2항 표 외의 부분 단서는 적용하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.TAX_BASE_CALCULATION",
    citation: "소득세법 §92",
    keywords: ["양도소득과세표준", "양도차익", "장기보유 특별공제액", "양도소득 기본공제액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.SCOPE_OF_INCOME",
    citation: "소득세법 §94",
    keywords: ["양도소득", "토지", "건물", "파생상품등"],
    keywordMode: "ALL",
  },
  {
    /**
     * 양도가액 = 양도 당시 실지거래가액. 주식 양도세 매매사례가액 화면(`MarketSampleDetailCard`)이
     * 「양도 매매사례가액은 없다」는 근거로 인용한다 — 양도가액을 매매사례가액으로 갈음하는 것은
     * §114⑦ 과세관청의 결정·경정(추계조사) 축이라 신고 단계의 우선 규정이 없다.
     */
    id: "TRANSFER.TRANSFER_PRICE",
    citation: "소득세법 §96",
    keywords: ["양도가액", "양도 당시의 양도자와 양수자 간에 실지거래가액에 따른다"],
    keywordMode: "ALL",
  },
  {
    /**
     * 결과탭 상세명세서 「세액감면대상금액」·「소득금액 감면대상」 행의 근거
     * (`DetailedStatementIncomeItems.ts` · `reduction-eligible-income.ts`).
     * ①이 세액감면방식(감면액 = 산출세액 × (감면대상 양도소득금액 − 기본공제) ÷ 과세표준 × 감면율),
     * ②가 소득금액 차감방식이다.
     */
    id: "TRANSFER.REDUCTION_METHOD",
    citation: "소득세법 §90",
    keywords: [
      "양도소득세액의 감면",
      "감면대상 양도소득금액",
      "양도소득 산출세액",
      "차감하는 방식",
    ],
    keywordMode: "ALL",
  },
  {
    /** 결과탭 「양도일자」·「취득일자」 행의 근거 (`DetailedStatementHelpers.ts`). */
    id: "TRANSFER.ACQUISITION_TRANSFER_TIMING",
    citation: "소득세법 §98",
    keywords: ["취득시기 및 양도시기", "대금을 청산한 날", "양도소득세의 부가세액"],
    keywordMode: "ALL",
  },
  {
    /**
     * 결과탭 「기신고 양도소득금액」 행의 근거 (`DetailedStatementIncomeItems.ts`).
     * ②가 「이미 신고한 양도소득금액과 합산하여 신고」를 규정한다.
     */
    id: "TRANSFER.PRELIMINARY_RETURN_TAX",
    citation: "소득세법 §107",
    keywords: [
      "예정신고 산출세액",
      "이미 신고한 자산의 양도소득금액",
      "장기보유 특별공제",
      "양도소득 기본공제",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.NECESSARY_EXPENSES",
    citation: "소득세법 §97",
    keywords: ["필요경비", "실지거래가액", "환산취득가액", "자본적지출액", "감가상각비"],
    keywordMode: "ALL",
  },
  {
    /** 필요경비 구성 항목 — ①2호 자본적지출액 · ①3호 양도비 · ②2호 본문 개산공제(`NECESSARY_EXPENSE`, 결과뷰 리뷰 R-c05-03·04·R-c11-02) · KoreanLaw 현행 MST 280405 실측(2026-11-21). */
    id: "TRANSFER.NECESSARY_EXPENSE_ITEMS",
    citation: "소득세법 §97",
    keywords: [
      "자본적지출액 등으로서 대통령령으로 정하는 것",
      "양도비 등으로서 대통령령으로 정하는 것",
      "자산별로 대통령령으로 정하는 금액을 더한 금액",
    ],
    keywordMode: "ALL",
  },
  {
    // burdened-gift.ts K-6·K-7 — §97①1호 본문 단서·나목 (KoreanLaw 실측, 소득세법 MST 280405 · 2026-10-14)
    id: "TRANSFER.ACQUISITION_PRESUMED_NA",
    citation: "소득세법 §97",
    keywords: [
      "가목의 실지거래가액을 확인할 수 없는 경우에 한정하여 나목의 금액을 적용한다",
      "매매사례가액, 감정가액 또는 환산취득가액을 순차적으로 적용한 금액",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.STANDARD_MARKET_PRICE",
    citation: "소득세법 §99",
    keywords: ["기준시가", "개별공시지가", "배율방법", "기준시가를 산정"],
    keywordMode: "ALL",
  },
  {
    // 소칙 §81④1호 «동일한 사업연도 내에 취득하여 양도»의 보유월수 상한 12개월 — `STOCK.CORP_TAX_ACT_6_1_BIZ_YEAR_MAX_1Y`
    // (`isBeyondSameBizYear`). 원문 MST 280349 제6조① 실독 2026-11-29.
    id: "STOCK.CORP_TAX_BIZ_YEAR_MAX_1Y",
    citation: "법인세법 §6",
    keywords: ["사업연도는 법령이나 법인의 정관(定款) 등에서 정하는 1회계기간으로 한다", "그 기간은 1년을 초과하지 못한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.INCOME_AMOUNT_CLASSIFICATION",
    citation: "소득세법 §102",
    keywords: ["양도소득금액", "구분하여 계산", "양도차손", "결손금"],
    keywordMode: "ALL",
  },
  {
    /**
     * 양도소득 기본공제 — **한도는 ①, 순서는 ②**. 두 축이 한 조에 있어 인용이 자주 엇갈린다
     * (실측 2026-08-12: 코드 여러 곳이 「한도」를 §103②로 잘못 적고 있었다).
     * 미등록이면 개정돼도 `verify:legal`이 조용히 건너뛴다.
     * 계획서: stock-102-2-loss-offset-and-103-deduction-order.plan.md §9.4
     */
    id: "TRANSFER.BASIC_DEDUCTION",
    citation: "소득세법 §103",
    keywords: [
      "양도소득 기본공제",
      "각각 연 250만원을 공제",
      "먼저 양도한 자산의 양도소득금액에서부터 순서대로 공제",
    ],
    keywordMode: "ALL",
  },
  {
    /** 다건 §104⑤2호 합산 단위 — §104⑦ 3호·4호 겹침 확인 필요 고지(`TRANSFER.SURCHARGE_CLAUSES_3_AND_4` · 후보 ⑥) · KoreanLaw MST 280405 실측(2026-11-21). */
    id: "TRANSFER.SURCHARGE_CLAUSES_3_AND_4",
    citation: "소득세법 §104 ⑦",
    keywords: [
      "1세대가 1주택과 조합원입주권 또는 분양권을 1개 보유한 경우의 해당 주택",
      "대통령령으로 정하는 1세대 3주택 이상에 해당하는 주택",
      "1세대가 주택과 조합원입주권 또는 분양권을 보유한 경우로서 그 수의 합이 3 이상인 경우 해당 주택",
    ],
    keywordMode: "ALL",
  },
  {
    /** 판정 메뉴 세율 영향 카드·설명문·⑤ 고지의 §104⑦ 후단(단기 보유 비교) 인용(`MULTI_HOUSE.SURCHARGE_SHORT_TERM_COMPARE`) · KoreanLaw 현행 MST 280405 실독(2026-12-06) · MHS2612-MS-28. */
    id: "MULTI_HOUSE.SURCHARGE_SHORT_TERM_COMPARE",
    citation: "소득세법 §104 ⑦",
    keywords: [
      "해당 주택 보유기간이 2년 미만인 경우에는",
      "100분의 30)을 더한 세율을 적용하여 계산한 양도소득 산출세액과 제1항제2호 또는 제3호의 세율을 적용하여 계산한 양도소득 산출세액 중 큰 세액",
    ],
    keywordMode: "ALL",
  },
  {
    /** 결과 카드 산출세액 근거 — §104① 1·2·3호(`TRANSFER.TAX_RATE_BASIC_CLAUSE`·`TAX_RATE_SHORT_1Y_TO_2Y`·`TAX_RATE_SHORT_UNDER_1Y` · R-c01-03) · KoreanLaw 현행 MST 280405 실측(2026-11-21). */
    id: "TRANSFER.TAX_RATE_CLAUSES_1_2_3",
    citation: "소득세법 §104 ①",
    keywords: [
      "제55조제1항에 따른 세율(분양권의 경우에는 양도소득 과세표준의 100분의 60)",
      "그 보유기간이 1년 이상 2년 미만인 것",
      "양도소득 과세표준의 100분의 40",
      "그 보유기간이 1년 미만인 것",
      "양도소득 과세표준의 100분의 50",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * 국외주식(§94①3호다목)에 §118의2~§118의4·§118의6을 준용하는 **다리 조문**.
     * 이 조가 바뀌면 국외주식 트랙 전체(5년 요건·필요경비·외국납부세액)가 흔들린다.
     * 계획서: foreign-stock-94-1-3-da-statute-track.plan.md §2 ①
     */
    id: "TRANSFER.APPLIES_MUTATIS_MUTANDIS",
    citation: "소득세법 §118",
    keywords: [
      "준용규정",
      "제118조의2부터 제118조의4까지 및 제118조의6을 준용",
      "제94조제1항제3호다목에 따른 자산의 양도로 발생하는 소득",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.PRELIMINARY_RETURN",
    citation: "소득세법 §105",
    keywords: ["예정신고", "양도일이 속하는 달의 말일부터 2개월", "양도소득과세표준"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.FINAL_RETURN",
    citation: "소득세법 §110",
    keywords: ["확정신고", "다음 연도 5월 1일부터 5월 31일까지", "양도소득금액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.DETERMINATION_CORRECTION",
    citation: "소득세법 §114",
    keywords: ["결정", "경정", "추계조사", "환산취득가액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.APPRAISAL_CONVERSION_SURTAX",
    citation: "소득세법 §114의2",
    keywords: ["감정가액 또는 환산취득가액", "100분의 5", "건물을 신축 또는 증축", "양도소득 결정세액에 더한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_ASSET_SCOPE",
    citation: "소득세법 §118의2",
    keywords: ["국외에 있는 자산", "5년 이상 국내에 주소 또는 거소", "환차익", "양도소득"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_ASSET_TRANSFER_VALUE",
    citation: "소득세법 §118의3",
    keywords: ["국외자산", "양도가액", "실지거래가액", "시가에 따르되"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_ASSET_EXPENSES",
    citation: "소득세법 §118의4",
    keywords: ["국외자산의 양도", "필요경비", "자본적지출액", "양도비"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_ASSET_TAX_RATE",
    citation: "소득세법 §118의5",
    keywords: ["국외자산의 양도소득", "제55조제1항에 따른 세율", "양도소득과세표준"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_FOREIGN_TAX_CREDIT",
    citation: "소득세법 §118의6",
    keywords: ["외국납부세액", "세액공제방법", "필요경비 산입방법", "공제한도금액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_BASIC_DEDUCTION",
    citation: "소득세법 §118의7",
    keywords: ["국외자산의 양도", "연 250만원을 공제", "감면소득금액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.OVERSEAS_MUTATIS_MUTANDIS",
    citation: "소득세법 §118의8",
    keywords: ["국외자산의 양도", "준용한다", "장기보유 특별공제액은 공제하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_LIABILITY",
    citation: "소득세법 §118의9",
    keywords: ["출국 시 납세의무", "국외전출자", "출국일에 양도한 것으로 보아", "대주주"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_BASE",
    citation: "소득세법 §118의10",
    keywords: ["출국일 당시의 시가로 한다", "연 250만원을 공제", "양도소득과세표준", "종합소득, 퇴직소득"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_RATE",
    citation: "소득세법 §118의11",
    keywords: ["국외전출자의 양도소득세", "양도소득과세표준", "산출세액"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_ADJUSTMENT_CREDIT",
    citation: "소득세법 §118의12",
    keywords: ["조정공제", "실제 양도가액", "조정공제액", "산출세액에서 공제"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_FOREIGN_CREDIT",
    citation: "소득세법 §118의13",
    keywords: ["외국납부세액", "외국정부에 세액을 납부", "조정공제액을 공제한 금액을 한도로"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_NONRESIDENT_CREDIT",
    citation: "소득세법 §118의14",
    keywords: ["비거주자의 국내원천소득", "산출세액에서 조정공제액을 공제한 금액을 한도로", "세액공제"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_FILING",
    citation: "소득세법 §118의15",
    keywords: ["납세관리인", "출국일 전날까지", "보유현황", "경정을 청구"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_DEFERRAL",
    citation: "소득세법 §118의16",
    keywords: ["납부유예", "납세담보", "출국일부터 5년", "이자상당액을 가산하여 납부"],
    keywordMode: "ALL",
  },

  // ── 조세특례제한법 (양도세 감면·과세특례) ──────────────────────────
  {
    id: "SPECIAL.VENTURE_STOCK_EXEMPT",
    citation: "조특법 §14",
    keywords: ["양도소득에 포함하지 아니한다", "벤처투자조합", "창업기업"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.STARTUP_FUND_GIFT_SPECIAL",
    citation: "조특법 §30의5",
    keywords: ["창업자금", "100분의 10", "5억원을 공제"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.FAMILY_BIZ_SUCCESSION_GIFT",
    citation: "조특법 §30의6",
    keywords: ["가업의 승계", "10억원을 공제", "10년 이상 계속하여 경영"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.FAMILY_BIZ_GIFT_TAX_DEFERRAL",
    citation: "조특법 §30의7",
    keywords: ["납부유예", "승계를 목적으로", "담보를 제공"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.SELF_CULTIVATED_FARMLAND",
    citation: "조특법 §69",
    keywords: ["자경농지", "8년 이상", "양도소득세의 100분의 100에 상당하는 세액을 감면"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.PUBLIC_PROJECT_LAND",
    citation: "조특법 §77",
    // 공포본 대조 — 엔진 상수가 2027.1.1. 시행 문언(법률 제22152호)을 앞서 반영했다. 시행 후 `basis`·`announcedMst`를 지운다(계획서 PR-8).
    basis: "announced",
    announcedMst: "292831",
    // 양도기한 — 엔진 상수 `PUBLIC_EXPROPRIATION_SUNSET`
    keywords: ["공익사업", "사업인정고시일", "양도소득세의 100분의 15", "취득한 토지등을 2028년 12월 31일 이전에 양도함으로써"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LONG_TERM_RENTAL_HOUSE_EXEMPT",
    citation: "조특법 §97",
    // ② 「임대주택은 그 거주자의 소유주택으로 보지 아니한다」 — 비과세 주택 수 제외(`RENTAL_HOUSE_COUNT_EXCLUSION`)
    // MHS2612-MS-25 「대통령령으로 정하는 거주자가」 — 비거주자 3호 닫기(`surcharge-non-resident.ts`)의 거주자 요건 근거
    keywords: ["국민주택", "5년 이상 임대", "양도소득세의 100분의 50에 상당하는 세액을 감면", "그 거주자의 소유주택으로 보지 아니한다", "대통령령으로 정하는 거주자가"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.NEW_BUILD_RENTAL_EXEMPT",
    citation: "조특법 §97의2",
    // ② 「제97조제2항부터 제4항까지의 규정을 준용한다」 — 비과세 주택 수 제외(`RENTAL_HOUSE_COUNT_EXCLUSION`)
    keywords: ["신축임대주택", "5년 이상 임대한 후 양도", "양도소득세를 면제", "제97조제2항부터 제4항까지의 규정을 준용한다", "대통령령으로 정하는 거주자가"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LONG_GENERAL_RENTAL_LTHD70",
    citation: "조특법 §97의3",
    keywords: ["장기일반민간임대주택", "10년 이상 계속하여 임대", "100분의 70의 공제율"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LONG_RENTAL_LTHD_EXTRA",
    citation: "조특법 §97의4",
    keywords: ["6년 이상 임대", "추가공제율", "보유기간별 공제율"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LONG_GENERAL_RENTAL_FULL_EXEMPT",
    citation: "조특법 §97의5",
    keywords: ["장기일반민간임대주택등", "10년 이상 계속하여 장기일반민간임대주택등으로 임대", "양도소득세의 100분의 100에 상당하는 세액을 감면"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.UNSOLD_HOUSE_1995",
    citation: "조특법 §98",
    keywords: ["미분양 국민주택", "5년 이상 보유ㆍ임대", "100분의 20으로 한다", "거주자가 대통령령으로 정하는 미분양 국민주택"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LOCAL_UNSOLD_HOUSE_2008",
    citation: "조특법 §98의2",
    keywords: ["지방 미분양주택", "수도권 밖에 있는", "장기보유특별공제액", "해당 거주자의 소유주택으로 보지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.UNSOLD_HOUSE_2009_BUYER",
    citation: "조특법 §98의3",
    keywords: ["서울특별시 밖의 지역", "5년 이내에 양도함으로써 발생하는 소득에 대해서는 양도소득세의 100분의 100", "수도권과밀억제권역인 경우에는 100분의 60", "수도권과밀억제권역인 경우에는 양도소득금액의 100분의 60에 상당하는 금액", "해당 거주자의 소유주택으로 보지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.NONRESIDENT_HOUSE_2009",
    citation: "조특법 §98의4",
    keywords: ["국내사업장이 없는 비거주자", "양도소득세의 100분의 10에 상당하는 세액을 감면"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LOCAL_UNSOLD_HOUSE_2010_PRICEDROP",
    citation: "조특법 §98의5",
    keywords: ["수도권 밖의 지역", "분양가격 인하율", "100분의 60", "해당 거주자의 소유주택으로 보지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.COMPLETED_UNSOLD_RENTAL_2011",
    citation: "조특법 §98의6",
    keywords: ["준공후미분양주택", "2년 이상 임대한 주택", "양도소득세의 100분의 50에 상당하는 세액을 감면", "해당 거주자의 소유주택으로 보지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.UNSOLD_HOUSE_2012",
    citation: "조특법 §98의7",
    keywords: ["취득가액이 9억원 이하인 주택", "2012년 9월 24일", "양도소득세의 100분의 100에 상당하는 세액을 감면", "해당 거주자의 소유주택으로 보지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.COMPLETED_UNSOLD_RENTAL_2015",
    citation: "조특법 §98의8",
    keywords: ["취득가액이 6억원 이하", "135제곱미터 이하", "5년 이상 임대한 주택"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.LOCAL_COMPLETED_UNSOLD_2024",
    citation: "조특법 §98의9",
    // 공포본 대조 — 엔진 상수가 2027.1.1. 시행 문언(법률 제22152호)을 앞서 반영했다. 시행 후 `basis`·`announcedMst`를 지운다(계획서 PR-8).
    basis: "announced",
    announcedMst: "292831",
    // ③ 종부세 특례 신청 기간(`UNSOLD_98_9_CPT_APPLICATION.PERIOD`) — 원문 MST 284389 실독 2026-11-22
    keywords: ["1주택을 보유한 1세대", "2024년 1월 10일부터 2027년 12월 31일", "수도권 밖의 지역에 소재할 것", "해당 연도 9월 16일부터 9월 30일까지"],
    keywordMode: "ALL",
  },
  {
    // 결정 #42 — 인구감소지역주택을 소유주택이 아닌 것으로 보는 양도세 특례(①). 원문 MST 284389 실독 2026-10-11.
    id: "SPECIAL.POP_DECLINE_HOUSE_71_2",
    citation: "조특법 §71의2",
    // 공포본 대조 — 엔진 상수가 2027.1.1. 시행 문언(법률 제22152호)을 앞서 반영했다. 시행 후 `basis`·`announcedMst`를 지운다(계획서 PR-8).
    basis: "announced",
    announcedMst: "292831",
    // I-23 — ① 고유 문맥의 취득기간(②도 같은 기간이라 「2024년 1월 4일부터」만으로는 ①만 연장된 개정을 놓친다)·①2호 관심지역.
    //   엔진 상수 POP_DECLINE_WINDOW_START·END(population-decline-71-2.ts)가 이 문언에 걸려 있다. 원문 MST 284389 실독 2026-11-20.
    keywords: [
      "인구감소지역등주택",
      "소유주택이 아닌 것으로 보아",
      "제89조제1항제3호 또는 제4호를 적용한다",
      "같은 조 제6호의 1세대를 말한다)가 2024년 1월 4일부터 2029년 12월 31일까지의 기간 중에",
      "수도권 밖의 지역으로서 「지방자치분권 및 균형성장에 관한 특별법」",
      // ①3호(2027.1.1. 이후 취득분) — `popDeclineOtherRegion`
      "수도권 밖의 지역으로서 제1호 및 제2호에 해당하지 아니하는 지역",
    ],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.NEW_HOUSE_1998_BUYER",
    citation: "조특법 §99",
    keywords: ["신축주택", "1998년 5월 22일부터 1999년 6월 30일", "양도소득금액을 양도소득세 과세대상소득금액에서 빼", "거주자(주택건설사업자는 제외한다)가"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.NEW_HOUSE_2013_BUYER",
    citation: "조특법 §99의2",
    keywords: ["2013년 4월 1일부터 2013년 12월 31일", "양도소득세의 100분의 100에 상당하는 세액을 감면", "1세대 1주택자의 주택", "거주자 또는 비거주자가"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.NEW_HOUSE_2001_BUYER",
    citation: "조특법 §99의3",
    keywords: ["신축주택취득기간", "2001년 5월 23일부터 2003년 6월 30일", "양도소득금액을 양도소득세 과세대상소득금액에서 빼"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.RURAL_HOUSE_SPECIAL",
    citation: "조특법 §99의4",
    keywords: ["농어촌주택", "3년 이상 보유", "소유주택이 아닌 것으로 보아"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.MULTILATERAL_TRADING_STOCK",
    citation: "조특법 §104의4",
    keywords: ["다자간매매체결회사", "증권시장에서 거래되는 것으로 보아"],
    keywordMode: "ALL",
  },
  {
    // stock.ts ELECTRONIC_FILING_CREDIT (구 "소득세법 §52의2" 인용 정정분)
    id: "SPECIAL.ELECTRONIC_FILING_CREDIT",
    citation: "조특법 §104의8",
    keywords: ["전자신고", "양도소득세 또는 법인세", "공제"],
    keywordMode: "ALL",
  },
  {
    // stock.ts ELECTRONIC_FILING_CREDIT_DECREE — 양도소득세 전자신고 공제는 예정신고만(V-21, KoreanLaw 조회 2026-11-11)
    id: "SPECIAL.ELECTRONIC_FILING_CREDIT_DECREE",
    citation: "조특령 §104의5",
    keywords: ["전자신고 등에 대한 세액공제", "양도소득 과세표준 예정신고", "2만원"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.DUPLICATE_SUPPORT_EXCLUSION",
    citation: "조특법 §127",
    keywords: ["중복지원의 배제", "하나만을 선택하여 적용받을 수 있다", "거주자가 토지등을 양도하여 둘 이상의 양도소득세의 감면규정"],
    keywordMode: "ALL",
  },
  // KoreanLaw 실측 본문(MST 280405, 2026-11-21) — 미등기양도자산 기본공제 배제(겸용 결과 R-c02-02).
  {
    id: "TRANSFER.BASIC_DEDUCTION_UNREGISTERED_EXCLUSION",
    citation: "소득세법 §103",
    keywords: ["양도소득 기본공제", "미등기양도자산의 양도소득금액에 대해서는 그러하지 아니하다"],
    keywordMode: "ALL",
  },
  // KoreanLaw 실측 본문(MST 280405) — 미등기양도자산 비과세 배제(F-8 · §155⑳ 경로).
  {
    id: "TRANSFER.EXEMPTION_UNREGISTERED_EXCLUSION",
    citation: "소득세법 §91",
    keywords: ["양도소득세 비과세 또는 감면의 배제 등", "미등기양도자산에 대하여는 이 법 또는 이 법 외의 법률 중 양도소득에 대한 소득세의 비과세에 관한 규정을 적용하지 아니한다"],
    keywordMode: "ALL",
  },
  // KoreanLaw 실측 본문(MST 280405, 시행 2026-01-01) — 매매계약서 거래가액 허위기재 시 비과세·감면 세액 차감(결정 #48 · 범위 밖 고지).
  {
    id: "TRANSFER.EXEMPTION_FALSE_CONTRACT_PRICE",
    citation: "소득세법 §91",
    keywords: ["양도소득세 비과세 또는 감면의 배제 등", "매매계약서의 거래가액을 실지거래가액과 다르게 적은 경우", "비과세 또는 감면받았거나 받을 세액에서 다음 각 호의 구분에 따른 금액을 뺀다"],
    keywordMode: "ALL",
  },
  // KoreanLaw 실측 본문(MST 284389, 시행 2026-09-18) — 미등기양도자산 감면 배제(D15).
  {
    id: "TRANSFER.REDUCTION_UNREGISTERED_EXCLUSION",
    citation: "조특법 §129",
    keywords: ["양도소득세의 감면 배제 등", "미등기양도자산에 대해서는 양도소득세의 비과세 및 감면에 관한 규정을 적용하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "SPECIAL.TRANSFER_GIFT_TAX_EXEMPTION_CEILING",
    citation: "조특법 §133",
    keywords: ["양도소득세 및 증여세 감면의 종합한도", "과세기간별로 1억원을 초과", "5개 과세기간"],
    keywordMode: "ALL",
  },
  {
    // burdened-gift.ts — 양도가액·취득가액 산정방식 일치 원칙
    id: "TRANSFER.GAIN_CALCULATION",
    citation: "소득세법 §100",
    keywords: ["양도가액을 실지거래가액", "취득가액도 실지거래가액", "양도가액을 기준시가에 따를 때에는 취득가액도 기준시가에 따른다"],
    keywordMode: "ALL",
  },
  {
    // GbDeductionOnlyNotice — 공통 양도비용은 토지·건물 가액 비례로 안분 (KoreanLaw 실측, 소득세법 MST 280405 시행 2026-01-01 본문)
    id: "TRANSFER.COMMON_EXPENSE_APPORTION",
    citation: "소득세법 §100",
    keywords: ["공통되는 취득가액과 양도비용은 해당 자산의 가액에 비례하여 안분계산한다"],
    keywordMode: "ALL",
  },
  {
    // transfer.ts SPLIT_DECLARED_VALUE — 토지·건물 등 함께 양도 시 각각 구분 기장 (KoreanLaw 실측 2026-11-21, 소득세법 MST 280405 시행 2026-01-01 본문)
    id: "TRANSFER.SPLIT_DECLARED_VALUE",
    citation: "소득세법 §100",
    keywords: ["토지와 건물 등을 함께 취득하거나 양도한 경우에는 이를 각각 구분하여 기장하되"],
    keywordMode: "ALL",
  },
  {
    // transfer.ts SPLIT_DEEMED_UNCLEAR — 토지·건물 구분 기장 가액 30% 이상 차이 → 불분명 의제 (KoreanLaw 실측, 소득세법 시행 2026-01-01 본문)
    id: "TRANSFER.SPLIT_DEEMED_UNCLEAR",
    citation: "소득세법 §100",
    keywords: [
      "구분 기장한 가액이 같은 항에 따라 안분계산한 가액과 100분의 30 이상 차이가 있는 경우",
      "토지와 건물 등의 가액 구분이 불분명한 때로 본다",
      "다른 법령에서 정하는 바에 따라 가액을 구분한 경우 등 대통령령으로 정하는 사유",
    ],
    keywordMode: "ALL",
  },
  {
    // stock.ts SECTION_118_17_REENTRY — 국외전출세 재전입 환급·납부유예 취소
    id: "TRANSFER.REENTRY_REFUND",
    citation: "소득세법 §118의17",
    keywords: ["재전입 등에 따른 환급 등", "국외전출자가 출국일부터 5년 이내에", "납부유예 중인 세액의 취소"],
    keywordMode: "ALL",
  },
  // ── 🆕 2026-08-03 커버리지 갭 해소 (E2E `legal-coverage-button`이 드러낸 미등록분) ──
  {
    // transfer.ts REDUCTION_REPLACEMENT_LAND — 대토보상 과세특례
    id: "TRANSFER.REDUCTION_REPLACEMENT_LAND",
    citation: "조특법 §77의2",
    // 공포본 대조 — 엔진 상수가 2027.1.1. 시행 문언(법률 제22152호)을 앞서 반영했다. 시행 후 `basis`·`announcedMst`를 지운다(계획서 PR-8).
    basis: "announced",
    announcedMst: "292831",
    keywords: [
      // 양도기한 — 엔진 상수 `REPLACEMENT_LAND_SUNSET`
      "취득한 토지등을 2028년 12월 31일 이전에",
      "해당 공익사업의 시행으로 조성한 토지로 보상",
      "양도소득세의 100분의 40에 상당하는 세액을 감면받거나 양도소득세의 과세를 이연",
      "감면받거나 과세이연받은 세액 및 이자 상당 가산액",
      // NBL2611-C10 — ① 취득시기 요건(고시일 소급 2년 이전 취득) · 시행자 양도 전제 (MST 284389 본문 verbatim)
      "소급하여 2년 이전에 취득한 토지등을",
      "해당 공익사업의 시행자에게 양도함으로써",
    ],
    keywordMode: "ALL",
  },
  {
    // transfer.ts REDUCTION_GB_DESIGNATED_LAND — 개발제한구역 매수대상 토지 감면
    id: "TRANSFER.REDUCTION_GB_DESIGNATED_LAND",
    citation: "조특법 §77의3",
    keywords: [
      "개발제한구역 지정일 이전에 해당 토지등을 취득하여",
      "양도소득세의 100분의 40에 상당하는 세액",
      "20년 이전에 취득하여",
      "양도소득세의 100분의 25에 상당하는 세액",
    ],
    keywordMode: "ALL",
  },
  {
    // transfer.ts REDUCTION_GB_DESIGNATED_LAND_IN_ZONE — ① 구역 내 매수청구·협의매수 (MST 284389 본문 verbatim · 실독 2026-11-21 · R-c06-02)
    id: "TRANSFER.REDUCTION_GB_DESIGNATED_LAND_IN_ZONE",
    citation: "조특법 §77의3①",
    keywords: [
      "제17조에 따른 토지매수의 청구 또는 같은 법 제20조에 따른 협의매수를 통하여",
      "취득일부터 매수청구일 또는 협의매수일까지",
    ],
    keywordMode: "ALL",
  },
  {
    // transfer.ts REDUCTION_GB_DESIGNATED_LAND_RELEASED — ② 해제 토지 협의매수·수용 (MST 284389 본문 verbatim · 실독 2026-11-21 · R-c06-02)
    id: "TRANSFER.REDUCTION_GB_DESIGNATED_LAND_RELEASED",
    citation: "조특법 §77의3②",
    keywords: [
      "개발제한구역에서 해제된 해당 토지등을",
      "개발제한구역 해제일부터 1년",
      "취득일부터 사업인정고시일까지",
    ],
    keywordMode: "ALL",
  },
  // ── 원천징수(예금·적금 이자) — `legal-codes/income-tax.ts` 가 인용한다.
  //    2026-08-27 커버리지 수집기에 그 모듈을 추가하면서 모수에 들어왔다(F-39).
  //    키워드는 KoreanLaw 실측 본문(MST 280405, 시행 2026-07-01).
  {
    id: "INCOME_TAX.WITHHOLDING_DUTY",
    citation: "소득세법 §127",
    keywords: ["원천징수의무", "소득세를 원천징수하여야 한다", "원천징수의무자"],
    keywordMode: "ALL",
  },
  {
    id: "INCOME_TAX.WITHHOLDING_RATE_INTEREST",
    citation: "소득세법 §129",
    keywords: ["원천징수세율", "그 밖의 이자소득에 대해서는 100분의 14"],
    keywordMode: "ALL",
  },
];
