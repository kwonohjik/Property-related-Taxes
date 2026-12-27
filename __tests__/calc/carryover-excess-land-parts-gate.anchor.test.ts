/**
 * 자산 전체 이월과세(§97의2) × 배율 초과 부수토지 — 화면 ⑧④⑫⑭ → 엔진.
 *
 * 종전: ⑧ 통과 → route 400 「기준시가가 없습니다」(이월과세 미적용 비교 입력이 «매매»로 바뀌어 5칸을 요구하는데 화면에 그 칸이 없었다).
 * 지금: ⑧이 파트별 입력 토글로 보낸다. 파트별 입력을 못 쓰는 조합(환산 등)은 «초과분 미분리» 고지와 함께 계산한다.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  const m = await import("../tax-engine/_helpers/mock-rates");
  return { ...actual, preloadTaxRates: vi.fn(async () => m.makeMockRates()) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
  getClientIp: vi.fn(() => "127.0.0.1"),
  shouldBypassRateLimit: vi.fn(() => true),
}));

import { runCalc, allIssues } from "./_helpers/redev-one-house-route";
import { cAsset, cForm } from "./_helpers/split-carryover-c-form";

const EXCESS = { acquisitionArea: "1000", transferArea: "1000", buildingFootprintArea: "55", appurtenantLandZone: "non_urban" };
const WHOLE = {
  carryoverDonorSplit: false,
  landAcquisitionPrice: "",
  buildingAcquisitionPrice: "",
  landTransferPrice: "",
  buildingTransferPrice: "",
  saleSplitMode: "apportioned",
  carryover: { ...cAsset().carryover, donorAcquisitionPrice: "100,000,000", giftDateValuation: "900,000,000" },
};
const run = (over: Record<string, unknown>) => runCalc(cForm({}, cAsset({ ...EXCESS, ...over })));
const excessWarnings = (result: { warnings?: string[] }) => (result.warnings ?? []).filter((w) => w.includes("배율 한도를"));

describe("자산 전체 이월과세 × 배율 초과 토지", () => {
  it("⑧이 파트별 입력 토글로 보낸다", async () => {
    const r = await run(WHOLE);
    expect(r.issues.map((i) => i.field)).toEqual(["carryoverDonorSplit"]);
    expect(r.status).toBe(200); // API 직접 호출도 400이 아니다
    expect(excessWarnings(r.result)).toHaveLength(1);
  });

  it("배율 한도 이내면 요구도 고지도 없다", async () => {
    const r = await run({ ...WHOLE, acquisitionArea: "150", transferArea: "150" });
    expect(r.issues).toEqual([]);
    expect(excessWarnings(r.result)).toEqual([]);
  });

  it("함께 양도 자산이 있으면 파트별 입력을 요구하지 않는다(파트 이월과세를 못 쓴다)", async () => {
    const primary = cAsset({ ...EXCESS, ...WHOLE });
    const form = cForm({}, primary);
    const bundled = { ...form, assets: [primary, { ...primary, assetId: "second" }] };
    expect(allIssues(bundled).map((i) => i.field)).not.toContain("carryoverDonorSplit");
  });

  it("증여자 취득가액 환산은 요구하지 않고 미분리를 고지한다", async () => {
    const r = await run({
      ...WHOLE,
      carryover: {
        ...WHOLE.carryover,
        useEstimatedAcquisition: true,
        estimationMode: "general",
        donorStandardPriceAtAcquisition: "100,000,000",
        donorStandardPriceAtTransfer: "500,000,000",
      },
    });
    expect(r.issues).toEqual([]);
    expect(r.status).toBe(200);
    expect(excessWarnings(r.result)).toHaveLength(1);
  });

  it("파트별 입력은 증여자 같은 날 취득이어도 초과분 450㎡를 나눈다", async () => {
    const r = await run({ carryover: { ...cAsset().carryover, donorAcquisitionDate: "1995-03-01" } });
    expect(r.issues).toEqual([]);
    expect(r.result.splitDetail.nonBusinessLandPart.excessArea).toBe(450);
    expect(excessWarnings(r.result)).toEqual([]);
  });
});
