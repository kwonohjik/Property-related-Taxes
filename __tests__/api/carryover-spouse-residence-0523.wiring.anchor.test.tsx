// @vitest-environment jsdom
/**
 * anchor(배선): 배우자에게 증여받아 이월과세(「소득세법」 §97의2①)가 적용되는 주택 — 표2 거주기간은 그 배우자가 주택을 취득한 날 이후 거주로 센다
 * (사전-2022-법규재산-0523[법규과-1660], 2022.5.30.). 폼 → ⑧ → ④ → ⑫ → 엔진.
 *
 * 증여 전 거주는 「증여 전 동일세대 거주기간」 칸이 받는다. 이월과세를 적용하지 않은 계산(B)과 직계존비속 증여는 증여받은 날부터 센다.
 * 2012-02-01 배우자 취득(6.5억) · 2024-03-02 증여 · 2027-09-15 18.5억 양도 — 증여 뒤 만 42개월. 세액은 §55① 누진 손계산이다(각 줄 주석).
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { longResidenceScope } from "@/lib/calc/long-residence-scope";
import { makeDefaultAsset, makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { PriorHouseholdResidenceField } from "@/components/calc/transfer/PriorHouseholdResidenceField";
import { CarryoverGiftBlock } from "@/components/calc/transfer/CarryoverGiftBlock";
import { giftPriorResidenceDecides, giftPriorResidenceNotice } from "@/lib/tax-engine/one-house/gift-household-notice";
import type { GiftHouseholdBasis } from "@/lib/tax-engine/one-house/gift-household-basis";
import { houseRow, redevAptForm } from "../calc/_helpers/redev-one-house-route";
import { aAsset, aForm } from "../calc/_helpers/split-carryover-a-form";
import { bAsset, bForm } from "../calc/_helpers/split-carryover-b-form";
import { cAsset, cForm } from "../calc/_helpers/split-carryover-c-form";
import { bgAsset, bgForm } from "../calc/_helpers/carryover-donor-built-bg-form";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const DONOR = "2012-02-01";
const GIFT = "2024-03-02";
const SALE = "2027-09-15";
const RULING = "사전-2022-법규재산-0523";

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<{ status: number; json: J }> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}
const lived = (...p: [string, string][]) => ({ residenceInputMode: "interval", residencePeriods: p.map(([moveInDate, moveOutDate]) => ({ moveInDate, moveOutDate })) });
const SPOUSE = { donorRelation: "spouse", donorSameHousehold: "yes", donorHouseholdHoldingStartDate: DONOR };
const carried = (c: J, over: J = {}): J => ({
  acquisitionCause: "carryover_gift", acquisitionDate: "",
  carryover: { ...(makeDefaultAsset(1) as J).carryover, giftRegistryDate: GIFT, donorAcquisitionDate: DONOR, donorAcquisitionPrice: "650000000", giftTaxAmount: "0", giftDateValuation: "1600000000", ...c },
  ...lived([GIFT, SALE]),
  ...over,
});
const HOUSE = { assetKind: "housing", actualSalePrice: "1850000000", addressJibun: "제주시 2-2", regionCode: "5011010100", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" } };
function form(assets: J[], over: J = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate: SALE, contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice ?? HOUSE.actualSalePrice), 0)), isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...HOUSE, ...a })),
  } as unknown as TransferFormData;
}
const messages = (f: TransferFormData) => [0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f)).map((i) => i.message);
const single = (f: TransferFormData) => post(SINGLE, buildTransferTaxRequestBody(f));
const multi = (f: TransferFormData) => post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }] });
const taxOf = (d: J) => (d.result ?? d.aggregated ?? d).calculatedTax;
const prior = (n: string) => ({ ...SPOUSE, donorPriorHouseholdResidenceMonths: n });

describe("확인 금액 — 단건 · 다건", () => {
  // 과세 양도차익 = 12억 × 6.5/18.5 = 421,621,621
  it.each([
    // 보유 15년 40% + 거주 144 + 42 = 186개월(15년) 40% = 80% → 84,324,325 − 2,500,000 = 81,824,325 × 24% − 5,760,000
    ["증여 전 같은 세대 거주 144개월", prior("144"), 13_877_838],
    // 40% + 거주 42개월(3년) 12% = 52% → 202,378,379 − 2,500,000 = 199,878,379 × 38% − 19,940,000
    ["거주한 적 없음(0)", prior("0"), 56_013_784],
    ["비움", SPOUSE, 56_013_784],
    ["대조 — 계속 같은 세대인 직계는 증여받은 날부터", { ...prior("144"), donorRelation: "lineal" }, 56_013_784],
    ["대조 — 별도세대 직계(1126)", { donorRelation: "lineal", donorSameHousehold: "no" }, 56_013_784],
    ["대조 — 배우자였으나 혼인이 유지되지 않음", { donorRelation: "spouse", donorSameHousehold: "no" }, 56_013_784],
  ] as [string, J, number][])("%s", async (_n, c, tax) => {
    const f = form([carried(c)]);
    expect(messages(f)).toEqual([]);
    const [s, m] = [await single(f), await multi(f)];
    expect([s.status, m.status, taxOf(s.json.data), taxOf(m.json.data)]).toEqual([200, 200, tax, tax]);
  });

  it("A · B가 서로 다른 거주기간이다 — 증여 당시 평가액이 채택을 가른다(§97의2②3호)", async () => {
    // B(미적용) — 증여일부터 보유 3년 12% + 거주 3년 12% = 24%
    //  15.34억: 3.16억 × 6.5/18.5 = 111,027,027 − 26,646,486 = 84,380,541 − 2,500,000 = 81,880,541 × 24% − 5,760,000 = 13,891,329 > A 13,877,838 → B
    //  15.35억: 3.15억 × 6.5/18.5 = 110,675,675 − 26,562,162 = 84,113,513 − 2,500,000 = 81,613,513 × 24% − 5,760,000 = 13,827,243 < A → A
    for (const [v, side, tax, b] of [["1534000000", "B", 13_891_329, 13_891_329], ["1535000000", "A", 13_877_838, 13_827_243]] as const) {
      const f = form([carried({ ...prior("144"), giftDateValuation: v })]);
      expect(messages(f)).toEqual([]);
      const r = (await single(f)).json.data.result;
      const d = r.carryoverTaxationDetail;
      expect([d.adoptedScenario, d.scenarioA.determinedTax, d.scenarioB.determinedTax, r.calculatedTax], v).toEqual([side, 13_877_838, b, tax]);
    }
  });
});

const resultOf = async (f: TransferFormData): Promise<J> => {
  expect(messages(f)).toEqual([]);
  const r = await single(f);
  expect(r.status).toBe(200);
  return r.json.data.result;
};
const spouseNotices = (r: J): string[] => (r.warnings ?? []).filter((w: string) => w.includes("확인 필요") && w.includes(RULING));
const cells = (r: J, mode: J, f: J) => buildRows(r, mode, f, f.assets[0]).find((x) => x.label === "거주기간") as J;

describe("결과 — 사유 · 확인 필요 · 거주기간 표시", () => {
  it("장기거주 기본공제의 거주 10년에는 더하지 않는다 — 250만원 · 사유 residence_period", async () => {
    const r = await resultOf(form([carried(prior("144"))]));
    expect([r.basicDeduction, r.longResidenceDeduction]).toEqual([2_500_000, { applied: false, reasons: ["residence_period"] }]);
  });
  it("비운 칸은 확인 필요를 한 번 싣고, 0 · 144는 싣지 않는다(단건 · 다건)", async () => {
    for (const [c, n] of [[SPOUSE, 1], [prior("0"), 0], [prior("144"), 0], [{ ...SPOUSE, donorRelation: "lineal" }, 0]] as const) {
      const f = form([carried(c)]);
      const d = (await multi(f)).json.data;
      expect([spouseNotices(await resultOf(f)).length, spouseNotices(d.aggregated ?? d.result ?? d).length], JSON.stringify(c)).toEqual([n, n]);
    }
  });
  it("채워도 거주 연수가 늘지 않으면 싣지 않는다 — 세대 보유 시작 2024-01-02면 많아야 2 + 42 = 44개월(3년)", async () => {
    expect(spouseNotices(await resultOf(form([carried({ ...SPOUSE, donorHouseholdHoldingStartDate: "2024-01-02" })])))).toEqual([]);
  });
  it("신고서 · 상세명세서의 거주기간은 공제율에 쓴 186개월(15년 6개월)이다", async () => {
    const f = form([carried(prior("144"))]);
    const r = await resultOf(f);
    const row = cells(r, "single", f);
    expect(row.values.total).toBe("15년 6월");
    expect(row.roseNotes.total).toBe(`배우자에게 증여받기 전 같은 세대로 거주한 144개월 포함 — 이월과세 적용 (${RULING})`);
    const item = buildStatementItems(r, f, f.assets[0], undefined, undefined).get("residencePeriod")!;
    expect([item.value, item.formula]).toEqual(["15년 6월", "2024-03-02~2027-09-15 + 증여 전 같은 세대 거주 144개월 = 15년 6월"]);
    const blank = form([carried(SPOUSE)]);
    const b = cells(await resultOf(blank), "single", blank);
    expect([b.values.total, b.roseNotes]).toEqual(["3년 6월", undefined]);
  });
  it("2주택이라 표1을 적용했으면 거주기간에 증여 전 거주를 적지 않는다 — 공제율에 쓰지 않았다", async () => {
    const other = houseRow("r", "2018-09-27", { region: "capital", regionCode: "1168010100", officialPrice: "900000000", isApartment: true, acquisitionOrigin: "general" } as never);
    const f = form([carried(prior("144"))], { houses: [other], householdHousingCount: "2", householdNoOtherHousesConfirmed: false });
    const r = await resultOf(f);
    // 과세 양도차익 12억 전액 × 표1 30%
    expect([r.longTermHoldingRate, r.longTermHoldingDeduction]).toEqual([0.3, 360_000_000]);
    const row = cells(r, "single", f);
    expect([row.values.total, row.roseNotes]).toEqual(["3년 6월", undefined]);
  });
  it("B를 채택하면 거주기간은 증여받은 날부터다", async () => {
    const f = form([carried({ ...prior("144"), giftDateValuation: "1534000000" })]);
    expect(cells(await resultOf(f), "single", f).values.total).toBe("3년 6월");
  });
});

const SPLIT_ONE = { householdHousingCount: "1", isOneHousehold: true, transferDate: SALE, filingDate: "2027-11-30", contractTotalPrice: "1850000000" };
// 토지 6억(취득 2억 · 평가 5.9억) · 건물 12.5억(취득 11억 · 평가 11억) — 건물은 §97의2②3호로 미적용, 토지만 적용
// 과세 양도차익 5.5억 × 6.5/18.5 = 193,243,243 — 토지 4억분 140,540,540 · 건물 (12.5억 − 11억)분 52,702,703(증여일부터 12% + 12% = 24% → 공제 12,648,648)
const landOnlyApplied = (c: J, over: J = {}, formOver: J = {}) =>
  cForm({ ...SPLIT_ONE, ...formOver } as J, cAsset({
    actualSalePrice: "1,850,000,000", landTransferPrice: "600,000,000", buildingTransferPrice: "1,250,000,000", landStandardPriceAtTransfer: "600,000,000", buildingStandardPriceAtTransfer: "1,250,000,000",
    regionCode: "5011010100", addressJibun: "제주시 2-2", landAcquisitionPrice: "590,000,000", buildingAcquisitionPrice: "1,100,000,000", ...lived([GIFT, SALE]), ...over,
    carryover: { ...(cAsset() as J).carryover, giftRegistryDate: GIFT, donorAcquisitionDate: DONOR, giftTaxCalculated: "0", ...SPOUSE, donorAcquisitionPrice: "1,100,000,000", giftTaxBase: "1,690,000,000", ...c },
    landCarryover: { ...(cAsset() as J).landCarryover, donorAcquisitionDate: DONOR, donorAcquisitionPrice: "200,000,000" },
  }));

describe("토지 · 건물 파트 — 이월과세를 적용한 파트에만 더한다", () => {
  const one = SPLIT_ONE;
  const price = {
    actualSalePrice: "1,850,000,000", landTransferPrice: "300,000,000", buildingTransferPrice: "1,550,000,000", landStandardPriceAtTransfer: "300,000,000", buildingStandardPriceAtTransfer: "1,550,000,000",
    regionCode: "5011010100", addressJibun: "제주시 2-2", ...lived([GIFT, SALE]),
  };
  const event = { giftRegistryDate: GIFT, donorAcquisitionDate: DONOR, donorAcquisitionPrice: "450,000,000", giftTaxCalculated: "0", ...prior("144") };
  // 과세 양도차익 — 토지 (3억 − 2억) × 6.5/18.5 = 35,135,135 · 건물 (15.5억 − 4.5억) × 6.5/18.5 = 386,486,486
  const whole = (landDate: string, c: J = {}, over: J = {}) =>
    cForm(one as J, cAsset({
      ...price, landAcquisitionPrice: "290,000,000", buildingAcquisitionPrice: "1,530,000,000", ...over,
      carryover: { ...(cAsset() as J).carryover, ...event, giftTaxBase: "1,820,000,000", ...c },
      landCarryover: { ...(cAsset() as J).landCarryover, donorAcquisitionDate: landDate, donorAcquisitionPrice: "200,000,000" },
    }));

  it("통째 증여 · 토지와 건물 취득일이 같으면 나누지 않은 자산과 같다", async () => {
    const r = await resultOf(whole(DONOR));
    expect([r.calculatedTax, r.splitDetail.land.longTermRate, r.splitDetail.building.longTermRate]).toEqual([13_877_838, 0.8, 0.8]);
  });
  it("배우자가 토지를 나중에 취득했으면 토지는 그 보유기간까지만 — 50 + 42 = 92개월(7년)", async () => {
    const f = whole("2020-01-01");
    const r = await resultOf(f);
    // 토지 28% + 28% = 56% → 19,675,675 · 건물 80% → 309,189,188 · 소득 92,756,758 − 2,500,000 = 90,256,758 × 35% − 15,440,000
    expect([r.calculatedTax, r.splitDetail.land.longTermRate, r.splitDetail.building.longTermRate]).toEqual([16_149_865, 0.56, 0.8]);
    const row = cells(r, "split-2col", f);
    expect([row.values.land, row.values.building]).toEqual(["7년 8월", "15년 6월"]);
    expect(row.roseNotes.land).toContain("그 토지 보유기간까지만 더함");
  });
  it("건물만 이월과세 — 본인이 산 토지에는 더하지 않는다", async () => {
    const f = bForm(one as J, bAsset({
      ...price, landAcquisitionDate: DONOR, landAcquisitionPrice: "200,000,000", buildingAcquisitionPrice: "1,530,000,000",
      carryover: { ...(bAsset() as J).carryover, ...event, giftTaxBase: "1,530,000,000" },
    }));
    const r = await resultOf(f);
    // 토지 40% + 거주 3년 12% = 52% → 18,270,270 · 건물 309,189,188 · 소득 94,162,163 − 2,500,000 = 91,662,163 × 35% − 15,440,000
    expect([r.calculatedTax, r.splitDetail.land.longTermRate, r.splitDetail.building.longTermRate]).toEqual([16_641_757, 0.52, 0.8]);
    const row = cells(r, "split-2col", f);
    expect([row.values.land, row.values.building]).toEqual(["3년 0월", "15년 6월"]);
  });
  it("토지만 적용됐을 때 — 채운 개월은 토지 공제율에, 비운 칸은 확인 필요 한 번", async () => {
    // 비움 · 12개월 — 토지 표1 30%(표2는 12% + 12% · 12% + 16%) → 42,162,162. 소득 98,378,378 + 40,054,055 − 2,500,000 = 135,932,433 × 35% − 15,440,000
    // 144개월 — 토지 12% + 40% = 52% → 73,081,080. 소득 67,459,460 + 40,054,055 − 2,500,000 = 105,013,515 × 35% − 15,440,000
    for (const [months, tax, landRate, n] of [["", 32_136_351, 0.3, 1], ["12", 32_136_351, 0.3, 0], ["144", 21_314_730, 0.52, 0]] as const) {
      const f = landOnlyApplied({ donorPriorHouseholdResidenceMonths: months });
      const r = await resultOf(f);
      expect([r.splitDetail.land.carryover.judgment, r.splitDetail.building.carryover.judgment], months).toEqual(["applied", "excluded"]);
      expect([r.calculatedTax, r.splitDetail.land.longTermRate, spouseNotices(r).length], months).toEqual([tax, landRate, n]);
      if (n) expect(spouseNotices(r)[0]).toContain("이월과세가 적용된 토지는");
      const row = cells(r, "split-2col", f);
      // 표1이 이긴 토지는 거주기간별 공제율을 쓰지 않았다 — 칸도 주석도 비운다
      expect([row.values.land, row.values.building, row.roseNotes?.land], months).toEqual(
        months === "144" ? ["15년 6월", "3년 6월", expect.stringContaining("토지에만 증여 전 거주를 더함")] : [undefined, undefined, undefined],
      );
    }
    // 증여 뒤 거주 10개월(표1) — 표2 대상이 될 수 있다는 고지 하나이고, 토지에 적용된 이월과세를 근거로 적는다
    const short = await resultOf(landOnlyApplied({}, lived(["2026-11-10", SALE])));
    const texts = (short.warnings ?? []).filter((w: string) => w.includes(RULING));
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain("증여 전 동일세대 거주 개월이 입력되지 않았기에");
  });
  it("두 파트 모두 미적용(§97의2②3호)이면 이월과세가 적용됐다는 고지를 싣지 않는다", async () => {
    const low = { landAcquisitionPrice: "100,000,000", buildingAcquisitionPrice: "500,000,000" };
    for (const period of [["2026-11-10", SALE], [GIFT, SALE]] as [string, string][]) {
      const r = await resultOf(whole(DONOR, { donorPriorHouseholdResidenceMonths: "" }, { ...low, ...lived(period) }));
      expect([r.splitDetail.land.carryover.judgment, r.splitDetail.building.carryover.judgment]).toEqual(["excluded", "excluded"]);
      expect((r.warnings ?? []).filter((w: string) => w.includes(RULING)), period[0]).toEqual([]);
    }
  });
  it("건물만 적용 — 본인이 오래 보유한 토지가 표1이면 토지 거주기간 칸을 비운다", async () => {
    const f = bForm(one as J, bAsset({
      ...price, ...lived([GIFT, "2026-04-15"]), landAcquisitionDate: "1995-03-01", landAcquisitionPrice: "200,000,000", buildingAcquisitionPrice: "1,530,000,000",
      carryover: { ...(bAsset() as J).carryover, ...event, donorAcquisitionDate: "2022-02-01", donorHouseholdHoldingStartDate: "2022-02-01", donorPriorHouseholdResidenceMonths: "25", giftTaxBase: "1,530,000,000" },
    }));
    const r = await resultOf(f);
    // 토지 표1 30% > 표2 5년 20% + 거주 2년 8% · 건물 5년 20% + 거주 25 + 25 = 50개월(4년) 16%
    expect([r.splitDetail.land.longTermRate, r.splitDetail.building.longTermRate]).toEqual([0.3, 0.36]);
    const row = cells(r, "split-2col", f);
    expect([row.values.land, row.values.building, row.roseNotes?.land]).toEqual([undefined, "4년 2월", undefined]);
  });
  it("두 파트 모두 적용 · 증여 뒤 거주 10개월 — 표1로 계산하고 표2 대상이 될 수 있다는 확인 필요를 한 번 싣는다", async () => {
    // 비움 — 표1 30% → 295,135,135 − 2,500,000 = 292,635,135 × 38% − 19,940,000 · 144개월 — 거주 154개월(12년) → 80%
    for (const [months, tax, n] of [["", 91_261_351, 1], ["0", 91_261_351, 0], ["144", 13_877_838, 0]] as const) {
      const f = whole(DONOR, { donorPriorHouseholdResidenceMonths: months }, lived(["2026-11-10", SALE]));
      const r = await resultOf(f);
      const blank = (r.warnings ?? []).filter((w: string) => w.includes("증여 전 동일세대 거주 개월이 입력되지 않았기에"));
      expect([r.calculatedTax, blank.length, spouseNotices(r).length], months).toEqual([tax, n, 0]);
      if (n) expect(blank[0]).toContain(RULING);
    }
  });
  it("토지만 이월과세 — 건물은 본인이 취득했으므로 관계와 무관하게 같다", async () => {
    for (const donorRelation of ["spouse", "lineal"]) {
      const f = aForm("purchase", one as J, aAsset("purchase", {
        ...price, ...lived(["2012-02-10", SALE]), acquisitionDate: DONOR, landAcquisitionDate: GIFT, buildingAcquisitionPrice: "450,000,000", landAcquisitionPrice: "290,000,000",
        landCarryover: { ...(aAsset() as J).landCarryover, giftRegistryDate: GIFT, donorAcquisitionDate: DONOR, donorAcquisitionPrice: "200,000,000", giftTaxCalculated: "0", giftTaxBase: "290,000,000", donorRelation },
      }));
      expect((await resultOf(f)).calculatedTax, donorRelation).toBe(13_877_838);
    }
  });
});

describe("형제 경로", () => {
  it("재개발 완공주택 — 종전주택 거주에 더하고 납부 청산금분에는 더하지 않는다", async () => {
    const apt = (c: J, o: J = {}) =>
      redevAptForm({
        kind: "redevelopment_apt", price: "2000000000",
        assetOver: {
          ...carried({ ...SPOUSE, giftRegistryDate: "2023-03-02", donorAcquisitionDate: "2008-01-01", donorHouseholdHoldingStartDate: "2008-01-01", donorAcquisitionPrice: "400000000", ...c }),
          regionCode: "5011010100", addressJibun: "제주시 1-1", residenceInputMode: "direct", residencePeriodMonthsAsset: "0", residencePeriods: [], redevApprovalDate: "2024-06-01", redevCompletionDate: "2026-06-01",
          redevPriorResidenceStartDate: "2023-03-02", redevPriorResidenceEndDate: "2024-06-01", redevPriorHouseResidenceMonths: "15", redevNewHouseResidenceMonths: "0", ...o,
        } as never,
        formOver: { transferDate: "2027-06-15", filingDate: "2027-08-31", residencePeriodMonths: "0" } as never,
      });
    // 과세 양도차익 (20억 − 12억)/20억 = 40% — 기존건물분 14억 → 5.6억 · 청산금분 1억 → 4,000만(표1 6% → 3,760만)
    //  15 + 140 = 155개월(12년) → 80% → 1.12억 + 3,760만 − 250만 = 1.471억 × 35% − 1,544만
    const filled = await resultOf(apt({ donorPriorHouseholdResidenceMonths: "140" }));
    expect([filled.calculatedTax, filled.redevelopmentDetail.lthdResidenceAttribution.existingResidenceMonths, filled.redevelopmentDetail.lthdResidenceAttribution.payResidenceMonths]).toEqual([36_045_000, 155, 0]);
    //  비움 — 15개월이라 표1 30% → 3.92억 + 3,760만 − 250만 = 4.271억 × 40% − 2,594만
    const blank = await resultOf(apt({}));
    expect([blank.calculatedTax, spouseNotices(blank).length]).toEqual([144_900_000, 1]);
    expect((await resultOf(apt({ donorPriorHouseholdResidenceMonths: "140", donorRelation: "lineal" }))).calculatedTax).toBe(144_900_000);
    // 나누지 않은 거주기간 칸도 같다
    const step4 = { redevPriorResidenceStartDate: "", redevPriorResidenceEndDate: "", redevPriorHouseResidenceMonths: "", redevNewHouseResidenceMonths: "", residencePeriodMonthsAsset: "15" };
    expect((await resultOf(apt({ donorPriorHouseholdResidenceMonths: "140" }, step4))).calculatedTax).toBe(36_045_000);
  });

  it("장기임대주택 보유자의 거주주택(§155⑳) — 공제율 · 고지 · 표시가 일반 경로와 같다", async () => {
    const unit = {
      ...makeDefaultRentalUnit(), businessRegistrationDate: "2019-09-26", rentalRegistrationDate: "2019-09-26", rentalRegisteredDate: "2019-09-26",
      standardPriceAtRentalStart: "100,000,000", rentalInputMode: "direct" as const, rentalMonths: "96", requirementsConfirmed: true,
    };
    const rental = { applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none", counterpartHouseResidedTwoYears: "" };
    const row = houseRow("r", "2018-09-27", { region: "non_capital", regionCode: "4682025021", officialPrice: "100000000", isApartment: false, acquisitionOrigin: "general", isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "100000000" } as never);
    const f = (c: J) => form([carried(c, { rentalHousingException: rental })], { houses: [row], householdHousingCount: "2", householdNoOtherHousesConfirmed: false });
    // 이 경로는 비과세분을 먼저 떼고 공제해 1원 적다
    const filled = await resultOf(f(prior("144")));
    expect([filled.rentalHousingExceptionDetail.applied, filled.calculatedTax, spouseNotices(filled).length]).toEqual([true, 13_877_837, 0]);
    expect(cells(filled, "single", f(prior("144"))).values.total).toBe("15년 6월");
    const blank = await resultOf(f(SPOUSE));
    expect([blank.calculatedTax, spouseNotices(blank).length]).toEqual([56_013_783, 1]);
    expect((await resultOf(f({ ...prior("144"), donorRelation: "lineal" }))).calculatedTax).toBe(56_013_783);
  });

  it("거주주택(§155⑳)의 토지만 이월과세가 적용됐을 때도 비운 칸을 고지한다 · 부수토지 카드로 나눠도 한 장과 같다", async () => {
    const unit = {
      ...makeDefaultRentalUnit(), businessRegistrationDate: "2019-09-26", rentalRegistrationDate: "2019-09-26", rentalRegisteredDate: "2019-09-26",
      standardPriceAtRentalStart: "100,000,000", rentalInputMode: "direct" as const, rentalMonths: "96", requirementsConfirmed: true,
    };
    const rentalOf = (over: J = {}) => ({ rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none", counterpartHouseResidedTwoYears: "", ...over } });
    const row = houseRow("r", "2018-09-27", { region: "non_capital", regionCode: "4682025021", officialPrice: "100000000", isApartment: false, acquisitionOrigin: "general", isLongTermRental: true, rentalType: "A", rentalStartOfficialPrice: "100000000" } as never);
    const two = { houses: [row], householdHousingCount: "2", householdNoOtherHousesConfirmed: false };
    // 일반 경로 「토지만 적용됐을 때」와 같은 시료 — 이 경로는 비과세분을 먼저 떼고 공제한다
    for (const [months, tax, n] of [["", 32_136_351, 1], ["144", 21_314_729, 0]] as const) {
      const r = await resultOf(landOnlyApplied({ donorPriorHouseholdResidenceMonths: months }, rentalOf(), two));
      expect([r.rentalHousingExceptionDetail.applied, r.calculatedTax, spouseNotices(r).length], months).toEqual([true, tax, n]);
      if (n) expect(spouseNotices(r)[0]).toContain("이월과세가 적용된 토지는");
    }
    const cards = async (c: J, over: J) => {
      const f = form([
        carried({ donorAcquisitionPrice: "450000000", giftDateValuation: "1530000000", ...c }, { actualSalePrice: "1550000000", buildingFootprintArea: "100", appurtenantLandZone: "non_urban", ...over }),
        carried({ donorRelation: "spouse", donorAcquisitionPrice: "200000000", giftDateValuation: "290000000" }, { assetKind: "land", actualSalePrice: "300000000", landNature: "appurtenant", acquisitionArea: "200", transferArea: "200", ...lived() }),
      ], { ...two, contractTotalPrice: "1850000000" });
      expect(messages(f)).toEqual([]);
      return (await single(f)).json.data.aggregated.calculatedTax;
    };
    expect(await cards(prior("144"), rentalOf())).toBe(13_877_837); // 두 카드 모두 80%(한 장과 같다)
    // 직전거주주택보유주택(§161 안분)도 두 장과 한 장이 같다
    const b = rentalOf({ scenario: "B", priorResidenceTransferDate: "2022-06-01", standardPriceAtAcquisitionForPhrp: "300000000", standardPriceAtPriorTransfer: "600000000", standardPriceAtTransferForPhrp: "900000000", postRegistrationResidenceMonths: "42", priorRentalExemptionHistory: "used", counterpartHouseResidedTwoYears: "yes" });
    expect(await cards(prior("144"), b)).toBe((await resultOf(form([carried(prior("144"), b)], two))).calculatedTax);
  });

  it("부담부증여 양도분의 이월과세", async () => {
    const f = (c: J) =>
      ({
        ...bgForm(bgAsset("appraisal", { donorBuilt: false, donorAcquisitionDate: "2010-06-01", ...c } as J, {
          bgMarketValueAtTransfer: "2,000,000,000", bgActualAcquisitionTotal: "1,700,000,000", standardPriceAtTransfer: "1,200,000,000", standardPriceAtAcq: "1,000,000,000", ...lived(["2023-06-01", "2026-02-16"]),
        } as J)),
        isOneHousehold: true, householdHousingCount: "1", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
      }) as unknown as TransferFormData;
    // 채무 5억 − 취득 0.5억 − 개산공제 112.5만 = 448,875,000 × 40% = 179,550,000 · 거주 32 + 150 = 182개월 → 80% → 35,910,000 − 2,500,000 = 33,410,000 × 15% − 1,260,000
    expect((await resultOf(f({ ...SPOUSE, donorHouseholdHoldingStartDate: "2010-06-01", donorPriorHouseholdResidenceMonths: "150" }))).calculatedTax).toBe(3_751_500);
    // 직계 — 40% + 거주 2년 8% = 48% → 93,366,000 − 2,500,000 = 90,866,000 × 35% − 15,440,000
    expect((await resultOf(f({ donorRelation: "lineal", donorSameHousehold: "no" }))).calculatedTax).toBe(16_363_100);
  });
});

describe("같은 주택의 지분 분할 — 카드 순서와 무관하다", () => {
  const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
  const shares = (a: J, b: J) => form([a, b], { assetSplitMode: "fractional", contractTotalPrice: "1850000000" });
  const own = (over: J = {}) => ({ ...half, acquisitionCause: "purchase", acquisitionDate: DONOR, fixedAcquisitionPrice: "650000000", ...over });
  const spouse = (v: string, c: J = {}, over: J = {}) => carried({ ...SPOUSE, giftDateValuation: v, ...c }, { ...half, ...over });
  const run = async (f: TransferFormData) => {
    const body = buildTransferTaxRequestBody(f) as J;
    const r = await post(SINGLE, body);
    expect([messages(f), r.status]).toEqual([[], 200]);
    const { calculatedTax, properties, basicDeduction, warnings } = r.json.data.aggregated;
    return { body, tax: calculatedTax, basicDeduction, warnings: warnings as string[], side: properties.map((p: J) => p.carryoverTaxationDetail?.adoptedScenario).filter(Boolean) };
  };

  // 지분마다 과세 양도차익 6억 × 6.5/18.5 = 210,810,810 · 표2 80% → 42,162,162. 본인 지분은 2012년부터 187개월(15년) 거주라 장기거주 기본공제 2,500만원
  it.each([
    // A — 42,162,162 × 2 − 25,000,000 = 59,324,324 × 24% − 5,760,000
    ["1600000000", "A", 8_477_837],
    // B — (9.25억 − 6.5억) × 6.5/18.5 = 96,621,621 × 24% → 73,432,432 + 42,162,162 − 25,000,000 = 90,594,594 × 35% − 15,440,000
    ["1300000000", "B", 16_268_107],
  ])("증여 당시 평가액 %s → %s 채택", async (v, side, tax) => {
    const ownFirst = await run(shares(own(lived(["2012-02-10", SALE])), spouse(v, {}, lived())));
    const spouseFirst = await run(shares(spouse(v, { donorPriorHouseholdResidenceMonths: "144" }), own()));
    expect([ownFirst.tax, ownFirst.side, spouseFirst.tax, spouseFirst.side]).toEqual([tax, [side], tax, [side]]);
    const c = ownFirst.body.companionAssets[0];
    expect([ownFirst.body.residencePeriodMonths, c.residencePeriodMonths, c.carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([187, 42, 145]); // 전체 187개월 = 증여 전 145 + 뒤 42
  });

  it.each([
    // 본인 지분 40% + 거주 63 + 42 = 105개월(8년) 32% = 72% · 배우자 지분 100 + 42 = 142개월 → 80%. 59,027,027 + 42,162,162 − 2,500,000 = 98,689,189 × 35% − 15,440,000
    ["2015-03-01", "2020-06-30", "100", 19_101_216],
    // 본인 지분 보유 11년 40% + 거주 23 + 42 = 65개월(5년) 20% = 60% · 배우자 지분 72 + 42 = 114개월(9년) 36% → 76%. 84,324,324 + 50,594,595 − 2,500,000 = 132,418,919 × 35% − 15,440,000
    ["2016-03-01", "2018-02-28", "72", 30_906_621],
    // 취득하기 전날까지만 거주 — 본인 지분 보유 9년 36% + 거주 42개월(3년) 12% = 48% · 배우자 지분 75 + 42 = 117개월(9년) → 76%. 109,621,622 + 50,594,595 − 2,500,000 = 157,716,217 × 38% − 19,940,000
    ["2018-06-01", "2018-05-31", "75", 39_992_162],
  ] as [string, string, string, number][])("본인이 배우자보다 늦게 산 지분(%s) — 그 전 거주를 더하지 않는다", async (acq, out, months, tax) => {
    const first = (p: [string, string][]) => own({ acquisitionDate: acq, ...lived(...p) });
    const before: [string, string][] = acq < out ? [[acq, out]] : [];
    const ownFirst = await run(shares(first([...before, [GIFT, SALE]]), spouse("1600000000", { donorPriorHouseholdResidenceMonths: months }, lived())));
    const spouseFirst = await run(shares(spouse("1600000000", { donorPriorHouseholdResidenceMonths: months }), first([])));
    expect([ownFirst.tax, spouseFirst.tax]).toEqual([tax, tax]);
    expect([ownFirst.basicDeduction, spouseFirst.basicDeduction]).toEqual([2_500_000, 2_500_000]);
    // 본인 지분의 확실한 거주가 10년이 안 되므로 장기거주 기본공제 요건도 묻지 않는다
    expect(longResidenceScope(shares(spouse("1600000000", { donorPriorHouseholdResidenceMonths: months }), first([])))).toBeUndefined();
    // 첫 카드의 개월 수만으로는 본인 지분을 산 뒤의 거주인지 알 수 없다 — 확인 필요와 카드 순서 안내
    const unknown = (w: string) => w.includes("먼저 취득한 지분을 첫 번째 카드로");
    expect([ownFirst.warnings.filter(unknown).length, spouseFirst.warnings.filter(unknown).length]).toEqual([0, 1]);
    // API 직접 호출(지분 카드에 거주 개월 없음)도 같은 값을 승계한다
    const { residencePeriodMonths: _sent, ...share } = spouseFirst.body.companionAssets[0];
    const api = await post(SINGLE, { ...spouseFirst.body, companionAssets: [share] });
    expect([api.status, api.json.data.aggregated.calculatedTax]).toEqual([200, tax]);
  });

  it("배우자에게 두 번 나눠 증여받은 지분 — 나중에 받은 지분이 첫 카드여도 먼저 받은 지분의 보유 중 거주를 확실한 만큼 더한다", async () => {
    const early = (over: J) => spouse("1600000000", { giftRegistryDate: "2020-03-02", donorPriorHouseholdResidenceMonths: "59" }, over);
    const late = (over: J = {}) => spouse("1600000000", { donorPriorHouseholdResidenceMonths: "107" }, over);
    // 2015-03-05부터 계속 거주. 나중 지분(A) 107 + 42 = 149개월 → 80% → 42,162,162 · 먼저 받은 지분(B — 평가액 8억, 과세 양도차익 1.25억 × 6.5/18.5 = 43,918,918) 보유 7년 28%
    //  먼저 받은 지분이 첫 카드 — 거주 90개월(7년) 28% → 19,324,324. 합 61,486,486 − 2,500,000 = 58,986,486 × 24% − 5,760,000
    const earlyFirst = await run(shares(early(lived(["2020-03-02", SALE])), late(lived())));
    //  나중 지분이 첫 카드 — 107개월 중 2020-03-02 이후로 확실한 9개월 + 42 = 51개월(4년) 16% → 44% → 24,594,595. 합 66,756,757 − 2,500,000 = 64,256,757 × 24% − 5,760,000
    const lateFirst = await run(shares(late(), early(lived())));
    expect([earlyFirst.tax, earlyFirst.side, lateFirst.tax, lateFirst.side]).toEqual([8_396_756, ["B", "A"], 9_661_621, ["A", "B"]]);
    expect(lateFirst.warnings.filter((w) => w.includes("확실한 9개월만"))).toHaveLength(1);
  });

  it.each([
    // 증여 전 · 후로 나눠도 합은 전체 개월이다 — 두 지분의 공제율이 같다(소득 421,621,620 × (1 − 율))
    ["2019-09-10", 54, 25_003_918], // 96개월(8년) 72% → 118,054,054 − 2,500,000 = 115,554,054 × 35% − 15,440,000
    ["2017-09-05", 78, 8_477_837], // 120개월(10년) 80% → 84,324,324 − 25,000,000 = 59,324,324 × 24% − 5,760,000
    ["2021-09-10", 30, 36_809_324], // 72개월(6년) 64% → 151,783,783 − 2,500,000 = 149,283,783 × 35% − 15,440,000
    ["2018-09-14", 66, 19_101_216], // 108개월(9년) 76% → 101,189,189 − 2,500,000 = 98,689,189 × 35% − 15,440,000
  ] as [string, number, number][])("%s부터 계속 거주 — 증여 등기접수일에서 나눠도 한 달이 줄지 않는다", async (from, before, tax) => {
    const r = await run(shares(own(lived([from, SALE])), spouse("1600000000", {}, lived())));
    expect(r.tax).toBe(tax);
    const c = r.body.companionAssets[0];
    expect([c.residencePeriodMonths, c.carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([42, before]);
  });

  it.each([
    // 구간에서 센 60 + 42 = 102개월(8년) — 본인 지분 32% + 32% = 64% · 배우자 지분 72%. 75,891,892 + 59,027,027 − 2,500,000 = 132,418,919 × 35% − 15,440,000 · 144개월이면 배우자 지분 80% → 115,554,054
    ["2019-03-01", SALE, 60, 30_906_621, "144", 25_003_918],
    // 64 + 42 = 106개월(8년) — 두 지분 72% · 100개월이면 배우자 지분 80%
    ["2015-03-01", "2020-06-30", 64, 25_003_918, "100", 19_101_216],
  ] as [string, string, number, number, string, number][])("본인 지분(%s 취득)의 거주 구간이 세대 보유 시작일까지 닿지 않고 칸이 비었으면 센 개월만 더하고 확인 필요를 싣는다", async (acq, out, counted, tax, months, filledTax) => {
    const periods: [string, string][] = out === SALE ? [[acq, SALE]] : [[acq, out], [GIFT, SALE]];
    const f = (c: J) => shares(own({ acquisitionDate: acq, ...lived(...periods) }), spouse("1600000000", c, lived()));
    const [blank, filled] = [await run(f({})), await run(f({ donorPriorHouseholdResidenceMonths: months }))];
    expect([blank.tax, filled.tax]).toEqual([tax, filledTax]);
    expect(blank.body.companionAssets[0].carryoverTaxation.donorPriorHouseholdResidenceMonths).toBe(counted);
    const need = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("확인 필요") && w.includes(RULING));
    expect([need(blank).length, need(filled).length]).toEqual([1, 0]);
    expect(need(blank)[0]).toContain(`${counted}개월만`);
  });

  it("구간에서 센 개월로도 거주 2년이 안 되면 표1로 계산하고 표2 대상이 될 수 있다는 확인 필요를 싣는다", async () => {
    const f = (c: J) => shares(own({ acquisitionDate: "2023-01-01", ...lived(["2023-01-10", "2023-06-09"]) }), spouse("1600000000", c, lived()));
    // 본인 지분 보유 4년 표1 8% → 193,945,946 · 배우자 지분 보유 15년 표1 30% → 147,567,567. 합 341,513,513 − 2,500,000 = 339,013,513 × 40% − 25,940,000
    const blank = await run(f({}));
    expect([blank.tax, blank.body.companionAssets[0].carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([109_665_405, 5]);
    const need = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("증여 전 동일세대 거주 개월이 입력되지 않았기에"));
    expect([need(blank).length, need(await run(f({ donorPriorHouseholdResidenceMonths: "5" }))).length]).toEqual([1, 0]);
  });

  it("일부만 센 개월은 비과세 거주요건에서도 미답이다 — 전부 거주했다면 결론이 바뀔 때 확인 필요", () => {
    const basis = {
      giftDate: new Date(GIFT), donorAcquisitionDate: new Date(DONOR), continuousSameHousehold: true, householdHoldingStartDate: new Date(DONOR),
      priorHouseholdResidenceMonths: 5, priorHouseholdResidencePartial: true,
    };
    const verdictOf = (b: GiftHouseholdBasis) => ((b.priorHouseholdResidenceMonths ?? 0) >= 24 ? "비과세" : "과세");
    expect(giftPriorResidenceDecides(basis, "과세", verdictOf)).toBe(true);
    expect(giftPriorResidenceDecides({ ...basis, priorHouseholdResidencePartial: undefined }, "과세", verdictOf)).toBe(false);
    expect(giftPriorResidenceNotice(basis)?.reason).toContain("전체 개월 수를 입력하세요");
  });

  it("첫 카드가 개월 직접 입력이면 증여 전 · 후를 알 수 없어 ⑧이 구간 입력을 요구한다 — API 직접 호출은 양도일까지의 상한으로 나눈다", async () => {
    const f = shares(own({ residenceInputMode: "direct", residencePeriodMonthsAsset: "187" }), spouse("1600000000", {}, lived()));
    expect(messages(f)).toHaveLength(1);
    expect(messages(f)[0]).toContain("거주한 시점이 필요합니다");
    const r = await post(SINGLE, buildTransferTaxRequestBody(f));
    expect([r.status, r.json.data.aggregated.calculatedTax]).toEqual([200, 8_477_837]);
  });

  it("두 지분을 같은 날 배우자에게 증여받았으면 증여 뒤 거주가 같다 — 배우자가 둘째 지분을 나중에 취득했어도 0개월이 되지 않는다", async () => {
    const later = { donorAcquisitionDate: "2016-02-01", donorHouseholdHoldingStartDate: "2016-02-01", donorPriorHouseholdResidenceMonths: "96" };
    const f = shares(spouse("1600000000", { donorPriorHouseholdResidenceMonths: "144" }), spouse("1600000000", later, lived()));
    // 첫 지분 80%(186개월) → 42,162,162 · 둘째 지분 보유 11년 40% + 거주 96 + 42 = 138개월(11년) 40% = 80% → 42,162,162. 합 84,324,324 − 2,500,000 = 81,824,324 × 24% − 5,760,000
    expect((await run(f)).tax).toBe(13_877_837);
  });

  it("재개발 완공주택 지분 — 종전주택 거주를 증여 등기접수일로 나눈다", async () => {
    const f0 = redevAptForm({ kind: "redevelopment_apt", price: "2000000000", formOver: { transferDate: "2027-06-15", filingDate: "2027-08-31", residencePeriodMonths: "0" } as never });
    const base = {
      ...f0.assets[0], ...half, regionCode: "5011010100", addressJibun: "제주시 1-1", redevApprovalDate: "2024-06-01", redevCompletionDate: "2026-06-01", residencePeriods: [], residenceInputMode: "direct",
      residencePeriodMonthsAsset: "0", redevNewHouseResidenceMonths: "0", redevPriorResidenceStartDate: "2008-01-10", redevPriorResidenceEndDate: "2024-06-01", redevPriorHouseResidenceMonths: "196",
    };
    const c = { ...SPOUSE, giftRegistryDate: "2023-03-02", donorAcquisitionDate: "2008-01-01", donorHouseholdHoldingStartDate: "2008-01-01", donorAcquisitionPrice: "400000000" };
    const { residenceInputMode: _m, residencePeriods: _p, ...gift } = carried(c);
    const later = { ...base, ...gift, redevActualAcquisitionPrice: "" };
    const first = { ...later, carryover: { ...gift.carryover, donorPriorHouseholdResidenceMonths: "181" }, redevPriorResidenceStartDate: "2023-03-02", redevPriorHouseResidenceMonths: "15" };
    const of = (assets: J[]) => run({ ...f0, assetSplitMode: "fractional", assets: assets.map((a, i) => ({ ...a, assetId: `s${i}` })) } as unknown as TransferFormData);
    const [ownFirst, spouseFirst] = [await of([base, later]), await of([first, base])];
    expect([ownFirst.tax, spouseFirst.tax]).toEqual([40_075_819, 40_075_819]);
    const share = ownFirst.body.companionAssets[0];
    expect([share.redevelopment.priorHouseResidenceMonths, share.carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([15, 181]);
    // 2015-05-05 ~ 2023-04-10 = 95개월 — 증여 등기접수일(2023-03-02)에서 나눠도 합이 95개월이다
    const dates = { redevPriorResidenceStartDate: "2015-05-05", redevPriorResidenceEndDate: "2023-04-10", redevPriorHouseResidenceMonths: "95" };
    const cut = (await of([{ ...base, ...dates }, { ...later, ...dates }])).body.companionAssets[0];
    expect([cut.redevelopment.priorHouseResidenceMonths, cut.carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([1, 94]);
  });
});

describe("주택과 부수토지를 카드 두 장으로 함께 양도 — 한 장으로 넣은 값과 같다", () => {
  // 과세 양도차익 — 주택 (15.5억 − 4.5억) × 6.5/18.5 = 386,486,486 · 토지 (3억 − 2억) × 6.5/18.5 = 35,135,135
  const house = (c: J, over: J = {}) =>
    carried({ donorAcquisitionPrice: "450000000", giftDateValuation: "1530000000", ...c }, { actualSalePrice: "1550000000", buildingFootprintArea: "100", appurtenantLandZone: "non_urban", ...over });
  const landBase = { assetKind: "land", actualSalePrice: "300000000", landNature: "appurtenant", acquisitionArea: "200", transferArea: "200", ...lived() };
  const landCard = (c: J = {}, over: J = {}) =>
    carried({ donorRelation: "spouse", donorAcquisitionPrice: "200000000", giftDateValuation: "290000000", ...c }, { ...landBase, ...over });
  const pair = (h: J, l: J) => form([h, l], { contractTotalPrice: "1850000000" });
  const run = async (f: TransferFormData) => {
    expect(messages(f)).toEqual([]);
    const r = await single(f);
    expect(r.status).toBe(200);
    return r.json.data.aggregated;
  };
  it.each([
    // 두 카드 모두 80% → 84,324,325 − 2,500,000 = 81,824,325 × 24% − 5,760,000
    ["144개월", house(prior("144")), landCard(), 13_877_838],
    // 두 카드 모두 40% + 12% = 52% → 202,378,379 − 2,500,000 = 199,878,379 × 38% − 19,940,000
    ["거주한 적 없음(0)", house(prior("0")), landCard(), 56_013_784],
    ["비움", house(SPOUSE), landCard(), 56_013_784],
    // 증여 뒤 10개월 — 표2 대상 판정도 주택과 같다(144 + 10 = 154개월 · 12년)
    ["증여 뒤 거주 10개월", house(prior("144"), lived(["2026-11-10", SALE])), landCard(), 13_877_838],
    // 배우자가 토지를 2020-01-01 취득 — 토지 보유 7년 28% + 거주 50 + 42 = 92개월(7년) 28% = 56% → 19,675,675 · 주택 309,189,188
    ["배우자가 토지를 나중에 취득", house(prior("144")), landCard({ donorAcquisitionDate: "2020-01-01" }), 16_149_865],
    // 토지는 본인이 2012-02-01 매수 — 40% + 증여 뒤 거주 12% = 52% → 18,270,270(증여 전 거주는 이월과세를 적용한 자산에만 더한다)
    ["토지는 본인이 매수", house(prior("144")), { ...landBase, acquisitionCause: "purchase", acquisitionDate: DONOR, fixedAcquisitionPrice: "200000000" }, 16_641_757],
    // 대조 — 직계존비속은 바뀌지 않는다
    ["직계", house({ ...prior("144"), donorRelation: "lineal" }), landCard({ donorRelation: "lineal" }), 58_951_081],
  ] as [string, J, J, number][])("%s", async (_n, h, l, tax) => {
    expect((await run(pair(h, l))).calculatedTax).toBe(tax);
  });
  it("짝 주택이 용도변경 자산이면 토지 카드에도 증여 전 거주를 더하지 않는다", async () => {
    const converted = { hasNonHousingConversion: true, residentialUseStartDate: "2024-06-01", ...lived(["2024-06-15", SALE]) };
    const [zero, filled] = [await run(pair(house(prior("0"), converted), landCard())), await run(pair(house(prior("144"), converted), landCard()))];
    expect(filled.calculatedTax).toBe(zero.calculatedTax);
  });
  it("비운 칸의 확인 필요는 주택 카드에서 한 번만 싣는다", async () => {
    expect(spouseNotices(await run(pair(house(SPOUSE), landCard())))).toHaveLength(1);
  });
});

describe("입력 칸 도움말 — 150자 정책 안에서 관계마다 다르다", () => {
  it.each([[true, RULING, "사전-2025-법규재산-1126"], [false, "사전-2025-법규재산-1126", RULING]])("배우자 이월과세 %s", (spouseCarryover, has, not) => {
    render(<PriorHouseholdResidenceField testId="prior" field="x" value="" onChange={() => {}} spouseCarryover={spouseCarryover} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain(has);
    expect(text).not.toContain(not);
    expect(screen.getByTestId("prior")).toBeTruthy();
    cleanup();
  });
  // 증여 뒤에야 주택으로 보유한 자산은 엔진이 공제율에 더하지 않는다 — 도움말도 그렇게 적는다
  const converted = { hasNonHousingConversion: true, residentialUseStartDate: "2024-06-01", ...lived(["2024-06-15", SALE]) };
  it.each([
    ["일반 주택", {}, true],
    ["비주택을 주택으로 용도변경", converted, false],
    ["토지만 출자한 원조합원의 완공주택", { assetKind: "redevelopment_apt", redevSubject: "apt", redevIsSuccessorMember: "no", redevOriginalAssetType: "land" }, false],
  ] as [string, J, boolean][])("이월과세 카드 — %s", (_n, over, inRate) => {
    const asset = form([carried(prior("144"), over)]).assets[0];
    render(<CarryoverGiftBlock asset={asset} transferDate={SALE} onChange={() => {}} />);
    const text = document.querySelector("[data-field='carryover.donorPriorHouseholdResidenceMonths']")?.textContent ?? "";
    expect(text).toContain("증여 전 동일세대 거주기간");
    expect(text.includes("거주기간 공제율에도 더함")).toBe(inRate);
    cleanup();
  });
  it("용도변경 자산은 개월을 채워도 세액이 같고, 증여 전 입주를 막는 문구도 공제율에 더한다고 하지 않는다", async () => {
    // 보유분 표1 12년 24% + 주택 3년 12% = 36% + 거주 39개월(3년) 12% = 48% → 219,243,243 − 2,500,000 = 216,743,243 × 38% − 19,940,000
    for (const c of [SPOUSE, prior("140")]) expect((await resultOf(form([carried(c, converted)]))).calculatedTax).toBe(62_422_432);
    const m = messages(form([carried(prior("140"), { ...converted, ...lived(["2023-01-01", SALE]) })]));
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("주거용으로 사용한 날 이후 거주만");
    expect(m[0]).not.toContain(RULING);
    const direct = JSON.stringify((await single(form([carried(prior("140"), { ...converted, residenceInputMode: "direct", residencePeriodMonthsAsset: "60" })]))).json);
    expect(direct).toContain("주거용으로 사용한 날 이후 거주만");
    expect(direct).not.toContain(RULING);
  });
});
