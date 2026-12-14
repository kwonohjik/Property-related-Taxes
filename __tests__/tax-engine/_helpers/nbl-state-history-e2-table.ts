/**
 * NBL-STATE-HISTORY-E2 — 엔진 계획서 §6 케이스 매트릭스 «일 단위» 열을 **raw 입력(= 와이어 칸 이름)** 으로 옮긴 표.
 * 같은 표를 엔진 단위 테스트(`mapAssetToNblInput` → `judgeNonBusinessLand`)와 route 관통 테스트(`POST /api/calc/transfer`)가 쓴다 —
 * «입력 → ⑫ → ⑭ → 엔진 → 세액»이 같은 값인지 한 표로 대조한다.
 *
 * 계획서: docs/01-plan/features/nbl-other-land-state-history.engine.plan.md §6(기대값 정본 «일 단위» 열) · §7.2
 * 결정: V-1 일 단위(과세기준일 접기 재제안 금지) · Q-15 (가′).
 *
 * 공통: 기타토지(잡종지) 1,000㎡ · 일반주거 · 양도가 10억 · 취득가 3억 · `makeMockRates`. 기본 취득 2014-01-01 → 양도 2024-01-01(소유 3,652일).
 * 꼬리(양도일 현재 상태): 마지막 사건이 신축이면 «건축물 있음 + 별도합산(바닥면적 250㎡ × 4배 = 1,000㎡ 이내)», 철거이면 «나대지 + 종합합산».
 * 철거 사건의 `propertyTaxTypeBefore`는 별도합산(건축물 있던 구간을 사업용으로 선언)이 기본이고 R3만 «모름».
 * `tax`는 계획서 §6의 «이력 반영 시 세액»(산출세액) — 값이 있는 행만 단언한다.
 */

export type EventSpec = readonly ["building_built" | "building_removed", string, ("" | "separate" | "special_sum" | "exempt" | "comprehensive")?];

export interface GraceSpec {
  reasonCode: string;
  anchorDate?: string;
  endDate?: string;
  secondaryDate?: string;
}

export interface E2Row {
  id: string;
  scenario: string;
  acq?: string;
  transfer?: string;
  events: readonly EventSpec[];
  grace?: readonly GraceSpec[];
  /** 기본 tail 대신 쓰는 raw 덮어쓰기(3호·DM-01 시료) */
  extra?: Record<string, unknown>;
  expect: {
    nonBusiness: boolean;
    /** `effectiveBusinessDays`(= 사업용 구간 ∪ 유예) */
    eff: number;
    total: number;
    /** `gracePeriodDays`(유예 가산) — 있는 행만 */
    graceDays?: number;
    /** 산출세액 — 계획서 §6 값이 있는 행만 */
    tax?: number;
  };
}

const B = 198_210_000; // 전량 사업용(2014-01-01 → 2024-01-01)
const N = 253_960_000; // 전량 비사업용

const rm = (date: string, before: EventSpec[2] = "separate"): EventSpec => ["building_removed", date, before];
const built = (date: string): EventSpec => ["building_built", date];

/** 계획서 §6 대표 행 — 철거·신축 이력의 일 단위 정답(판정·일수·세액). 임계선 쌍(나목 730/729 · 윤일 창 731/730 · 다목 1,460/1,461 · 가목 730/731)을 모두 포함한다. */
export const E2_ROWS: readonly E2Row[] = [
  { id: "M1", scenario: "철거 후 나대지: 건물(별도합산) 2014-01-02~2021-01-01 → 나대지", events: [rm("2021-01-01")], expect: { nonBusiness: false, eff: 2556, total: 3652, tax: B } },
  { id: "M2", scenario: "M1 + 9호 유예 2년(양도 2025.3.21. 전)", events: [rm("2021-01-02")], grace: [{ reasonCode: "demolition", anchorDate: "2021-01-02" }], expect: { nonBusiness: false, eff: 3287, total: 3652, graceDays: 730, tax: B } },
  { id: "M3", scenario: "철거 2019-01-01 + 9호 유예(731일)", events: [rm("2019-01-01")], grace: [{ reasonCode: "demolition", anchorDate: "2019-01-01" }], expect: { nonBusiness: false, eff: 2556, total: 3652, graceDays: 731, tax: B } },
  { id: "M4", scenario: "철거 2022-06-01 — 직전 3년 비사업 579일(가 미충족)", events: [rm("2022-06-01")], expect: { nonBusiness: false, eff: 3072, total: 3652, tax: B } },
  { id: "M4b", scenario: "철거 2022-06-02", events: [rm("2022-06-02")], expect: { nonBusiness: false, eff: 3073, total: 3652, tax: B } },
  {
    id: "M5", scenario: "양도 2025-06-01(9호 5년) · 철거 2021-01-01 · 9호 행", transfer: "2025-06-01", events: [rm("2021-01-01")],
    grace: [{ reasonCode: "demolition", anchorDate: "2021-01-01" }], expect: { nonBusiness: false, eff: 4169, total: 4169, graceDays: 1613, tax: 192_330_000 },
  },
  { id: "M6", scenario: "신축 직후 양도: 나대지 → 준공 2023-06-01, 현재 별도합산+건물", events: [built("2023-06-01")], expect: { nonBusiness: true, eff: 215, total: 3652, tax: N } },
  { id: "M6b", scenario: "준공 2023-06-02", events: [built("2023-06-02")], expect: { nonBusiness: true, eff: 214, total: 3652, tax: N } },
  {
    id: "M7", scenario: "M6 + 5호 유예(취득 후 2년 + 착공 2022-06-01~준공 2023-06-01) — 합집합이라 이중 계상 없음", events: [built("2023-06-01")],
    grace: [{ reasonCode: "construction_in_progress", secondaryDate: "2022-06-01", endDate: "2023-06-01" }], expect: { nonBusiness: true, eff: 1309, total: 3652, graceDays: 1094, tax: N },
  },
  {
    id: "M7b", scenario: "M7 변형: 5호 건설진행이 준공 2023-09-01까지 이어져 신축 이후 구간(2023-06-01~)과 92일 겹침 — 합집합이라 M7과 같은 1,309 (산술 합산이면 1,401)", events: [built("2023-06-01")],
    grace: [{ reasonCode: "construction_in_progress", secondaryDate: "2022-06-01", endDate: "2023-09-01" }], expect: { nonBusiness: true, eff: 1309, total: 3652, graceDays: 1094, tax: N },
  },
  { id: "M8a", scenario: "나목 경계: 준공 2022-01-02 — 직전 3년 비사업 365(미충족)", events: [built("2022-01-02")], expect: { nonBusiness: false, eff: 730, total: 3652, tax: B } },
  { id: "M8b", scenario: "나목 경계: 준공 2022-01-03 — 비사업 366(충족)", events: [built("2022-01-03")], expect: { nonBusiness: true, eff: 729, total: 3652, tax: N } },
  { id: "M8c-731", scenario: "윤일 낀 창: 양도 2024-03-01 · 준공 2022-03-02(꼬리 731일)", transfer: "2024-03-01", events: [built("2022-03-02")], expect: { nonBusiness: false, eff: 731, total: 3712 } },
  { id: "M8c-730", scenario: "윤일 낀 창: 양도 2024-03-01 · 준공 2022-03-03(꼬리 730일)", transfer: "2024-03-01", events: [built("2022-03-03")], expect: { nonBusiness: true, eff: 730, total: 3712 } },
  { id: "G1", scenario: "v2 폐기 가드: 준공 2022-06-01(6.1. 당일) — 6.1.은 특별하지 않다", events: [built("2022-06-01")], expect: { nonBusiness: true, eff: 580, total: 3652, tax: N } },
  { id: "G2", scenario: "v2 폐기 가드: 철거 2020-06-01(6.1. 당일)", events: [rm("2020-06-01")], expect: { nonBusiness: false, eff: 2342, total: 3652, tax: B } },
  { id: "M13", scenario: "단기 보유(취득 2022-07-01, 소유 549일) · 준공 2023-10-01 — 3호 단서(소유 2년 미만)", acq: "2022-07-01", events: [built("2023-10-01")], expect: { nonBusiness: true, eff: 93, total: 549, tax: 326_760_000 } },
  { id: "M14-1", scenario: "축 B 지분1(취득 2014-01-01): 같은 이력 철거 2021-01-01", events: [rm("2021-01-01")], expect: { nonBusiness: false, eff: 2556, total: 3652, tax: B } },
  { id: "M14-2", scenario: "축 B 지분2(취득 2020-01-01, 소유 1,461일): 소유 후 365일만 건축물 구간", acq: "2020-01-01", events: [rm("2021-01-01")], expect: { nonBusiness: true, eff: 365, total: 1461, tax: 297_640_000 } },
  { id: "M14-3", scenario: "축 B 지분3(취득 2021-06-01, 소유 944일): 철거 사건이 소유 시작 전 — 클립", acq: "2021-06-01", events: [rm("2021-01-01")], expect: { nonBusiness: true, eff: 0, total: 944, tax: 326_760_000 } },
  { id: "M16c-built", scenario: "소유 2일(취득 2023-12-30 · 양도일 포함) + 사건일 = 소유 첫날(2023-12-31): 꼬리 건축물(별도합산) → 사업용(비사업 0 > 0 아님)", acq: "2023-12-30", events: [built("2023-12-31")], expect: { nonBusiness: false, eff: 2, total: 2 } },
  { id: "M16c-bare", scenario: "소유 2일(취득 2023-12-30 · 양도일 포함) + 사건일 = 소유 첫날(2023-12-31): 꼬리 나대지 → 비사업용(1 > 0)", acq: "2023-12-30", events: [rm("2023-12-31")], expect: { nonBusiness: true, eff: 0, total: 2 } },
  { id: "M16", scenario: "소유 1일(취득 2023-12-31 · 양도 2024-01-01 — 양도일 당일만 소유기간) — 이력과 무관 비사업용(B = N = 348,750,000)", acq: "2023-12-31", events: [rm("2023-12-31")], expect: { nonBusiness: true, eff: 0, total: 1, tax: 348_750_000 } },
  { id: "M17", scenario: "윤년: 취득 2020-02-29 · 양도 2024-02-29(소유 1,461일), 준공 2023-01-01", acq: "2020-02-29", transfer: "2024-02-29", events: [built("2023-01-01")], expect: { nonBusiness: true, eff: 425, total: 1461, tax: 297_640_000 } },
  { id: "M17b", scenario: "윤일 사건: 철거 2020-02-29(별도합산 선언)", events: [rm("2020-02-29")], expect: { nonBusiness: false, eff: 2249, total: 3652, tax: B } },
  { id: "Z-1462", scenario: "다목 40% 쌍: 철거 2020-01-01 — 비사업 1,462(> 1,460)", events: [rm("2020-01-01")], expect: { nonBusiness: true, eff: 2190, total: 3652, tax: N } },
  { id: "Z-1461", scenario: "다목 40% 쌍: 철거 2020-01-02 — 비사업 1,461(> 1,460)", events: [rm("2020-01-02")], expect: { nonBusiness: true, eff: 2191, total: 3652, tax: N } },
  { id: "Z-1460", scenario: "다목 40% 쌍: 철거 2020-01-03 — 비사업 1,460(≤ 1,460)", events: [rm("2020-01-03")], expect: { nonBusiness: false, eff: 2192, total: 3652, tax: B } },
  { id: "R1a", scenario: "철거 2020-05-31", events: [rm("2020-05-31")], expect: { nonBusiness: false, eff: 2341, total: 3652, tax: B } },
  { id: "R1b", scenario: "철거 2020-06-02", events: [rm("2020-06-02")], expect: { nonBusiness: false, eff: 2343, total: 3652, tax: B } },
  { id: "GA-730", scenario: "가목 쌍: 건물 2019-01-02~철거 2022-01-02 — 직전 5년 비사업 730(미충족)", events: [built("2019-01-02"), rm("2022-01-02")], expect: { nonBusiness: false, eff: 1096, total: 3652, tax: B } },
  { id: "GA-731", scenario: "가목 쌍: 건물 2019-01-02~철거 2022-01-01 — 직전 5년 비사업 731(가·나·다 충족)", events: [built("2019-01-02"), rm("2022-01-01")], expect: { nonBusiness: true, eff: 1095, total: 3652, tax: N } },
  { id: "R2", scenario: "철거 2020-06-01 + 9호 유예 2년", events: [rm("2020-06-01")], grace: [{ reasonCode: "demolition", anchorDate: "2020-06-01" }], expect: { nonBusiness: false, eff: 3072, total: 3652, graceDays: 730, tax: B } },
  { id: "R3", scenario: "철거 2020-06-01 + 철거 직전 재산세 구분 «모름»(종합합산) — 사업용 구간 없음", events: [rm("2020-06-01", "")], expect: { nonBusiness: true, eff: 0, total: 3652, tax: N } },
  { id: "S1", scenario: "같은 해 두 번: 철거 2022-03-01 → 재신축 2022-05-01", events: [rm("2022-03-01"), built("2022-05-01")], expect: { nonBusiness: false, eff: 3591, total: 3652, tax: B } },
  { id: "S2", scenario: "같은 해 두 번: 신축 2023-03-01 → 철거 2023-04-01", events: [built("2023-03-01"), rm("2023-04-01")], expect: { nonBusiness: true, eff: 31, total: 3652, tax: N } },
  { id: "P1", scenario: "취득 2021-09-01 · 신축 2022-03-01 · 양도 2024-01-01(소유 852일, 3호 버킷)", acq: "2021-09-01", events: [built("2022-03-01")], expect: { nonBusiness: false, eff: 672, total: 852, tax: 257_010_000 } },
  { id: "P2", scenario: "양도 2024-03-15 · 철거 2024-02-01(꼬리 43일)", transfer: "2024-03-15", events: [rm("2024-02-01")], expect: { nonBusiness: false, eff: 3682, total: 3726, tax: B } },
  { id: "P3", scenario: "양도 2024-09-15 · 신축 2024-07-01", transfer: "2024-09-15", events: [built("2024-07-01")], expect: { nonBusiness: true, eff: 77, total: 3910, tax: N } },
  // ── 다목(영 §168의11 호 인정 · ②수입금액비율)은 건축물·재산세 구분과 독립한 축 — 이력이 그 날들을 지우지 못한다(법 §104의3①4호 가·나·다목 병렬 제외 = 날짜 집합 합집합) ──
  ...(["sports_facility_business", "hatchang"] as const).flatMap((ho) =>
    (["comprehensive", "separate"] as const).map((before): E2Row => ({
      id: `Da-${ho === "hatchang" ? "7호" : "1호다목"}-${before === "comprehensive" ? "종합" : "별도"}`,
      scenario: `호 인정(${ho}) + 철거 2023-06-01(철거 직전 ${before}) — 현재 나대지·종합합산이어도 호 인정이 전 기간 사업용이라 이력과 무관하게 사업용`,
      events: [rm("2023-06-01", before)],
      extra: { nblOtherRelatedBusinessType: ho, ...(ho === "hatchang" ? { nblOtherMaxAnnualArea: "1000" } : {}) },
      expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
    })),
  ),
  {
    id: "Da-수입금액", scenario: "수입금액비율 충족(개시일 없음) + 철거 2023-06-01(종합합산 선언) — 다목이 전 기간 사업용", events: [rm("2023-06-01", "comprehensive")],
    extra: { nblZoneType: "commercial", ...revenueRaw() }, expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Da-레거시", scenario: "레거시 boolean(거주·사업관련, 호 미설정) + 철거 2023-06-01(종합합산 선언)", events: [rm("2023-06-01", "comprehensive")],
    extra: { nblOtherRelatedBusinessType: "", nblOtherIsRelatedToResidence: true }, expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Da-복합용도", scenario: "복합용도 건축물(영 §168의11⑥) 특정용도분 100% + 신축 2023-06-01(종합합산) — 부속토지 전량이 다목이라 전 기간 사업용", events: [built("2023-06-01")],
    extra: { nblOtherPropertyTaxType: "comprehensive", nblOtherMixedUseMode: "single_building", nblOtherMixedUseSpecificFloorArea: "100", nblOtherMixedUseTotalFloorArea: "100" },
    expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Da-연접다필지", scenario: "연접 다필지(영 §168의11⑤) 기준면적 이내 + 호 인정(7호) + 철거 2023-06-01(종합합산)", events: [rm("2023-06-01", "comprehensive")],
    extra: {
      nblOtherRelatedBusinessType: "hatchang", nblOtherMaxAnnualArea: "1000", nblOtherUseParcels: true,
      nblOtherParcels: [{ id: "p1", landArea: "1000", acquisitionDate: "2014-01-01", hasBuilding: false }],
    },
    expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Da-DM01미충족+호", scenario: "DM-01 개시일 2024-03-01(121일 — 기간기준 미충족) + 호 인정(1호 다목) + 철거 2023-06-01 — DM-01 자체 구간 ∪ 호 인정 전 기간 = 전 기간 사업용",
    transfer: "2024-06-30", events: [rm("2023-06-01", "comprehensive")],
    extra: { nblZoneType: "commercial", nblOtherRelatedBusinessType: "sports_facility_business", ...revenueRaw("2024-03-01") },
    expect: { nonBusiness: false, eff: 3833, total: 3833 },
  },
  // ── 경로 순서: core는 수입금액비율 → 나목 → 호 인정 순으로 첫 PASS에서 끝난다 — 나목이 먼저 PASS여도 다목(호)은 이력과 무관하게 전 기간 사업용으로 센다 ──
  ...(["sports_facility_business", "hatchang"] as const).map((ho): E2Row => ({
    id: `Dn-${ho === "hatchang" ? "7호" : "1호다목"}-신축`,
    scenario: `현재 건축물 있음·별도합산(나목 PASS) + 호 인정(${ho}) + 신축 2023-06-01 — 나목이 먼저 끝나도 호 인정은 전 기간 사업용(이력 없음과 같다)`,
    events: [built("2023-06-01")],
    extra: { nblOtherRelatedBusinessType: ho, ...(ho === "hatchang" ? { nblOtherMaxAnnualArea: "1000" } : {}) },
    expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  })),
  {
    id: "Dn-레거시+신축", scenario: "현재 건축물 있음·별도합산(나목 PASS) + 레거시 boolean(거주·사업관련, 호 미설정) + 신축 2023-06-01", events: [built("2023-06-01")],
    extra: { nblOtherRelatedBusinessType: "", nblOtherIsRelatedToResidence: true }, expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Dn-수입금액+신축", scenario: "수입금액비율 충족(개시일 없음) + 현재 건축물 있음·별도합산 + 신축 2023-06-01 — 전 기간 사업용", events: [built("2023-06-01")],
    extra: revenueRaw(), expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Dn-가목비과세+호", scenario: "비과세·면제 선언(가목 — 나목과 같은 Step 3-1) + 호 인정(1호 다목) + 신축 2023-06-01", events: [built("2023-06-01")],
    extra: { nblOtherPropertyTaxType: "exempt", nblOtherRelatedBusinessType: "sports_facility_business" }, expect: { nonBusiness: false, eff: 3652, total: 3652, tax: B },
  },
  {
    id: "Dn-DM01충족+호", scenario: "DM-01 개시일 2021-06-01(기간기준 충족 — 수입금액비율 단계에서 먼저 끝난다) + 호 인정(1호 다목) + 신축 2023-06-01 — 호 인정 전 기간 ∪ DM-01 구간",
    transfer: "2024-06-30", events: [built("2023-06-01")],
    extra: { nblOtherRelatedBusinessType: "sports_facility_business", ...revenueRaw("2021-06-01") }, expect: { nonBusiness: false, eff: 3833, total: 3833 },
  },
  {
    id: "Dn-DM01충족+나목꼬리", scenario: "DM-01 개시일 2021-06-01(충족 — 먼저 끝난다) + 현재 건축물 있음·별도합산(나목) + 신축 2020-01-01 — 사업용 구간 = DM-01 ∪ 나목 꼬리 = 신축일부터 양도일까지",
    transfer: "2024-06-30", events: [built("2020-01-01")], extra: revenueRaw("2021-06-01"), expect: { nonBusiness: false, eff: 1643, total: 3833 },
  },
  // ── Q-15 (가′) — core 자체 사업기간(3호 · DM-01)과 이력 ──
  {
    id: "V21-3호", scenario: "3호 조성 완료 2021-01-02 · 취득 2021-01-01 · 신축 2021-07-01 — (가′) 소유기간 ∩ 3호 = 730/1,095 사업용(초판 (가) 문언은 550 비사업용)",
    acq: "2021-01-01", events: [built("2021-07-01")],
    extra: { nblZoneType: "management", nblOtherPropertyTaxType: "comprehensive", nblOtherRelatedBusinessType: "private_investment_land", nblOtherPrivateInvestCompletionDate: "2021-01-02" },
    expect: { nonBusiness: false, eff: 730, total: 1095 },
  },
  {
    id: "V21-3호-미충족", scenario: "3호 조성 완료 2014-01-02(구간 730일뿐 — core 기간기준 미충족) + 신축 2020-01-01 — 자체 구간 730일은 core가 사업용 결론을 못 내도 사업용으로 센다(Q15a와 같은 구조)",
    events: [built("2020-01-01")],
    extra: { nblZoneType: "management", nblOtherPropertyTaxType: "comprehensive", nblOtherRelatedBusinessType: "private_investment_land", nblOtherPrivateInvestCompletionDate: "2014-01-02" },
    expect: { nonBusiness: true, eff: 730, total: 3652 },
  },
  {
    id: "V21-DM01", scenario: "DM-01 개시일 2022-01-01 · 신축 2023-01-01 · 양도 2024-06-30 — (가′) 912/3,833 사업용(초판 (가) 문언은 546 비사업용)",
    transfer: "2024-06-30", events: [built("2023-01-01")],
    extra: { nblZoneType: "commercial", ...revenueRaw("2022-01-01") },
    expect: { nonBusiness: false, eff: 912, total: 3833 },
  },
  {
    id: "Q15a", scenario: "DM-01 개시일 2024-03-01 · 철거 2016-01-01(별도합산) · 양도 2024-06-30 — 비사업용 유지(사업 851 = 건축물 729 + 122)",
    transfer: "2024-06-30", events: [rm("2016-01-01")],
    extra: { nblZoneType: "commercial", ...revenueRaw("2024-03-01") },
    expect: { nonBusiness: true, eff: 851, total: 3833 },
  },
];

function revenueRaw(startDate?: string): Record<string, unknown> {
  return {
    nblRevenueBusinessType: "parking_operation",
    nblRevenueCurrentRevenue: "20000000",
    nblRevenueCurrentLandValue: "100000000",
    ...(startDate ? { nblRevenueCurrentBusinessStartDate: startDate } : {}),
  };
}

/** 행 → raw 와이어 칸(`nonBusinessLandRaw`) — 마지막 사건이 신축이면 꼬리 = 건축물 있음 + 별도합산, 철거이면 나대지 + 종합합산. 숨은 토글(`nblOtherHasBuilding`)은 사건과 같은 값으로 둔다(모순은 V-19 anchor가 따로 본다). */
export function e2RowRaw(row: E2Row): Record<string, unknown> {
  const last = row.events[row.events.length - 1];
  const builtTail = last[0] === "building_built";
  return {
    nblUseDetailedJudgment: true,
    nblLandType: "other_land",
    nblZoneType: "general_residential",
    acquisitionArea: "1000",
    acquisitionDate: row.acq ?? "2014-01-01",
    transferDate: row.transfer ?? "2024-01-01",
    nblOtherPropertyTaxType: builtTail ? "separate" : "comprehensive",
    nblOtherHasBuilding: builtTail,
    nblOtherBuildingFloorArea: builtTail ? "250" : "",
    nblOtherStateHistoryMode: "changed",
    nblOtherStateEvents: row.events.map(([kind, date, before]) => ({ kind, date, ...(kind === "building_removed" ? { propertyTaxTypeBefore: before ?? "separate" } : {}) })),
    nblGracePeriods: (row.grace ?? []).map((g) => ({ ...g })),
    ...row.extra,
  };
}
