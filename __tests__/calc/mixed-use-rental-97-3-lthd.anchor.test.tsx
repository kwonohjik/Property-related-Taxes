/**
 * anchor — 겸용주택 × 조특법 §97의3·§97의4: **주택부분(부수토지 포함)** 장기보유특별공제에 특례를 적용한다 (2026-12-25 사용자 결정 「추천대로 구현해」).
 *
 * 종전: 단독 양도는 반영하지 않고 고지만 했고, 함께 양도하면 주택 파트 카드가 일반 엔진을 타서 적용됐다(같은 물건의 세액이 갈림).
 * 근거: 서면-2020-부동산-0826(요건을 갖춘 부분만) · 재산세과-1174·법령해석과-103(겸용주택은 주택부분만). 겸용 × §97의3 정면 해석례는 없다 → 「확인 필요」 고지.
 *
 * 시료 A(화면 경로): 15억 · 2주택 · 2013-01-01 취득 · 2014-01-01 임대 · 기준시가(주택부분) 취득 3억/개시 3.5억/양도 6억 → 임대분 5/6
 *   토지 481,154,772 → 400,962,310×70% + 80,192,462×26% = 280,673,617 + 20,850,040 = 301,523,657
 *   건물  76,984,763 →  64,153,969×70% + 12,830,794×26% =  44,907,778 +  3,336,006 =  48,243,784
 *
 * | # | 주장 |
 * |---|---|
 * | MR-1 | 시료 A 손계산 · 상가분 불변 · 총 납부세액 206,642,163(종전 301,191,000) |
 * | MR-2 | 단독 = 함께 양도 파트 카드(원 단위): 기본 · 취득일 다름 · 표2 12억 초과 · 일반 공제가 큼 · 배율 초과 · §97의4 |
 * | MR-3 | 배율 초과 토지·상가에는 붙지 않는다 |
 * | MR-4 | 채택은 주택 단위 — 일반 공제액이 크면 두 파트 모두 일반 |
 * | MR-5 | §97의4 가산 · 표2 단서 배제 |
 * | MR-6 | 중과·미등기·§155⑳ 거주주택은 적용하지 않고 이유를 알린다 |
 * | MR-7 | 결과 화면·상세명세서·신고서·감면 카드 표시 |
 * | MR-8 | ⑧ — 자산 카드에 남은 기준시가를 인정하지 않는다 · 취득일이 다르면 합계를 묻는다 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/transfer-tax" }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { MixedUseAssetInput, MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { LTHD_FILING_CODE } from "@/components/calc/results/transfer/filing-form-codes";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { Rental97DetailCard } from "@/components/calc/results/transfer/Rental97DetailCard";
import { applyMixedRental97 } from "@/lib/tax-engine/transfer-tax-mixed-use-rental97";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../tax-engine/_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { allIssues, houseRow, redevAptForm, runCalc } from "./_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()); });

// ── 시료 A — 화면 경로 ──
const MIXED = {
  isMixedUseHouse: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999", mixedCommercialLocalStdPrice: "99999999999", residentialFloorArea: "100", nonResidentialFloorArea: "60",
  mixedUseTotalLandArea: "200", buildingFootprintArea: "100", mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "300000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqHousingBuildingStdPrice: "50000000",
  mixedTransferHousingBuildingStdPrice: "100000000", mixedIsMetropolitanArea: true,
};
const FORM_973 = {
  ...getReductionDefault("rental_97_3"), registrationDate: "2014-01-01", rentalStartDate: "2014-01-01", isTaxRegistered: true, taxRegistrationDate: "2014-01-01", rentIncreaseViolationMode: "none",
  hasVacancyOverGrace: false, isNationalHousingScale: true, region: "capital", officialPriceAtStart: "350000000", isPrivateConstructionRental: true, rentalContinuesToTransfer: true,
  stdPriceAtAcquisition: "300000000", stdPriceAtTransfer: "600000000",
};
const formA = (reductions: unknown[], assetOver: Any = {}) =>
  redevAptForm({
    kind: "housing", price: "1500000000", count: "2", houses: [houseRow("b", "2005-03-01", { region: "non_capital", regionCode: "4682025021", officialPrice: "100000000", isApartment: false, acquisitionOrigin: "general" } as never)],
    assetOver: { ...MIXED, acquisitionDate: "2013-01-01", regionCode: "4113510300", residencePeriods: [], residenceInputMode: "interval", reductions, ...assetOver },
    formOver: { transferDate: "2026-03-02", filingDate: "2026-05-31", isOneHousehold: true, residencePeriodMonths: "0" } as never,
  });
const LAND_LTHD = 301_523_657;
const BUILDING_LTHD = 48_243_784;

describe("MR-1 단독 양도 — 화면 입력 → 계산", () => {
  it("주택분에 특례 · 상가분 불변 · 세액", async () => {
    const none = await runCalc(formA([]));
    const r = await runCalc(formA([FORM_973]));
    expect(r.issues.map((i) => i.message)).toEqual([]);
    expect(r.status).toBe(200);
    const [a, b] = [none.result, r.result] as MixedUseGainBreakdown[];
    expect(a.housingPart.longTermDeductionAmount).toBe(145_116_278);
    expect(b.housingPart.partLthd?.land.longTermDeduction).toBe(LAND_LTHD);
    expect(b.housingPart.partLthd?.building.longTermDeduction).toBe(BUILDING_LTHD);
    expect(b.housingPart.longTermDeductionAmount).toBe(349_767_441);
    expect(b.housingPart.incomeAmount).toBe(b.housingPart.proratedTaxableGain - 349_767_441);
    expect(b.commercialPart).toEqual(a.commercialPart);
    expect([a.total.totalPayable, b.total.totalPayable]).toEqual([301_191_000, 206_642_163]);
    expect(b.total.reductionAmount).toBe(0); // 감면세액이 아니라 공제율 특례다
    expect(b.total.reductionDetails?.rental97LthdDetail).toMatchObject({
      isEligible: true, specialApplied: true, mixedUseHousingOnly: true, deductionWithSpecial: 349_767_441, deductionWithoutSpecial: 145_116_278, rentalGainApplied: 465_116_279, nonRentalGainApplied: 93_023_256,
    });
    expect(b.warnings.some((w) => w.includes("반영되지 않았습니다"))).toBe(false);
  });

  it("함께 양도(화면 경로)도 같은 공제액", async () => {
    const f = formA([FORM_973]) as Any;
    const land = { ...makeDefaultAsset(2), assetId: "L", assetKind: "land", landNature: "independent", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "200000000", useEstimatedAcquisition: false, addressJibun: "제주특별자치도 테스트동 9" };
    const r = await runCalc({ ...f, assets: [f.assets[0], land], assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "1700000000" });
    expect(r.status).toBe(200);
    const lt = Object.fromEntries(r.json.data.aggregated.properties.map((p: Any) => [p.propertyId.split("#")[0], p.longTermHoldingDeduction]));
    expect([lt["mu-house-land"], lt["mu-house-bld"]]).toEqual([LAND_LTHD, BUILDING_LTHD]);
    const card = r.json.data.aggregated.properties.find((p: Any) => p.propertyId.startsWith("mu-house-land"));
    expect(card.rental97LthdDetail).toMatchObject({ mixedUseHousingOnly: true, specialApplied: true });
  });
});

// ── 엔진 직접 — 단독 ↔ 파트 카드 ──
const R973 = {
  type: "rental_97_3", registrationDate: D("2014-01-01"), rentalStartDate: D("2014-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-01-01"), isNationalHousingScale: true, region: "capital",
  officialPriceAtStart: 500_000_000, isPrivateConstructionRental: true, rentalContinuesToTransfer: true, stdPriceAtAcquisition: 333_333_333, stdPriceAtTransfer: 872_000_000,
};
const R974 = {
  type: "rental_97_4", registrationDate: D("2014-01-01"), rentalStartDate: D("2014-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-01-01"), rental974Category: "purchase_a",
  officialPriceAtStart: 500_000_000, region: "capital",
};
const TD = D("2026-06-01");
const PRICE = 2_300_000_001;
const asset = (over: Any = {}): MixedUseAssetInput =>
  withIdentityHousingBuildingStd({ ...mixedUseCase14(), landAcquisitionDate: D("2010-01-01"), buildingAcquisitionDate: D("2010-01-01"), residencePeriodYears: 0, isOneHouseExempt: false, ...over } as MixedUseAssetInput);
const single = (over: Any = {}, price = PRICE) => calc(price, TD, asset(over), makeMockRates());

/** 파트 카드를 단건 엔진으로 각각 계산한 결과 — 1세대1주택 여부는 겸용 자산과 같은 사실로 준다. */
function cards(over: Any, price = PRICE): Record<string, Any> {
  const a = asset(over);
  const one = over.isOneHouseExempt === true;
  const base = {
    ...baseTransferInput({
      propertyType: "housing", transferPrice: price, transferDate: TD, acquisitionPrice: 0, expenses: 0, acquisitionDate: a.buildingAcquisitionDate, reductions: a.reductions,
      isOneHousehold: one, householdHousingCount: one ? 1 : 2, residencePeriodMonths: a.residencePeriodYears * 12, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    } as never),
    propertyId: "x", propertyLabel: "겸용",
  } as unknown as TransferTaxItemInput;
  const list = buildMixedUsePartCards(base, a, price, TD, makeMockRates(), "x", "겸용");
  return Object.fromEntries(list.map((c) => [c.propertyId.split("#")[0], calculateTransferTax(c as never, makeMockRates()) as Any]));
}

describe("MR-2 단독 양도 = 함께 양도 파트 카드 (원 단위)", () => {
  it.each([
    ["§97의3 기본", { reductions: [R973] }],
    ["토지를 먼저 취득하고 신축 즉시 임대", { landAcquisitionDate: D("2003-01-01"), buildingAcquisitionDate: D("2014-01-01"), reductions: [R973] }],
    ["§97의4", { reductions: [R974] }],
    ["배율 초과 부수토지", { totalLandArea: 1000, reductions: [R973] }],
    ["1세대1주택 표2 · 12억 초과(거주 3년)", { isOneHouseExempt: true, residencePeriodYears: 3, reductions: [R973] }, 4_000_000_001],
  ] as [string, Any, number?][])("%s", (_n, over, price = PRICE) => {
    const s = single(over, price);
    const p = s.housingPart.partLthd!;
    const c = cards(over, price);
    expect(s.total.reductionDetails?.rental97LthdDetail?.isEligible).toBe(true);
    expect(p.land.rental97Lthd).toBeDefined();
    expect([c["mu-house-land"].longTermHoldingDeduction, c["mu-house-bld"].longTermHoldingDeduction]).toEqual([p.land.longTermDeduction, p.building.longTermDeduction]);
    expect(p.land.holdingDeductionAmount + p.land.residenceDeductionAmount).toBe(p.land.longTermDeduction);
    expect(p.building.holdingDeductionAmount + p.building.residenceDeductionAmount).toBe(p.building.longTermDeduction);
    expect(s.housingPart.longTermDeductionAmount).toBe(p.land.longTermDeduction + p.building.longTermDeduction);
  });
});

describe("MR-2b 임대개시일이 두 취득일 사이", () => {
  it("건물 2010 · 임대 2014 · 토지 2016 — 단독·카드 모두 같은 사유로 적용하지 않는다", () => {
    const over = { buildingAcquisitionDate: D("2010-01-01"), landAcquisitionDate: D("2016-01-01"), reductions: [R973] };
    const s = single(over);
    const c = cards(over);
    const d = s.total.reductionDetails?.rental97LthdDetail as Any;
    expect(d.isEligible).toBe(false);
    for (const [id, part] of [["mu-house-land", "land"], ["mu-house-bld", "building"]] as const) {
      expect(c[id].rental97LthdDetail.ineligibleReasons, id).toEqual(d.ineligibleReasons);
      expect(c[id].longTermHoldingDeduction, id).toBe(s.housingPart.partLthd![part].longTermDeduction);
    }
  });
});

describe("MR-3 상가·배율 초과 토지에는 붙지 않는다", () => {
  it("배율 초과 — 비사업용 토지분·상가분은 특례 선택 전과 같다", () => {
    const a = single({ totalLandArea: 1000 });
    const b = single({ totalLandArea: 1000, reductions: [R973] });
    expect(a.nonBusinessLandPart).toBeTruthy();
    expect(b.nonBusinessLandPart).toEqual(a.nonBusinessLandPart);
    expect(b.commercialPart).toEqual(a.commercialPart);
    expect(b.housingPart.longTermDeductionAmount).toBeGreaterThan(a.housingPart.longTermDeductionAmount);
    const c = cards({ totalLandArea: 1000, reductions: [R973] });
    for (const [id, x] of Object.entries(c)) if (!id.startsWith("mu-house-")) expect(x.rental97LthdDetail, id).toBeUndefined();
  });
});

describe("MR-4 채택은 주택 단위", () => {
  const OVER = { isOneHouseExempt: true, residencePeriodYears: 12, reductions: [R973] };
  it("표2 80%가 더 크면 두 파트 모두 일반 공제 — 단독·카드 같다", () => {
    const none = single({ ...OVER, reductions: [] }, 4_000_000_001);
    const s = single(OVER, 4_000_000_001);
    expect(s.housingPart).toEqual(none.housingPart);
    expect(s.total.reductionDetails?.rental97LthdDetail).toMatchObject({ isEligible: true, specialApplied: false });
    const c = cards(OVER, 4_000_000_001);
    expect([c["mu-house-land"].longTermHoldingDeduction, c["mu-house-bld"].longTermHoldingDeduction]).toEqual([
      s.housingPart.partLthd!.land.longTermDeduction, s.housingPart.partLthd!.building.longTermDeduction,
    ]);
  });

  it("한 파트만 특례가 커도 카드의 「미적용」 문구는 주택 합계로 적는다", () => {
    // 토지 14년(일반 40%) · 건물 26년(80%) — 토지만 보면 특례가 크지만 합계는 일반이 크다
    const over = { ...OVER, landAcquisitionDate: D("2012-01-01"), buildingAcquisitionDate: D("2000-01-01"), residencePeriodYears: 10, landHoldingResidencePeriodYears: 0 };
    const c = cards(over, 4_000_000_001);
    const d = c["mu-house-land"].rental97LthdDetail;
    expect(d.deductionWithSpecial).toBeGreaterThan(d.deductionWithoutSpecial);
    expect(d).toMatchObject({ specialApplied: false, houseComparison: { deductionWithSpecial: 523_432_671, deductionWithoutSpecial: 539_522_037 } });
    const t = render(<Rental97DetailCard detail={d} effectLabel="x" calculatedTax={0} />).container.querySelector('[data-testid="rental973-special-not-applied"]')!.textContent;
    expect(t).toContain("토지·건물을 합한 일반 장기보유특별공제액(539,522,037");
    expect(t).toContain("523,432,671");
  });

  it("파트끼리 유리한 쪽이 갈려도 합계로 정한다", () => {
    // 임대분 비율을 1/2로 두고 토지 일반율 60%(특례 65% 유리) · 건물 일반율 80%(특례 75% 불리)
    const part = (taxableGain: number, rate: number) => ({
      taxableGain, longTermRate: rate, longTermDeduction: taxableGain * rate, holdingYears: 10, holdingDeductionRate: rate, residenceDeductionRate: 0,
      holdingDeductionAmount: taxableGain * rate, residenceDeductionAmount: 0,
    });
    const run = (landGain: number, bldGain: number) => {
      const land = part(landGain, 0.6);
      const building = part(bldGain, 0.8);
      const housingPart = { partLthd: { land, building }, longTermDeductionTable: 2, proratedTaxableGain: landGain + bldGain, longTermDeductionAmount: land.longTermDeduction + building.longTermDeduction } as Any;
      const a = asset({ reductions: [{ ...R973, rentalStartDate: D("2016-01-01"), registrationDate: D("2016-01-01"), taxRegistrationDate: D("2016-01-01"), officialPriceAtStart: 500_000_000, stdPriceAtAcquisition: 400_000_000, stdPriceAtTransfer: 600_000_000 }] });
      return applyMixedRental97({ asset: a, transferDate: TD, housingPart, lthdExcluded: false, isRentalResidence: false });
    };
    const win = run(100_000_000, 40_000_000); // +5,000,000 − 2,000,000 → 특례
    expect(win.detail).toMatchObject({ specialApplied: true, deductionWithSpecial: 95_000_000, deductionWithoutSpecial: 92_000_000 });
    expect([win.housingPart.partLthd!.land.longTermDeduction, win.housingPart.partLthd!.building.longTermDeduction]).toEqual([65_000_000, 30_000_000]);
    const lose = run(40_000_000, 100_000_000); // +2,000,000 − 5,000,000 → 일반
    expect(lose.detail).toMatchObject({ specialApplied: false, deductionApplied: 104_000_000 });
    expect(lose.housingPart.longTermDeductionAmount).toBe(104_000_000);
  });
});

describe("MR-5 §97의4", () => {
  it("표1 30% + 추가 10%(임대 10년 이상) — 파트마다 절사", () => {
    const none = single();
    const s = single({ reductions: [R974] });
    const p = s.housingPart.partLthd!;
    const rate = p.land.rental97Lthd!.rate;
    expect(p.land.rental97Lthd).toEqual({ kind: "additional", rate });
    expect(rate).toBe(0.1);
    // 40% = 2/5 — BigInt 독립 도출
    const f = (g: number) => Number((BigInt(g) * 2n) / 5n);
    expect([p.land.longTermDeduction, p.building.longTermDeduction]).toEqual([f(p.land.taxableGain), f(p.building.taxableGain)]);
    expect(s.commercialPart).toEqual(none.commercialPart);
  });

  it("표2 대상이면 가산하지 않는다(§97의4① 단서)", () => {
    const over = { isOneHouseExempt: true, residencePeriodYears: 3 };
    const none = single(over, 4_000_000_001);
    const s = single({ ...over, reductions: [R974] }, 4_000_000_001);
    expect(s.housingPart).toEqual(none.housingPart);
    expect(s.total.reductionDetails?.rental97LthdDetail).toMatchObject({ isEligible: false });
  });
});

describe("MR-6 적용하지 않는 경우 — 이유를 알린다", () => {
  const NOT_APPLIED = "이 계산에 반영되지 않았습니다";
  const housingPart = single().housingPart;
  const call = (o: Any) => applyMixedRental97({ asset: asset({ reductions: [R973] }), transferDate: TD, housingPart, lthdExcluded: false, isRentalResidence: false, ...o });
  it("§155⑳ 거주주택 · 장특 배제 자산 — 값 불변 + 고지", () => {
    for (const [o, word] of [[{ isRentalResidence: true }, "거주주택"], [{ lthdExcluded: true }, "§95② 괄호"]] as const) {
      const r = call(o);
      expect(r.housingPart).toBe(housingPart);
      expect(r.detail).toBeUndefined();
      expect(r.notice).toContain(NOT_APPLIED);
      expect(r.notice).toContain(word);
    }
  });

  it("미등기 — 장특 0 · 결과 경고에 실린다", () => {
    const s = single({ isUnregistered: true, reductions: [R973] });
    expect(s.housingPart.longTermDeductionAmount).toBe(0);
    expect(s.warnings.some((w) => w.includes(NOT_APPLIED))).toBe(true);
  });

  it("함께 양도 — 같은 사유가 결과 경고에 실린다(미등기)", async () => {
    const f = { ...formA([FORM_973]), isUnregistered: true } as Any;
    const land = { ...makeDefaultAsset(2), assetId: "L", assetKind: "land", landNature: "independent", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "200000000", useEstimatedAcquisition: false, addressJibun: "제주특별자치도 테스트동 9" };
    const r = await runCalc({ ...f, assets: [f.assets[0], land], assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "1700000000" });
    expect(r.status).toBe(200);
    expect(r.json.data.aggregated.warnings.filter((w: string) => w.includes(NOT_APPLIED) && w.includes("§97의3"))).toHaveLength(1);
  });

  it("비과세·미선택 — 고지 없음", () => {
    expect(single({ isOneHouseExempt: true, reductions: [R973] }, 1_000_000_000).warnings.some((w) => w.includes(NOT_APPLIED))).toBe(false);
    expect(single().warnings.some((w) => w.includes(NOT_APPLIED))).toBe(false);
  });
});

describe("MR-7 결과 표시", () => {
  it("결과 화면 · 상세명세서 · 신고서 · 감면 카드", async () => {
    const f = formA([FORM_973]);
    const b = (await runCalc(f)).result as MixedUseGainBreakdown;
    const text = render(<MixedUseResultCard breakdown={b} formData={f} />).container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("토지 임대분 70.00% + 그 밖 표1 26.00%");
    expect(text).toContain("400,962,310 × 70%");
    expect(text).toContain("80,192,462 × 26%");
    expect(text).not.toContain("481,154,772 × 26%");
    const res = mixedUseToFilingResult(b);
    const items = buildStatementItems(res, f, f.assets[0], undefined, undefined);
    const dump = [...items.values()].map((i) => `${i.formula ?? ""} ${i.legalBasis ?? ""}`).join("\n");
    expect(dump).toContain("400,962,310 × 70%");
    expect(dump).toContain("§97의3");
    expect(dump).not.toContain("481,154,772 × 26%");
    const rows = buildRows(res, deriveColumns(res).mode, f, f.assets[0]);
    const code = rows.find((r) => r.label.includes("장기보유특별공제 코드"))!.values as Any;
    expect([code.housingLand, code.housingBuilding]).toEqual([LTHD_FILING_CODE.rental_97_3, LTHD_FILING_CODE.rental_97_3]);
    for (const col of ["commercialLand", "commercialBuilding", "total"]) expect(code[col] ?? null, col).toBeNull();
    const card = render(<Rental97DetailCard detail={b.total.reductionDetails!.rental97LthdDetail!} effectLabel="장기보유특별공제 70%" calculatedTax={0} />);
    expect(card.container.querySelector('[data-testid="rental97-mixed-housing-only"]')?.textContent).toContain("확인이 필요합니다");
  });
});

describe("MR-7b 신고서 코드 — 장특 전체 배제(03)는 종전대로 합계 열", () => {
  it("미등기 겸용", () => {
    const res = mixedUseToFilingResult(single({ isUnregistered: true }));
    const code = buildRows(res, deriveColumns(res).mode).find((r) => r.label.includes("장기보유특별공제 코드"))!.values as Any;
    expect(code.total).toBe(LTHD_FILING_CODE.excluded);
    expect(code.housingLand ?? null).toBeNull();
  });
});

describe("MR-8 ⑧ 입력 검증", () => {
  const msgs = (f: Any) => allIssues(f).map((i: Any) => (typeof i === "string" ? i : i.message));
  it("감면 카드 기준시가가 비면 자산 카드에 남은 값이 있어도 막는다", () => {
    const m = msgs(formA([{ ...FORM_973, stdPriceAtAcquisition: "", stdPriceAtTransfer: "" }], { standardPriceAtAcq: "300000000", standardPriceAtTransfer: "600000000" }));
    expect(m.some((x: string) => x.includes("주택부분과 그 부수토지의 기준시가"))).toBe(true);
    expect(msgs(formA([FORM_973]))).toEqual([]);
  });

  it("토지를 먼저 취득했으면 건물 취득일과 임대개시일이 같아도 합계 기준시가를 묻는다", () => {
    const over = { acquisitionDate: "2014-01-01", landAcquisitionDate: "2010-01-01" };
    const m = msgs(formA([{ ...FORM_973, stdPriceAtAcquisition: "" }], over));
    expect(m.some((x: string) => x.includes("토지는 토지 취득일, 건물은 건물 취득일"))).toBe(true);
  });
});
