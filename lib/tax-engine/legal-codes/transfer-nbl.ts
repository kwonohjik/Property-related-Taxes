/**
 * 비사업용 토지 법령 조문 상수 — 소득세법 §104조의3 + 시행령 §168조의6 ~ §168조의14
 *
 * `transfer.ts`가 800줄 정책(CLAUDE.md File Size Policy)을 넘겨 분리했다(2026-08-05).
 *
 * ⚠️ **하위 호환**: `transfer.ts`가 `export *`로 그대로 재수출한다 —
 * 기존 `import { NBL } from "./legal-codes/transfer"` 호출부와
 * barrel(`legal-codes.ts`) 경유 import가 모두 그대로 작동한다.
 *
 * ⚠️ **법령 검증 모수**: `lib/legal-verification/coverage-collect.ts`가
 * `import * as transfer`로 **namespace의 모든 문자열 leaf**를 순회해 인용을 모은다.
 * 재수출이 끊기면 여기 조문들이 **모수에서 조용히 빠진다**.
 *
 * 🔴 **기존 게이트는 이 누락을 잡지 못한다**(2026-08-05 실측 — 재수출을 지우고 돌려봄):
 *   · `npm run verify:legal` — manifest 기반이라 namespace와 무관 (**338건 그대로**)
 *   · 커버리지 테스트 — "모수 **안**이 100%"만 보므로 모수가 줄면 공허하게 통과
 *   · unverifiable 테스트 — 모수 **밖** 목록만 본다
 * ⇒ 유일한 가드는 `__tests__/lib/legal-codes-transfer-reexport.test.ts`다.
 */

// ============================================================
// 비사업용 토지 — 소득세법 §104조의3 + 시행령 §168조의6 ~ §168조의14
// ============================================================

/** 비사업용 토지 관련 주요 법령 상수 */
export const NBL = {
  /** 소득세법 §104조의3 — 비사업용 토지의 범위 (메인 근거) */
  MAIN:           "소득세법 §104조의3",
  /**
   * 시행령 §168조의6 — 비사업용 토지의 기간기준 (NBL2611-V10-BX10)
   *
   * 현행 본문은 소유기간 구간(5년 이상 / 3~5년 미만 / 3년 미만)별로 각 목을 «모두» 충족해야 하는 방식이다.
   * 80%·5년·3년 중 2년 같은 종전 기준은 연혁(양도일별)이므로 `period-criteria.ts`가 양도일로 가른다.
   */
  CRITERIA:       "소득세법 시행령 §168조의6",
  /**
   * @deprecated NBL2611-V10-BX10 — 의미 오기(참조 0건). 영 §168조의7은 「토지지목의 판정」(사실상의 현황 기준)이다.
   * 부득이한 사유는 영 §168조의14 ①④(`NBL.UNAVOIDABLE_PERIOD`) · 농지는 영 §168조의8 ③7호(`NBL.FARMLAND_DEEM`).
   * 값을 바꾸지 않고 둔다(삭제는 별도 승인 사항).
   */
  UNAVOIDABLE:    "소득세법 시행령 §168조의7",
  /** 시행령 §168조의8 — 농지의 범위 등 (재촌·자경 · 사용의제 · 도시지역 편입). 건물 부수토지 배율의 근거가 아니다 */
  FARMLAND:       "소득세법 시행령 §168조의8",
  /** 시행령 §168조의8 ③ — 농지 사용의제 (주말농장·한계농지 등) */
  FARMLAND_DEEM:  "소득세법 시행령 §168조의8 ③",
  /** 양도소득세 집행기준 104의3-168의8-3 — 농지소재지 거주: 동일·연접 시·군·구(국립지리원 지형도상 해상경계선 연접 포함) 또는 직선거리 30km 이내 */
  FARMLAND_RESIDENCE_EXEC: "양도소득세 집행기준 104의3-168의8-3",
  /**
   * @deprecated NBL2611-V10-BX10 — 의미 오기(참조 0건). 영 §168조의9는 「임야의 범위 등」, 목장용지는 영 §168조의10이다.
   * 임야는 `NBL.FOREST`, 목장용지는 `NBL.PASTURE`를 쓴다. 값은 그대로 둔다.
   */
  FOREST_PASTURE: "소득세법 시행령 §168조의9",
  /**
   * @deprecated NBL2611-V10-BX10 — 의미 오기(참조 0건). 영 §168조의10은 「목장용지의 범위 등」이다.
   * 임야의 산림경영계획·산림보호구역 등은 영 §168조의9 ①(`NBL.FOREST_PUBLIC`). 값은 그대로 둔다.
   */
  FOREST_SPECIAL: "소득세법 시행령 §168조의10",
  /**
   * @deprecated NBL2611-V10-BX10 — 의미 오기(참조 0건). 영 §168조의11은 「사업에 사용되는 그 밖의 토지의 범위」이고
   * 별장(영 §168조의13, `NBL.VILLA`)을 포함하지 않는다. 값은 그대로 둔다.
   */
  VILLA_OTHER:    "소득세법 시행령 §168조의11",
  /** 시행령 §168조의11 ① — 기타토지 (나대지·잡종지) 재산세 유형 */
  OTHER_LAND:     "소득세법 시행령 §168조의11 ①",
  /**
   * @deprecated NBL2611-V10-BX10 — 의미 오기(참조 1건은 주석뿐). 영 §168조의8은 농지다.
   * 건물(비주택) 부수토지 배율은 「지방세법 시행령」 §101 ① 2호(`NBL.BUILDING_SITE_MULTIPLIER`). 값은 그대로 둔다.
   */
  BUILDING_SITE:  "소득세법 시행령 §168조의8",
  /**
   * @deprecated NBL2611-V10-BX10 — 의미 오기(참조 0건). 주택 부수토지 배율은 영 §168조의12(`NBL.HOUSING_MULTIPLIER`)다.
   * 값은 그대로 둔다.
   */
  HOUSING_SITE:   "소득세법 시행령 §168조의8",
  /**
   * 시행령 §168조의14 ① — 부득이한 사유 유예기간
   *
   * ⚠️ **도시지역 편입유예의 근거가 아니다** (COV-4·E3-05, 2026-09-02 코드리뷰).
   *    편입유예는 지목마다 근거가 다르다 — 농지 `FARMLAND_URBAN_GRACE`(§168조의8 ⑤⑥) ·
   *    목장 `PASTURE_URBAN_GRACE`(§168조의10 ⑤) · 임야 `FOREST_URBAN_GRACE`(§168조의9 ①2호 단서).
   *    종전에는 임야 편입유예 step이 이 상수를 인용해 결과 화면에 다른 조문이 표시됐다.
   */
  URBAN_GRACE:    "소득세법 시행령 §168조의14 ①",
  /** 시행령 §168조의9 ①2호 단서 — 임야 도시지역 편입 3년 (보전녹지지역 제외) */
  FOREST_URBAN_GRACE: "소득세법 시행령 §168조의9 ①2호 단서",
  /** 시행령 §168조의14 ③ — 무조건 사업용 의제 (7가지 사유) */
  UNCONDITIONAL:  "소득세법 시행령 §168조의14 ③",
  /** 시행령 §168조의11 ② + 시행규칙 §83조의4 — 수입금액 비율 테스트 (업종별 기준) */
  REVENUE_TEST:   "소득세법 시행령 §168조의11 ② + 소득세법 시행규칙 §83조의4",
  /** 시행령 §168조의11 ③ 1호 — 전세금·보증금 간주임대료 합산 (부가가치세법 시행령 §65① 준용) */
  REVENUE_DEEMED_RENT: "소득세법 시행령 §168조의11 ③1호 (부가가치세법 시행령 §65① · 부가가치세법 시행규칙 §47)",
  /** 시행령 §168조의11 ③ 2호 — 공통수입금액 토지가액 비율 안분 */
  REVENUE_COMMON_APPORTION: "소득세법 시행령 §168조의11 ③2호",

  // ── v2 엔진 전용 정확 조문 상수 (PDF p.1695~1707 매핑) ──
  CATEGORY:                       "소득세법 시행령 §168조의7",
  FARMLAND_URBAN_GRACE:           "소득세법 시행령 §168조의8 ⑤⑥",
  /** ③2호 — 상속에 의하여 취득한 농지로서 상속개시일부터 3년이 경과하지 아니한 토지 */
  FARMLAND_INHERIT_3Y:            "소득세법 시행령 §168조의8 ③ 2호",
  /** ③3호 — 이농당시 소유하고 있던 농지로서 이농일부터 3년이 경과하지 아니한 토지 */
  FARMLAND_INONG_3Y:              "소득세법 시행령 §168조의8 ③ 3호",
  FOREST:                         "소득세법 시행령 §168조의9",
  FOREST_PUBLIC:                  "소득세법 시행령 §168조의9 ①",
  FOREST_RESIDENCE:               "소득세법 시행령 §168조의9 ②",
  FOREST_BUSINESS:                "소득세법 시행령 §168조의9 ③",
  /** ③7호 — 상속받은 임야로서 상속개시일부터 3년이 경과하지 아니한 임야 */
  FOREST_INHERIT_3Y:              "소득세법 시행령 §168조의9 ③ 7호",
  PASTURE:                        "소득세법 시행령 §168조의10",
  PASTURE_RELATED:                "소득세법 시행령 §168조의10 ②",
  /** ②1호 — 상속받은 목장용지로서 상속개시일부터 3년이 경과하지 아니한 것 */
  PASTURE_INHERIT_3Y:             "소득세법 시행령 §168조의10 ② 1호",
  PASTURE_AREA:                   "소득세법 시행령 §168조의10 ③",
  PASTURE_URBAN:                  "소득세법 시행령 §168조의10 ④",
  PASTURE_URBAN_GRACE:            "소득세법 시행령 §168조의10 ⑤",
  OTHER_LAND_BUSINESS:            "소득세법 시행령 §168조의11 ①",
  /**
   * 법 §104조의3 ① 4호 가목·나목 — 「지방세법」상 재산세 비과세·면제 토지(가목), 별도합산·분리과세 대상 토지(나목)는 비사업용에서 제외된다.
   * 재산세 분류 단계의 근거는 다목 위임조문(영 §168조의11①)이 아니라 이 가·나목이다(NBL2611-V10-K).
   */
  OTHER_LAND_PROPERTY_TAX_EXCLUSION: "소득세법 §104조의3 ① 4호 가목·나목",
  /**
   * NBL2611-V1-A (R19 · Q-1) — 기타토지 «재산세 분류 근거» 선택지의 근거 조문. 근거는 건축물 없는 토지의 비종합합산 선언을 존중하는 사실이다.
   * 가목 — 「지방세법」 §109 비과세 · 관계 법률 면제.
   */
  PTAX_BASIS_EXEMPT:              "소득세법 §104조의3 ① 4호 가목 + 지방세법 §109",
  /** 법 §106①3호(분리과세대상) + 영 §102 */
  PTAX_BASIS_SEPARATE_TAXATION:   "지방세법 §106 ① 3호 + 지방세법 시행령 §102",
  /** 법 §106①2호나목(공지상태 등 별도합산) + 영 §101③ — 호별 면적 한도가 있다 */
  PTAX_BASIS_VACANT_STATE:        "지방세법 §106 ① 2호 나목 + 지방세법 시행령 §101 ③",
  /**
   * 법 §106①2호다목(철거·멸실된 건축물 부속토지) + 영 §103의2 1호(바닥면적 × §101② 적용배율 · 철거일부터 1년). 영 §103의2에는 «항»이 없다(본문 + 각 호 — KoreanLaw MST 290815 실측) —
   * 종전 «① 1호»의 항 번호를 정정했다(NBL-E3-⑤ E3f-1a · 계획서 V-4). 호 구분은 2024.5.28. 시행본부터이므로 그 전 시행본 인용은 `PTAX_BASIS_DEMOLISHED_BODY`.
   */
  PTAX_BASIS_DEMOLISHED:          "지방세법 §106 ① 2호 다목 + 지방세법 시행령 §103의2 1호",
  /** 영 §103의2 본문(2024.5.28. 전 시행본 — 호 구분이 없다: 2016.1.1.·2019.1.1.·2024.1.1. 시행본). 연혁 고지(`demolishedStatusNotice`)가 읽는다. */
  PTAX_BASIS_DEMOLISHED_BODY:     "지방세법 §106 ① 2호 다목 + 지방세법 시행령 §103의2",
  /** 영 §103의2 2호(빈집정비사업 등으로 철거된 빈집 — 철거일부터 3년 · 2024.6.1.~) */
  PTAX_BASIS_DEMOLISHED_VACANT_HOUSE: "지방세법 §106 ① 2호 다목 + 지방세법 시행령 §103의2 2호",
  /** 영 §103의2 2호 단서 — 빈집정비 철거 빈집 부속토지 중 국가·지방자치단체·지방자치단체조합이 1년 이상 공용·공공용으로 사용하고 법 §109② 단서로 재산세가 부과되는 것은 그 사용 기간 동안 포함(E3f-3). 검증: manifest `LOCAL_DECREE.DEMOLISHED_BUILDING_LAND` · `PROPERTY.NON_TAXABLE`. */
  PTAX_BASIS_DEMOLISHED_VACANT_HOUSE_PUBLIC_USE: "지방세법 §106 ① 2호 다목 + 지방세법 시행령 §103의2 2호 단서 + 지방세법 §109 ②",
  /** 법 §109② — 국가 등이 1년 이상 공용·공공용으로 사용하는 재산은 재산세 비과세(단서: 유료 사용·유상이전 약정 선사용은 부과). 무상 공용 사용 = 비과세는 §103의2 2호 단서가 아니라 「비과세·면제 토지」 근거의 문제(E3f-3 Q-5). */
  PTAX_NON_TAXABLE_PUBLIC_USE: "지방세법 §109 ②",
  /** 영 §105 — 주택 부속토지의 범위(경계가 명백하지 아니한 경우 바닥면적의 10배). 철거한 주택 구간의 한시 창이 면적 한도를 적용하지 않는 이유를 밝히는 고지가 읽는다(E3f-2). 검증: manifest `LOCAL_DECREE.HOUSE_APPURTENANT_LAND`. */
  PTAX_BASIS_DEMOLISHED_HOUSE_SITE: "지방세법 시행령 §105",
  // §168의11① 호별 면적기준 (갭 3a) — 초과분 비사업용 면적 안분
  OTHER_LAND_AREA_SPORTS:         "소득세법 시행령 §168조의11 ① 1호 + 소득세법 시행규칙 §83조의4 ①③④",
  OTHER_LAND_AREA_PARKING:        "소득세법 시행령 §168조의11 ① 2호 가목",
  OTHER_LAND_AREA_GARAGE:         "소득세법 시행령 §168조의11 ① 2호 나목",
  OTHER_LAND_AREA_YOUTH:          "소득세법 시행령 §168조의11 ① 4호 + 소득세법 시행규칙 §83조의4 ⑧",
  OTHER_LAND_AREA_RESERVE:        "소득세법 시행령 §168조의11 ① 5호 다목 + 소득세법 시행규칙 §83조의4 ⑨⑩",
  OTHER_LAND_AREA_RESORT:         "소득세법 시행령 §168조의11 ① 6호 + 소득세법 시행규칙 §83조의4 ⑪⑫",
  OTHER_LAND_AREA_HATCHANG:       "소득세법 시행령 §168조의11 ① 7호",
  /** 5호 — 종업원 등의 예비군훈련 토지. 나목(도시지역 주·상·공 지역 밖)·가목·라목은 면적기준(다목)과 별개의 요건이다 (NBL2611-V7-DM02). */
  OTHER_LAND_HO_RESERVE:          "소득세법 시행령 §168조의11 ① 5호",
  /** 13호 — 무주택 1세대 1필지 나지. 「나지」는 어느 용도로도 사용되고 있지 아니한 토지다 (NBL2611-V9-DM11). */
  OTHER_LAND_HO_VACANT_LOT:       "소득세법 시행령 §168조의11 ① 13호",
  OTHER_LAND_AREA_VACANT_LOT:     "소득세법 시행령 §168조의11 ① 13호 + 소득세법 시행규칙 §83조의4 ⑯⑰",
  /** 13호 — 나지가 2필지 이상일 때의 선택·순위(⑰)와 «무주택세대 소유 나지의 비사업용토지 제외신청서» 제출(⑱). 엔진은 판정하지 않는 자기 선언 요건이다(E3-④ V-4). */
  OTHER_LAND_VACANT_LOT_SELECT_REPORT: "소득세법 시행규칙 §83조의4 ⑰⑱",
  // NBL2611-V7-S (R18) — 면적기준이 없는 호(법문에 기준면적 위임이 없다). 호 요건은 판정하지 않고 «확인 필요»로 남긴다.
  /** 1호 다목 — 「체육시설의 설치·이용에 관한 법률」에 따른 체육시설업을 영위하는 자가 적합한 시설 및 설비를 갖추고 당해 사업에 직접 사용하는 토지 */
  OTHER_LAND_HO_SPORTS_FACILITY_BIZ: "소득세법 시행령 §168조의11 ① 1호 다목",
  /** 1호 라목 — 경기장운영업을 영위하는 자가 당해 사업에 직접 사용하는 토지 */
  OTHER_LAND_HO_STADIUM:          "소득세법 시행령 §168조의11 ① 1호 라목",
  /** 3호 — 민간투자사업 시행·사업시행자 조성 토지(단서: 조성이 완료된 날부터 2년이 경과한 토지 제외). 규칙 ⑦이 «그 밖의 법률» 5종을 정한다 */
  OTHER_LAND_HO_PRIVATE_INVEST:   "소득세법 시행령 §168조의11 ① 3호 + 소득세법 시행규칙 §83조의4 ⑦",
  /** 8호 — 「골재채취법」에 따라 허가를 받은 자가 허가받은 바에 따라 골재채취에 사용하는 토지 */
  OTHER_LAND_HO_AGGREGATE:        "소득세법 시행령 §168조의11 ① 8호",
  /** 9호 — 「폐기물관리법」에 따라 허가를 받아 폐기물처리업을 영위하는 자가 당해 사업에 사용하는 토지 */
  OTHER_LAND_HO_WASTE:            "소득세법 시행령 §168조의11 ① 9호",
  /** 11호 가목·나목 — 양어장·지소용 토지로서 허가·면허·신고를 받은 사업에 사용하는 토지(다목은 수입금액비율 경로) */
  OTHER_LAND_HO_FISH_FARM:        "소득세법 시행령 §168조의11 ① 11호 가목·나목",
  /** 14호 — 제1호~제13호와 유사한 토지로서 «재정경제부령으로 정하는 토지». 소득세법 시행규칙 §83조의4에 14호를 정한 항이 없다(Q-5) */
  OTHER_LAND_HO_ETC14:            "소득세법 시행령 §168조의11 ① 14호",
  /** 12호 도소매업용 토지의 품목 한정(블록·석물·토관 … 축산물) — 농·수·축산물은 「유통산업발전법」에 따른 시장과 유사한 장소에 한한다 */
  OTHER_LAND_WHOLESALE_ITEMS:     "소득세법 시행규칙 §83조의4 ⑭",
  // §101①2호나목 (지방세법 시행령) — 2% 미달 건축물 바닥면적분 별도합산 유지(cross-statute)
  OTHER_LAND_FOOTPRINT_CARVEOUT:  "지방세법 시행령 §101 ① 2호 나목",
  /**
   * 「지방세법 시행령」 §101 ③ — 법 §106①2호나목 별도합산 토지의 열거(부설주차장 설치기준면적 이내의 토지 등).
   * 건축물 부속토지 배율(§101①2호)과 **별개**로 별도합산이 되는 토지라, 배율 초과분이라도 여기에 해당하면 사업용일 수 있다(NBL2611-V10-BX06).
   */
  BUILDING_SITE_SEPARATE_AGG_LIST: "지방세법 시행령 §101 ③",
  /**
   * 「지방세법 시행령」 §101 ① 단서 — 허가 등을 받아야 할 건축물로서 허가 등을 받지 아니한 건축물, 사용승인을 받아야 할 건축물로서 사용승인 없이 사용 중인 건축물의
   * 부속토지는 별도합산에서 제외된다. 엔진은 이 단서를 판정하지 않는다(리뷰 Q-2 (가) — 고지만, NBL2611-V1-OL06).
   */
  BUILDING_SITE_SEPARATE_AGG_PROVISO: "지방세법 시행령 §101 ① 단서",
  // 공장용 건축물 부속토지 기준면적 — 소재 지역에 따라 배타 분기(cross-statute)
  /** 읍·면(군 포함)·산업단지·공업지역 → 분리과세. 기준면적 = 연면적 × 100 ÷ 업종별 기준공장면적률 */
  FACTORY_LAND_SEPARATE:          "지방세법 시행령 §102 ① 1호 + 지방세법 시행규칙 §50 [별표 6]",
  /** 그 밖의 특별시·광역시(군 제외)·특별자치시·특별자치도·시지역 → 별도합산. 기준면적 = 바닥면적 × §101② 배율 */
  FACTORY_LAND_AGGREGATE:         "지방세법 시행령 §101 ① 1호 (같은 조 ② 적용배율)",
  // §168의11⑥ 복합용도 건축물 부속토지 안분 — 특정용도분만 사업용
  /** ⑥1호 — 하나의 건축물 복합용도: 부속토지 × 특정용도분 연면적 / 건축물 연면적 */
  OTHER_LAND_MIXED_USE_FLOOR:     "소득세법 시행령 §168조의11 ⑥ 1호",
  /** ⑥2호 — 동일경계 다수 건축물: 전체 부속토지 × 특정용도분 바닥면적 / 전체 바닥면적 */
  OTHER_LAND_MIXED_USE_FOOTPRINT: "소득세법 시행령 §168조의11 ⑥ 2호",
  /** ⑤ — 연접 다필지 일괄용도 기준면적 초과분: 취득시기 늦은 필지부터 비사업용 귀속(2호=바닥면적 제외) */
  OTHER_LAND_CONTIGUOUS:          "소득세법 시행령 §168조의11 ⑤",
  HOUSING_MULTIPLIER:             "소득세법 시행령 §168조의12",
  /** 건물(비주택) 부수토지 배율 — 주택(§168조의12)과 **다른 조문·다른 배율표**다(수도권 축 없음) */
  BUILDING_SITE_MULTIPLIER:       "지방세법 시행령 §101 ① 2호 (같은 조 ② 적용배율)",
  VILLA:                          "소득세법 시행령 §168조의13",
  UNAVOIDABLE_PERIOD:             "소득세법 시행령 §168조의14 ① (소득세법 시행규칙 §83의5①)",
  TRANSFER_DATE_PRESUMED:         "소득세법 시행령 §168조의14 ②",
  UNCONDITIONAL_ANCESTOR:         "소득세법 시행령 §168조의14 ③ 1의2호",
  UNCONDITIONAL_PUBLIC:           "소득세법 시행령 §168조의14 ③ 3호",
  UNCONDITIONAL_JONGJOONG_INHERIT: "소득세법 시행령 §168조의14 ③ 4호",

  /**
   * ── 무조건 의제 사유별 정확 인용 (U3-05 · E5-05, 2026-09-02 코드리뷰) ──
   *
   * 🔴 종전에는 `unconditional-exemption.ts`가 「시행령 §168조의14 ③ 1호」처럼 **법령명 없이**
   *    문자열 리터럴을 직접 들고 있었다. 결과 카드 ⑦ 「적용 법령」 칩에 그대로 나가
   *    「소득세법 시행령」인지 「지방세법 시행령」인지 화면만으로 알 수 없었고, 같은 카드의
   *    다른 칩(`NBL.CRITERIA` = 「소득세법 시행령 §168조의6」)과 표기 체계가 어긋났다.
   *    ⇒ 커밋 `7f44d95a`(「조문 인용에 법령명·법/령/규칙을 명시」) 규칙에 맞춰 상수로 이관.
   */
  UNCONDITIONAL_INHERIT_BEFORE_2007: "소득세법 시행령 §168조의14 ③ 1호",
  UNCONDITIONAL_LONG_OWNED_20Y:      "소득세법 시행령 §168조의14 ③ 2호",
  /** ③3호 가목 — 사업인정고시일 2006.12.31. 이전 */
  UNCONDITIONAL_PUBLIC_NOTICE_2006:  "소득세법 시행령 §168조의14 ③ 3호 가목",
  /**
   * ③3호 나목 — 사업인정고시일부터 5년 이전 취득 (**사업인정고시일 2021.5.4. 이후** · 양도일 2014.2.21. 이후).
   * 목 구분(가목·나목)은 대통령령 제31659호(2021.5.4.)가 만들었다 — 그 전 시행본에는 없다(아래 두 상수).
   */
  UNCONDITIONAL_PUBLIC_ACQ_5Y:       "소득세법 시행령 §168조의14 ③ 3호 나목",
  /**
   * ③3호 — 취득일이 사업인정고시일부터 **2년** 이전 (**양도일 2014.2.21. 이후 · 고시일 2021.5.4. 전**, 2014.2.21.~2021.5.3. 시행본 — 목 구분 없음).
   * NBL2611-V3-PR01. 연혁 leaf `data/nbl-historical-values-era.ts`가 고른다.
   */
  UNCONDITIONAL_PUBLIC_ACQ_2Y:       "소득세법 시행령 §168조의14 ③ 3호 (2021.5.3. 이전 시행본 — 취득일이 사업인정고시일부터 2년 이전)",
  /**
   * ③3호 — 취득일이 사업인정고시일부터 **5년** 이전 (**양도일 2014.2.21. 전**, 2014.1.1. 시행본 — 목 구분 없음 · 이월과세 괄호는 구 「법 제97조제4항」).
   * NBL2611-V3-PR01.
   */
  UNCONDITIONAL_PUBLIC_ACQ_5Y_PRE_2014: "소득세법 시행령 §168조의14 ③ 3호 (2014.2.21. 전 시행본 — 취득일이 사업인정고시일부터 5년 이전)",
  /** ③4호 가목 — 도시지역 內 농지 중 종중 소유(2005.12.31. 이전 취득) */
  UNCONDITIONAL_URBAN_FARMLAND_JONGJOONG: "소득세법 시행령 §168조의14 ③ 4호 가목",
  /** ③4호 나목 — 도시지역 內 농지 중 상속(상속개시일부터 5년 이내 양도) */
  UNCONDITIONAL_URBAN_FARMLAND_INHERIT:   "소득세법 시행령 §168조의14 ③ 4호 나목",
  /** ③5호 → 시행규칙 §83조의5④1호 — 공장 오염피해 인접토지 */
  UNCONDITIONAL_FACTORY_ADJACENT:    "소득세법 시행규칙 §83조의5 ④ 1호",
  /** ③5호 → 시행규칙 §83조의5④2호 — 2006.12.31. 이전 이농 농지 */
  UNCONDITIONAL_INONG:               "소득세법 시행규칙 §83조의5 ④ 2호",
  /**
   * ③5호 → 시행규칙 §83조의5④3호~7호 — 부실징후기업·관리대상기업의 약정 양도(3·4호) · 산업시설구역 산업용지의 관리기관 양도(5호) ·
   * 방조제공사 보상 농지 8년 직접 경작(6호) · 회생계획인가에 따른 양도(7호). **엔진·화면 모두 지원하지 않는다**(NBL2611-V3-O — 고지만).
   */
  UNCONDITIONAL_RULE_4_3_TO_7:       "소득세법 시행규칙 §83조의5 ④ 3호~7호",

  /**
   * ── 종중 소유(2005.12.31. 이전 취득) — **지목마다 근거 조문이 다르다** (E5-05) ──
   *
   * 🔴 종전에는 농·임·목 전부에 「§168조의14 ③ 4호 가목 · §168-8 ③ 6호 등」을 붙였다.
   *    둘 다 **농지 전용 조문**이라 임야·목장 판정의 근거가 될 수 없다(본문 실측 mst=286211).
   *
   * ⚠️ 농지는 도시지역 여부로 갈린다: §168의8③6호는 법 §104의3①1호 **가목 단서**라 나목(도시지역 농지)을 덮지 않고,
   *    도시지역 농지는 §168의14③4호 가목(`UNCONDITIONAL_URBAN_FARMLAND_JONGJOONG`)이 근거다. 종중 분기
   *    (`unconditional-exemption.ts`)가 도시지역 농지면 그 조문을, 그 밖의 농지면 아래 상수를 인용한다.
   */
  JONGJOONG_FARMLAND: "소득세법 시행령 §168조의8 ③ 6호",
  JONGJOONG_FOREST:   "소득세법 시행령 §168조의9 ③ 8호",
  JONGJOONG_PASTURE:  "소득세법 시행령 §168조의10 ② 2호",
} as const;

/**
 * 업종별 수입금액비율 기준 (소득세법 시행령 §168조의11② + 소득세법 시행규칙 §83조의4)
 *
 * §168의11②: 수입금액비율 = max(① 당해 수입÷당해 토지가액, ② (당해+직전 수입)÷(당해+직전 토지가액)).
 * 비율 ≥ 율이면 해당 토지 사업용 인정(§104의3①4호다목). 적용 대상: §168의11①2호다목·10호·11호다목·12호.
 * 율 근거(KoreanLaw 본문 검증 2026-06-16): 시행규칙 §83조의4 ⑥(주차장 3%)·⑬(광천지·양어장 4%)·⑮(12호 20/7/10/7/10%).
 * ⚠️ 체육시설(1호)·청소년수련(4호)·휴양업(6호)은 면적기준 — 수입금액비율 대상 아님.
 */
export const NBL_REVENUE_THRESHOLDS = {
  /** 2호다목 주차장운영업용: 3% (§83의4⑥) */
  PARKING_OPERATION:        0.03,
  /** 10호 광천지: 4% (§83의4⑬) */
  MINERAL_SPRING:           0.04,
  /** 11호다목 양어장·지소 기타: 4% (§83의4⑬) */
  FISH_FARM_OTHER:          0.04,
  /** 12호 블록·석물·토관 제조업용: 20% (§83의4⑮1) */
  BLOCK_STONE_PIPE_MFG:     0.20,
  /** 12호 조경작물식재·화훼판매시설업용: 7% (§83의4⑮2) */
  LANDSCAPING_FLORICULTURE: 0.07,
  /** 12호 자동차·중장비 정비/운전 학원용: 10% (§83의4⑮3) */
  VEHICLE_REPAIR_ACADEMY:   0.10,
  /** 12호 농업 학원용: 7% (§83의4⑮4) */
  AGRICULTURE_ACADEMY:      0.07,
  /** 12호 도소매업용(§83의4⑭): 10% (§83의4⑮5) */
  WHOLESALE_RETAIL:         0.10,
  /** 수입금액비율 비적용 (면적기준 등 다른 판정) */
  NONE:                     0,
} as const;

export type NblRevenueBusinessType =
  | "parking_operation"
  | "mineral_spring"
  | "fish_farm_other"
  | "block_stone_pipe_mfg"
  | "landscaping_floriculture"
  | "vehicle_repair_academy"
  | "agriculture_academy"
  | "wholesale_retail"
  | "none";

export function getNblRevenueThreshold(type: NblRevenueBusinessType): number {
  switch (type) {
    case "parking_operation":        return NBL_REVENUE_THRESHOLDS.PARKING_OPERATION;
    case "mineral_spring":           return NBL_REVENUE_THRESHOLDS.MINERAL_SPRING;
    case "fish_farm_other":          return NBL_REVENUE_THRESHOLDS.FISH_FARM_OTHER;
    case "block_stone_pipe_mfg":     return NBL_REVENUE_THRESHOLDS.BLOCK_STONE_PIPE_MFG;
    case "landscaping_floriculture": return NBL_REVENUE_THRESHOLDS.LANDSCAPING_FLORICULTURE;
    case "vehicle_repair_academy":   return NBL_REVENUE_THRESHOLDS.VEHICLE_REPAIR_ACADEMY;
    case "agriculture_academy":      return NBL_REVENUE_THRESHOLDS.AGRICULTURE_ACADEMY;
    case "wholesale_retail":         return NBL_REVENUE_THRESHOLDS.WHOLESALE_RETAIL;
    case "none":                     return NBL_REVENUE_THRESHOLDS.NONE;
  }
}

/**
 * 개산공제율 (소득세법 §97②2호 + 시행령 §163⑥)
 *
 * 취득 당시 기준시가에 곱해 필요경비(개산공제)를 산정하는 율.
 * 일반건물·상가 환산취득가 엔진의 단일 진실 원천(SSOT).
 */
export const ESTIMATED_DEDUCTION_RATE = {
  /** 등기 자산(토지·건물·주택·오피스텔 등) — 시행령 §163⑥1호·2호 */
  LAND_BUILDING: 0.03,
  /** 미등기양도자산 — 시행령 §163⑥1호·2호 **단서** */
  UNREGISTERED:  0.003,
  /**
   * 시행령 §163⑥**4호** —「제1호 내지 제3호외의 자산 취득당시의 기준시가×1／100」
   *
   * 조합원입주권·분양권은 법 §94①2호 **가목**(「부동산을 취득할 수 있는 권리」)이다.
   * 7%인 3호는 「법 제94조제1항제2호 **나목 및 다목**」(지상권 / 전세권·등기된 부동산임차권)만
   * 열거하므로 **가목은 3호에 없다** ⇒ 4호로 떨어져 **1%**다(법문 실독 2026-08-23,
   * 소득세법 시행령 mst 286211 · 소득세법 mst 280405).
   *
   * ⚠️ **4호에는 미등기 단서가 없다.** 1호·2호만 「미등기양도자산의 경우 3／1000」을 두고,
   *    3호는 아예 「미등기 양도자산을 제외한다」로 4호에 넘긴다. 따라서 4호 대상 자산은
   *    미등기 여부와 무관하게 1%다 — `estimatedDeductionRate()`가 미등기보다 **먼저** 판정한다.
   */
  CLAUSE_4_OTHER: 0.01,
} as const;

/**
 * 시행령 §163⑥**4호**(1%) 대상인가 — 법 §94①2호 **가목** 「부동산을 취득할 수 있는 권리」.
 *
 * 이 앱의 자산 종류 8종 중 가목에 해당하는 것은 **입주권·분양권** 둘뿐이다:
 *
 * | propertyType | §163⑥ | 율 |
 * |---|---|---|
 * | `land` | 1호 | 3% |
 * | `housing`·`building`·`commercial_building`·`general_building`(`_unit`)·`mixed-use-house` | 2호 | 3% |
 * | `redevelopment_apt` | 2호 — **완공 신축주택**의 양도라 주택이다 | 3% |
 * | **`right_to_move_in`·`presale_right`** | **4호** | **1%** |
 *
 * ⚠️ **원조합원 입주권의 §166③ 환산은 여기 해당하지 않는다.** 그 환산의 대상은 입주권이 아니라
 *    조합에 제공한 **종전 건물과 그 부수토지**(= 토지·건물)이므로 3%다. 그래서 §166 경로
 *    (`redevelopment-*-contribution.ts` · `redevelopment-split.ts`)는 `propertyType`을 넘기지
 *    **않고** 호출한다 — 인자를 추가하면 조용히 1%로 떨어진다. ⛔ 넘기지 말 것.
 */
export function isSec163_6Clause4Asset(propertyType?: string): boolean {
  return propertyType === "right_to_move_in" || propertyType === "presale_right";
}

/**
 * §163⑥ 개산공제율 선택 — **미등기양도자산(소득세법 §104③) 여부 단일 판정점**.
 *
 * 각 산출 지점이 `0.03`을 직접 쓰면 미등기 분기가 조용히 누락된다 — 실제로 split·PHD·겸용·재개발
 * 경로 15곳이 3% 고정이어서 미등기 자산의 개산공제가 **10배**로 산출됐다(2026-07-28 정정).
 * 같은 자산이 분리 계산 경로를 타면 다른 율이 적용되는 모순이었다.
 *
 * 신규 개산공제 지점은 반드시 이 함수를 경유할 것. 리터럴 `0.03` 사용 금지.
 *
 * @param propertyType 넘기면 §163⑥**4호**(1%) 여부를 함께 판정한다. **§166③ 환산처럼 대상이
 *   토지·건물인 경로는 넘기지 않는다**(`isSec163_6Clause4Asset` 주석의 표 참조).
 */
export function estimatedDeductionRate(isUnregistered?: boolean, propertyType?: string): number {
  // 4호가 먼저다 — 4호에는 미등기 단서(3／1000)가 없다.
  if (isSec163_6Clause4Asset(propertyType)) return ESTIMATED_DEDUCTION_RATE.CLAUSE_4_OTHER;
  return isUnregistered
    ? ESTIMATED_DEDUCTION_RATE.UNREGISTERED
    : ESTIMATED_DEDUCTION_RATE.LAND_BUILDING;
}
