/**
 * 상속공제 「확인 필요」 2b·4b·5a (사용자 결정 2026-12-30)
 *   2b 동거주택 임대보증금·전세금 — 입력한 금액만 주택가액에서 뺀다(비우면 현행)
 *   4b 계산은 두고 「확인 필요」 안내 추가
 *   5a 별지 제6호의2 ⑩ 항목명에 공제율
 */
import { describe, expect, it } from "vitest";

import { buildBesshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { deriveFBDecedentCEO } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { resolveFamilyBusinessRequirements } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { FARMING_AGRICULTURAL_BUILDING_NOTICE, FARMING_PRE2016_CORPORATE_INCOME_NOTICE, farmingNotices } from "@/lib/tax-engine/deductions/farming-notices";
import { heirWaiverCompositionNotice } from "@/lib/tax-engine/deductions/section24-bequest";
import type { EstateItem, Heir, InheritanceDeductionInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const son = (over: Partial<Heir> = {}): Heir => ({
  id: "아들", relation: "child", name: "아들", birthDate: "1980-01-01", gender: "male", isCohabitant: true, cohabitStartDate: "2000-01-01", ...over,
});
const house = (value: number, over: Partial<EstateItem> = {}): EstateItem => ({
  id: "주택", category: "real_estate_apartment", name: "주택", marketValue: value, isCohabitantHouse: true, cohabitHouseRightType: "house",
  heirAllocations: [{ heirId: "아들", amount: value }], ...over,
});
const cash = (value: number): EstateItem => ({ id: "현금", category: "cash", name: "현금", marketValue: value });

function input(deathDate: string, items: EstateItem[], di: Partial<InheritanceDeductionInput> = {}, heirs: Heir[] = [son()]): InheritanceTaxInput {
  const h = items.find((i) => i.isCohabitantHouse);
  return {
    decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs,
    deductionInput: { heirs, cohabitHouseStdPrice: h?.marketValue, cohabitHouseRightType: h?.cohabitHouseRightType, netFinancialAssets: 0, ...di },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
}
const run = (...args: Parameters<typeof input>) => calcInheritanceTax(input(...args));
const warned = (r: ReturnType<typeof run>, part: string) => (r.warnings ?? []).some((w) => w.includes(part));

describe("2b 동거주택 임대보증금·전세금", () => {
  const items = [house(8 * E, { leaseDeposit: 4 * E, deductSecuredClaimAsDebt: true }), cash(20 * E)];
  const at = (di: Partial<InheritanceDeductionInput> = {}, death = "2024-03-01") => run(death, items, di);
  const pair = (r: ReturnType<typeof run>) => [r.deductionDetail.cohabitationDeduction, r.finalTax];
  const NOTICE = "동거주택 상속공제의 주택가액에서 빼지 않았습니다";

  it("비우면 빼지 않고 확인 필요를 알린다", () => {
    const r = at();
    expect(pair(r)).toEqual([6 * E, 347_260_000]);
    expect(warned(r, NOTICE)).toBe(true);
  });
  it("입력한 금액을 뺀다 — 안내는 없다", () => {
    const r = at({ cohabitLeaseDeposit: 4 * E });
    expect(pair(r)).toEqual([4 * E, 424_860_000]);
    expect(r.deductionDetail.cohabitDeductionDetail?.leaseDepositDeducted).toBe(4 * E);
    expect(r.deductionDetail.cohabitDeductionDetail?.securedDebt).toBe(0);
    expect(warned(r, NOTICE)).toBe(false);
  });
  it("0 입력은 빼지 않고 안내도 없다", () => {
    const r = at({ cohabitLeaseDeposit: 0 });
    expect(pair(r)).toEqual([6 * E, 347_260_000]);
    expect(r.deductionDetail.cohabitDeductionDetail?.leaseDepositDeducted).toBeUndefined();
    expect(warned(r, NOTICE)).toBe(false);
  });
  it("2017.1.1. 전 상속은 담보채무와 같이 빼지 않고 안내도 없다", () => {
    const r = at({ cohabitLeaseDeposit: 4 * E }, "2016-06-01");
    expect(r.deductionDetail.cohabitationDeduction).toBe(at({}, "2016-06-01").deductionDetail.cohabitationDeduction);
    expect(warned(r, NOTICE)).toBe(false);
  });
  it("직접 입력한 공제액에는 적용하지 않는다", () => {
    const r = at({ cohabitLeaseDeposit: 4 * E, cohabitDirectAmount: 3 * E });
    expect(r.deductionDetail.cohabitationDeduction).toBe(3 * E);
    expect(warned(r, NOTICE)).toBe(false);
  });
  it("⑫ — 입력 칸이 엔진에 닿는다", () => {
    const parsed = inheritanceTaxInputSchema.safeParse(input("2024-03-01", items, { cohabitLeaseDeposit: 4 * E }));
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(calcInheritanceTax(parsed.data as InheritanceTaxInput).finalTax).toBe(424_860_000);
  });
});

describe("5a 별지 제6호의2 ⑩ 공제율 표기", () => {
  const data = (death: string) => {
    const items = [house(6 * E), cash(30 * E)];
    const i = input(death, items);
    return buildBesshi6_2Data(calcInheritanceTax(i), i.heirs, "", death);
  };
  it("2019년 상속(80%)은 율을, 2024년(100%)은 적지 않는다", () => {
    expect(data("2019-06-01")?.deductionRatePercent).toBe(80);
    expect(data("2024-06-01")?.deductionRatePercent).toBeUndefined();
  });
});

describe("4b 안내", () => {
  it("감정가액보다 담보채권액이 큰 자산 + 1호 수수료", () => {
    const land = (over: Partial<EstateItem>): EstateItem => ({ id: "토지", category: "real_estate_land", name: "나대지", appraisedValue: 10 * E, ...over });
    const at = (over: Partial<EstateItem>) => ({
      ...input("2024-03-01", [land(over), cash(20 * E)]),
      appraisalFee: { realEstateAppraisalFee: 3_000_000 },
    });
    expect(warned(calcInheritanceTax(at({ mortgageAmount: 12 * E })), "담보채권액을 평가액으로 했습니다")).toBe(true);
    expect(warned(calcInheritanceTax(at({ mortgageAmount: 10 * E })), "담보채권액을 평가액으로 했습니다")).toBe(false);
  });

  it("재직 5년 — 첫날·퇴임일을 모두 센다 · 상속개시일 당일에 달리면 알린다", () => {
    const ceo = (startDate: string, endDate: string) => deriveFBDecedentCEO([{ startDate, endDate }], "1990-01-01", "2026-06-01");
    expect(ceo("2016-06-01", "2021-05-31")).toMatchObject({ met: true, fiveYearsDependsOnDeathDay: false });
    expect(ceo("2021-06-02", "2026-06-01")).toMatchObject({ met: false, fiveYearsDependsOnDeathDay: true });
    expect(ceo("2016-06-01", "2021-06-01")).toMatchObject({ met: true, fiveYearsDependsOnDeathDay: false });
    expect(ceo("2016-07-01", "2021-06-29")).toMatchObject({ met: false, fiveYearsDependsOnDeathDay: false });
  });

  it("재직 5년 — 2월 29일 취임은 2월 28일까지 재직해야 찬다(민법 §160③)", () => {
    const ceo = (endDate: string) => deriveFBDecedentCEO([{ startDate: "2016-02-29", endDate }], "1990-01-01", "2024-06-01");
    expect(ceo("2021-02-27").met).toBe(false);
    expect(ceo("2021-02-28").satisfiedAlternative).toBe(3);
  });

  it("상속개시일 당일 고지는 계산 결과까지 간다", () => {
    const resolved = resolveFamilyBusinessRequirements(
      { businessType: "corporate", openingDate: "1990-01-01", decedentCEOPeriods: [{ startDate: "2021-06-02", endDate: "2026-06-01" }] } as never,
      undefined,
      "2026-06-01",
    );
    expect(resolved.ceoFiveYearsDependsOnDeathDay).toBe(true);
  });

  it("영농 — 농업용 건축물 · 2016.2.5. 전 법인", () => {
    const item = { id: "축사", category: "real_estate_building", name: "축사", farmingCategory: "agricultural_building" } as EstateItem;
    const notices = (death: string, type: "personal" | "corporate") =>
      farmingNotices(
        { farmingDeduction: E } as Parameters<typeof farmingNotices>[0],
        { deathDate: death, decedentType: "resident", estateItems: [item], heirs: [], deductionInput: { heirs: [], farming: { type } } } as unknown as Parameters<typeof farmingNotices>[1],
        undefined,
      );
    expect(notices("2024-03-01", "personal")).toContain(FARMING_AGRICULTURAL_BUILDING_NOTICE);
    expect(notices("2016-02-04", "corporate")).toContain(FARMING_PRE2016_CORPORATE_INCOME_NOTICE);
    expect(notices("2016-02-05", "corporate")).not.toContain(FARMING_PRE2016_CORPORATE_INCOME_NOTICE);
    expect(notices("2016-02-04", "personal")).not.toContain(FARMING_PRE2016_CORPORATE_INCOME_NOTICE);
  });

  it("§24 2호 자동값 구성 — 빼는 읽기에 따라 한도가 갈릴 때만", () => {
    const auto = { nextRankReceived: 10 * E, nextRankPresumed: 0, nextRankForLimit: 7 * E } as Parameters<typeof heirWaiverCompositionNotice>[0];
    expect(heirWaiverCompositionNotice(auto, { rawTotalDeduction: 8 * E, ceiling: 10 * E })).toContain("§24 2호, 확인 필요");
    expect(heirWaiverCompositionNotice(auto, { rawTotalDeduction: 7 * E, ceiling: 10 * E })).toBeNull();
    expect(heirWaiverCompositionNotice({ ...auto, nextRankReceived: 7 * E }, { rawTotalDeduction: 20 * E, ceiling: 10 * E })).toBeNull();
  });

  it("배우자 한도 A가 음수 — 0원으로 보면 달라질 때만", () => {
    const spouse: Heir = { id: "배우자", relation: "spouse", name: "배우자", birthDate: "1960-01-01", gender: "female" };
    const at = (debts: number) => {
      const i = input("2024-03-01", [cash(20 * E)], {}, [spouse, son({ isCohabitant: false })]);
      return calcInheritanceTax({
        ...i,
        debts: undefined,
        debtItems: [{ id: "d", category: "personal", name: "차입", amount: debts }],
        preGiftsWithin10Years: [{ giftDate: "2020-01-01", giftAmount: 40 * E, isHeir: true, doneeRelation: "lineal_descendant", doneeId: "아들" }],
        deductionInput: { ...i.deductionInput, spouseActualAmount: 30 * E },
      } as unknown as InheritanceTaxInput);
    };
    expect(warned(at(30 * E), "0원보다 적은데")).toBe(true);
    expect(warned(at(10 * E), "0원보다 적은데")).toBe(false);
  });

  it("재해손실 — 일부 훼손은 손실 부분", () => {
    const r = run("2024-03-01", [cash(20 * E), { id: "건물", category: "real_estate_building", name: "건물", marketValue: 10 * E }], {
      casualtyLoss: { disasterType: "fire", disasterDate: "2024-05-01", items: [{ estateItemId: "건물", lossValue: 2 * E }] },
    } as Partial<InheritanceDeductionInput>);
    expect(r.deductionDetail.casualtyLossDeduction).toBe(2 * E);
    expect(warned(r, "손실된 부분의 가액을 넣었는지")).toBe(true);
  });

  it("재건축 기간 전세 산입 — 결과 「주의 사항」", () => {
    const r = run("2024-03-01", [house(6 * E), cash(30 * E)], {}, [
      son({ cohabitReasons: [{ type: "reconstruction_lease", startDate: "2012-01-01", endDate: "2014-01-01" }] }),
    ]);
    expect(warned(r, "재산세과-248")).toBe(true);
  });
});
