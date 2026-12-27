/**
 * anchor — 겸용주택 × 조특법 §98의3·5·6·7·8: 주택 부수토지 **배율 초과분**도 차감 대상(사용자 결정 2026-12-25 · Q-3 A).
 * 계획서: docs/00-pm/housing-reduction-excess-land.plan.md
 *
 * | # | 주장 |
 * |---|---|
 * | MX-1 | 차감 기초 = 주택분 + 주택 부수토지 초과분 · 소득 비례로 각 파트에서 뺀다 · 상가분은 그대로 |
 * | MX-2 | 단독 양도 = 함께 양도 파트 카드 합산(차감액·산출세액) |
 * | MX-3 | §99·§99의3은 주택분만(기존 결정) · 초과분이 없으면 종전 값 |
 * | MX-5 | 세율 특칙(§98의3④·§98의5③·§98의6③ 각 2호): 주택분만 기본세율 — 토지를 양도 전 2년 안에 취득해도 단독 = 함께 양도 |
 * | MX-4 | 비사업용 토지 파트에 섞인 상가 토지 몫은 차감하지 않는다 |
 */
import { describe, it, expect } from "vitest";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { excessLandIncludedNotice } from "@/lib/tax-engine/transfer-reductions/excess-land-scope";
import { applyMixedIncomeDeduction, mixedHousingExcessLandIncome, mixedRateSpecialNotice } from "@/lib/tax-engine/transfer-tax-mixed-use-income-deduction";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../tax-engine/_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const TD = D("2026-06-01");
const PRICE = 2_300_000_001;
const std = (k: string) => ({ [`standardPriceAtAcquisition${k}`]: 200_000_000, [`standardPriceAt5Years${k}`]: 300_000_000, [`standardPriceAtTransfer${k}`]: 500_000_000 });
const R983 = {
  type: "unsold_98_3", residencyType983: "resident", houseType983: "purchased", contractDate983: D("2009-06-15"), isOutsideSeoulNotDesignated983: true, isOverconcentration983: false,
  isUnsoldConfirmed983: true, isFirstContract983: true, isNotOccupiedAtContract983: true, isNotRecontract983: true, ...std("983"),
};
const BIG = { totalLandArea: 1000 };
const asset = (over: Any = {}): MixedUseAssetInput =>
  withIdentityHousingBuildingStd({ ...mixedUseCase14(), landAcquisitionDate: D("2010-01-01"), buildingAcquisitionDate: D("2010-01-01"), residencePeriodYears: 0, isOneHouseExempt: false, ...over } as MixedUseAssetInput);
const single = (over: Any = {}, price = PRICE): Any => calc(price, TD, asset(over), makeMockRates());
function bundled(over: Any = {}, price = PRICE) {
  const a = asset(over);
  const one = over.isOneHouseExempt === true;
  const base = {
    ...baseTransferInput({
      propertyType: "housing", transferPrice: price, transferDate: TD, acquisitionPrice: 0, expenses: 0, acquisitionDate: a.buildingAcquisitionDate, reductions: a.reductions, isOneHousehold: one,
      householdHousingCount: one ? 1 : 2, residencePeriodMonths: a.residencePeriodYears * 12, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    } as never),
    propertyId: "x", propertyLabel: "겸용",
  };
  const notices: string[] = [];
  const cards = buildMixedUsePartCards(base as never, a, price, TD, makeMockRates(), "x", "겸용", undefined, (n) => notices.push(...n));
  const result: Any = calculateTransferTaxAggregate({ taxYear: 2026, properties: cards, annualBasicDeductionUsed: 0 } as never, makeMockRates());
  const of = (id: string): Any => result.properties.find((p: Any) => p.propertyId.startsWith(`${id}#`));
  return { cards, notices, result, of, cut: result.properties.reduce((s: number, p: Any) => s + (p.incomeDeductionReducible ?? 0), 0) as number };
}
const NOTICE = excessLandIncludedNotice("unsold_98_3");

describe("MX-1 차감 기초", () => {
  it("주택분 27,057,632 + 초과분 63,147,000 = 90,204,632의 1/3 = 30,068,210 (종전 9,019,210)", () => {
    const none = single(BIG);
    const r = single({ ...BIG, reductions: [R983] });
    expect([r.housingPart.incomeAmount, r.nonBusinessLandPart.incomeAmount]).toEqual([27_057_632, 63_147_000]);
    expect(r.total.incomeDeduction).toMatchObject({ appliedId: "unsold_98_3", reducibleIncome: 30_068_210, excessLandReducible: 21_048_999 });
    expect(r.total.aggregateIncome).toBe(none.total.aggregateIncome - 30_068_210);
    expect(r.commercialPart).toEqual(none.commercialPart);
    expect([none.total.totalPayable, r.total.totalPayable]).toEqual([365_489_361, 351_597_848]);
    expect(r.warnings.filter((w: string) => w === NOTICE)).toHaveLength(1);
    expect(r.steps.find((s: Any) => s.id === "income-deduction-new-housing")).toMatchObject({
      title: "§98의3 미분양주택 과세특례 — 양도소득금액 차감 (주택분·배율 초과 부수토지)", values: [{ label: "양도소득금액 90,204,632 - 감면 양도소득금액 30,068,210 = 60,136,422" }],
    });
  });
  it("1세대1주택 비과세 — 초과분만 과세되면 그 소득에서 차감한다", () => {
    const high = single({ ...BIG, isOneHouseExempt: true, residencePeriodYears: 3, reductions: [R983] });
    expect(high.housingPart.incomeAmount).toBe(0);
    expect(high.total.incomeDeduction).toMatchObject({ reducibleIncome: 21_049_000, excessLandReducible: 21_049_000 });
  });
});

describe("MX-2 단독 양도 = 함께 양도 파트 카드", () => {
  it.each([
    ["배율 초과", BIG], ["초과 없음", {}], ["1세대1주택 12억 초과", { ...BIG, isOneHouseExempt: true, residencePeriodYears: 3 }],
    ["토지를 먼저 취득", { ...BIG, landAcquisitionDate: D("2003-01-01") }],
    ["토지를 나중에 취득(계약 시한 뒤)", { ...BIG, landAcquisitionDate: D("2014-01-01") }],
  ] as [string, Any][])("%s", (_n, over) => {
    const none = { s: single(over), b: bundled(over) };
    expect(Math.abs(none.s.total.transferTax - none.b.result.calculatedTax)).toBeLessThanOrEqual(2);
    const s = single({ ...over, reductions: [R983] });
    const b = bundled({ ...over, reductions: [R983] });
    expect(Math.abs(s.total.incomeDeduction.reducibleIncome - b.cut)).toBeLessThanOrEqual(2); // 카드마다 원 미만을 버린다
    expect(Math.abs(s.total.transferTax - b.result.calculatedTax)).toBeLessThanOrEqual(2);
    expect(b.notices.includes(NOTICE)).toBe(s.warnings.includes(NOTICE));
  });
  it("토지를 양도 1년 전에 취득 — 차감액은 같고 초과 토지 카드에는 세율 특칙이 닿지 않는다", () => {
    const over = { ...BIG, landAcquisitionDate: D("2025-01-01"), reductions: [R983] };
    const cut = single(over).total.incomeDeduction.reducibleIncome;
    expect(cut).toBeGreaterThan(0);
    const b = bundled(over);
    expect(Math.abs(cut - b.cut)).toBeLessThanOrEqual(2);
    expect(b.result.reductionAmount).toBe(0); // 토지 취득일로 5년 이내 세액감면을 겹쳐 주지 않는다
    // 초과 토지 카드의 단기세율은 그대로다 — 세율 특칙은 주택과 배율 이내 부수토지에만 미친다
    const plain = bundled({ ...over, reductions: [] });
    expect(b.of("mu-nbl").rateGroup).toBe(plain.of("mu-nbl").rateGroup);
    const nblCard = (x: typeof b) => calculateTransferTax(x.cards.find((c) => c.propertyId.startsWith("mu-nbl"))! as never, makeMockRates()).appliedRate;
    expect([nblCard(b), nblCard(plain)]).toEqual([0.4, 0.4]);
  });
  it("§98의7 — 토지를 5년 이내에 취득했어도 카드가 5년 이내 세액감면을 겹쳐 주지 않는다", () => {
    const R987 = { type: "unsold_98_7", contractDate987: D("2012-10-15"), acquisitionPrice987: 200_000_000, isUnsoldAtCutoff987: true, isFirstContract987: true, isNotOccupiedAtContract987: true, isNotRecontract987: true, ...std("987") };
    const over = { ...BIG, buildingAcquisitionDate: D("2013-02-01"), landAcquisitionDate: D("2023-02-01"), reductions: [R987] };
    const s = single(over);
    const b = bundled(over);
    expect(s.total.incomeDeduction.excessLandReducible).toBeGreaterThan(0);
    expect(Math.abs(s.total.incomeDeduction.reducibleIncome - b.cut)).toBeLessThanOrEqual(3);
    expect(b.result.reductionAmount).toBe(0);
    expect(Math.abs(s.total.transferTax - b.result.calculatedTax)).toBeLessThanOrEqual(3);
  });
  it("§98의8 — 토지 취득 5년 이내라도 건물 취득일로 5년 경과를 판정한다", () => {
    const R988 = {
      type: "unsold_98_8", contractDate988: D("2015-06-01"), acquisitionPrice988: 550_000_000, exclusiveAreaSqm988: 84.5, rentalContractDate988: D("2015-12-20"), rentalStartDate988: D("2016-01-01"),
      businessRegistrationDate988: D("2015-12-10"), rentalRegistrationDate988: D("2015-12-10"), isUnsoldAfterCompletion988: true, isFirstContract988: true, isNotRecontract988: true, ...std("988"),
    };
    const over = { ...BIG, buildingAcquisitionDate: D("2016-01-01"), landAcquisitionDate: D("2022-01-01"), reductions: [R988] };
    const s = single(over);
    const b = bundled(over);
    expect(s.total.incomeDeduction.reducibleIncome).toBeGreaterThan(0);
    expect(Math.abs(s.total.incomeDeduction.reducibleIncome - b.cut)).toBeLessThanOrEqual(3);
    expect(Math.abs(s.total.transferTax - b.result.calculatedTax)).toBeLessThanOrEqual(3);
  });
  it("「별도 토지 카드는 차감하지 않았습니다」 안내를 함께 내지 않는다(초과 토지 카드도 차감한다)", () => {
    const { result } = bundled({ ...BIG, reductions: [R983] });
    expect((result.warnings ?? []).some((w: string) => w.includes("별도 토지 카드가 있습니다"))).toBe(false);
  });
  it("감면은 초과 토지 카드에만 되돌려 싣고 상가 카드에는 싣지 않는다 · 세율 특칙은 닿지 않는다", () => {
    const { cards, of } = bundled({ ...BIG, reductions: [R983] });
    const red = Object.fromEntries(cards.map((c) => [c.propertyId.split("#")[0], c.reductions?.length ?? 0]));
    expect([red["mu-nbl"], red["mu-comm-land"], red["mu-comm-bld"]]).toEqual([1, 0, 0]);
    expect(cards.find((c) => c.propertyId.startsWith("mu-nbl"))!.incomeDeductionShare).toEqual({ numerator: expect.any(Number), denominator: expect.any(Number) });
    expect(of("mu-nbl").incomeDeductionReducible).toBe(21_049_000);
  });
});

describe("MX-3 조문별 범위", () => {
  it("§99의3은 주택분에서만 차감한다 — 단독·함께 양도 모두", () => {
    const R993 = {
      type: "new_99_3", contractDate993: D("2002-03-01"), acquisitionType993: "from_builder", firstContract993: "yes", region993: "outside_speculation",
      standardPriceAtAcquisition993: 200_000_000, standardPriceAt5Years: 300_000_000, standardPriceAtTransfer993: 500_000_000, exclusiveAreaSqm993: 84,
    };
    const over = { ...BIG, buildingAcquisitionDate: D("2003-09-01"), landAcquisitionDate: D("2003-09-01"), reductions: [R993] };
    const r = single(over);
    expect(r.nonBusinessLandPart.incomeAmount).toBeGreaterThan(0);
    expect(r.total.incomeDeduction).toMatchObject({ appliedId: "new_99_3", reducibleIncome: Math.floor(r.housingPart.incomeAmount / 3) });
    expect(r.total.incomeDeduction.excessLandReducible).toBeUndefined();
    expect(r.warnings.some((w: string) => w.includes("배율을 넘는 토지의 소득도"))).toBe(false);
    expect(bundled(over).cards.find((c) => c.propertyId.startsWith("mu-nbl"))!.reductions ?? []).toEqual([]);
  });
  it("요건 불충족이면 초과분에도 차감하지 않고 안내도 없다", () => {
    const over = { ...BIG, reductions: [{ ...R983, isFirstContract983: false }] };
    const r = single(over);
    expect(r.total.totalPayable).toBe(single(BIG).total.totalPayable);
    expect(r.warnings).not.toContain(NOTICE);
    expect(bundled(over).cards.find((c) => c.propertyId.startsWith("mu-nbl"))!.incomeDeductionShare).toBeUndefined();
  });
});

describe("MX-4 상가 토지에서 온 몫 · 차손 통산(시행령 §167의2②)", () => {
  /** 주거 150/상가 100㎡ · 정착 100㎡ · 대지 1,000㎡ — `mixed-use-commercial-site-nbl.anchor`의 시료 */
  const SITE = {
    residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000, isMetropolitanArea: true, zoneType: "general_residential",
    transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
    acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  };
  it.each([
    ["1동 · 상가 부수토지 기준면적 초과", { ...SITE, buildingUnit: "dong", commercialBuildingBaseArea: 50 }],
    ["1구 · 주거 60%(지방세법 §106②2호)", { ...SITE, buildingUnit: "gu" }],
  ] as [string, Any][])("%s — 섞인 상가 토지 몫을 빼고 차감한다 · 단독 = 함께 양도", (_n, over) => {
    const s = single({ ...over, reductions: [R983] }, 1_000_000_000);
    const nb = s.nonBusinessLandPart;
    const own = s.housingPart.nonBusinessTransferredGain;
    expect(nb.transferGain).toBeGreaterThan(own); // 상가 토지 몫이 실제로 섞여 있다
    expect(own).toBeGreaterThan(0);
    const ownIncome = Math.floor((nb.incomeAmount * own) / nb.transferGain);
    expect(Math.abs(s.total.incomeDeduction.excessLandReducible - ownIncome / 3)).toBeLessThanOrEqual(2);
    const b = bundled({ ...over, reductions: [R983] }, 1_000_000_000);
    expect(Math.abs(s.total.incomeDeduction.reducibleIncome - b.cut)).toBeLessThanOrEqual(3);
    expect(Math.abs(s.total.transferTax - b.result.calculatedTax)).toBeLessThanOrEqual(3);
  });
  it("비사업용 토지 소득 중 주택 부수토지 양도차익 비율만 대상이다", () => {
    expect(mixedHousingExcessLandIncome({ transferGain: 100, incomeAmount: 70 }, { nonBusinessTransferredGain: 40 })).toBe(28);
    expect(mixedHousingExcessLandIncome({ transferGain: 100, incomeAmount: 70 }, { nonBusinessTransferredGain: 0 })).toBe(0);
    expect(mixedHousingExcessLandIncome({ transferGain: -100, incomeAmount: -100 }, { nonBusinessTransferredGain: -100 })).toBe(0);
  });
  it("초과 토지가 받은 차손은 감면소득 비율만큼 차감액을 줄인다", () => {
    const base = { resolution: { reducible: 60, appliedId: "unsold_98_3", excessLandIncome: 120 } as never, before: { housingIncome: 60, nonBizIncome: 200 } };
    expect(applyMixedIncomeDeduction({ ...base, after: { housingIncome: 60, nonBizIncome: 200 } })).toMatchObject({ applied: 60, excessLandApplied: 40, housingIncome: 40, nonBizIncome: 160 });
    // 200 → 100(차손 100 수령): 40 − 100 × 40/200 = 20
    expect(applyMixedIncomeDeduction({ ...base, after: { housingIncome: 60, nonBizIncome: 100 } })).toMatchObject({ applied: 40, excessLandApplied: 20, nonBizIncome: 80 });
  });
});

describe("MX-5 세율 특칙 — 주택분은 소득세법 §104①1호 세율", () => {
  const R985 = {
    type: "unsold_98_5", contractDate985: D("2010-06-15"), priceReductionRatePct985: 25, isNonCapitalUnsoldAtCutoff985: true, isFirstContract985: true, isNotOccupiedAtContract985: true, isNotRecontract985: true, ...std("985"),
  };
  const R986 = {
    type: "unsold_98_6", hoType986: "seller_rented", isEligibleSubject986: true, stdPriceSumAtBase986: 500_000_000, floorAreaSqm986: 84, isUnsoldAfterCompletion986: true, isFirstContract986: true,
    isNotOccupiedAfterCompletion986: true, isNotRecontract986: true, sellerRented2Years986: true, ...std("986"),
  };
  const ALL: [string, Any][] = [["unsold_98_3", { ...R983, downPaymentCompletedDate983: D("2009-06-15") }], ["unsold_98_5", R985], ["unsold_98_6", R986]];
  const LAND: [string, string][] = [["보유 1년 이상 2년 미만", "2025-01-01"], ["보유 1년 미만", "2025-09-01"]];

  it.each(LAND)("토지 %s · 건물 2012년 — 단독 = 함께 양도(세 조문 · 배율 초과 유무)", (_n, land) => {
    for (const [id, red] of ALL) {
      for (const size of [{}, BIG]) {
        const over = { ...size, buildingAcquisitionDate: D("2012-01-01"), landAcquisitionDate: D(land), reductions: [red] };
        const s = single(over);
        const b = bundled(over);
        expect(s.total.incomeDeduction?.appliedId, id).toBe(id);
        expect(Math.abs(s.total.transferTax - b.result.calculatedTax), `${id} ${JSON.stringify(size)}`).toBeLessThanOrEqual(3);
        expect(s.warnings.filter((w: string) => w === mixedRateSpecialNotice(id, 1)), id).toHaveLength(1);
      }
    }
  });
  it("23억 · 대지 1,000㎡ · 토지 2025-01-01 취득: 산출세액 486,292,322(종전) → 477,821,517", () => {
    const s = single({ ...BIG, landAcquisitionDate: D("2025-01-01"), reductions: [R983] });
    expect([s.total.transferTax, s.total.totalPayable]).toEqual([477_821_517, 525_603_668]);
  });
  it("감면을 고르지 않으면 나중에 산 토지는 단기세율 그대로 · §98의7은 특칙이 없어 단기세율이다", () => {
    // SR1225-23 — 토지를 건물보다 나중에 샀으면 주택분을 토지·건물로 가르고 단기세율은 토지에만 적용한다
    const split = (r: Any) => ["housing_land", "housing_building"].map((k) => r.total.partRateClauses?.find((c: Any) => c.kind === k)?.rateClause);
    const over = { landAcquisitionDate: D("2025-01-01"), buildingAcquisitionDate: D("2013-02-01") };
    const R987 = { type: "unsold_98_7", contractDate987: D("2012-10-15"), acquisitionPrice987: 200_000_000, isUnsoldAtCutoff987: true, isFirstContract987: true, isNotOccupiedAtContract987: true, isNotRecontract987: true, ...std("987") };
    expect(split(single(over))).toEqual(["104-1-2", "104-1-1"]);
    const s = single({ ...over, reductions: [R987] });
    expect(s.total.incomeDeduction.appliedId).toBe("unsold_98_7");
    expect(split(s)).toEqual(["104-1-2", "104-1-1"]);
    expect(s.warnings.some((w: string) => w.includes("세율 특칙에 따라"))).toBe(false);
  });
  it("요건 불충족·미등기·보유 2년 이상이면 특칙도 안내도 없다", () => {
    const short = { landAcquisitionDate: D("2025-01-01") };
    const none = single(short);
    const unmet = single({ ...short, reductions: [{ ...R983, isFirstContract983: false }] });
    expect(unmet.total.transferTax).toBe(none.total.transferTax);
    expect(single({ ...short, isUnregistered: true, reductions: [R983] }).total.transferTax).toBe(single({ ...short, isUnregistered: true }).total.transferTax);
    const loss = single({ ...short, totalLandArea: 2000, reductions: [R983] }, 1_000_000_000);
    expect(loss.housingPart.incomeAmount).toBeLessThanOrEqual(0); // 주택분 과세소득이 없으면 세율을 말할 것이 없다
    for (const r of [unmet, loss, single({ reductions: [R983] })]) expect(r.warnings.some((w: string) => w.includes("세율 특칙에 따라"))).toBe(false);
  });
});
