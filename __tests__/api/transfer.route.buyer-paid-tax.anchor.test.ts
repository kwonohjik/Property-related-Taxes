/**
 * 매수자 부담 양도소득세 합산 — route anchor (계획서 docs/00-pm/transfer-buyer-paid-tax.plan.md §5)
 * 교재: 분양권 5억 양도(2026.2.16.) · 2.3억 납입 · 지방소득세 포함 매수자 부담 → 부담세액 895,543,478.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: string[], d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { POST as SURCHARGE } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { SAME_DAY_RIGHT_NOTICE } from "@/lib/tax-engine/one-house/same-day-right";
import { POST as ONE_HOUSE } from "@/app/api/calc/one-house-exemption/route";
import { BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { BUYER_PAID_TAX_MESSAGES, MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE } from "@/lib/calc/buyer-paid-tax-scope";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

const ON = { buyerPaysTransferTax: true, buyerPaidTaxScope: "with_surtaxes" };
const base: J = {
  propertyType: "presale_right",
  transferPrice: 500_000_000,
  transferDate: "2026-02-16",
  acquisitionPrice: 230_000_000,
  acquisitionDate: "2025-08-07",
  expenses: 0,
  useEstimatedAcquisition: false,
  transferCause: "general",
  acquisitionMethod: "actual",
  householdHousingCount: 1,
  householdRightCount: 0,
  residencePeriodMonths: 0,
  isRegulatedArea: true,
  wasRegulatedAtAcquisition: false,
  isUnregistered: false,
  isNonBusinessLand: false,
  acquisitionCause: "purchase",
  transferType: "regular",
  isOneHousehold: true,
  reductions: [],
  annualBasicDeductionUsed: 0,
};
const LAND = { propertyType: "land", acquisitionDate: "2015-01-01", isOneHousehold: false };
const SUR3 = { propertyType: "housing", transferPrice: 3_000_000_000, acquisitionPrice: 500_000_000, transferDate: "2026-06-15", acquisitionDate: "2015-01-01", householdHousingCount: 3 };

const send = async (handler: typeof POST, body: unknown) => {
  const res = await handler(new NextRequest("http://l/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as J };
};
const calc = async (over: J): Promise<J> => {
  const { status, json } = await send(POST, { ...base, ...over });
  expect(status, JSON.stringify(json.error)).toBe(200);
  expect(json.data.mode).toBe("single");
  return json.data.result;
};
const paid = (r: J) => r.determinedTax + r.localIncomeTax + (r.ruralSurtax ?? 0);

describe("S1·S2 교재", () => {
  it("전부 합산 — 부담세액 895,543,478 · 결정세액 814,130,434 · 지방 81,413,043", async () => {
    const r = await calc(ON);
    expect(r.buyerPaidTaxAddition).toEqual({
      mode: "full", scope: "with_surtaxes", contractPrice: 500_000_000, taxBeforeAddition: 205_975_000,
      buyerPaidTax: 895_543_478, adjustedTransferPrice: 1_395_543_478,
    });
    expect([r.determinedTax, r.localIncomeTax, r.totalTax]).toEqual([814_130_434, 81_413_043, 895_543_477]);
  });
  it("2024.11.6. 양도는 1회 합산 364,575,750 · 11.7.은 전부", async () => {
    const d = { ...ON, acquisitionDate: "2024-05-01" };
    const once = await calc({ ...d, transferDate: "2024-11-06" });
    expect(once.buyerPaidTaxAddition).toMatchObject({ mode: "once", buyerPaidTax: 205_975_000, adjustedTransferPrice: 705_975_000 });
    expect(once.totalTax).toBe(364_575_750);
    expect((await calc({ ...d, transferDate: "2024-11-07" })).totalTax).toBe(895_543_477);
  });
  it("끄면 매매대금 그대로이고 echo가 없다", async () => {
    const r = await calc({});
    expect(r.totalTax).toBe(205_975_000);
    expect(r.buyerPaidTaxAddition).toBeUndefined();
    expect((await calc({ buyerPaysTransferTax: false })).totalTax).toBe(205_975_000);
  });
});

describe("S5~S9", () => {
  it("S5 3주택 중과 30억 — 11,359,448,571(반복 100회로는 못 닿는다)", async () => {
    expect((await calc({ ...ON, ...SUR3 })).buyerPaidTaxAddition.buyerPaidTax).toBe(11_359_448_571);
  });
  it.each([
    ["2003.3.1. 계약 84㎡ — 12억", { contractDate993: "2003-03-01", exclusiveAreaSqm993: 84 }, 988_576_500, 161_051_667, 268_987_052],
    ["2002.3.1. 계약 170㎡ — 6억", {}, 547_000_250, 38_244_497, 69_682_319],
  ])("S6 §99의3 %s 문턱 — 작은 답 + 확인 필요 고지", async (_n, red, price, small, large) => {
    const r = await calc({
      ...ON, propertyType: "housing", isRegulatedArea: false, householdHousingCount: 2, acquisitionDate: "2003-05-01",
      acquisitionPrice: 300_000_000, transferDate: "2026-06-01", transferPrice: price,
      reductions: [{
        type: "new_99_3", contractDate993: "2002-03-01", standardPriceAt5Years: 400_000_000, standardPriceAtAcquisition993: 250_000_000,
        standardPriceAtTransfer993: 700_000_000, isRecontractExcluded993: false, recontractUnavoidableCause993: false, isRedevelopedNewHouse993: false,
        exclusiveAreaSqm993: 170, region993: "outside_speculation", acquisitionType993: "from_builder", houseType993: "apartment",
        stdPriceFloorMet993: "yes", firstContract993: "yes", hasOccupancyAtContract: false, isResident993: true, isHousingConstructionBusiness993: false, ...red,
      }],
    });
    const e = r.buyerPaidTaxAddition;
    expect(Math.abs(e.buyerPaidTax - small)).toBeLessThanOrEqual(3);
    expect(Math.abs(e.largerSolution - large)).toBeLessThanOrEqual(3);
    expect(Math.abs(paid(r) - e.buyerPaidTax)).toBeLessThanOrEqual(3);
    expect(r.warnings.some((w: string) => w.includes("모두 계산이 맞습니다"))).toBe(true);
    // Q-3 — 감면에 붙는 농어촌특별세도 부담세액에 들고 고지한다
    expect(e.ruralSurtaxIncluded).toBe(r.ruralSurtax);
    expect(e.ruralSurtaxIncluded).toBeGreaterThan(0);
    expect(r.warnings.some((w: string) => w.includes("농어촌특별세"))).toBe(true);
  });
  it("S7 1주택 11.9억 비과세 — 더할 세액 0", async () => {
    const r = await calc({ ...ON, propertyType: "housing", transferPrice: 1_190_000_000, acquisitionPrice: 400_000_000, acquisitionDate: "2018-01-01", residencePeriodMonths: 60 });
    expect(r.buyerPaidTaxAddition).toMatchObject({ buyerPaidTax: 0, adjustedTransferPrice: 1_190_000_000 });
  });
  it("S8 양도소득세만 — 지방소득세는 더하지 않는다", async () => {
    const r = await calc({ ...ON, buyerPaidTaxScope: "income_only" });
    // (267,500,000 × 70%) ÷ (1 − 70%) = 624,166,666.6…
    expect(r.buyerPaidTaxAddition.buyerPaidTax).toBe(624_166_666);
    expect(Math.abs(r.determinedTax - 624_166_666)).toBeLessThanOrEqual(1);
  });
  it("S9 환산취득가액 — 분자도 합산 양도가액", async () => {
    const r = await calc({
      ...ON, ...LAND, transferPrice: 1_000_000_000, acquisitionPrice: 0, useEstimatedAcquisition: true, acquisitionMethod: "estimated",
      standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 500_000_000,
    });
    const { buyerPaidTax, adjustedTransferPrice } = r.buyerPaidTaxAddition;
    expect(buyerPaidTax).toBe(221_189_561);
    expect(r.estimatedBase).toBe(Math.floor((adjustedTransferPrice * 2) / 5));
  });
});

describe("S10·S11 가산세·비교 계산", () => {
  const penalty = { filingPenaltyDetails: { filingType: "none", penaltyReason: "normal", determinedTax: 0, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0, interestSurcharge: 0 } };
  it("S10 무신고가산세는 합산하지 않고, 합산이 끝난 결정세액에 한 번 붙는다", async () => {
    const r = await calc({ ...ON, ...penalty });
    expect(r.buyerPaidTaxAddition.buyerPaidTax).toBe(895_543_478);
    // 무신고 20% — 국세분 162,826,086 + 지방소득세분 16,282,608
    expect([r.determinedTax, r.localIncomeTax]).toEqual([814_130_434, 81_413_043]);
    expect(r.penaltyDetail.totalPenalty).toBe(162_826_086);
    expect(r.localIncomePenalty.total).toBe(16_282_608);
    expect(r.totalTax).toBe(895_543_477 + 162_826_086 + 16_282_608);
  });
  it("S10-b 납부지연가산세 — 합산하지 않고, 합산이 끝난 결정세액 전액에 붙는다", async () => {
    const delayed = { delayedPaymentDetails: { unpaidTax: 0, unpaidTaxMode: "auto", paymentDeadline: "2026-04-30", actualPaymentDate: "2026-08-31" } };
    const r = await calc({ ...ON, ...delayed });
    expect(r.buyerPaidTaxAddition.buyerPaidTax).toBe(895_543_478);
    expect([r.determinedTax, r.localIncomeTax]).toEqual([814_130_434, 81_413_043]);
    // 국세 2026.5.1.~8.30. 122일 × 0.022% — 납부일의 전날까지(국세기본법 §47의4①1호)
    expect(r.penaltyDetail.totalPenalty).toBe(Math.floor((814_130_434 * 122 * 22) / 100_000));
    // 지방소득세 기한은 6.30. — 7.1.~8.31. 62일, 납부일 포함(지방세기본법 §55①1호)
    expect(r.localIncomePenalty.total).toBe(Math.floor((81_413_043 * 62 * 22) / 100_000));
    // 끄고 합산 양도가액을 직접 넣은 계산과 가산세·총액이 같다
    const direct = await calc({ transferPrice: 1_395_543_478, ...delayed });
    expect(r.penaltyDetail).toEqual(direct.penaltyDetail);
    expect(r.localIncomePenalty).toEqual(direct.localIncomePenalty);
    expect(r.totalTax).toBe(direct.totalTax);
    expect(r.totalTax).toBe(895_543_477 + r.penaltyDetail.totalPenalty + r.localIncomePenalty.total);
  });
  it("S10-c 미납세액 직접 입력 — 가산세가 부담세액에 섞이지 않는다", async () => {
    const r = await calc({
      ...ON,
      delayedPaymentDetails: { unpaidTax: 100_000_000, unpaidTaxMode: "manual", paymentDeadline: "2026-04-30", actualPaymentDate: "2026-08-31" },
    });
    expect(r.buyerPaidTaxAddition.buyerPaidTax).toBe(895_543_478);
    expect(r.penaltyDetail.totalPenalty).toBe(2_684_000); // 1억 × 122일 × 0.022%
    expect(r.totalTax).toBe(895_543_477 + 2_684_000 + r.localIncomePenalty.total);
  });
  it("S11 완화 여부 미응답 중과 주택 — 병기 세액은 완화 대상으로 따로 푼 결과와 같다", async () => {
    const house = { ...SUR3, transferDate: "2027-06-15", transferPrice: 2_000_000_000 };
    const unknown = await calc({ ...ON, ...house });
    const yes = await calc({ ...ON, ...house, surchargeReliefHouse: "yes", filedFrom2027: "yes" });
    expect(unknown.surchargeReliefReference).toBeDefined();
    expect(yes.buyerPaidTaxAddition.buyerPaidTax).not.toBe(unknown.buyerPaidTaxAddition.buyerPaidTax);
    expect(unknown.surchargeReliefReference).toMatchObject({ determinedTax: yes.determinedTax, localIncomeTax: yes.localIncomeTax, totalTax: yes.totalTax });
    // 병기 세액의 양도가액이 본 결과와 다르다는 안내 — 병기할 때만
    expect(unknown.warnings).toContain(BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE);
    expect(yes.warnings ?? []).not.toContain(BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE);
    const off = await calc(house);
    expect(off.surchargeReliefReference).toBeDefined();
    expect(off.warnings ?? []).not.toContain(BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE);
  });
  it("S11-b 미납세액 직접 입력 — 병기는 낸 세액을 고정하고, 합산을 다시 푼 완화 결정세액에서 뺀다", async () => {
    const house = { ...SUR3, transferDate: "2027-06-15", transferPrice: 2_000_000_000 };
    const relief = { surchargeReliefHouse: "yes", filedFrom2027: "yes" };
    const delayed = (unpaidTax: number, unpaidTaxMode: string) => ({ delayedPaymentDetails: { unpaidTax, unpaidTaxMode, paymentDeadline: "2027-08-31", actualPaymentDate: "2028-01-31" } });
    const [P, R] = [(await calc({ ...ON, ...house })).determinedTax, (await calc({ ...ON, ...house, ...relief })).determinedTax];
    const full = await calc({ ...ON, ...house, ...delayed(P, "manual") });
    expect(full.surchargeReliefReference.totalTax).toBe((await calc({ ...ON, ...house, ...relief, ...delayed(0, "auto") })).totalTax);
    const part = await calc({ ...ON, ...house, ...delayed(P - 100_000_000, "manual") });
    expect(part.penaltyDetail.delayedPaymentPenalty.unpaidTax).toBe(P - 100_000_000);
    expect(part.surchargeReliefReference.totalTax).toBe((await calc({ ...ON, ...house, ...relief, ...delayed(R - 100_000_000, "manual") })).totalTax);
  });
});

describe("S12 이월과세(채무 없음)", () => {
  const over = {
    propertyType: "housing", transferPrice: 1_500_000_000, transferDate: "2026-03-01", acquisitionPrice: 0, acquisitionDate: "2023-06-01",
    isOneHousehold: false, householdHousingCount: 2, isRegulatedArea: false, acquisitionCause: "carryover_gift",
    carryoverTaxation: {
      giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2000-06-01", donorAcquisitionPrice: 100_000_000, useEstimatedAcquisition: false,
      giftTaxAmount: 0, giftDateValuation: 1_000_000_000, donorRelation: "lineal",
    },
  };
  it("A·B 비교를 합산 양도가액으로 다시 하고, 합산액으로 직접 계산한 결과와 같다", async () => {
    const r = await calc({ ...ON, ...over });
    const { buyerPaidTax, adjustedTransferPrice } = r.buyerPaidTaxAddition;
    expect(buyerPaidTax).toBeGreaterThan(0);
    expect(Math.abs(paid(r) - buyerPaidTax)).toBeLessThanOrEqual(3);
    const direct = await calc({ ...over, transferPrice: adjustedTransferPrice });
    expect(r.carryoverTaxationDetail).toEqual(direct.carryoverTaxationDetail);
    expect(r.totalTax).toBe(direct.totalTax);
  });
});

describe("비교 계산 — 같은 날 취득한 권리", () => {
  const house = { propertyType: "housing", transferPrice: 900_000_000, transferDate: "2026-06-01", acquisitionPrice: 300_000_000, acquisitionDate: "2015-01-01", householdHousingCount: 2 };
  const right = (acquisitionDate: string) => ({ presaleRights: [{ id: "p1", type: "presale_right", acquisitionDate, region: "capital" }] });
  const houses = [
    { id: "selling", acquisitionDate: "2015-01-01", officialPrice: 500_000_000, region: "capital", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false },
    { id: "h1", acquisitionDate: "2018-01-01", officialPrice: 500_000_000, region: "capital", isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false },
  ];
  it("같은 날 권리면 고지, 결론은 「보유하지 않음」으로 푼 부담세액 그대로", async () => {
    const over = { ...ON, ...house, houses, sellingHouseId: "selling" };
    const none = await calc(over);
    const same = await calc({ ...over, ...right("2026-06-01") });
    const before = await calc({ ...over, ...right("2026-04-01") });
    expect(same.buyerPaidTaxAddition).toEqual(none.buyerPaidTaxAddition);
    expect(before.totalTax).toBeGreaterThan(same.totalTax);
    expect(same.warnings).toContain(SAME_DAY_RIGHT_NOTICE);
    expect(none.warnings ?? []).not.toContain(SAME_DAY_RIGHT_NOTICE);
  });
});

describe("S13 차단 — 조용히 무시되지 않는다", () => {
  const blocked = async (over: J, path: string, message: string) => {
    const { status, json } = await send(POST, { ...base, ...ON, ...over });
    expect(status).toBe(400);
    expect(json.error.fieldErrors[path]).toContain(message);
  };
  const M = BUYER_PAID_TAX_MESSAGES;
  it("부담하는 세금 미응답", () => blocked({ buyerPaidTaxScope: undefined }, "buyerPaidTaxScope", M.scope_required));
  it.each([
    ["지분", { ...LAND, ownershipRatio: 0.5 }, M.share],
    ["수용", { ...LAND, transferCause: "public_expropriation" }, M.expropriation_auction],
    ["공매", { ...LAND, isAuctionTransfer: true }, M.expropriation_auction],
    ["구분 양도가액", { propertyType: "housing", landTransferPrice: 100_000_000 }, M.land_building_split],
    ["다필지", { ...LAND, parcels: [{ id: "a", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: 100_000_000, acquisitionArea: 100, transferArea: 100 }] }, M.parcels],
    ["건물만 소유", { propertyType: "housing", selfOwns: "building_only" }, M.land_building_split],
    ["부담부증여", { ...LAND, transferType: "burdened_gift" }, M.burdened_gift],
    ["특수관계인 양도측", { ...LAND, rpSaleCounterparty: "related_person", rpSaleMarketValue: 100_000_000 }, M.related_sale],
    ["재개발 신축주택", { propertyType: "redevelopment_apt" }, M.asset_type],
    ["상업용건물", { propertyType: "commercial_building" }, M.asset_type],
    ["일반건물", { propertyType: "general_building" }, M.asset_type],
  ])("%s", (_n, over, message) => blocked(over, "buyerPaysTransferTax", message));

  it("§114조의2 가산세가 생기는 신축 환산 — 계산하지 않고 이유를 말한다(Q-4)", async () => {
    const over = {
      propertyType: "building", acquisitionDate: "2023-01-01", transferPrice: 1_000_000_000, acquisitionPrice: 0, useEstimatedAcquisition: true,
      acquisitionMethod: "estimated", standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 300_000_000,
      isSelfBuilt: true, buildingType: "new", constructionDate: "2023-01-01",
    };
    expect((await calc(over)).penaltyTax).toBeGreaterThan(0);
    await blocked(over, "buyerPaysTransferTax", M.building_penalty);
  });
  it("이월과세 인수채무", () =>
    blocked({
      propertyType: "housing", transferPrice: 1_500_000_000, acquisitionDate: "2023-06-01", acquisitionCause: "carryover_gift",
      carryoverTaxation: {
        giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2000-06-01", donorAcquisitionPrice: 100_000_000, useEstimatedAcquisition: false,
        giftTaxAmount: 0, giftDateValuation: 1_000_000_000, donorRelation: "lineal", giftAssumedDebt: 400_000_000,
      },
    }, "buyerPaysTransferTax", M.carryover_debt));
  it("취득측 특수관계인 조정은 막지 않는다", async () => {
    const r = await calc({ ...ON, ...LAND, acquisitionDate: "2020-01-01", rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });
    expect(r.relatedPartyPriceAdjustment.purchase.applied).toBe(true);
    expect(Math.abs(paid(r) - r.buyerPaidTaxAddition.buyerPaidTax)).toBeLessThanOrEqual(3);
  });
  it("다건 합산", async () => {
    const { status, json } = await send(MULTI as typeof POST, { taxYear: 2026, properties: [{ ...base, ...ON, propertyId: "p1", propertyLabel: "1" }], annualBasicDeductionUsed: 0 });
    expect(status).toBe(400);
    expect(JSON.stringify(json)).toContain(MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE);
  });
  it.each([["1세대1주택", ONE_HOUSE], ["다주택 중과", SURCHARGE]])("%s 판정 메뉴", async (_n, handler) => {
    const { status, json } = await send(handler as typeof POST, { property: { ...base, ...ON, propertyType: "housing" }, ...base, ...ON, propertyType: "housing" });
    expect(status).toBe(400);
    expect(JSON.stringify(json)).toContain("판정 메뉴는 매수자 부담 양도소득세 합산을 받지 않습니다");
  });
});

/**
 * T27-37 (Q-11 (가)) — 「양도소득세만」 부담 + 감면 둘(8년 자경 · §97의10): 적용 감면이 바뀌는 매매대금 구간에서는
 * 답을 정하지 못한다. 종전 문구는 사용자가 구할 수 없는 금액의 직접 입력을 요구했다.
 */
describe("T27-37 감면 둘 — 부담세액을 정하지 못할 때의 안내", () => {
  const SELF = { type: "self_farming", farmingYears: "12" };
  const PRL = { type: "public_rental_land", prlQualified: "yes", prlRule: "" };
  const NOTICE = "매수자 부담세액을 정하지 못했습니다 — 적용할 감면을 하나만 고르면 계산됩니다";

  /** 화면 경로 — 폼 → ④ 본문 → route → 오류 문구(계산기가 `setError`로 띄우는 값) */
  const screen = async (contractPrice: number, reductions: J[]) => {
    const form: J = {
      ...createDefaultTransferFormData(), transferDate: "2027-05-10", contractTotalPrice: String(contractPrice), bundledSaleMode: "actual",
      isOneHousehold: false, householdHousingCount: "0", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
      assets: [{
        ...makeDefaultAsset(1), assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2012-07-01", fixedAcquisitionPrice: "400000000",
        acquisitionArea: "3000", transferArea: "3000", addressJibun: "제주시 1-1", regionCode: "5011010100", actualSalePrice: String(contractPrice),
        buyerPaysTransferTax: true, buyerPaidTaxScope: "income_only", reductions,
      }],
    };
    let status = 0;
    let error: J;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const res = await POST(new NextRequest("http://l/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: init.body as string }));
      status = res.status;
      error = ((await res.clone().json()) as J).error;
      return res;
    });
    const quiet = [vi.spyOn(console, "error").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
    try {
      const data: J = await callTransferTaxAPI(form);
      return { status, result: data.result as J, shown: undefined as string | undefined, error };
    } catch (e) {
      return { status, result: undefined as J, shown: (e as Error).message, error };
    } finally {
      quiet.forEach((q) => q.mockRestore());
      vi.unstubAllGlobals();
    }
  };

  // 2027년 이후 양도는 수용·§97의10 감면의 10%를 지방에서 빼지 않고 자경 감면만 뺀다 — 선택이 뒤바뀌는 구간이 26억 2,000만~26억 8,000만 원 부근이다.
  it.each([2_620_000_000, 2_640_000_000, 2_660_000_000, 2_677_500_000])("감면 둘 · 매매대금 %i — 감면을 하나만 고르라고 안내한다", async (price) => {
    const r = await screen(price, [SELF, PRL]);
    expect(r.status).toBe(400);
    expect(r.error.message).toBe(NOTICE);
    expect(r.error.fieldErrors).toEqual({ buyerPaysTransferTax: [NOTICE] });
    expect(r.shown).toBe(`${NOTICE}\n• 매수자 양도소득세 부담: ${NOTICE}`);
  });

  it("안내대로 하나만 고르면 계산된다 — 구간 양끝과 가운데", async () => {
    for (const price of [2_620_000_000, 2_650_000_000, 2_677_500_000])
      for (const one of [SELF, PRL]) expect((await screen(price, [one])).status).toBe(200);
    expect((await screen(2_640_000_000, [PRL])).result.buyerPaidTaxAddition.buyerPaidTax).toBe(772_689_414);
  });

  it("구간 밖은 감면 둘이어도 종전 세액 그대로 계산된다", async () => {
    expect((await screen(2_617_500_000, [SELF, PRL])).result.buyerPaidTaxAddition.buyerPaidTax).toBe(815_687_869);
    expect((await screen(2_680_000_000, [SELF, PRL])).result.buyerPaidTaxAddition.buyerPaidTax).toBe(787_892_285);
  });
});
