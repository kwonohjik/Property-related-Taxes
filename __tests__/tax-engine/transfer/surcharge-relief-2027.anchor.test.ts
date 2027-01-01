/**
 * anchor: 다주택 중과 한시 완화 — 「소득세법」 §104⑧(2026.12.22. 공포) (PR-4 — `transfer-2027-surcharge-relief.engine.plan.md`)
 *
 * 「대통령령으로 정하는 주택」은 2027년 양도 +5/+10%p, 2028년 양도 +10/+15%p. 원칙(+20/+30%p)은 그대로이고 공제 배제도 유지된다.
 * 절대값은 과세표준에서 손으로 계산했다: 497,500,000 × 40% − 25,940,000 = 173,060,000 + 가산.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate, type TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { resolveSurchargeAddonRate } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { lossOffsetRateKey } from "@/lib/tax-engine/loss-offset-rate-key";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
type Answer = "yes" | "no" | "unknown" | undefined;
const house = (answer: Answer, o: Partial<TransferTaxInput> = {}) =>
  baseTransferInput({
    transferDate: D("2027-06-01"), acquisitionDate: D("2015-01-01"), transferPrice: 700_000_000, acquisitionPrice: 200_000_000,
    householdHousingCount: 2, isRegulatedArea: true, isOneHousehold: false, residencePeriodMonths: 0, surchargeReliefHouse: answer, ...o,
  });
const run = (answer: Answer, o: Partial<TransferTaxInput> = {}) => calculateTransferTax(house(answer, o), rates);
const item = (id: string, i: TransferTaxInput) => ({ ...i, propertyId: id, propertyLabel: id }) as unknown as TransferTaxItemInput;
const agg = (items: TransferTaxItemInput[], used = 0, taxYear = 2027) =>
  calculateTransferTaxAggregate({ taxYear, properties: items, annualBasicDeductionUsed: used }, rates);
const noticeOf = (r: { lawChangeNotices?: { id: string; text: string }[] }) => r.lawChangeNotices?.find((n) => n.id === "surcharge_relief");

describe("가산율 표", () => {
  it.each([
    ["2026-05-09", 0.2, 0.3], ["2026-05-10", 0.05, 0.1], ["2027-01-01", 0.05, 0.1], ["2027-12-31", 0.05, 0.1],
    ["2028-01-01", 0.1, 0.15], ["2028-12-31", 0.1, 0.15], ["2029-01-01", 0.2, 0.3],
  ] as const)("%s 완화 대상: 2주택 %d · 3주택 %d, 그 밖에는 +20/+30%p", (d, two, three) => {
    expect(resolveSurchargeAddonRate(D(d), "multi_house_2", "yes")).toBe(two);
    expect(resolveSurchargeAddonRate(D(d), "multi_house_3plus", "yes")).toBe(three);
    for (const a of ["no", "unknown", undefined] as const) {
      expect(resolveSurchargeAddonRate(D(d), "multi_house_2", a)).toBe(0.2);
      expect(resolveSurchargeAddonRate(D(d), "multi_house_3plus", a)).toBe(0.3);
    }
  });
});

describe("단건 (계획서 S-1~S-5 · S-9)", () => {
  it.each([
    ["S-1", "2027-01-01", 2, 197_935_000], ["S-1", "2027-12-31", 2, 197_935_000], ["S-2", "2027-06-01", 3, 222_810_000],
    ["S-3", "2028-01-01", 2, 222_810_000], ["S-3", "2028-12-31", 3, 247_685_000],
    ["S-4", "2029-01-01", 2, 272_560_000], ["S-4", "2029-01-01", 3, 322_310_000],
  ] as const)("%s %s %i주택 완화 대상 → %i", (_s, d, count, tax) => {
    const r = run("yes", { transferDate: D(d), householdHousingCount: count });
    expect(r.taxBase).toBe(497_500_000);
    expect(r.calculatedTax).toBe(tax);
    // S-9 — 완화돼도 장기보유특별공제는 없다(12년 보유)
    expect(r.longTermHoldingDeduction).toBe(0);
    // 지방세법 §103의3⑪ — 17,306,000 + 2027년 0.5/1.0%p · 2028년 1.0/1.5%p(2029년부터 2.0/3.0%p)
    const local = { "2027": [19_793_500, 22_281_000], "2028": [22_281_000, 24_768_500], "2029": [27_256_000, 32_231_000] }[d.slice(0, 4) as "2027"];
    expect(r.localIncomeTax).toBe(local[count - 2]);
  });
  it("S-5 아님 — 원칙 세율, 고지 없음", () => {
    const r = run("no");
    expect(r.calculatedTax).toBe(272_560_000);
    expect(noticeOf(r)).toBeUndefined();
    expect(r.surchargeReliefReference).toBeUndefined();
  });
  it.each(["unknown", undefined] as const)("S-5 모름(%s) — 원칙 세율로 계산하고 완화 시 세액을 병기한다", (a) => {
    const r = run(a);
    expect(r.calculatedTax).toBe(272_560_000);
    expect(r.localIncomeTaxDetail).toBeUndefined();
    expect(r.surchargeReliefReference).toEqual({ determinedTax: 197_935_000, localIncomeTax: 19_793_500, totalTax: 217_728_500 });
    expect(noticeOf(r)?.text).toContain("217,728,500원");
  });
  it("완화가 닿지 않는 양도에는 병기도 고지도 없다 — 유예 기간 · 2029년 · 비조정지역 · 1주택 · 미등기", () => {
    for (const o of [
      { transferDate: D("2026-05-09") }, { transferDate: D("2029-01-01") }, { isRegulatedArea: false }, { householdHousingCount: 1 }, { isUnregistered: true },
    ]) {
      const r = run("unknown", o);
      expect(r.surchargeReliefReference).toBeUndefined();
      expect(noticeOf(r)).toBeUndefined();
      expect(run("yes", o).totalTax).toBe(r.totalTax);
    }
  });
  it("보유 18개월 3주택 — 완화 가산세액 222,810,000보다 단기 60% 298,500,000이 크다(§104⑨)", () => {
    const o = { acquisitionDate: D("2025-12-01"), householdHousingCount: 3 };
    expect(run("yes", o)).toMatchObject({ calculatedTax: 298_500_000, rateClause: "104-1-2" });
    expect(run("no", o)).toMatchObject({ calculatedTax: 322_310_000, rateClause: "104-7-3" });
  });
});

it("짝 부수토지 카드가 물려받는 판정에 답이 실린다 — 완화 기간의 중과 주택에만", () => {
  expect(run("yes").surchargeEcho?.reliefHouse).toBe("yes");
  expect(run(undefined).surchargeEcho?.reliefHouse).toBe("unknown");
  expect(run("yes", { transferDate: D("2026-05-09") }).surchargeEcho?.reliefHouse).toBeUndefined();
  expect(run("yes", { householdHousingCount: 1 }).surchargeEcho?.reliefHouse).toBeUndefined();
});

describe("다건 — §104⑤2호", () => {
  const A = (a: Answer, o: Partial<TransferTaxInput> = {}) => item("A", house(a, { transferPrice: 800_000_000, acquisitionPrice: 300_000_000, ...o }));
  const B = (a: Answer, o: Partial<TransferTaxInput> = {}) => item("B", house(a, { transferPrice: 700_000_000, acquisitionPrice: 300_000_000, ...o }));
  it("S-10 두 주택 모두 완화 — 897,500,000 × 47% − 35,940,000 = 385,885,000", () => {
    expect(agg([A("yes"), B("yes")]).calculatedTax).toBe(385_885_000);
    expect(agg([A("no"), B("no")]).calculatedTax).toBe(520_510_000);
  });
  it("2028년 — 897,500,000 × 52% − 35,940,000 = 430,760,000", () => {
    const o = { transferDate: D("2028-06-01") };
    expect(agg([A("yes", o), B("yes", o)], 0, 2028).calculatedTax).toBe(430_760_000);
  });
  it("S-11 완화 · 비완화가 섞이면 가산율별로 따로 계산해 합한다 — 입력 순서와 무관", () => {
    const r1 = agg([A("yes"), B("no")]);
    const r2 = agg([B("no"), A("yes")]);
    // 기본공제 250만원은 세율이 높은 비완화 주택에서: 5억 × (40%+5%) − 25,940,000 + 397,500,000 × (40%+20%) − 25,940,000
    expect([r1.calculatedTax, r2.calculatedTax]).toEqual([411_620_000, 411_620_000]);
    expect(r1.warnings.some((w) => w.includes("가산율별로"))).toBe(true);
    // 지방세법 §103의3⑪도 국세와 같이 가산율별로 따로 계산한다: 411,620,000의 1/10
    expect([r1.localIncomeTax, r2.localIncomeTax]).toEqual([41_162_000, 41_162_000]);
  });
  it("S-11 과세표준이 완화 4억 9,750만원 · 비완화 4억원이면 197,935,000 + 214,060,000 = 411,995,000", () => {
    const a = A("yes", { transferPrice: 797_500_000 });
    const [r1, r2] = [agg([a, B("no")], 2_500_000), agg([B("no"), a], 2_500_000)];
    expect([r1.calculatedTax, r2.calculatedTax]).toEqual([411_995_000, 411_995_000]);
  });
  it("모름이 있으면 신고 전체를 다시 계산한 세액을 병기한다", () => {
    const r = agg([A("unknown"), B("unknown")]);
    expect(r.calculatedTax).toBe(520_510_000);
    expect(r.surchargeReliefReference?.determinedTax).toBe(385_885_000);
    expect(r.lawChangeNotices?.filter((n) => n.id === "surcharge_relief")).toHaveLength(1);
    expect(noticeOf(r)?.text).toContain(r.surchargeReliefReference!.totalTax.toLocaleString("ko-KR"));
    // 「아님」으로 답한 자산은 병기에서도 원칙 세율이다
    expect(agg([A("unknown"), B("no")]).surchargeReliefReference?.determinedTax).toBe(411_620_000);
  });
  it("차손 통산 — 완화 주택(+5%p)과 비완화 주택(+20%p)은 같은 세율 자산이 아니다(영 §167의2①)", () => {
    const base = { rateClause: "104-7-1" as const, appliedRate: 0.45, propertyType: "housing", propertyId: "x", transferDate: D("2027-06-01") };
    expect(lossOffsetRateKey({ ...base, surchargeReliefRate: undefined })).toBe("prog:104-7-1");
    expect(lossOffsetRateKey({ ...base, surchargeReliefRate: 0.05 })).toBe("prog:104-7-1:0.05");
    // 완화 차손 1억은 같은 +5%p 주택에서 먼저 공제한다
    const loss = item("L", house("yes", { transferPrice: 200_000_000, acquisitionPrice: 300_000_000 }));
    const r = agg([A("yes"), B("no"), loss], 2_500_000);
    const after = Object.fromEntries(r.properties.map((p) => [p.propertyId, p.incomeAfterOffset]));
    expect(after).toMatchObject({ A: 400_000_000, B: 400_000_000 });
  });
});

describe("고지 · 병기 (독립 검토)", () => {
  const applied = (r: { lawChangeNotices?: { id: string; text: string }[] }) => r.lawChangeNotices?.find((n) => n.id === "surcharge_relief_applied")?.text;
  it("단기세율이 이기면 완화가 세액을 바꾸지 않는다 — 모름은 고지도 병기도 없고, 해당은 단기세율을 적용했다고 적는다", () => {
    const o = { acquisitionDate: D("2026-10-01") };
    const unknown = run("unknown", o);
    expect(unknown.calculatedTax).toBe(348_250_000); // 497,500,000 × 70%
    expect([noticeOf(unknown), unknown.surchargeReliefReference]).toEqual([undefined, undefined]);
    const yes = run("yes", o);
    expect(yes.calculatedTax).toBe(348_250_000);
    expect(applied(yes)).toContain("단기세율을 적용했습니다");
    expect(applied(yes)).not.toContain("비워 둡니다");
    expect(applied(run("yes"))).toContain("이 가산율로 계산했습니다");
  });
  const split = (a: Answer, land: string, building: string, landGain: number, buildingGain: number) =>
    house(a, {
      transferPrice: landGain + buildingGain + 200_000_000, landTransferPrice: landGain + 100_000_000, buildingTransferPrice: buildingGain + 100_000_000,
      landStandardPriceAtTransfer: landGain + 100_000_000, buildingStandardPriceAtTransfer: buildingGain + 100_000_000, acquisitionPrice: 200_000_000,
      landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000, isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual",
      acquisitionDate: D(building), landAcquisitionDate: D(land),
    } as Partial<TransferTaxInput>);
  it("건물만 위기취득 기간(2010년)이고 토지에 중과가 걸리면 병기한다", () => {
    const i = (a: Answer) => calculateTransferTax(split(a, "2025-06-01", "2010-06-01", 500_000_000, 50_000_000), rates);
    const [unknown, yes] = [i("unknown"), i("yes")];
    expect(unknown.calculatedTax).toBe(i("no").calculatedTax);
    expect(yes.calculatedTax).toBeLessThan(unknown.calculatedTax);
    expect(unknown.surchargeReliefReference?.determinedTax).toBe(yes.determinedTax);
    expect(applied(yes)).toBeDefined();
  });
  it("합산 누진(1호)이 이겨도 완화 파트의 호가 남는다 — 세액은 1호 그대로", () => {
    const r = calculateTransferTax(split("yes", "2020-03-01", "2010-03-01", 500_000_000, 500_000_000), rates);
    expect(r.calculatedTax).toBe(383_010_000); // 997,500,000 × 42% − 35,940,000
    expect(r.splitPartRateClauses?.find((p) => p.rateClause === "104-7-1")?.surchargeReliefRate).toBe(0.05);
  });
  it("차손 주택(과세표준 0)만 비완화면 «따로 계산했다» 고지가 없다", () => {
    const loss = item("L", house("no", { transferPrice: 200_000_000, acquisitionPrice: 300_000_000 }));
    const r = agg([item("G", house("yes")), loss]);
    expect(r.calculatedTax).toBe(152_935_000); // 397,500,000 × 45% − 25,940,000
    expect(r.warnings.some((w) => w.includes("가산율별로"))).toBe(false);
  });
  it("답이 섞인 신고는 고지에 자산 이름을 붙인다", () => {
    const r = agg([item("집1", house("yes")), item("집2", house("unknown"))]);
    expect(applied(r)?.startsWith("집1: ")).toBe(true);
    expect(noticeOf(r)?.text.startsWith("집2: ")).toBe(true);
  });
});

describe("국세 파트 합치기 — 3주택 완화 +10%p와 비사업용 토지 +10%p는 세율이 같아도 다른 호다", () => {
  const excess = (a: Answer) =>
    house(a, {
      transferPrice: 800_000_000, landTransferPrice: 480_000_000, buildingTransferPrice: 320_000_000, landStandardPriceAtTransfer: 480_000_000,
      buildingStandardPriceAtTransfer: 320_000_000, acquisitionPrice: 100_000_000, landAcquisitionPrice: 70_000_000, buildingAcquisitionPrice: 30_000_000,
      isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", acquisitionDate: D("2014-04-01"), landAcquisitionDate: D("2014-04-01"),
      buildingFootprintArea: 60, acquisitionArea: 1200, appurtenantLandZone: "non_urban", householdHousingCount: 3,
    } as Partial<TransferTaxInput>);
  it("배율 초과 토지를 주택과 합산하지 않고 파트별 세액을 더한다", () => {
    const r = calculateTransferTax(excess("yes"), rates);
    const no = calculateTransferTax(excess("no"), rates);
    const kinds = r.splitPartRateClauses?.map((p) => [p.kind, p.rateClause]);
    expect(kinds).toEqual(no.splitPartRateClauses?.map((p) => [p.kind, p.rateClause]));
    expect(kinds).toContainEqual(["non_business_land", "104-1-8"]);
    // 지방 완화 폭도 국세의 1/10이다(§103의3⑪)
    expect(no.localIncomeTax - r.localIncomeTax).toBe(Math.floor((no.calculatedTax - r.calculatedTax) / 10));
    expect(r.calculatedTax).toBeLessThan(no.calculatedTax);
  });
});
