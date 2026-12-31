/**
 * anchor — 주택 감면 × 주택 부수토지 **배율 초과분**(일반 주택) (사용자 결정 2026-12-25 · Q-1 A · Q-2 A).
 * 계획서: docs/00-pm/housing-reduction-excess-land.plan.md
 *
 * | # | 주장 |
 * |---|---|
 * | HX-1 | §99의2 감면대상기존주택(조특령 §99의2③·④): 5년 후 차감에서 초과분 소득을 뺀다 · 차감액은 주택분에서만 빠진다 |
 * | HX-2 | 같은 주택 5년 이내 세액감면: 초과분을 뺀 감면소득으로 「소득세법」 §90① · 기본공제는 초과분에서 먼저(§103②) |
 * | HX-3 | 배율이 다른 구간(수도권 도시지역 3배 ↔ 조특령 5배): 3배~5배 토지는 비사업용이지만 감면 대상이다 |
 * | HX-4 | §99의2 신축·미분양 등과 §98의3·5·6·7: 세액은 그대로(초과분 포함) + 확인 안내 |
 * | HX-5 | 단건 = 다건 합산(자산 1건) · 초과분이 없거나 면적을 모르면 |
 * | HX-6 | 다건 차손 통산(시행령 §167의2②): 감면소득은 **감면 대상(주택분)이** 받은 차손만큼만 줄고, 초과분은 끝까지 차감되지 않는다 |
 * | HX-7 | 안내는 그 감면을 실제로 적용한 결과에만 — §127⑦로 다른 감면을 고르거나 건물만 소유하면 없다 |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { EXISTING_HOUSE_992_EXCESS_NOTICE, EXISTING_HOUSE_992_NOT_SEPARATED_NOTICE, excessLandIncludedNotice } from "@/lib/tax-engine/transfer-reductions/excess-land-scope";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (s: string) => new Date(s);
const rates = makeMockRates();
const std = (k: string) => ({ [`standardPriceAtAcquisition${k}`]: 200_000_000, [`standardPriceAt5Years${k}`]: 300_000_000, [`standardPriceAtTransfer${k}`]: 500_000_000 });
const R992 = {
  type: "unsold_99_2", houseType992: "existing_one_house", contractDate992: D("2013-04-10"), acquisitionPrice992: 200_000_000, exclusiveAreaSqm992: 84, meetsHouseTypeRequirement992: true,
  meetsOneHouseSellerRequirement992: true, isNotRecontract992: true, hasConfirmationSeal992: true, isOfficetel992: false, ...std("992"),
};
const NEW992 = { ...R992, houseType992: "new_or_unsold" };
const R987 = { type: "unsold_98_7", contractDate987: D("2012-10-15"), acquisitionPrice987: 200_000_000, isUnsoldAtCutoff987: true, isFirstContract987: true, isNotOccupiedAtContract987: true, isNotRecontract987: true, ...std("987") };

interface C { one?: boolean; price?: number; t?: string; over?: Any }
const input = (c: C, red?: Any): Any =>
  baseTransferInput({
    propertyType: "housing", transferPrice: c.price ?? 1_000_000_000, transferDate: D(c.t ?? "2026-06-01"), acquisitionPrice: 0, isOneHousehold: c.one === true, householdHousingCount: c.one ? 1 : 2,
    residencePeriodMonths: c.one ? 36 : 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
    landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000, landStandardPriceAtTransfer: 800_000_000, buildingStandardPriceAtTransfer: 200_000_000,
    acquisitionDate: D("2013-05-01"), landAcquisitionDate: D("2013-05-01"), buildingFootprintArea: 55, acquisitionArea: 1000, appurtenantLandZone: "non_urban", reductions: red ? [red] : [], ...c.over,
  } as never);
const run = (c: C, red?: Any): Any => calculateTransferTax(input(c, red), rates);
const agg = (c: C, red?: Any): Any =>
  calculateTransferTaxAggregate({ taxYear: Number((c.t ?? "2026").slice(0, 4)), properties: [{ ...input(c, red), propertyId: "a", propertyLabel: "a" }], annualBasicDeductionUsed: 0 } as never, rates);

/** 소득세법 §55① 누진세율(모의 세율표 8구간) */
function prog(b: number): number {
  const t: [number, number, number][] = [
    [14_000_000, 6, 0], [50_000_000, 15, 1_260_000], [88_000_000, 24, 5_760_000], [150_000_000, 35, 15_440_000],
    [300_000_000, 38, 19_940_000], [500_000_000, 40, 25_940_000], [1_000_000_000, 42, 35_940_000], [Infinity, 45, 65_940_000],
  ];
  const [, r, d] = t.find(([u]) => b <= u)!;
  return Number((BigInt(b) * BigInt(r)) / 100n) - d;
}
const nbl = (b: number) => prog(b) + Math.floor(b / 10);
const BASIC = 2_500_000;
const net = (r: Any) => {
  const of = (p: Any) => (p.taxableGainAfterProration ?? p.gain) - p.longTermDeduction;
  return { house: of(r.splitDetail.land) + of(r.splitDetail.building), ex: of(r.splitDetail.nonBusinessLandPart) };
};
const says = (r: Any, w: string) => (r.warnings ?? []).filter((x: string) => x === w).length;

describe("HX-1 §99의2 감면대상기존주택 — 5년 후 차감", () => {
  it("1세대1주택 비과세(초과분만 과세): 차감 77,700,000 → 0 · 총세액 66,256,400 → 99,822,800(감면 미선택과 같다)", () => {
    const r = run({ one: true }, R992);
    expect(r.unsold992Detail.reducibleTransferIncome).toBe(0);
    expect(r.totalTax).toBe(99_822_800);
    expect(r.totalTax).toBe(run({ one: true }).totalTax);
    expect(says(r, EXISTING_HOUSE_992_EXCESS_NOTICE)).toBe(1);
  });
  it("2주택 20억: 차감 = 주택분 소득의 1/3(277,500,000) — 주택분에서만 빼고 초과분은 그대로 과세 · 총세액 485,002,000", () => {
    const r = run({ price: 2_000_000_000 }, R992);
    const { house, ex } = net(r);
    expect(r.unsold992Detail.reducibleTransferIncome).toBe(house / 3);
    expect(r.calculatedTax).toBe(prog(house - house / 3) + nbl(ex - BASIC)); // §104⑤2호 — 기본공제는 초과분에서
    expect(r.calculatedTax).toBe(419_720_000);
    // 농특세 = 차감 전후 산출세액 차 × 20%
    expect(r.unsold992Detail.ruralSurtax).toBe((prog(house) + nbl(ex - BASIC) - r.calculatedTax) / 5);
    expect(r.totalTax).toBe(485_002_000);
  });
});

describe("HX-2 §99의2 감면대상기존주택 — 5년 이내 세액감면", () => {
  it("합산 누진 채택(2주택 10억 · 2017 양도): 감면 = 산출세액 × 주택분 ÷ 과세표준 = 157,389,724(종전 258,690,000 전액)", () => {
    const r = run({ t: "2017-06-01" }, R992);
    const { house, ex } = net(r);
    expect(r.calculatedTax).toBe(prog(house + ex - BASIC));
    expect(r.reductionAmount).toBe(Number((BigInt(r.calculatedTax) * BigInt(house)) / BigInt(house + ex - BASIC))); // 기본공제 250만원은 초과분이 먼저 흡수
    expect([r.reductionAmount, r.determinedTax, r.reducibleIncome]).toEqual([157_389_724, 101_300_276, 426_800_000]);
    expect(r.unsold992Detail.partWise).toMatchObject({ eligibleIncome: house, excludedIncome: ex, basicDeductionOnExcluded: BASIC });
  });
  it.each([
    ["1세대1주택 12억 초과분 과세", { one: true, t: "2017-06-01" }],
    ["2주택 20억", { price: 2_000_000_000, t: "2018-02-01" }],
  ] as [string, C][])("자산별 합 채택(%s): 감면 = 주택분 세액 전부, 결정세액 = 초과분 세액", (_n, c) => {
    const r = run(c, R992);
    const { house, ex } = net(r);
    expect(r.calculatedTax).toBe(prog(house) + nbl(ex - BASIC));
    expect(r.reductionAmount).toBe(prog(house));
    expect(r.determinedTax).toBe(nbl(ex - BASIC));
    expect(says(r, EXISTING_HOUSE_992_EXCESS_NOTICE)).toBe(1);
  });
  it("주택분 세율(1년 미만 40%)이 초과분 한계세율(38%)보다 높아도 기본공제는 감면이 없는 초과분에서 먼저 뺀다(§103②)", () => {
    // 2010년 취득 토지 — 부칙 제9270호 §14①로 초과분에 +10%p가 없다
    const r = run({ price: 600_000_000, t: "2014-03-01", over: { landAcquisitionDate: D("2010-05-01") } }, R992);
    const { house, ex } = net(r);
    expect(r.calculatedTax).toBe((house * 4) / 10 + prog(ex - BASIC));
    expect(r.reductionAmount).toBe((house * 4) / 10);
    expect(r.determinedTax).toBe(prog(ex - BASIC));
  });
  it("미등기는 감면하지 않는다(조특법 §129②)", () => {
    expect(run({ t: "2017-06-01", over: { isUnregistered: true } }, R992).reductionAmount).toBe(0);
  });
});

describe("HX-3 비사업용 판정 배율(3배)과 조특령 배율(5배)이 다른 구간", () => {
  const zone = { appurtenantLandZone: "metropolitan_residential" };
  it("대지 1,000㎡ · 정착 100㎡: 초과 700㎡ 중 5배를 넘는 500㎡ 몫만 뺀다", () => {
    const r = run({ price: 2_000_000_000, over: { ...zone, buildingFootprintArea: 100 } }, R992);
    const { house, ex } = net(r);
    expect(r.splitDetail.nonBusinessLandPart).toMatchObject({ appliedMultiplier: 3, limitArea: 300, excessArea: 700 });
    const excluded = Math.floor((ex * 5) / 7);
    expect(r.splitDetail.nonBusinessLandPart.reductionExcludedIncome).toBe(excluded);
    const cut = Math.floor((house + ex - excluded) / 3);
    expect(r.unsold992Detail.reducibleTransferIncome).toBe(cut);
    // 차감액은 감면 대상 소득(주택분 · 초과분 중 200㎡ 몫)에 비례한다
    const onEx = (cut * (ex - excluded)) / (house + ex - excluded);
    expect(Math.abs(r.calculatedTax - (prog(Math.round(house - (cut - onEx))) + nbl(Math.round(ex - onEx) - BASIC)))).toBeLessThanOrEqual(2);
  });
  it("대지 450㎡ · 정착 100㎡(3배 초과 · 5배 이내): 뺄 것이 없다 — 신축주택과 같은 세액", () => {
    const c = { price: 2_000_000_000, over: { ...zone, buildingFootprintArea: 100, acquisitionArea: 450 } };
    const r = run(c, R992);
    expect(r.splitDetail.nonBusinessLandPart.excessArea).toBe(150);
    expect(r.totalTax).toBe(run(c, NEW992).totalTax);
    expect((r.warnings ?? []).some((w: string) => w.includes("감면대상기존주택"))).toBe(false);
  });
});

describe("HX-4 면적 문언이 없는 조문 — 세액 불변 + 확인 안내", () => {
  it("§99의2 신축·미분양 등: 차감 77,700,000 · 총세액 66,256,400 그대로", () => {
    const r = run({ one: true }, NEW992);
    expect([r.unsold992Detail.reducibleTransferIncome, r.totalTax]).toEqual([77_700_000, 66_256_400]);
    expect(says(r, excessLandIncludedNotice("unsold_99_2"))).toBe(1);
    expect(r.splitDetail.nonBusinessLandPart.reductionExcludedIncome).toBeUndefined();
  });
  it("§98의7도 같고, 초과분이 없으면 안내하지 않는다", () => {
    expect(says(run({ one: true }, R987), excessLandIncludedNotice("unsold_98_7"))).toBe(1);
    expect(says(run({ over: { acquisitionArea: 500 } }, R987), excessLandIncludedNotice("unsold_98_7"))).toBe(0);
    expect(says(run({ one: true }, { ...R987, isFirstContract987: false }), excessLandIncludedNotice("unsold_98_7"))).toBe(0);
  });
  it("근거 문구 — §98의3은 직접 회신, 다른 조문은 「찾지 못해」 · 유불리 표현 없음", () => {
    expect(excessLandIncludedNotice("unsold_98_3")).toContain("재산세과-861");
    expect(excessLandIncludedNotice("unsold_98_3")).not.toContain("찾지 못해");
    expect(excessLandIncludedNotice("unsold_98_8")).toContain("찾지 못해");
    for (const n of [excessLandIncludedNotice("unsold_98_3"), EXISTING_HOUSE_992_EXCESS_NOTICE, EXISTING_HOUSE_992_NOT_SEPARATED_NOTICE]) expect(n).not.toMatch(/유리|불리|절감/);
  });
});

describe("HX-5 단건 = 다건 · 초과분을 나누지 못한 입력", () => {
  it.each([
    ["비과세 10억", { one: true }], ["2주택 20억", { price: 2_000_000_000 }], ["5년 이내 합산", { t: "2017-06-01" }],
    ["5년 이내 자산별", { price: 2_000_000_000, t: "2018-02-01" }], ["1세대1주택 5년 이내", { one: true, t: "2017-06-01" }],
  ] as [string, C][])("%s", (_n, c) => {
    for (const red of [R992, NEW992]) {
      const s = run(c, red);
      const a = agg(c, red);
      expect([a.calculatedTax, a.reductionAmount, a.totalTax]).toEqual([s.calculatedTax, s.reductionAmount, s.totalTax]);
    }
  });
  it("면적이 없으면 계산은 그대로 두고 확인을 안내한다 · 한도 이내면 안내하지 않는다", () => {
    const unknown = run({ over: { buildingFootprintArea: undefined } }, R992);
    expect(says(unknown, EXISTING_HOUSE_992_NOT_SEPARATED_NOTICE)).toBe(1);
    expect(unknown.unsold992Detail.reducibleTransferIncome).toBeGreaterThan(0);
    const within = run({ over: { acquisitionArea: 500 } }, R992);
    expect((within.warnings ?? []).some((w: string) => w.includes("감면대상기존주택"))).toBe(false);
    expect(within.unsold992Detail.reducibleTransferIncome).toBe(run({ over: { acquisitionArea: 500 } }, NEW992).unsold992Detail.reducibleTransferIncome);
  });
});

describe("HX-6 다건 차손 통산 — 감면 대상 소득의 통산 전후로 줄인다", () => {
  const C20: C = { price: 2_000_000_000 };
  const HOUSE = 832_500_000;
  const EX = 499_500_000;
  /** 2011 취득 토지 — `gain`만큼의 양도차익(음수면 차손). 장특이 없도록 보유 2년 이상 3년 미만으로 둔다 */
  const land = (gain: number, nblLand: boolean): Any => ({
    ...baseTransferInput({
      propertyType: "land", transferPrice: 1_000_000_000, acquisitionPrice: 1_000_000_000 - gain, expenses: 0, acquisitionDate: D("2024-01-01"), transferDate: D("2026-06-01"),
      isOneHousehold: false, householdHousingCount: 0, isNonBusinessLand: nblLand, reductions: [],
    } as never), propertyId: "b", propertyLabel: "b",
  });
  const two = (other: Any, over: Any = {}, flip = false): Any => {
    const a = { ...input({ ...C20, over }, R992), propertyId: "a", propertyLabel: "a" };
    return calculateTransferTaxAggregate({ taxYear: 2026, properties: flip ? [other, a] : [a, other], annualBasicDeductionUsed: 0 } as never, rates);
  };
  const cutOf = (r: Any) => r.properties.find((p: Any) => p.propertyId === "a").incomeDeductionReducible;

  it.each([
    ["일반 토지 차손 1억 — 같은 세율인 주택분이 받는다", -100_000_000, false, HOUSE - 100_000_000, EX],
    ["일반 토지 차손 8억 — 주택분이 거의 다 없어진다", -800_000_000, false, HOUSE - 800_000_000, EX],
    ["비사업용 토지 차손 1억 — 초과분이 받는다(감면 대상 소득 불변)", -100_000_000, true, HOUSE, EX - 100_000_000],
  ] as [string, number, boolean, number, number][])("%s", (_n, gain, isNbl, house, ex) => {
    const r = two(land(gain, isNbl));
    const cut = cutOf(r);
    expect(Math.abs(cut - house / 3)).toBeLessThanOrEqual(1);
    expect(r.calculatedTax).toBe(Math.max(prog(house - cut) + nbl(ex - BASIC), prog(house - cut + ex - BASIC)));
    const back = two(land(gain, isNbl), {}, true);
    expect([back.calculatedTax, back.totalTax]).toEqual([r.calculatedTax, r.totalTax]);
  });
  it("자기 건물 차손 일부가 다른 자산으로 넘어가면 그만큼 감면 대상 소득이 늘어난다", () => {
    const over = { buildingAcquisitionPrice: 700_000_000 }; // 건물 차손 3억
    const alone = run({ ...C20, over }, R992);
    const r = two(land(234_000_000, false), over);
    expect(alone.unsold992Detail.reducibleTransferIncome).toBe(103_500_000); // (토지 610,500,000 − 3억) ÷ 3
    expect(Math.abs(cutOf(r) - 393_626_110 / 3)).toBeLessThanOrEqual(1);
  });
  it("배율이 다른 구간 — 통산 뒤 초과분 중 감면 대상 비율(200/700)이 유지된다", () => {
    const over = { appurtenantLandZone: "metropolitan_residential", buildingFootprintArea: 100 };
    const s = run({ ...C20, over }, R992);
    const { house, ex } = net(s);
    const eligible = (h: number, e: number) => h + (e * 2) / 7;
    expect(Math.abs(cutOf(two(land(-100_000_000, true), over)) - eligible(house, ex - 100_000_000) / 3)).toBeLessThanOrEqual(2);
    expect(Math.abs(cutOf(two(land(-100_000_000, false), over)) - eligible(house - 100_000_000, ex) / 3)).toBeLessThanOrEqual(2);
  });
});

describe("HX-7 안내 범위", () => {
  it("§127⑦로 §77을 고른 결과에는 §99의2 안내가 없다", () => {
    const R77 = { type: "public_expropriation", cashCompensation: 0, bondCompensation: 2_000_000_000, bondHoldingYears: 5, businessApprovalDate: D("2017-12-01") };
    const both = run({ one: true, price: 2_000_000_000, t: "2018-02-01", over: { reductions: [R77, R992] } });
    expect(both.reductionTypeApplied).toBe("public_expropriation");
    expect(says(both, EXISTING_HOUSE_992_EXCESS_NOTICE)).toBe(0);
    expect(both.totalTax).toBe(run({ one: true, price: 2_000_000_000, t: "2018-02-01" }, R77).totalTax);
  });
  it("건물만 본인 소유면 토지 안내가 없다", () => {
    const r = run({ price: 2_000_000_000, over: { selfOwns: "building_only" } }, R992);
    expect((r.warnings ?? []).some((w: string) => w.includes("감면대상기존주택"))).toBe(false);
  });
});
