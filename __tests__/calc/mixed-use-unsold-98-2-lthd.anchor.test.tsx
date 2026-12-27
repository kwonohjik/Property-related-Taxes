/**
 * anchor — 겸용주택 × 조특법 §98의2(지방 미분양주택): **주택부분(부수토지 포함)** 장특 표2 보유기간별 공제율·기본세율 (2026-12-25 사용자 결정).
 *
 * 종전: 단독 양도는 반영하지 않고 고지만 했고, 함께 양도하면 주택 파트 카드가 일반 엔진 STEP 4.05를 타서 적용됐다(같은 물건의 공제액이 갈림).
 *
 * | # | 주장 |
 * |---|---|
 * | MU-1 | 단독 = 함께 양도 파트 카드(원 단위) — 보유연수 같음·다름·배율 초과·3년 미만 토지 |
 * | MU-2 | 40%·28% 독립 계산 · 상가·비사업용 토지 불변 |
 * | MU-3 | 1세대1주택 표2 대상은 표2(보유+거주) 유지 — ①은 「본문」만 배제 |
 * | MU-4 | 요건 불성립·상속 취득·미등기는 적용하지 않고 사유가 남는다 |
 * | MU-5 | ①2호 — 주택분에만 단기세율을 배제한다 |
 * | MU-6 | 화면 경로: 결과 화면·상세명세서·신고서 코드·감면 카드 |
 * | MU-7 | 함께 양도(화면 경로): 같은 공제액 · 적용 범위 고지 |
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
import { mixedReductionSurchargeExclusionNotice } from "@/lib/tax-engine/transfer-tax-mixed-use-reduction-surcharge";
import type { MixedUseAssetInput, MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { LTHD_FILING_CODE } from "@/components/calc/results/transfer/filing-form-codes";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../tax-engine/_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { houseRow, redevAptForm, runCalc } from "./_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()); });

const R982 = { type: "unsold_98_2", contractDate982: D("2009-06-01"), isResident982: true, isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
const TD = D("2026-06-01");
const PRICE = 2_300_000_001;
const SCOPE = "겸용주택의 주택부분과 그 부수토지에만 적용";
const asset = (over: Any = {}): MixedUseAssetInput =>
  withIdentityHousingBuildingStd({ ...mixedUseCase14(), landAcquisitionDate: D("2010-01-01"), buildingAcquisitionDate: D("2010-01-01"), residencePeriodYears: 0, isOneHouseExempt: false, ...over } as MixedUseAssetInput);
const single = (over: Any = {}, price = PRICE) => calc(price, TD, asset(over), makeMockRates());
function cardInputs(over: Any, price = PRICE): TransferTaxItemInput[] {
  const a = asset(over);
  const one = over.isOneHouseExempt === true;
  const base = {
    ...baseTransferInput({
      propertyType: "housing", transferPrice: price, transferDate: TD, acquisitionPrice: 0, expenses: 0, acquisitionDate: a.buildingAcquisitionDate, reductions: a.reductions, acquisitionCause: a.acquisitionCause,
      isOneHousehold: one, householdHousingCount: one ? 1 : 2, residencePeriodMonths: a.residencePeriodYears * 12, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    } as never),
    propertyId: "x", propertyLabel: "겸용",
  } as unknown as TransferTaxItemInput;
  return buildMixedUsePartCards(base, a, price, TD, makeMockRates(), "x", "겸용");
}
function cards(over: Any, price = PRICE): Record<string, Any> {
  return Object.fromEntries(cardInputs(over, price).map((c) => [c.propertyId.split("#")[0], calculateTransferTax(c as never, makeMockRates()) as Any]));
}

describe("MU-1 단독 양도 = 함께 양도 파트 카드 (원 단위)", () => {
  it.each([
    ["기본", {}],
    ["토지를 먼저 취득", { landAcquisitionDate: D("2003-01-01"), buildingAcquisitionDate: D("2019-01-01") }],
    ["토지를 나중에 취득", { landAcquisitionDate: D("2020-01-01") }],
    ["토지 보유 3년 미만", { landAcquisitionDate: D("2024-01-01") }],
    ["배율 초과 부수토지", { totalLandArea: 1000 }],
    ["1세대1주택 표2 · 12억 초과", { isOneHouseExempt: true, residencePeriodYears: 3 }, 4_000_000_001],
    ["1세대1주택 표1(거주 1년) · 12억 초과", { isOneHouseExempt: true, residencePeriodYears: 1 }, 4_000_000_001],
  ] as [string, Any, number?][])("%s", (_n, o, price = PRICE) => {
    const over = { ...o, reductions: [R982] };
    const s = single(over, price);
    const p = s.housingPart.partLthd!;
    const c = cards(over, price);
    expect([c["mu-house-land"].longTermHoldingDeduction, c["mu-house-bld"].longTermHoldingDeduction]).toEqual([p.land.longTermDeduction, p.building.longTermDeduction]);
    const d = s.total.reductionDetails!.unsold982Detail!;
    expect(d.isEligible).toBe(true);
    expect(d.lthd982Echo!.outcome).toBe(c["mu-house-land"].unsold982Detail.lthd982Echo.outcome);
    expect(d.lthd982Echo!.appliedDeduction).toBe(s.housingPart.longTermDeductionAmount);
    expect(p.land.longTermDeduction + p.building.longTermDeduction).toBe(s.housingPart.longTermDeductionAmount);
    expect(s.housingPart.incomeAmount).toBe(s.housingPart.proratedTaxableGain - s.housingPart.longTermDeductionAmount);
    for (const [id, x] of Object.entries(c)) if (!id.startsWith("mu-house-")) expect(x.unsold982Detail, id).toBeUndefined();
  });
});

describe("MU-2 독립 계산", () => {
  const pct = (g: number, n: number) => Number((BigInt(g) * BigInt(n)) / 100n);
  it("보유 16년 40% · 토지 23년 40%·건물 7년 28% — 상가·비사업용 토지는 선택 전과 같다", () => {
    const none = single({ totalLandArea: 1000 });
    const s = single({ totalLandArea: 1000, reductions: [R982] });
    const p = s.housingPart.partLthd!;
    expect([p.land.longTermDeduction, p.building.longTermDeduction]).toEqual([pct(p.land.taxableGain, 40), pct(p.building.taxableGain, 40)]);
    expect(none.housingPart.longTermDeductionAmount).toBeLessThan(s.housingPart.longTermDeductionAmount);
    expect(s.commercialPart).toEqual(none.commercialPart);
    expect(s.nonBusinessLandPart).toEqual(none.nonBusinessLandPart);
    const q = single({ landAcquisitionDate: D("2003-01-01"), buildingAcquisitionDate: D("2019-01-01"), reductions: [R982] });
    const r = q.housingPart.partLthd!;
    expect([r.land.longTermDeduction, r.building.longTermDeduction]).toEqual([pct(r.land.taxableGain, 40), pct(r.building.taxableGain, 28)]);
    expect(q.total.reductionDetails!.unsold982Detail!.formulaSteps[0].formula).toContain("토지 40%·건물 28%");
  });
});

describe("MU-3 1세대1주택 표2 유지", () => {
  it("거주 3년 — 주택분은 특례 선택 전과 같고 이유를 적는다", () => {
    const over = { isOneHouseExempt: true, residencePeriodYears: 3 };
    const s = single({ ...over, reductions: [R982] }, 4_000_000_001);
    expect(s.housingPart).toEqual(single(over, 4_000_000_001).housingPart);
    expect(s.total.reductionDetails!.unsold982Detail!.lthd982Echo!.outcome).toBe("one_house_table2_kept");
    // 공제액이 그대로라 적용 범위 고지가 없다 — 함께 양도 §155⑳ 카드의 「반영되지 않았습니다」와 부딪치지 않는다
    expect(s.warnings.some((w) => w.includes(SCOPE))).toBe(false);
  });
});

describe("MU-4 적용하지 않는 경우", () => {
  const none = single().housingPart;
  it("요건 불성립(계약일 현재 입주) — 값 불변 · 사유 카드", () => {
    const s = single({ reductions: [{ ...R982, occupiedAtContract982: "yes" }] });
    expect(s.housingPart).toEqual(none);
    expect(s.total.reductionDetails!.unsold982Detail!.ineligibleReasons.map((r) => r.code)).toEqual(["OCCUPIED_AT_CONTRACT"]);
    expect(s.warnings.some((w) => w.includes(SCOPE))).toBe(false);
  });
  it("상속 취득 — 카드와 같이 적용하지 않고 사유를 고지", () => {
    const over = { reductions: [R982], acquisitionCause: "inheritance" };
    const s = single(over);
    expect(s.housingPart).toEqual(single({ acquisitionCause: "inheritance" }).housingPart);
    expect(s.total.reductionDetails?.unsold982Detail).toBeUndefined();
    expect(s.warnings.some((w) => w.includes("§98의2"))).toBe(true);
  });
  it("미등기 — 장특 0 · 미선택 — 고지 없음", () => {
    const s = single({ isUnregistered: true, reductions: [R982] });
    expect(s.housingPart.longTermDeductionAmount).toBe(0);
    expect(s.total.reductionDetails?.unsold982Detail).toBeUndefined();
    expect(single().warnings.some((w) => w.includes("§98의2"))).toBe(false);
  });
});

describe("MU-4b 주택으로 보는 상가 카드 · 중과 배제 고지", () => {
  it("§154③ 본문(건물 전체 주택)이라 주택 카드가 된 상가 카드에는 싣지 않는다", () => {
    const list = cardInputs({ isOneHouseExempt: true, residencePeriodYears: 3, residentialFloorArea: 300, nonResidentialFloorArea: 100, reductions: [R982] }, 1_100_000_000);
    const comm = list.filter((c) => c.propertyId.startsWith("mu-comm-") && c.propertyType === "housing");
    expect(comm.length).toBeGreaterThan(0);
    for (const c of list) expect((c.reductions ?? []).some((r) => r.type === "unsold_98_2"), c.propertyId).toBe(c.propertyId.startsWith("mu-house-"));
  });
  it("중과 배제 고지가 「중과 배제만 적용된 결과」라고 적지 않는다", () => {
    const of = (appliedId: Any) => mixedReductionSurchargeExclusionNotice({ excluded: true, appliedId, legalBasis: "x" });
    expect(of("unsold_98_2")).not.toContain("중과 배제만 적용된 결과");
    expect(of("unsold_98")).toContain("중과 배제만 적용된 결과");
  });
});

describe("MU-8 배율 초과 부수토지 — 표1 유지 · 확인 안내(사용자 결정 2026-12-25)", () => {
  const EXCESS = "주택 부수토지 배율을 넘는 토지에는";
  const count = (s: { warnings: string[] }) => s.warnings.filter((w) => w.includes(EXCESS)).length;
  it("초과분이 있을 때만 1건 — 1세대1주택 표2 유지·전액 비과세에도 안내하고 공제액은 그대로", () => {
    const cases: [Any, number?][] = [[{}], [{ isOneHouseExempt: true, residencePeriodYears: 3 }, 4_000_000_001], [{ isOneHouseExempt: true, residencePeriodYears: 3 }, 1_100_000_000]];
    for (const [over, price = PRICE] of cases) {
      const label = JSON.stringify(over) + price;
      const s = single({ ...over, totalLandArea: 1000, reductions: [R982] }, price);
      expect(count(s), label).toBe(1);
      expect(s.nonBusinessLandPart, label).toEqual(single({ ...over, totalLandArea: 1000 }, price).nonBusinessLandPart);
      expect(count(single({ ...over, reductions: [R982] }, price)), label).toBe(0);
      expect(count(single({ ...over, totalLandArea: 1000 }, price)), label).toBe(0);
    }
    expect(single({ totalLandArea: 1000, reductions: [R982] }).warnings.find((w) => w.includes(EXCESS))).toContain("재산세과-861");
    expect(count(single({ totalLandArea: 1000, reductions: [{ ...R982, occupiedAtContract982: "yes" }] }))).toBe(0);
  });
});

describe("MU-5 ①2호 — 단기세율 배제", () => {
  it("2010년 계약 · 2025년 취득(보유 1년) — 주택분만 기본세율", () => {
    const short = { landAcquisitionDate: D("2025-01-01"), buildingAcquisitionDate: D("2025-01-01") };
    const none = single(short);
    const s = single({ ...short, reductions: [R982] });
    expect(s.housingPart.longTermDeductionAmount).toBe(0);
    expect(s.total.taxBase).toBe(none.total.taxBase);
    expect(s.total.transferTax).toBeLessThan(none.total.transferTax);
    const c = cards({ ...short, reductions: [R982] });
    expect(c["mu-house-bld"].appliedRate).toBeLessThan(0.6); // 카드(일반 엔진)도 60%를 쓰지 않는다
    expect(c["mu-comm-bld"].appliedRate).toBe(cards(short)["mu-comm-bld"].appliedRate);
  });
});

const MIXED = {
  isMixedUseHouse: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999", mixedCommercialLocalStdPrice: "99999999999", residentialFloorArea: "100", nonResidentialFloorArea: "60",
  mixedUseTotalLandArea: "200", buildingFootprintArea: "100", mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedAcqHousingPrice: "300000000", mixedAcqLandPricePerSqm: "2500000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqHousingBuildingStdPrice: "50000000",
  mixedTransferHousingBuildingStdPrice: "100000000", mixedIsMetropolitanArea: false,
};
const FORM_982 = { ...getReductionDefault("unsold_98_2"), contractDate982: "2009-06-01", isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
const form = (reductions: unknown[]) =>
  redevAptForm({
    kind: "housing", price: "1500000000", count: "2", houses: [houseRow("b", "2005-03-01", { region: "non_capital", regionCode: "4682025021", officialPrice: "100000000", isApartment: false, acquisitionOrigin: "general" } as never)],
    assetOver: { ...MIXED, acquisitionDate: "2010-01-01", regionCode: "4682025021", residencePeriods: [], residenceInputMode: "interval", reductions },
    formOver: { transferDate: "2026-03-02", filingDate: "2026-05-31", isOneHousehold: true, residencePeriodMonths: "0" } as never,
  });
// 토지 481,154,772 × 40% = 192,461,908 · 건물 76,984,763 × 40% = 30,793,905
const LAND = 192_461_908;
const BUILDING = 30_793_905;

describe("MU-6 화면 경로", () => {
  it("계산·결과 화면·명세서·신고서·감면 카드", async () => {
    const f = form([FORM_982]);
    const r = await runCalc(f);
    expect(r.issues.map((i) => i.message)).toEqual([]);
    const b = r.result as MixedUseGainBreakdown;
    expect([b.housingPart.partLthd!.land.longTermDeduction, b.housingPart.partLthd!.building.longTermDeduction]).toEqual([LAND, BUILDING]);
    expect(b.warnings.filter((w) => w.includes(SCOPE))).toHaveLength(1);
    expect(b.warnings.some((w) => w.includes("반영되지 않았습니다"))).toBe(false);
    const text = render(<MixedUseResultCard breakdown={b} formData={f} />).container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("토지 표2 보유기간별 40.00% · 건물 표2 보유기간별 40.00%");
    expect(text).toContain("(조특법 §98의2①1호 특례)");
    expect(text).toContain("미적용 (전액 과세 + 주택분 조특법 §98의2 표2 보유기간별 공제)");
    expect(text).toContain("특칙 적용 — 장특 표2 보유기간별 공제율·기본세율");
    const res = mixedUseToFilingResult(b);
    const items = buildStatementItems(res, f, f.assets[0], undefined, undefined);
    expect(items.get("ltHousingPart")).toMatchObject({ value: LAND + BUILDING });
    expect(items.get("ltHousingPart")!.formula).toContain("481,154,772 × 표2 [보유기간별 16년 40%] = 192,461,908");
    expect(items.get("ltHousingPart")!.legalBasis).toContain("§98의2①");
    expect(items.get("ltHousingResidence")!.formula).toContain("§98의2");
    const rows = buildRows(res, deriveColumns(res).mode, f, f.assets[0]);
    const code = rows.find((x) => x.label.includes("장기보유특별공제 코드"))!.values as Any;
    expect([code.housingLand, code.housingBuilding]).toEqual([LTHD_FILING_CODE.unsold_98_2, LTHD_FILING_CODE.unsold_98_2]);
    for (const col of ["commercialLand", "commercialBuilding", "total"]) expect(code[col] ?? null, col).toBeNull();
  });
});

describe("MU-7 함께 양도 화면 경로", () => {
  it("같은 공제액 · 적용 범위 고지", async () => {
    const f = form([FORM_982]) as Any;
    const land = { ...makeDefaultAsset(2), assetId: "L", assetKind: "land", landNature: "independent", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "200000000", useEstimatedAcquisition: false, addressJibun: "제주특별자치도 테스트동 9" };
    const r = await runCalc({ ...f, assets: [f.assets[0], land], assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "1700000000" });
    expect(r.status).toBe(200);
    const agg = r.json.data.aggregated;
    const lt = Object.fromEntries(agg.properties.map((p: Any) => [p.propertyId.split("#")[0], p.longTermHoldingDeduction]));
    expect([lt["mu-house-land"], lt["mu-house-bld"]]).toEqual([LAND, BUILDING]);
    expect(agg.warnings.filter((w: string) => w.includes(SCOPE))).toHaveLength(1);
  });
});
