/**
 * N-59 — 재산 카드 없이 직접 넣은 순 금융재산·영농상속재산가액은 그대로 계산하고 「주의 사항」에 알린다.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { FARMING_TYPED_NOTICE } from "@/lib/tax-engine/deductions/farming-notices";
import type { EstateItem, InheritanceTaxInput, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const E = 100_000_000;
const D = "2026-06-10";
const KID = { id: "k", relation: "child" as const, name: "자녀", birthDate: "1980-01-01" };
const land: EstateItem = { id: "l", category: "real_estate_land", name: "토지", marketValue: 20 * E };
const deposit: EstateItem = { id: "f", category: "financial", name: "예금", marketValue: 5 * E };
const farmland = { ...land, id: "fl", name: "농지", marketValue: 10 * E, farmingCategory: "farmland" } as EstateItem;

function input(deduction: object = {}, over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate: D, heirs: [KID], preGiftsWithin10Years: [], estateItems: [land],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [KID], ...deduction }, creditInput: { isFiledOnTime: true }, ...over,
  } as InheritanceTaxInput;
}
async function calc(i: InheritanceTaxInput): Promise<InheritanceTaxResult> {
  expect(validateInheritanceTaxInput(i)).toBeNull();
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(i),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.result as InheritanceTaxResult;
}
const typedNet = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.startsWith("순금융재산가액은 직접 입력한 금액"));
const typedFarm = (r: InheritanceTaxResult) => r.warnings.filter((w) => w === FARMING_TYPED_NOTICE);

describe("N-59 원천 카드가 없는 직접 입력", () => {
  it("순 금융재산 5억 — 세액은 그대로, 직접 입력 고지 1건", async () => {
    const r = await calc(input({ netFinancialAssets: 5 * E }));
    expect(r.finalTax).toBe(386_060_000);
    expect(typedNet(r)).toEqual(["순금융재산가액은 직접 입력한 금액입니다. 재산·채무 카드로 구한 금액은 0원입니다."]);
    expect(typedFarm(r)).toHaveLength(0);
  });

  it("영농 10억 — 세액은 그대로, 직접 입력 고지 1건", async () => {
    const r = await calc(input({ farmingAssetValue: 10 * E }));
    expect(r.finalTax).toBe(86_330_000);
    expect(typedFarm(r)).toHaveLength(1);
    expect(typedNet(r)).toHaveLength(0);
  });

  it.each([{}, { netFinancialAssets: 0, farmingAssetValue: 0 }])("빈칸·0 %j — 고지 없음", async (deduction) => {
    const r = await calc(input(deduction));
    expect(r.finalTax).toBe(424_860_000);
    expect([...typedNet(r), ...typedFarm(r)]).toHaveLength(0);
  });

  it("카드에서 구한 금액을 그대로 보낸 경로 — 고지 없음", async () => {
    const net = await calc(input({ netFinancialAssets: 5 * E }, { estateItems: [land, deposit] }));
    expect(typedNet(net)).toHaveLength(0);
    const farm = await calc(input({ farmingAssetValue: 10 * E }, { estateItems: [land, farmland] }));
    expect(typedFarm(farm)).toHaveLength(0);
  });

  it("비거주자 — 고지 없음", async () => {
    const r = await calc(input({ netFinancialAssets: 5 * E, farmingAssetValue: 10 * E }, { decedentType: "non_resident" }));
    expect([...typedNet(r), ...typedFarm(r)]).toHaveLength(0);
  });

  it("영농 요건 미충족(공제 0) — 영농 고지 없음", async () => {
    const farming = { type: "personal", decedentEightYearFarming: false, decedentResidenceMet: false, decedentCorporateMet: false, heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true, heirCorporateOfficer: false };
    const r = await calc(input({ farming, farmingAssetValue: 10 * E }));
    expect(r.finalTax).toBe(424_860_000);
    expect(typedFarm(r)).toHaveLength(0);
  });
});
