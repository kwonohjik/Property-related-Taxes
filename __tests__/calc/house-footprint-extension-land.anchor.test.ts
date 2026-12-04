/**
 * 보유 중 수평 증축으로 늘어난 부수토지 — 증축일부터 1세대1주택 보유요건(계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md`).
 *
 * 폼 → ⑧ → ④ → ⑫ → ⑭ → 엔진. 시료: 매매 2012-01-02(5억) · 양도 2026-02-16(10억 — 고가주택 아님) · 토지 300㎡ · 정착면적 100㎡ ·
 * 수도권 주거지역(3배 → 한도 300㎡, 배율 초과 없음) · 증축 전 정착면적 60㎡(종전 한도 180㎡) → 늘어난 한도 내 토지 120㎡ = 토지의 40%.
 * 기준시가(취득시): 개별주택가격 3억 · ㎡당 공시지가 40만원 · 건물 1.5억 / (양도시): ㎡당 80만원 · 건물 4억.
 *
 * | 시료 | 수정 전 | 수정 후 |
 * |---|---|---|
 * | 증축 2025-06-01(증축 후 8개월) | 세액 0(증축 입력 칸 없음 — 전부 비과세) | 늘어난 120㎡ 몫 전액 과세 |
 * | 증축 2023-06-01(2년 8개월) | 0 | 0 (보유요건 충족) |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { runCalc, postTransfer } from "./_helpers/redev-one-house-route";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const TD = "2026-02-16";
const HOUSE_OVER: Record<string, unknown> = {
  assetKind: "housing",
  acquisitionCause: "purchase",
  acquisitionDate: "2012-01-02",
  fixedAcquisitionPrice: "500000000",
  actualSalePrice: "1000000000",
  addressJibun: "서울 테스트동 1",
  residenceInputMode: "direct",
  residencePeriodMonthsAsset: "120",
  buildingFootprintArea: "100",
  appurtenantLandZone: "metropolitan_residential",
  isUrbanArea: true,
  areaScenario: "same",
  acquisitionArea: "300",
  transferArea: "300",
};
const FIVE: Record<string, unknown> = {
  standardPriceAtAcq: "300000000",
  standardPricePerSqmAtAcq: "400000",
  buildingStandardPriceAtAcq: "150000000",
  standardPricePerSqmAtTransfer: "800000",
  buildingStandardPriceAtTransfer: "400000000",
};
const EXT = (date: string): Record<string, unknown> => ({
  hasFootprintExtension: true,
  preExtensionFootprintArea: "60",
  footprintExtensionDate: date,
});

function formWith(assetOver: Record<string, unknown> = {}) {
  const f = createDefaultTransferFormData();
  const house = { ...makeDefaultAsset(1), ...HOUSE_OVER, ...assetOver } as unknown as AssetForm;
  return {
    ...f,
    transferDate: TD,
    contractTotalPrice: "1000000000",
    isOneHousehold: true,
    householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    residencePeriodMonths: "120",
    assets: [house],
  } as never;
}
const issuesText = (r: Awaited<ReturnType<typeof runCalc>>) => JSON.stringify(r.issues);

describe("보유 중 수평 증축 — 늘어난 부수토지 보유요건", () => {
  it("증축 후 8개월 양도 → 늘어난 120㎡(토지의 40%) 몫이 비과세에서 빠져 전액 과세", async () => {
    const r = await runCalc(formWith({ ...FIVE, ...EXT("2025-06-01") }));
    expect(r.issues, issuesText(r)).toEqual([]);
    expect(r.status).toBe(200);
    // ④ — 증축 사실과 같은 날 취득 분리 축을 싣는다
    expect(r.body.houseFootprintExtension).toEqual({ extensionDate: "2025-06-01", preExtensionFootprintArea: 60 });
    expect(r.body.landAcquisitionDate).toBe("2012-01-02");
    const sd = r.result.splitDetail;
    expect(sd.nonBusinessLandPart).toBeUndefined();
    expect(sd.extensionLandPart).toMatchObject({ addedArea: 120, withinLimitArea: 300 });
    // 늘어난 몫 = 토지 양도차익 × 120 ÷ 300 (원 미만 절사)
    expect(sd.extensionLandPart.gain).toBe(Math.floor((sd.land.gain * 120) / 300));
    expect(sd.land.taxableGainAfterProration).toBe(sd.extensionLandPart.gain);
    expect(sd.building.taxableGainAfterProration).toBe(0);
    // 손계산: 토지 차익 152,777,779 × 120/300 = 61,111,111 → 장특 80%(표2, 현행 유지 Q-7) 48,888,888 → 기본공제 2,500,000 → 과표 9,722,223
    expect(sd.extensionLandPart.gain).toBe(61_111_111);
    expect(r.result.taxBase).toBe(9_722_223);
    expect(r.result.totalTax).toBe(641_666);
    expect(r.result.housingLandExemptExclusion).toMatchObject({ excessLand: false, laterLand: false, extensionLand: true });
    expect((r.result.warnings ?? []).some((w: string) => w.includes("증축으로 늘어난 부수토지분은 증축일부터 보유요건만 판정"))).toBe(true);
  });

  it("짝 — 증축 후 2년 8개월이면 보유요건 충족 → 전액 비과세(세액 0) · 분리 칸 요구 없음", async () => {
    const r = await runCalc(formWith(EXT("2023-06-01")));
    expect(r.issues, issuesText(r)).toEqual([]);
    expect(r.result.totalTax).toBe(0);
    expect(r.body.landAcquisitionDate).toBeUndefined();
    expect(r.result.splitDetail?.extensionLandPart).toBeUndefined();
  });

  it("짝 — 토글 끔이면 칸 값이 남아 있어도 전송·요구하지 않는다(세액 0)", async () => {
    const r = await runCalc(formWith({ ...EXT("2025-06-01"), hasFootprintExtension: false }));
    expect(r.issues, issuesText(r)).toEqual([]);
    expect(r.body.houseFootprintExtension).toBeUndefined();
    expect(r.result.totalTax).toBe(0);
  });

  it("⑧ — 보유요건 미달 증축인데 분리 5칸이 없으면 그 칸으로 막는다", async () => {
    const r = await runCalc(formWith(EXT("2025-06-01")));
    expect(r.issues.some((i) => i.field === "standardPriceAtAcq"), issuesText(r)).toBe(true);
  });

  it.each([
    [{ preExtensionFootprintArea: "" }, "preExtensionFootprintArea"],
    [{ preExtensionFootprintArea: "100" }, "preExtensionFootprintArea"],
    [{ footprintExtensionDate: "" }, "footprintExtensionDate"],
    [{ footprintExtensionDate: "2011-12-31" }, "footprintExtensionDate"],
    [{ footprintExtensionDate: "2026-03-01" }, "footprintExtensionDate"],
    [{ appurtenantLandZone: undefined }, "appurtenantLandZone"],
  ])("⑧ — %o 이면 %s 칸으로 막는다", async (over, field) => {
    const r = await runCalc(formWith({ ...FIVE, ...EXT("2025-06-01"), ...over }));
    expect(r.issues.some((i) => i.field === field), issuesText(r)).toBe(true);
  });

  it("고가주택(15억) — 늘어난 몫은 안분 없이 전액, 나머지 토지·건물만 12억 초과분 안분(Q-6 a)", async () => {
    const r0 = await runCalc(formWith({ ...FIVE, ...EXT("2025-06-01") }));
    const res = await postTransfer({ ...r0.body, transferPrice: 1_500_000_000 });
    expect(res.status).toBe(200);
    const sd = res.result.splitDetail;
    // 토지 차익 340,277,779 → 늘어난 몫 136,111,111(전액) + 나머지 204,166,668 × 3억/15억 = 40,833,333
    expect(sd.extensionLandPart.gain).toBe(136_111_111);
    expect(sd.land.taxableGainAfterProration).toBe(136_111_111 + 40_833_333);
    // 건물 659,722,221 × 3억/15억 = 131,944,444
    expect(sd.building.taxableGainAfterProration).toBe(131_944_444);
    expect(res.result.totalTax).toBe(9_313_332);
  });

  it("⑫ — 직접 API: 증축 전 정착면적 ≥ 현재 정착면적이면 400", async () => {
    const r0 = await runCalc(formWith({ ...FIVE, ...EXT("2025-06-01") }));
    const res = await postTransfer({ ...r0.body, houseFootprintExtension: { extensionDate: "2025-06-01", preExtensionFootprintArea: 100 } });
    expect(res.status).toBe(400);
  });
});
