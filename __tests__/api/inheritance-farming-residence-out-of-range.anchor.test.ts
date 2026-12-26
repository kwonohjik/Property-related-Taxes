/**
 * 영농 거주 자동 확인 — 조건을 벗어난 필지와 거리를 알린다 (상증령 §16②1호나·③1호나, 세액 불변)
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST } from "@/app/api/calc/inheritance/route";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS: Heir[] = [{ id: "a", relation: "child", name: "갑", birthDate: "1990-01-01" }];
const cash: EstateItem = { id: "z", category: "cash", name: "현금", marketValue: 100_000_000_000 };
const plot = (id: string, name: string, lat: number, over: Partial<EstateItem> = {}): EstateItem =>
  ({
    id, name, category: "real_estate_land", farmingCategory: "farmland", marketValue: 300_000_000,
    estateLatLng: { lat, lng: 127.0 }, estateSigunguCode: "4111000000", ...over,
  }) as EstateItem;
const near = plot("n", "가까운 농지", 37.05);
const far = plot("f", "먼 농지", 37.6);

const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
  decedentResidenceLatLng: { lat: 37.0, lng: 127.0 },
  decedentResidenceSigunguCode: "9999900000",
  heirResidenceLatLng: { lat: 37.0, lng: 127.0 },
  heirResidenceSigunguCode: "9999900000",
};

async function run(plots: EstateItem[], over: Partial<FarmingInheritanceInput> = {}) {
  const input = {
    decedentType: "resident", deathDate: "2026-06-01", heirs: HEIRS, estateItems: [cash, ...plots],
    preGiftsWithin10Years: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: HEIRS, farming: { ...farming, ...over }, farmingAssetValue: 600_000_000 },
    creditInput: { isFiledOnTime: true },
  };
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }),
  );
  const json = (await res.json()) as { result: InheritanceTaxResult };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  const r = json.result;
  return {
    deduction: r.deductionDetail.farmingDeduction,
    finalTax: r.finalTax,
    residence: r.deductionDetail.farmingDetail?.residence,
    notices: (r.warnings ?? []).filter((w) => w.startsWith("영농 거주 요건 확인 필요")),
  };
}

describe("영농 거주 — 30km를 벗어난 필지 알림", () => {
  it("가까운 필지가 있어도 먼 필지와 거리를 알리고 세액은 그대로다", async () => {
    const r = await run([near, far]);
    expect(r).toMatchObject({ deduction: 600_000_000, finalTax: 47_808_875_000 });
    for (const list of [r.residence?.decedentOutOfRange, r.residence?.heirOutOfRange]) {
      expect(list).toHaveLength(1);
      expect(list?.[0].name).toBe("먼 농지");
      expect(list?.[0].distanceKm).toBeCloseTo(66.7169559867, 6);
    }
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]).toContain("피상속인: 먼 농지(66.7km) · 상속인: 먼 농지(66.7km)");
    expect(r.notices[0]).toContain("세액은 바꾸지 않았습니다");
  });

  it("모두 30km 이내면 목록도 고지도 없다", async () => {
    const r = await run([near, plot("m", "둘째 농지", 37.05)]);
    expect(r.residence).not.toHaveProperty("decedentOutOfRange");
    expect(r.residence).not.toHaveProperty("heirOutOfRange");
    expect(r.notices).toHaveLength(0);
  });

  it("먼 필지 하나뿐이어도 1건 알리고 세액은 입력한 답대로다", async () => {
    const r = await run([far]);
    expect(r.residence?.decedentMatchKind).toBe("fail");
    expect(r.deduction).toBe(600_000_000);
    expect(r.residence?.decedentOutOfRange).toHaveLength(1);
    expect(r.notices).toHaveLength(1);
  });

  it("같은·연접 시·군·구이거나 직접 경영을 체크한 산림지는 넣지 않는다", async () => {
    const same = { decedentResidenceSigunguCode: "4111000000", heirResidenceSigunguCode: "4111000000" };
    expect((await run([near, far], same)).notices).toHaveLength(0);
    const adjacent = { decedentResidenceSigunguCode: "4143000000", heirResidenceSigunguCode: "4143000000" };
    expect((await run([near, far], adjacent)).notices).toHaveLength(0);
    const forest = plot("f", "먼 산림", 37.6, { farmingCategory: "forest_land" });
    const managed = { decedentForestManageableArea: true, heirForestManageableArea: true };
    expect((await run([near, forest], managed)).notices).toHaveLength(0);
    expect((await run([near, forest])).notices).toHaveLength(1);
  });

  it("해당하지 않는 당사자는 빼고, 이름이 없으면 분류명에 순번을 붙인다", async () => {
    const unnamed = [plot("a", "", 37.05), plot("b", "", 37.6), plot("c", " ", 37.6)];
    const r = await run(unnamed, { heirResidenceLatLng: { lat: 37.6, lng: 127.0 } });
    expect(r.notices[0]).toContain("피상속인: 농지 2(66.7km), 농지 3(66.7km)");
    expect(r.notices[0]).toContain("상속인: 농지 1(61.2km)");
  });

  it("후계자는 거주 요건이 없어 상속인 쪽을 알리지 않는다 (§16③ 후단)", async () => {
    const r = await run([near, far], { isDesignatedSuccessor: true });
    expect(r.residence?.decedentOutOfRange).toHaveLength(1);
    expect(r.residence).not.toHaveProperty("heirOutOfRange");
    expect(r.notices[0]).not.toContain("· 상속인:");
  });
});
