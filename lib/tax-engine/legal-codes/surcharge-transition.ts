/**
 * 다주택 중과 한시배제 경과조치 상수 — §167의3①12의2 나·다목 · §167의10①12의2 나·다목.
 *
 * 근거(KoreanLaw 실측 2026-07-23, 소득세법 시행령 MST 286211 · 국세청 해설서 2026-07-24):
 *   가목: 2026-05-09까지 양도 (SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end — transfer.ts).
 *   나목(토지거래허가 대상) — MHS2612-MS-54: 1) 2026-05-09까지 허가 신청 2) 그 신청의 허가 3) 매매계약·계약금 증빙
 *     4) 계약일부터 4개월(표 지역 6개월) 이내 양도 — 단, 2026-05-10 이후 계약은 절대기한 2026-09-09(표 지역 2026-11-09).
 *     날짜(2026-05-09)는 1)의 신청에만 걸린다.
 *   다목(허가 대상 아님): 2026-05-09까지 계약·계약금 증빙 + 계약일부터 4개월(표 지역 6개월) 이내 양도.
 *
 * transfer.ts 800줄 정책으로 분리. barrel(../legal-codes.ts)이 재수출.
 */

/** 나목1)·다목1) 공통 기준일 — 허가 신청(나)/매매계약 체결(다) 마감. transfer.ts WINDOW.end와 동일 값. */
export const SURCHARGE_TRANSITION = {
  DEADLINE: "2026-05-09",
  /** 계약일부터 양도 기한(개월) — 기본 4, 나목4) 표 지역 6 */
  MONTHS_DEFAULT: 4,
  MONTHS_TABLE_REGION: 6,
  /** 나목4) 단서 — 2026-05-10 이후 계약 체결 시 절대 양도기한 */
  ABSOLUTE_DEADLINE_4M: "2026-09-09",
  ABSOLUTE_DEADLINE_6M: "2026-11-09",
  /** MHS2612-MS-54 — 나목4) 단서 「2026년 5월 10일 이후에 매매계약을 체결한 경우」의 시작일 */
  ABSOLUTE_DEADLINE_CONTRACT_FROM: "2026-05-10",
  BASIS: "소득세법 시행령 §167의3①12의2 나·다목 · §167의10①12의2 나·다목",
  /** 가목 — 보유기간 2년 이상 주택을 2026.5.9.까지 양도(MST 290841 실독 2026-10-22) */
  BASIS_A: "소득세법 시행령 §167의3①12의2 가목 · §167의10①12의2 가목",
  /** 가·나·다목 신설일 — 대통령령 제36129호 부칙 제1조 본문(공포한 날 시행). 그 전 양도분 본문에는 목이 없다(MHS2612-MS-39 D-10). */
  ITEMS_FROM: "2026-02-27",
} as const;

/**
 * 12의2(한시 유예)가 든 호 — 네 호의 문언이 같고, 세대가 가진 주택·조합원입주권·분양권 수로 호만 갈린다
 * (MST 290841 실독 2026-11-21): 주택 2 §167의10①12의2 · 주택 3 이상 §167의3①12의2 ·
 * 주택과 권리 각 1 §167의11①12호 · 주택과 권리 합 3 이상 §167의4③6의2.
 * 호 선택은 `LONG_HOLDING_TEMPORARY_EXCLUSION`·`PRE_DESIGNATION_CONTRACT_EXCLUSION`(transfer-house.ts)과 같은 규칙이다.
 */
export const SURCHARGE_TRANSITION_CLAUSE = {
  TWO_HOUSE: "소득세법 시행령 §167의10①12의2",
  THREE_PLUS: "소득세법 시행령 §167의3①12의2",
  HOUSE_RIGHT_ONE_EACH: "소득세법 시행령 §167의11①12호",
  HOUSE_RIGHT_THREE_PLUS: "소득세법 시행령 §167의4③6의2",
} as const;

/** @param effectiveHouseCount 중과 주택 수(산입 주택 + 산입 권리) · @param countedRightCount 그중 산입 권리 수 */
export function surchargeTransitionClause(effectiveHouseCount: number, countedRightCount: number): string {
  const c = SURCHARGE_TRANSITION_CLAUSE;
  if (countedRightCount > 0) return effectiveHouseCount >= 3 ? c.HOUSE_RIGHT_THREE_PLUS : c.HOUSE_RIGHT_ONE_EACH;
  return effectiveHouseCount >= 3 ? c.THREE_PLUS : c.TWO_HOUSE;
}

/**
 * MHS2612-MS-39 — 근거 호에 목을 붙인다. 목 신설(ITEMS_FROM) 전 양도면 호만 적는다(D-10).
 * 양도일을 모르면(빈 문자열·undefined) 종전대로 목을 붙인다.
 */
export function transitionItemCitation(clause: string, item: "가목" | "나목" | "다목" | "나·다목", transferYmd: string | undefined): string {
  return !transferYmd || transferYmd >= SURCHARGE_TRANSITION.ITEMS_FROM ? `${clause} ${item}` : clause;
}

/**
 * 나목4) 표 = 소재 지역별 양도 기한 (국세청 해설서 이미지45, 2026-07-24 확정).
 * 6개월 = 표 지역(2025-10-16 추가 지정 조정대상지역). 4개월 = 그 밖 — 강남·서초·송파·용산 4구와 표 밖 조정대상지역
 * (용인 기흥구 · 구리시 등 2026-07-01 지정 포함 — SR1225-49 · 결정 Q-28).
 * 6개월 명단은 REGULATED_REGIONS(data/regulated-areas.ts) designatedDate==="2025-10-16" 파생
 * (transitionExemptionMonths in multi-house-surcharge-exclusion.ts) — 이 상수는 서울 전역 재지정에서 4개월로 빼낼 4구·기준일만 보유.
 */
export const SURCHARGE_TRANSITION_FOUR_MONTH_SGG: ReadonlySet<string> = new Set([
  "11680", // 강남구
  "11650", // 서초구
  "11710", // 송파구
  "11170", // 용산구
]);

/** 6개월 지역 판별 기준일 — 이 날짜에 조정대상지역으로 지정된 지역이 표 지역(6개월) */
export const SURCHARGE_TRANSITION_DESIGNATION_DATE = "2025-10-16" as const;

/**
 * SR1225-112 — 구 소득세법 §104④ 1·2호(2017.7.1. 시행본 MST 188354 · 본문 조회 2026-12-26): 「제104조의2제2항에 따른 지정지역에 있는
 * 부동산으로서 대통령령으로 정하는 1세대 3주택 이상에 해당하는 주택」 · 「…1세대가 주택과 조합원입주권을 보유한 경우로서 그 수의 합이
 * 3 이상인 경우의 해당 주택」은 「제55조제1항에 따른 세율에 100분의 10을 더한 세율」. 후단 — 보유기간 2년 미만이면 그 세액과
 * §104①2·3호 세율 세액 중 큰 세액. 두 호는 2017.12.19. 개정으로 삭제되고 2018.4.1. 양도분부터 §104⑦(조정대상지역)이 대신한다(MST 199742).
 * 주택 지정지역은 2017.8.3. 지정됐다(기획재정부 공고 제2017-114호 — 리뷰 인용. 지정 구 목록·해제일은 확인 필요).
 * 엔진은 이 가산을 계산하지 않고 고지만 한다(결정 Q-46). 개정 전 조문이라 현행 본문과 대조하는 `verify:legal` 키워드는 등록하지 않는다
 * (§104 조 단위 등록만 적용 — `TRANSFER.TAX_RATE_THREE_HOUSE_2009`와 같은 방식).
 */
export const OLD_DESIGNATED_AREA_HOUSE_ADDON = {
  CLAUSE: "소득세법 §104 ④ 1호·2호",
  /** 주택 지정지역 지정일 */
  FROM: "2017-08-03",
  /** §104⑦ 시행(2018.4.1.) 전날 */
  TO: "2018-03-31",
} as const;

/**
 * 같은 가산의 앞 구간 — 구 §104④ 1·2호는 2012.12.31.까지 양도분에도 지정지역 3주택 이상에 +10%p를 두었다(MST 93521 · 109450 대조 ·
 * 시작일은 법률 제9672호 부칙 ② 「2009년 3월 16일 이후 최초로 양도하는 분」). 실제 지정지역 · 해제일은 확인 필요.
 */
export const OLD_DESIGNATED_AREA_HOUSE_ADDON_2009 = {
  CLAUSE: "소득세법 §104 ④ 1호·2호",
  FROM: "2009-03-16",
  TO: "2012-12-31",
} as const;

/**
 * MHS2612-C37 — 소득세법 부칙(2008.12.26.) 제14조① — 2009.3.16~2012.12.31 취득 자산 양도세 중과세율 배제(→§104①1호 기본세율,
 * 보유 2년 미만이면 §104①2·3호 단기). **취득일 기준 영구배제**(양도일 기준 한시유예와 별개).
 * - 세율: 기획재정부 재산세제과-1422(2023.12.26.)로 현행 §104⑦(조정지역 다주택 중과)에도 적용.
 * - 장특: 서울행정법원 2024구단72950(국승)로 §95② 장기보유특별공제 배제는 존속(세율만 배제).
 */
export const CRISIS_ACQ_EXCLUSION_WINDOW = {
  start: "2009-03-16",
  end: "2012-12-31",
} as const;

/**
 * MHS2612-C37 — 위기 취득 특례 근거 표기. 설명문 `sources`(일반 텍스트) 전용이며 법령 배지가 아니다.
 * 부칙 제14조②는 「삭제 <2012.1.1>」이라 인용하지 않는다(MST 131369 실독 2026-12-06).
 * RULING은 같은 번호의 다른 해석(재산세제과-1422[법규과-3294], 2022.11.14. — 조합원입주권 거주요건)과 구별되도록 일자를 함께 적는다.
 */
export const CRISIS_ACQ_SOURCES = {
  ADDENDUM: "소득세법 부칙(2008.12.26.) 제14조①(2010.12.27. 개정)",
  RULING: "기획재정부 재산세제과-1422 (2023.12.26.)",
  /** 취득 경위 배제 — 같은 세대원으로부터 증여·상속받아 취득한 주택은 이 특례의 세율을 적용하지 않는다(집행기준 104-0-10). */
  EXEC_SAME_HOUSEHOLD: "소득세 집행기준 104-0-10",
  /** 취득 경위 배제 — 2009.3.15. 이전에 소유하던 상가가 재건축조합원입주권을 거쳐 완공된 주택(집행기준 104-0-9). */
  EXEC_SHOP: "소득세 집행기준 104-0-9",
  /** 집행기준과 같은 취지의 예규 — 본문은 국세법령정보시스템에서 직접 확인하지 못했다(조세심판원 결정문 인용 요지 기준). */
  EXEC_RULING: "기획재정부 조세법령운용과-1227 (2022.11.8.)",
  /**
   * SR1225-119 — 같은 취지의 회신(본문 실독): 「소득세법」 부칙 제14조(2009.5.21. 개정)를 적용함에 있어 동일세대원으로부터 상속 또는 증여받은 주택은 당해 규정이 적용되지 아니한다.
   * 2010.12.27. 부칙 개정 전 회신이라 일자를 함께 적는다. 부동산거래관리과-331(2010.3.3.)은 본문을 확인하지 못해 넣지 않는다(확인 필요).
   */
  RULING_SAME_HOUSEHOLD_2010: "부동산거래관리과-236 (2010.2.11.)",
  /** 같은 세대원 증여 취득주택에 특례를 적용한 결정 */
  TRIBUNAL_GIFT: "조세심판원 조심 2025서0110 (2025.5.8.)·조심 2025서1957 (2025.6.19.)",
  /** 상속받은 재개발조합원입주권이 준공된 주택에 특례를 적용한 결정 */
  TRIBUNAL_INHERITANCE: "조세심판원 조심 2024서2629 (2024.9.3.)",
} as const;

/**
 * SR1225-58 — 위기 취득 주택의 개인지방소득세(사용자 결정 Q-35 (가)). 지방세법 §103의3⑩(조정대상지역 2주택 1천분의 20 · 3주택 이상 1천분의 30 가산)에는
 * 위기 취득 예외가 없고, 지방세법 부칙(2014.3.24.) 제6조(2015.7.24. · 2016.12.27. 개정 — 2020.1.1. 시행본 부칙 실독, 현행본 MST 282559 부칙에도 남아 있음 2026-12-27 확인)는 2009.3.16.~2012.12.31. 취득
 * 자산의 특례를 같은 법 §103의3①8호 · 9호 자산에만 둔다. 엔진은 국세 판정을 따라 가산하지 않고(Q-35), ⑩을 적용한 금액을 병기한다.
 * `ADDENDUM`은 부칙이라 검증기가 조회하지 못한다 — 설명문 일반 텍스트로만 쓴다.
 */
export const LOCAL_CRISIS_HOUSE = {
  RATE: "지방세법 §103의3 ⑩",
  ADDENDUM: "지방세법 부칙(2014.3.24.) 제6조",
} as const;

/**
 * 취득 경위 배제 중 상가 원조합원(집행기준 104-0-9)의 「2009.3.15. 이전에 소유」 기준일 — 위 윈도우 시작일(2009.3.16.)의 전날.
 * 윈도우 시작일을 바꾸면 같이 바뀌는 값이라 별도 리터럴을 흩지 않고 여기 한 곳에 둔다.
 */
export const CRISIS_ACQ_PRE_WINDOW_LAST_DAY = "2009-03-15" as const;

/**
 * 취득일(Date)이 소득세법 부칙(2008.12.26.) 제14조① 배제 윈도우 내인지. 엔진 acquisitionDate가 Date이므로 new Date 비교
 * (`multi-house-surcharge-exclusion.ts`의 `new Date(SURCHARGE_EXCLUSION_WINDOW.start)` 선례와 동일).
 */
export function isCrisisAcqExempt(acquisitionDate: Date): boolean {
  return (
    acquisitionDate >= new Date(CRISIS_ACQ_EXCLUSION_WINDOW.start) &&
    acquisitionDate <= new Date(CRISIS_ACQ_EXCLUSION_WINDOW.end)
  );
}

/**
 * MHS2612-MS-24 — 12의2·구 12호 「법 §95④ 보유기간」 기산일(`resolveSurchargeHoldingStart`)의 근거.
 * 상속받은 주택은 피상속인 취득일이 아니라 상속개시일부터 센다(§95④ 단서의 통산은 가업상속공제 적용분뿐).
 */
export const SURCHARGE_HOLDING_START = {
  /** 상속 취득시기 — 상속이 개시된 날 */
  INHERITED_ACQUISITION_DATE: "소득세법 시행령 §162 ① 5호 (상속이 개시된 날)",
} as const;
