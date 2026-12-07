/**
 * anchor — P-01-a 엔진 술어·시뮬레이션 방어선 (MHS2612-MS-01 · MHS2612-MS-17) + P-01-b 비거주자 leaf (MHS2612-MS-25 · MHS2612-MS-42).
 *
 * - 8  `isDemolishedLandSale` 술어 단위 — 입주권 → false · 계약 2022-12-19 → false · 2022-12-20 → true
 * - 12 `runSurchargeSimulation` 직접 호출 방어 — 멸실·비거주자 입력은 계산하지 않는다
 * - 23 §180의2① 단서(나·다목 충족 비거주자) — N4 없음 (판정 메뉴 ④는 일시적 2주택 맥락에서 나·다목을 버려 엔진 직접 호출로만 닿는다)
 * - 24a·24b 구 §167의10①13호·§167의11①13호 비거주자 — N4가 headline이 적용한 호의 근거를 인용한다(P01-V10)
 * - 25 계산기·엔진 불변 — 플래그가 없으면 닫지 않는다 · 25b §98 자동 표지 닫기(P01-V11)
 * - 26 leaf 단위 — 가짜 `judge` · `isSurchargedStage` = `decisionStageOf === "surcharged"`
 */
import { describe, it, expect } from "vitest";
import { isDemolishedLandSale } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { runSurchargeSimulation } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-simulation";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../_helpers/mock-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";

const D = (s: string) => new Date(s);

describe("[8] isDemolishedLandSale", () => {
  it("입주권 양도는 false(멸실할 주택이 없다)", () => {
    expect(isDemolishedLandSale({ propertyType: "right_to_move_in", demolishedBeforeBalance: { contractDate: D("2026-06-01") } })).toBe(false);
  });
  it("계약 2022-12-19 false · 2022-12-20 true(당일 포함) · 멸실 입력 없음 false", () => {
    expect(isDemolishedLandSale({ propertyType: "housing", demolishedBeforeBalance: { contractDate: D("2022-12-19") } })).toBe(false);
    expect(isDemolishedLandSale({ propertyType: "housing", demolishedBeforeBalance: { contractDate: D("2022-12-20") } })).toBe(true);
    expect(isDemolishedLandSale({ propertyType: "housing" })).toBe(false);
  });
});

describe("[12] runSurchargeSimulation 직접 호출 방어", () => {
  const rates = loadFallbackTransferRates(D("2026-11-02"));
  const input = (over: Partial<TransferTaxInput>): TransferTaxInput =>
    ({ ...baseTransferInput(), propertyType: "housing", transferDate: D("2026-11-02"), acquisitionDate: D("2015-01-01"), ...over }) as TransferTaxInput;
  const sim = { acquisitionPrice: 500_000_000, expenses: 0 };

  it("멸실(계약 2026-06-01) → demolished_before_balance", () => {
    const r = runSurchargeSimulation(input({ demolishedBeforeBalance: { contractDate: D("2026-06-01") } }), rates, sim);
    expect(r).toEqual({ status: "unsupported", reason: "demolished_before_balance" });
  });
  it("비거주자 → non_resident", () => {
    expect(runSurchargeSimulation(input({ transferorNonResidentAtTransfer: true }), rates, sim)).toEqual({ status: "unsupported", reason: "non_resident" });
  });
  it("상속 + 비거주 → 우선순위상 not_purchase_housing(화면 술어와 같은 사유)", () => {
    const r = runSurchargeSimulation(input({ acquisitionCause: "inheritance", transferorNonResidentAtTransfer: true }), rates, sim);
    expect(r).toEqual({ status: "unsupported", reason: "not_purchase_housing" });
  });
  it("대조 — 사실이 없으면 계산한다", () => {
    expect(runSurchargeSimulation(input({}), rates, sim).status).toBe("computed");
  });
});

// ───────────────────────────────────────────────────────────────────────────────
// P-01-b
// ───────────────────────────────────────────────────────────────────────────────
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { decisionStageOf } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import {
  NON_RESIDENT_SURCHARGE_NOTICE,
  closeNonResidentSellingRental3ho,
  isSurchargedStage,
  nonResidentClosedSelling3ho,
  nonResidentSelling3hoNotice,
  withNonResidentSurchargeNotices,
} from "@/lib/tax-engine/surcharge-non-resident";
import { meetsNonResidentProviso, nonResidentExcludesOneHouse } from "@/lib/tax-engine/one-house/non-resident";
import { makeHouseInfo, makeMockRatesWithHouseEngine } from "../_helpers/mock-rates";
import type { HouseInfo, MultiHouseSurchargeInput, MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";

const GN = "1168010100";
const SC = "1165010100";
const SP = "1171010100";
const ROW3: Partial<HouseInfo> = {
  isTaxIncentiveRental: true, rentalStartDate: D("1999-01-01"), isNationalSizeHousing: true, isApartment: false,
};
const hh = (id: string, regionCode: string, acq: string, over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouseInfo(id, { acquisitionDate: D(acq), officialPrice: 800_000_000, regionCode, ...over });

describe("[25] MHS2612-MS-25 계산기·엔진 불변 — 플래그가 없으면 닫지 않는다", () => {
  const TD = D("2026-11-02");
  const fb = loadFallbackTransferRates(TD);
  const rates = parseRatesFromMap(fb);
  const houses = [hh("selling", GN, "2015-01-01", ROW3), hh("sc", SC, "2014-01-01"), hh("sc2", SC, "2013-01-01")];
  const run = (nonResident: boolean | undefined) => {
    const i = baseTransferInput({
      transferDate: TD, acquisitionDate: D("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
      householdHousingCount: 3, residencePeriodMonths: 60, houses, sellingHouseId: "selling",
      ...(nonResident === undefined ? {} : { transferorNonResidentAtTransfer: nonResident }),
    });
    return runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
  };
  it("undefined · false → 3호 배제 유지 · 거주자와 같다", () => {
    for (const f of [undefined, false]) {
      const r = run(f);
      expect(r.exclusionReasons.map((e) => e.type)).toEqual(["tax_incentive_rental"]);
      expect(r.warnings).toEqual([]);
    }
  });
  it("true → 양도 주택 3호를 닫아 3주택 중과 · warnings에 3호 문장 없음", () => {
    const r = run(true);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.exclusionReasons).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
});

describe("[25b] MHS2612-MS-25 §98 자동 표지(unsold_98) 닫기 — 엔진 직접 호출 (P01-V11)", () => {
  const R98 = {
    type: "unsold_98", isNationalScale98: true, isOutsideSeoul98: true, isUnsoldConfirmed98: true,
    isNotRentalHousing98: true, isFirstBuyerNoOccupancy98: true, isResident98: true, rentedFor5Years98: true,
  };
  const calc = (o: object) =>
    calculateTransferTax(
      baseTransferInput({
        transferPrice: 800_000_000, acquisitionPrice: 500_000_000, acquisitionDate: D("1996-06-15"), transferDate: D("2026-06-01"),
        householdHousingCount: 2, isRegulatedArea: true,
        houses: [makeHouseInfo("h1", { acquisitionDate: D("1996-06-15"), regionCode: "11680" }), makeHouseInfo("h2")], sellingHouseId: "h1",
        ...o,
      } as never),
      makeMockRatesWithHouseEngine(),
    );
  it("플래그 없음 → 3호 배제(현행 유지 · 20%)", () => {
    const r = calc({ reductions: [R98] });
    expect(r.multiHouseSurchargeEvaluation?.exclusionReasons.map((e) => e.type)).toEqual(["tax_special_exemption"]);
    expect(r.appliedRate).toBe(0.2);
  });
  it("플래그 true → 엔진 표지가 꺼져 2주택 중과 · N2 없음(자동 표지를 닫았으니 확인할 선언이 없다)", () => {
    const r = calc({ reductions: [R98], transferorNonResidentAtTransfer: true });
    expect(r.multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_2");
    expect(r.multiHouseSurchargeEvaluation?.warnings.filter((w) => w.includes("양도일 현재 비거주자"))).toEqual([]);
  });
  it("플래그 true → 표지를 닫아 중과가 되면 STEP 0.45 「감면주택 다주택 중과 배제」 단계도 싣지 않는다 · 플래그 없음은 싣는다 (MHS2612-MS-25)", () => {
    const stepNames = (o: object) => calc({ reductions: [R98], ...o }).steps.map((s) => s.label);
    expect(stepNames({}).some((l) => l.includes("감면주택 다주택 중과 배제"))).toBe(true);
    expect(stepNames({ transferorNonResidentAtTransfer: true }).some((l) => l.includes("감면주택 다주택 중과 배제"))).toBe(false);
  });
  it("사용자가 5호를 직접 선언한 같은 시료는 닫지 않고 N2 확인 필요", () => {
    const r = calc({
      transferorNonResidentAtTransfer: true,
      houses: [makeHouseInfo("h1", { acquisitionDate: D("1996-06-15"), regionCode: "11680", isTaxSpecialExemption: true }), makeHouseInfo("h2")],
    });
    expect(r.multiHouseSurchargeEvaluation?.exclusionReasons.map((e) => e.type)).toEqual(["tax_special_exemption"]);
    expect(r.multiHouseSurchargeEvaluation?.warnings.filter((w) => w.includes("양도 주택의 조특법 감면주택"))).toHaveLength(1);
  });
});

describe("[23·24a·24b] MHS2612-MS-42 N4 — §154① 연결 호 비거주자 확인 필요", () => {
  const rulesAt = (td: string) => {
    const p = parseRatesFromMap(loadFallbackTransferRates(D(td)));
    return { rules: p.houseCountExclusionRules!, hist: p.regulatedAreaHistory ?? null, special: p.surchargeSpecialRules };
  };
  const notices = (mh: MultiHouseSurchargeInput, td: string, excludes89 = true) => {
    const { rules, hist, special } = rulesAt(td);
    const judge = (hs: HouseInfo[], over: Partial<MultiHouseSurchargeInput> = {}) =>
      determineMultiHouseSurcharge({ ...mh, ...over, houses: hs }, rules, hist, special, true);
    const result = judge(mh.houses);
    return { result, out: withNonResidentSurchargeNotices(result, { houses: mh.houses, sellingId: mh.sellingHouseId, excludes89_1_3: excludes89, judge }) };
  };
  const base = (td: string, houses: HouseInfo[], over: Partial<MultiHouseSurchargeInput>): MultiHouseSurchargeInput => ({
    houses, sellingHouseId: "selling", transferDate: D(td), isOneHousehold: true, presaleRights: [], ...over,
  } as MultiHouseSurchargeInput);

  it("[24a] 구 §167의10①13호(상속 일반주택 2주택 · 양도 2022-03-02) — N4 1건 · 구 13호 근거 인용 · 15호 인용 없음 (P01-V10)", () => {
    const mh = base("2022-03-02", [hh("selling", GN, "2010-01-01"), hh("inh", SC, "2015-06-01", { isInherited: true, inheritedDate: D("2015-06-01") })], {
      deemedOneHouseBy155: "inherited_general_house", sellingHouseMeetsOneHouseRequirements: true,
    });
    const { result, out } = notices(mh, "2022-03-02");
    expect(result.exclusionReasons[0].detail).toContain(MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS_OLD);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toContain(MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS_OLD);
    expect(out.warnings[0]).not.toContain("§167의10①15호");
  });

  it("[24b] 주택 1 + 조합원입주권 1(§167의11①13호 · 양도 2026-09-18) — N4 1건 · 해당 호 인용 (P01-V10)", () => {
    const right = { id: "r", type: "redevelopment_right", acquisitionDate: D("2025-01-01"), region: "capital", regionCode: GN } as never;
    const mh = base("2026-09-18", [hh("selling", GN, "2015-01-01")], {
      deemedOneHouseBy155: "house_with_redevelopment_right", sellingHouseMeetsOneHouseRequirements: true, presaleRights: [right],
    });
    const { result, out } = notices(mh, "2026-09-18");
    expect(result.exclusionReasons[0].detail).toContain(MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_DEEMED_BASIS);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toContain(MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_DEEMED_BASIS);
  });

  it("[23] 나·다목 충족 비거주자(§180의2① 단서)는 N4 게이트(nonResidentExcludesOneHouse)가 거짓 — 일시적 2주택에 N4 없음 · 단서가 없으면 있음 (P01-V2)", () => {
    const td = "2026-11-02";
    const tt = { previousAcquisitionDate: D("2014-03-01"), newAcquisitionDate: D("2025-12-01") };
    const i = baseTransferInput({
      transferDate: D(td), acquisitionDate: D("2014-03-01"), isOneHousehold: true, isRegulatedArea: true, householdHousingCount: 2,
      residencePeriodMonths: 60, transferorNonResidentAtTransfer: true, temporaryTwoHouse: tt,
      houses: [hh("selling", GN, "2014-03-01"), hh("nw", SP, "2025-12-01", { acquisitionOrigin: "general" } as Partial<HouseInfo>)], sellingHouseId: "selling",
    });
    const proviso = { reason: "overseas_migration", departureDate: D("2025-06-01"), departureOnlyHouse: true } as never;
    const withProviso = { ...i, oneHouseExemptionProviso: proviso };
    expect(meetsNonResidentProviso(withProviso)).toBe(true);
    expect(nonResidentExcludesOneHouse(withProviso)).toBe(false);
    expect(nonResidentExcludesOneHouse(i)).toBe(true);
    expect(nonResidentExcludesOneHouse({ ...i, transferorNonResidentAtTransfer: undefined })).toBe(false);
    expect(nonResidentExcludesOneHouse({ ...i, transferDate: D("2009-12-31") })).toBe(false);
    const rates = parseRatesFromMap(loadFallbackTransferRates(D(td)));
    const step = (x: typeof i) => runMultiHouseSurchargeStep(x, rates, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(x))!;
    expect(step(i).warnings.filter((w) => w.includes("두 규정이 만나는 경우"))).toHaveLength(1);
    expect(step(withProviso).warnings.filter((w) => w.includes("두 규정이 만나는 경우"))).toEqual([]);
  });
});

describe("[26] MHS2612-MS-25·MS-42 leaf 단위", () => {
  const sellingRow = hh("selling", GN, "2015-01-01", ROW3);
  const base: MultiHouseSurchargeResult = {
    effectiveHouseCount: 2, rawHouseCount: 2, excludedHouses: [], isRegulatedAtTransfer: true,
    surchargeApplicable: false, surchargeType: "none", isSurchargeSuspended: false, exclusionReasons: [], warnings: [],
  };
  const excluded = (...d: string[]): MultiHouseSurchargeResult => ({ ...base, exclusionReasons: d.map((x, k) => ({ type: k ? "other_reason" : "tax_special_exemption", detail: x }) as never) });
  const surcharged: MultiHouseSurchargeResult = { ...base, surchargeType: "multi_house_2", surchargeApplicable: true };
  const five = hh("selling", GN, "2015-01-01", { isTaxSpecialExemption: true });
  const ctx = (houses: HouseInfo[], judge: () => MultiHouseSurchargeResult, excludes89_1_3 = false) => ({ houses, sellingId: "selling", excludes89_1_3, judge });

  it("지금 결론이 중과 대상이면 N2~N4를 싣지 않는다(같은 객체)", () => {
    expect(withNonResidentSurchargeNotices(surcharged, ctx([five], () => surcharged, true))).toBe(surcharged);
  });
  it("반사실이 중과가 아니면 싣지 않는다", () => {
    const r = excluded("가");
    expect(withNonResidentSurchargeNotices(r, ctx([five], () => excluded("가"), true))).toBe(r);
  });
  it("잃는 배제 사유가 둘이면 「 · 」로 잇는다(고정 문구가 아니라 실제 사유 detail)", () => {
    const r = withNonResidentSurchargeNotices(excluded("사유 가", "사유 나"), ctx([five], () => surcharged));
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain("「사유 가 · 사유 나」");
  });
  it("엔진 자동 표지(autoId)가 있는 5호는 N2′ 문안", () => {
    const auto = { ...five, taxSpecialExemptionAutoId: "new_99_4_para5" };
    const w = withNonResidentSurchargeNotices(excluded("가"), ctx([auto], () => surcharged)).warnings[0];
    expect(w).toContain("그 감면·특례가 비거주자에게 적용되는지 확인해야 합니다");
    expect(w).not.toContain("조세특례제한법 §99①·§99의2①");
    expect(withNonResidentSurchargeNotices(excluded("가"), ctx([five], () => surcharged)).warnings[0]).toContain("조세특례제한법 §99①·§99의2①");
  });
  it("closeNonResidentSellingRental3ho — 비거주자일 때 양도 주택 행만 · 바뀔 것 없으면 같은 배열 · §98 표지도", () => {
    const other = hh("o", SC, "2014-01-01", ROW3);
    const hs = [sellingRow, other];
    expect(closeNonResidentSellingRental3ho(hs, "selling", false)).toBe(hs);
    const closed = closeNonResidentSellingRental3ho(hs, "selling", true);
    expect([closed[0].isTaxIncentiveRental, closed[1].isTaxIncentiveRental]).toEqual([false, true]);
    expect(closed[1]).toBe(other);
    const plain = [hh("selling", GN, "2015-01-01")];
    expect(closeNonResidentSellingRental3ho(plain, "selling", true)).toBe(plain);
    const a98 = [hh("selling", GN, "2015-01-01", { isTaxSpecialExemption: true, taxSpecialExemptionAutoId: "unsold_98" })];
    expect(closeNonResidentSellingRental3ho(a98, "selling", true)[0]).toMatchObject({ isTaxSpecialExemption: false, taxSpecialExemptionAutoId: undefined });
    const user5 = [hh("selling", GN, "2015-01-01", { isTaxSpecialExemption: true })];
    expect(closeNonResidentSellingRental3ho(user5, "selling", true)).toBe(user5);
  });
  it("nonResidentClosedSelling3ho — 3호가 배제를 세우지 못하는 행(요건 불충족)이면 closed:false · 2호 선언 여부", () => {
    const td = D("2026-11-02");
    expect(nonResidentClosedSelling3ho([sellingRow], "selling", td, true)).toEqual({ closed: true, longTermRentalDeclared: false });
    expect(nonResidentClosedSelling3ho([{ ...sellingRow, isLongTermRental: true }], "selling", td, true)).toEqual({ closed: true, longTermRentalDeclared: true });
    expect(nonResidentClosedSelling3ho([sellingRow], "selling", td, false).closed).toBe(false);
    expect(nonResidentClosedSelling3ho([{ ...sellingRow, rentalStartDate: undefined }], "selling", td, true).closed).toBe(false);
    expect(nonResidentClosedSelling3ho([hh("selling", GN, "2015-01-01")], "selling", td, true).closed).toBe(false);
  });
  it("고지 문장 상수 — ①은 법령명 있는 인용 · ②는 2호 선언 여부로 갈린다", () => {
    expect(NON_RESIDENT_SURCHARGE_NOTICE).toContain(MULTI_HOUSE.TAX_INCENTIVE_RENTAL_RESIDENT_REQUIREMENT);
    expect(nonResidentSelling3hoNotice({ longTermRentalDeclared: false })).toContain("상속증여세과-378");
    expect(nonResidentSelling3hoNotice({ longTermRentalDeclared: true })).not.toContain("등록 장기임대주택");
  });
  it("isSurchargedStage === (decisionStageOf === \"surcharged\") — 신호 격자 전수", () => {
    for (const surchargeType of ["none", "multi_house_2", "multi_house_3plus", "non_business_land"] as const)
      for (const isSurchargeSuspended of [false, true])
        for (const exclusionReasons of [[], [{ type: "tax_special_exemption", detail: "" }]] as never[])
          for (const effectiveHouseCount of [1, 2]) {
            const r = { ...base, surchargeType, isSurchargeSuspended, exclusionReasons, effectiveHouseCount } as MultiHouseSurchargeResult;
            expect(isSurchargedStage(r)).toBe(decisionStageOf(r) === "surcharged");
          }
  });
});
