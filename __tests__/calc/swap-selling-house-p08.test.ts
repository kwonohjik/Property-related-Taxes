/**
 * anchor — D6 양도 예정 주택 전환 `swapSellingHouse` 중 P-08 대응표 묶음(800줄 정책으로 `swap-selling-house.test.ts`에서 분리 — 기능 변경 0).
 *
 * - SW-1b·SW-8·SW-10·SW-11·SW-13 MHS2612-MS-21·50·71·77 (P-08-a) — 처분 표 완전성·5호 상호 이동·KEEP 전수·라벨
 * - SW-12 MHS2612-Q1 (P-08-c) — 파는 사람이 바뀌는 전환
 * - SW-9 MHS2612-MS-22 (P-08-d) — 피상속인 세대 「모름」 상속 행은 세 경로 모두 전환이 막힌다 · 양도 주택 OFF → 행 재답 문장
 */
import { describe, it, expect } from "vitest";
import {
  KEEP_FORM_KEYS,
  ROW_FIELD_DISPOSITION,
  SAME_NAME_EXCLUSION_KEYS,
  SELLING_EXCLUSION_DISPOSITION,
  SMALL_NEW_HOUSE_KEYS,
  swapBlockedReason,
  swapSellingHouse,
} from "@/lib/calc/swap-selling-house";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { mapSpecialHouseExclusionsToEngine } from "@/lib/api/transfer-route-multi-house";
import { rowSpecialHouseExclusions } from "@/lib/calc/house-count-exclusion-rows";
import { meetsSpecialHouseReductionRequirements } from "@/lib/tax-engine/transfer-reductions/unsold-hybrid-p5";
import { decedentHouseholdAnswer } from "@/lib/calc/decedent-household";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const GANGNAM = "1168010100";
const JEONJU = "4511110100";
const SEOCHO = "1165010100";
const BOOL = /^(is|has)|^(litigationPending|dayCareInUse|employeeHousingInUse|unavoidableReasonUnresolved|rentIncreaseUnder5Pct|nonHeirBequest|decedentSameHouseholdAtInheritance|parentalCareMergeInheritedHouse|inDesignatedDistrict|oneHouseCulturalHeritage)$/;
const carriedKeys = (Object.entries(ROW_FIELD_DISPOSITION) as [keyof HouseEntry, string][])
  .filter(([, d]) => d === "carried")
  .map(([k]) => k)
  .filter((k) => k !== "id");

function form(over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    transferDate: "2021-06-01",
    contractTotalPrice: "1000000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" }],
    houses: [createHouseEntry("h1"), { ...createHouseEntry("h2"), regionCode: GANGNAM, acquisitionDate: "2010-01-01", officialPrice: "400000000" }],
    ...over,
  } as OneHouseJudgmentFormData;
}



/** `swap-selling-house.test.ts`의 `cardForm`과 같은 시료(SW-10 카드 임대 호 짝 — 분리 전 공용 헬퍼). */
function cardForm(td: string, dAcq: string, over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  const unit = {
    ...makeDefaultRentalUnit(), unitId: "u1", businessRegistrationDate: "2018-01-15", rentalRegistrationDate: "2018-01-15", rentalRegisteredDate: "2018-01-15",
    rentalCategory: "long_general" as const, regionCode: GANGNAM, region: "seoul-metro" as const, standardPriceAtRentalStart: "250000000",
    acquisitionOfficialPrice: "250000000", isNationalSizeHousing: true, hasMinimum2Units: true, rentalMonths: "100", rentalInputMode: "direct" as const, requirementsConfirmed: true,
  };
  return {
    ...f, isOneHousehold: true, transferDate: td, contractTotalPrice: "1500000000",
    assets: [{
      ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "2000000000",
      residenceInputMode: "direct", residencePeriodMonthsAsset: "60",
      rentalHousingException: { ...f.assets[0].rentalHousingException, applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none", phrp154_10Answer: "no" },
    }],
    houses: [{ ...createHouseEntry("d"), region: "capital", regionCode: SEOCHO, acquisitionDate: dAcq, officialPrice: "900000000", isApartment: true }],
    ...over,
  } as unknown as OneHouseJudgmentFormData;
}

// ─────────────────────────────────────────────────────────────────────────────
// P-08-a — MHS2612-MS-71 · MS-21 · MS-50 · MS-77
// ─────────────────────────────────────────────────────────────────────────────
const norm = (v: unknown) => (v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0) ? null : v);

describe("SW-1b MHS2612-MS-71 BOOL 키 false·undefined 변형 왕복", () => {
  it.each([false, undefined])("BOOL 키 = %s (게이트 3개는 true) — meaningful 정규화 후 왕복 같다 · 막히지 않는다", (fill) => {
    const row = createHouseEntry("h1") as unknown as Record<string, unknown>;
    for (const k of carriedKeys) row[k] = BOOL.test(k) ? fill : `v-${k}`;
    // 게이트: 끄면 종속 문자열 키(`inheritedDate`·`rentalType` 등)가 변환에서 빠진다
    Object.assign(row, { isInherited: true, isLongTermRental: true, isTaxIncentiveRental: true, regionCode: JEONJU, acquisitionDate: "2012-03-04", officialPrice: "250000000" });
    // 피상속인 세대는 별도세대로 명시한다 — 표시 없는 false·undefined는 「모름」으로 읽혀 P-08-d부터 전환이 막힌다
    Object.assign(row, { decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true });
    const f0 = form({ houses: [row as unknown as HouseEntry] });
    const r1 = swapSellingHouse(f0, "h1");
    expect("blocked" in r1).toBe(false);
    expect(r1.form).not.toBe(f0);
    const r2 = swapSellingHouse(r1.form, "h1");
    expect("blocked" in r2).toBe(false);
    expect(r2.form).not.toBe(r1.form);
    const back = r2.form.houses[0] as unknown as Record<string, unknown>;
    expect(carriedKeys.filter((k) => JSON.stringify(norm(back[k])) !== JSON.stringify(norm(row[k])))).toEqual([]);
  });
});

describe("SW-8 MHS2612-MS-21 5호 상호 이동", () => {
  const spec = (over: Record<string, unknown> = {}) => ({ kind: "special", special: { article: "unsold_99_2", houseAcquisitionDate: "", houseContractDate: "2013-06-01", isNationalHousing: false, requirementsConfirmed: true, ...over } });
  const fx = (houseOver: Partial<HouseEntry>, over: Partial<OneHouseJudgmentFormData> = {}) => {
    const f = form({ transferDate: "2026-07-01", ...over });
    f.houses[1] = { ...f.houses[1], acquisitionDate: "2013-08-01", ...houseOver } as HouseEntry;
    return f;
  };
  it("[21-2] 행 5호 칩 → 양도 주택 5호 토글 · 「미분양주택 여부」 고지 없음 · 5호 없는 행은 키를 만들지 않는다(짝)", () => {
    const on = swapSellingHouse(fx({ isUnsoldHousing: true }), "h2");
    expect(on.form.sellingHouseExclusion?.isTaxSpecialExemption).toBe(true);
    expect(on.cleared).not.toContain("미분양주택 여부");
    expect(on.reAnswer).toEqual([]);
    const off = swapSellingHouse(fx({}), "h2");
    expect(off.form.sellingHouseExclusion).toBeUndefined();
  });
  it("[21-4·21-7] 양도 주택 5호 토글 → 행 5호 칩 · 「조세특례제한법 감면 중과 배제 선언」 고지 없음 · §77 확인 문장이 reAnswer로 · 토글 OFF면 없음(짝)", () => {
    const on = swapSellingHouse(fx({}, { sellingHouseExclusion: { isTaxSpecialExemption: true } }), "h2");
    expect(on.form.houses[1].isUnsoldHousing).toBe(true);
    expect(on.cleared).not.toContain("조세특례제한법 감면 중과 배제 선언");
    expect(on.reAnswer).toHaveLength(1);
    expect(on.reAnswer[0]).toContain("조특법 §77");
    expect(on.reAnswer[0]).toContain("보유 주택 편집에서 끄세요");
    const off = swapSellingHouse(fx({}, { sellingHouseExclusion: { isEmployeeHousing: true } }), "h2");
    expect(off.form.houses[1].isUnsoldHousing).toBeFalsy();
    expect(off.reAnswer).toEqual([]);
  });
  it("[21-6] 왕복 — 행 5호 칩 → 양도 → 행: 보존 · 양도 토글 → 행 → 양도: 보존", () => {
    const once = swapSellingHouse(fx({ isUnsoldHousing: true }), "h2").form;
    expect(swapSellingHouse(once, "h2").form.houses[1].isUnsoldHousing).toBe(true);
    const toRow = swapSellingHouse(fx({}, { sellingHouseExclusion: { isTaxSpecialExemption: true } }), "h2").form;
    expect(swapSellingHouse(toRow, "h2").form.sellingHouseExclusion?.isTaxSpecialExemption).toBe(true);
  });
  it("[21-8] ⑥ 확인된 5호 선언 행 → 5호 토글 · 선언은 비우고 고지", () => {
    const r = swapSellingHouse(fx({ countExclusion: spec() as never }), "h2");
    expect(r.form.sellingHouseExclusion?.isTaxSpecialExemption).toBe(true);
    expect(r.cleared).toContain("조세특례제한법 주택 수 제외 선언");
  });
  it("[21-9] 요건 미확인·3호 조문·양도일 없음은 5호로 잇지 않는다(모름 = 불성립)", () => {
    const row3 = fx({ countExclusion: spec({ article: "rental_97_2", houseRentalStartDate: "2013-09-01" }) as never }).houses[1];
    const decls = mapSpecialHouseExclusionsToEngine(rowSpecialHouseExclusions([row3], "2026-07-01", "housing") as Parameters<typeof mapSpecialHouseExclusionsToEngine>[0]);
    expect(decls).toHaveLength(1);
    expect(meetsSpecialHouseReductionRequirements(decls[0], toOptionalDate("2026-07-01") as Date)).toBe(true);
    for (const [h, over] of [
      [{ countExclusion: spec({ requirementsConfirmed: false }) as never }, {}],
      // 요건을 갖춘 3호 시료 — 요건이 아니라 조문 때문에 막힌다(아래 단언이 요건 충족을 고정)
      [{ countExclusion: spec({ article: "rental_97_2", houseRentalStartDate: "2013-09-01" }) as never }, {}],
      [{ countExclusion: spec() as never }, { transferDate: "" }],
    ] as [Partial<HouseEntry>, Partial<OneHouseJudgmentFormData>][]) {
      expect(swapSellingHouse(fx(h, over), "h2").form.sellingHouseExclusion?.isTaxSpecialExemption).toBeUndefined();
    }
  });
});

describe("SW-10 MHS2612-MS-71 양도 주택 배제 사실 처분 표", () => {
  const sameKeys = Object.entries(SELLING_EXCLUSION_DISPOSITION).filter(([, d]) => d === "same").map(([k]) => k).sort();
  it("표의 「same」 키 집합 = SAME_NAME_EXCLUSION_KEYS + SMALL_NEW_HOUSE_KEYS", () => {
    expect(sameKeys).toEqual([...SAME_NAME_EXCLUSION_KEYS, ...SMALL_NEW_HOUSE_KEYS].sort());
  });
  it("양도 → 행 → 양도 왕복에서 「same」 키 값 보존", () => {
    const se = {
      isMortgageExecution: true, isEmployeeHousing: true, freeProvisionYears: "11", employeeHousingInUse: true, employeeHousingEndDate: "2020-01-01",
      isDayCareCenter: true, dayCareOperationYears: "6", dayCareEndDate: "2020-02-01", dayCareInUse: true,
      isUnavoidableReason: true, unavoidableResidenceYears: "3", unavoidableReasonResolvedDate: "2019-01-01", unavoidableReasonUnresolved: true,
      acquisitionOfficialPrice: "200000000", isLitigationHousing: true, litigationAcquisitionDate: "2018-01-01", litigationPending: true,
      smallNewHouseDeclared: true, acquisitionPrice: "500000000", exclusiveArea: "50", completionDate: "2024-03-01", isUnsoldNewHouse: true,
    };
    const toRow = swapSellingHouse(form({ sellingHouseExclusion: se }), "h2").form;
    const back = swapSellingHouse(toRow, "h2").form.sellingHouseExclusion as Record<string, unknown>;
    expect(sameKeys.filter((k) => JSON.stringify(back[k]) !== JSON.stringify((se as Record<string, unknown>)[k]))).toEqual([]);
  });
  it("카드 임대 호가 있는 폼 전환 — notices 1건 · cleared에 그 문장이 섞이지 않는다(P-05 SW-14 짝)", () => {
    const { notices, cleared } = swapSellingHouse(cardForm("2020-08-03", "2019-01-01"), "d");
    expect(notices).toHaveLength(1);
    expect(cleared.filter((c) => c.includes("장기임대 등록주택"))).toEqual([]);
  });
  it("문자열 처분은 값이 있을 때만 고지 · ConditionalNotice(9호 「모름」)는 noticeWhen이 참일 때만", () => {
    expect(swapSellingHouse(form({ sellingHouseExclusion: { saleDepositReceived: true } }), "h2").cleared).toContain("공고 전 매매계약(11호)");
    expect(swapSellingHouse(form({ sellingHouseExclusion: { saleDepositReceived: false } }), "h2").cleared).not.toContain("공고 전 매매계약(11호)");
    const label = "정비구역·사업시행구역 소재 「모름」 답(보유 주택 칩에는 「모름」이 없습니다)";
    expect(swapSellingHouse(form({ sellingHouseExclusion: { redevelopmentZoneAnswer: "unknown" } }), "h2").cleared).toContain(label);
    for (const a of ["yes", "no"] as const) {
      expect(swapSellingHouse(form({ sellingHouseExclusion: { redevelopmentZoneAnswer: a } }), "h2").cleared).not.toContain(label);
    }
  });
});

describe("SW-11 MHS2612-MS-77 KEEP_FORM_KEYS 전수 단언(비트리거 전환)", () => {
  const KEEP_SAMPLE = {
    isOneHousehold: true, transferDate: "2021-06-01", presaleRights: [{ id: "r1" }], marriageDate: "2019-01-01", marriageNewAcquisition: "yes",
    parentalCareMergeDate: "2018-01-01", parentalCareParentAge: "over_60", transferorNonResident: true, nonResidentPeriod: true,
    nonResidentStartDate: "2016-01-01", residentFromDate: "2018-01-01", legacyHouseCountPrecedence: true,
    filedFrom2027: "yes", // SR1225-124 — 신고 시기는 신고 단위 사실이라 남긴다(Q-49)
  } satisfies Record<(typeof KEEP_FORM_KEYS)[number], unknown>;
  it("KEEP 키 전부 의미 있는 값 → 전환 뒤 그대로 · 「1세대1주택 특례 입력」 고지 없음", () => {
    expect(Object.keys(KEEP_SAMPLE).sort()).toEqual([...KEEP_FORM_KEYS].sort());
    const f = form(KEEP_SAMPLE as unknown as Partial<OneHouseJudgmentFormData>);
    const { form: next, cleared } = swapSellingHouse(f, "h2");
    expect(KEEP_FORM_KEYS.filter((k) => JSON.stringify(next[k]) !== JSON.stringify((KEEP_SAMPLE as Record<string, unknown>)[k]))).toEqual([]);
    expect(cleared).not.toContain("1세대1주택 특례 입력");
  });
});

describe("SR1225-124 신고 시기 답은 남기고 주택별 완화 답은 비운다(Q-49 · 계획서 E §3.4 E2-124)", () => {
  it("filedFrom2027 「예」 · 양도 주택 완화 「예」 → 전환 뒤 신고 시기 「예」 · 완화 답 없음 · 비운 입력 고지에 신고 시기 묶음 없음", () => {
    const f = form({ transferDate: "2026-11-30", filedFrom2027: "yes" } as Partial<OneHouseJudgmentFormData>);
    f.assets[0] = { ...f.assets[0], surchargeReliefHouse: "yes" };
    const { form: next, cleared } = swapSellingHouse(f, "h2");
    expect(next.filedFrom2027).toBe("yes");
    expect(next.assets[0].surchargeReliefHouse).not.toBe("yes");
    // 고치기 전에는 신고 시기가 기본 묶음 「1세대1주택 특례 입력」으로 비워졌다고 고지됐다
    expect(cleared).toEqual(["양도 주택의 그 밖의 입력", "예상 양도가액"]);
  });
});

describe("SW-13 MHS2612-MS-50 비운 입력 고지 라벨", () => {
  const base = "1세대1주택 특례 입력";
  const withForm = (over: Record<string, unknown>) => swapSellingHouse(form(over as Partial<OneHouseJudgmentFormData>), "h2").cleared;
  it("[50-1·50-2] 조정대상지역 칸(양도 당시·취득 당시) → 「조정대상지역(직접 선택)」", () => {
    for (const key of ["isRegulatedArea", "wasRegulatedAtAcquisition"]) {
      const c = withForm({ [key]: true });
      expect(c).toContain("조정대상지역(직접 선택)");
      expect(c).not.toContain(base);
    }
  });
  it("[50-1·50-2 Touched] 직접 선택 표시 키만 남아도 같은 라벨", () => {
    for (const key of ["isRegulatedAreaTouched", "wasRegulatedAtAcquisitionTouched"]) {
      const c = withForm({ [key]: true });
      expect(c).toContain("조정대상지역(직접 선택)");
      expect(c).not.toContain(base);
    }
  });
  it("[50-3] 주소 조회 표시는 화면 상태라 고지하지 않는다", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], addressLookupFilled: true };
    expect(swapSellingHouse(f, "h2").cleared).toEqual(["예상 양도가액"]);
  });
  it("[50-4] 재상속·증여 사실 라벨 · 공동상속 지위·별도세대 답은 고지하지 않는다(MHS2612-COINH — 공동상속 지위는 양도 주택 칸으로 옮김)", () => {
    const f = form();
    f.houses[1] = { ...f.houses[1], isInherited: true, inheritedDate: "2014-01-01", isCoInherited: true, isLargestCoInheritedShareholder: true, reInheritedFromSeparateHousehold: true, decedentHouseholdSeparate: true };
    const { cleared, form: next } = swapSellingHouse(f, "h2");
    expect(cleared).not.toContain("공동상속 지분(최대 지분 상속인 여부)");
    expect(next.sellingHouseExclusion).toMatchObject({ isCoInherited: true, coInheritedShareAnswer: "owner" });
    expect(cleared).toContain("상속 주택 세부(재상속·증여 사실)");
    expect(cleared.join("|")).not.toContain("1세대1주택 판정 칸");
    expect(cleared).not.toContain("피상속인 세대 답(동일·별도 세대)");
    expect(next.assets[0].decedentSameHouseholdBeforeInheritance).toBe(false);
  });
  it("[50-5] 그 주택에 거주한 상태로 거주자가 됨 → 전용 라벨", () => {
    const c = withForm({ nonResidentResidedAtConversion: true });
    expect(c).toContain("비거주자 사실(그 주택에 거주한 상태로 거주자가 됨)");
    expect(c).not.toContain(base);
  });
  it("[50-6] 잔금 전 멸실 특약 → 전용 라벨", () => {
    const c = withForm({ demolishedBeforeBalance: true, demolishedBeforeBalanceContractDate: "2021-01-01" });
    expect(c).toContain("잔금 전 멸실 특약");
    expect(c).not.toContain(base);
  });
});

describe("SW-12 MHS2612-Q1 파는 사람이 바뀌는 전환", () => {
  const MARRIED = { marriageDate: "2020-01-01" } as Partial<OneHouseJudgmentFormData>;
  const h = (id: string, over: Partial<HouseEntry> = {}): HouseEntry => ({ ...createHouseEntry(id), regionCode: GANGNAM, acquisitionDate: "2015-01-01", officialPrice: "400000000", ...over });
  const RIGHT = { id: "r1", type: "presale_right", acquisitionDate: "2021-02-01", region: "capital", spouseHeldAtTransfer: "yes", isSpouseOwned: true } as const;
  const sideRe = /합가 전 보유자/;
  const personRe = /양도하는 사람이 바뀌었습니다/;
  const periodRe = /양도하는 주택이 바뀌었습니다/;

  it("[Q1-1] 합가 문맥 없음 · 배우자 보유 응답 없음 → 다른 행 객체 그대로(toBe) · reAnswer 없음", () => {
    const f = form({ houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2")] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses[0]).toBe(f.houses[0]);
    expect(r.reAnswer).toEqual([]);
  });
  it("[Q1-2] 양도자 쪽 h1 전환(비트리거) → h2 응답 유지 · 재답 문장 없음", () => {
    const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true })] });
    const r = swapSellingHouse(f, "h1");
    expect(r.form.houses[1]).toBe(f.houses[1]);
    expect(r.reAnswer.some((m) => sideRe.test(m))).toBe(false);
  });
  it("[Q1-3] 배우자 쪽 h2 전환 → 다른 행의 쪽·배우자 보유가 비워지고(행 팩토리 기본값 isSpouseOwned false) 재답 문장이 뜬다", () => {
    const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side", spouseHeldAtTransfer: "no" }), h("h2", { mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true })] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses[0]).toMatchObject({ id: "h1", mergeOrigin: undefined, spouseHeldAtTransfer: undefined, isSpouseOwned: false });
    expect(r.reAnswer.filter((m) => sideRe.test(m))).toHaveLength(1);
    expect(r.reAnswer.join()).toContain("양도일 현재 배우자 보유");
  });
  it("[Q1-3 짝] 트리거인데 비울 답이 하나도 없으면 재답 문장은 없다", () => {
    const f = form({ ...MARRIED, houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] });
    expect(swapSellingHouse(f, "h2").reAnswer.some((m) => sideRe.test(m))).toBe(false);
  });
  it("[Q1-6] 합가 전 보유자는 양도자 쪽이지만 배우자 보유 「예」인 행 → 트리거", () => {
    const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side", spouseHeldAtTransfer: "no" }), h("h2", { mergeOrigin: "seller_side", spouseHeldAtTransfer: "yes" })] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.houses[0]).toMatchObject({ mergeOrigin: undefined, spouseHeldAtTransfer: undefined });
  });
  it("[Q1-6 짝] 배우자 보유 「아니오」·「모름」·미응답은 비트리거", () => {
    for (const v of ["no", "unknown", undefined] as const) {
      const f = form({ ...MARRIED, houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "seller_side", spouseHeldAtTransfer: v })] });
      expect(swapSellingHouse(f, "h2").form.houses[0]).toBe(f.houses[0]);
    }
  });
  it("[Q1-7] 분양권 행 배우자 보유 응답 → 비움(권리 팩토리 기본은 키 없음) · 같은 양도자면 그대로", () => {
    const f = form({ ...MARRIED, presaleRights: [RIGHT as never], houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] });
    const r = swapSellingHouse(f, "h2");
    expect(r.form.presaleRights[0]).toMatchObject({ id: "r1", type: "presale_right", acquisitionDate: "2021-02-01", spouseHeldAtTransfer: undefined, isSpouseOwned: undefined });
    expect(r.reAnswer.filter((m) => sideRe.test(m))).toHaveLength(1);
    const same = form({ ...MARRIED, presaleRights: [RIGHT as never], houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "seller_side" })] });
    expect(swapSellingHouse(same, "h2").form.presaleRights[0]).toBe(same.presaleRights[0]);
  });
  it("[Q1-8] 동거봉양 합친 가족 쪽(단일)·나중에 합친 쪽(이중) 행도 트리거", () => {
    const single = form({ parentalCareMergeDate: "2020-01-01", houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "counterpart_side" })] });
    expect(swapSellingHouse(single, "h2").form.houses[0].mergeOrigin).toBeUndefined();
    const dual = form({ marriageDate: "2019-01-01", parentalCareMergeDate: "2020-06-01", houses: [h("h1", { mergeOrigin: "seller_side" }), h("h2", { mergeOrigin: "second_merge_side" })] });
    expect(swapSellingHouse(dual, "h2").form.houses[0].mergeOrigin).toBeUndefined();
  });
  it("[Q1-10] 트리거 + 비거주자 「예」 → 값은 그대로 · 양도자 변경 문장 1건 (기간만 「예」여도)", () => {
    for (const nr of [{ transferorNonResident: true }, { nonResidentPeriod: true }]) {
      const f = form({ ...MARRIED, ...nr, houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] } as Partial<OneHouseJudgmentFormData>);
      const r = swapSellingHouse(f, "h2");
      expect(r.reAnswer.filter((m) => personRe.test(m))).toHaveLength(1);
      expect(r.reAnswer.some((m) => periodRe.test(m))).toBe(false);
      expect(r.form).toMatchObject(nr);
    }
  });
  it("[Q1-11] 트리거 + 비거주자 두 칸 모두 아니오 → 비거주자 문장 없음", () => {
    const f = form({ ...MARRIED, transferorNonResident: false, nonResidentPeriod: false, houses: [h("h1"), h("h2", { mergeOrigin: "counterpart_side" })] });
    expect(swapSellingHouse(f, "h2").reAnswer.some((m) => personRe.test(m) || periodRe.test(m))).toBe(false);
  });
  it("[Q1-12] 비트리거 + 보유 중 비거주 기간 → 새 양도 주택 기준 문장 · 사실 칸은 「비거주자 사실」로 고지", () => {
    const f = form({ nonResidentPeriod: true, nonResidentResidedAtConversion: true, houses: [h("h1"), h("h2")] } as Partial<OneHouseJudgmentFormData>);
    const r = swapSellingHouse(f, "h2");
    expect(r.reAnswer.filter((m) => periodRe.test(m))).toHaveLength(1);
    expect(r.reAnswer.some((m) => personRe.test(m))).toBe(false);
    expect(r.cleared).toContain("비거주자 사실(그 주택에 거주한 상태로 거주자가 됨)");
    const none = swapSellingHouse(form({ houses: [h("h1"), h("h2")] }), "h2");
    expect(none.reAnswer.some((m) => periodRe.test(m))).toBe(false);
  });
});

describe("SW-9 MHS2612-MS-22 피상속인 세대 A2", () => {
  const inh = (over: Partial<HouseEntry>): HouseEntry => ({ ...createHouseEntry("h2"), regionCode: GANGNAM, acquisitionDate: "2023-01-01", isInherited: true, inheritedDate: "2023-01-01", officialPrice: "400000000", ...over });
  const PATHS: [string, Partial<HouseEntry>][] = [
    ["① 모름 표시", { decedentHouseholdUnknown: true }],
    ["② 세 키 모두 없는 미답", { decedentSameHouseholdAtInheritance: undefined, decedentHouseholdUnknown: undefined, decedentHouseholdSeparate: undefined }],
    ["③ 표시 없는 낡은 false", { decedentSameHouseholdAtInheritance: false }],
  ];
  it.each(PATHS)("[22-4 %s] 막힌다: 같은 폼 참조 · cleared·reAnswer 빈 배열 · blocked 문구 = swapBlockedReason", (_n, over) => {
    const f0 = form({ houses: [createHouseEntry("h1"), inh(over)] });
    const r = swapSellingHouse(f0, "h2");
    expect(r.form).toBe(f0);
    expect(r.cleared).toEqual([]);
    expect(r.reAnswer).toEqual([]);
    expect(r.blocked).toBe(swapBlockedReason(f0.houses[1]));
    expect(r.blocked).toContain("이 주택으로 바꿔 판정할 수 없습니다");
    expect("notices" in r).toBe(false);
  });
  it("[22-4 짝] 별도세대·동일세대 답과 상속이 아닌 행은 막지 않는다 · SW-1 변형 시료(별도세대 명시)는 막히지 않는다", () => {
    expect(swapBlockedReason(inh({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false }))).toBeNull();
    expect(swapBlockedReason(inh({ decedentSameHouseholdAtInheritance: true }))).toBeNull();
    expect(swapBlockedReason({ ...inh({}), isInherited: false })).toBeNull();
    expect("blocked" in swapSellingHouse(form({ houses: [inh({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false })] }), "h2")).toBe(false);
  });
  it("[22-2] 행 별도세대 → 양도 주택 false · 고지에 피상속인 세대 문구 없음 · 다시 행으로 오면 미답(모름) + reAnswer 문장", () => {
    const f0 = form({ houses: [createHouseEntry("h1"), inh({ decedentHouseholdSeparate: true, decedentSameHouseholdAtInheritance: false })] });
    const once = swapSellingHouse(f0, "h2");
    expect(once.form.assets[0].decedentSameHouseholdBeforeInheritance).toBe(false);
    expect(once.cleared.join("|")).not.toContain("피상속인 세대 답");
    expect(once.reAnswer).toEqual([]);
    const back = swapSellingHouse(once.form, "h2");
    expect(decedentHouseholdAnswer(back.form.houses[1])).toBeUndefined();
    expect(back.reAnswer.some((m) => m.includes("피상속인 세대") && m.includes("별도세대"))).toBe(true);
  });
  it("[22-3·22-6] 행 동일세대 → 양도 주택 true → 행: 동일세대 leaf · 동거봉양 예외 보존 · reAnswer 없음 · 비동일이면 예외 비움", () => {
    const f0 = form({ houses: [createHouseEntry("h1"), inh({ decedentSameHouseholdAtInheritance: true, parentalCareMergeInheritedHouse: true })] });
    const once = swapSellingHouse(f0, "h2");
    expect(once.form.assets[0].decedentSameHouseholdBeforeInheritance).toBe(true);
    const back = swapSellingHouse(once.form, "h2");
    expect(back.form.houses[1]).toMatchObject({ decedentSameHouseholdAtInheritance: true, parentalCareMergeInheritedHouse: true });
    expect(decedentHouseholdAnswer(back.form.houses[1])).toBe("same");
    expect(back.reAnswer.some((m) => m.includes("피상속인 세대"))).toBe(false);
    const f1 = form();
    f1.assets[0] = { ...f1.assets[0], acquisitionCause: "inheritance", inheritanceDate: "2023-01-01", decedentSameHouseholdBeforeInheritance: false, parentalCareMergeInheritedHouse: true };
    const off = swapSellingHouse(f1, "h2").form.houses[1];
    expect([off.parentalCareMergeInheritedHouse, off.decedentSameHouseholdAtInheritance, off.decedentHouseholdUnknown, off.decedentHouseholdSeparate]).toEqual([undefined, undefined, undefined, undefined]);
  });
  it("[22-5] 상속이 아닌 양도 주택은 피상속인 세대 문장이 없다(짝)", () => {
    expect(swapSellingHouse(form(), "h2").reAnswer.some((m) => m.includes("피상속인 세대"))).toBe(false);
  });
});
