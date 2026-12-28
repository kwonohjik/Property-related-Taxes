/**
 * 「소득세법 시행령」 §154⑧1호 — 자가 재건축 주택의 보유·거주 통산(공사기간 제외 · 재일01254-539 · 집행기준 89-154-26).
 *   D1. 헐기 전 2015~2025 보유 + 새 주택 2025-09~2026-06: 멸실일 입력 → 비과세 · 미입력 → 과세 + 확인 필요
 *   D2. 공사기간은 세지 않는다 — 헐린 주택 1년 + 새 주택 9개월 = 2년 미만 → 과세
 *   D3. 거주: 거주요건 기준일은 헐기 전 취득일(조정 지정 전이면 요건 없음) · 지정 후 취득이면 두 주택 거주를 합산
 *   D4. ⑧ 멸실일 모순 · 거주 개월 초과
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";

vi.mock("@/lib/db/tax-rates", async (orig) => ({ ...(await orig<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { withToday, runJudgment, handoff } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";
import { selfRebuildIssue } from "@/lib/calc/selling-house-origin-scope";
import { resolveExemptionHoldingStartDate } from "@/lib/tax-engine/transfer-tax-exemption-holding";

const REBUILD = {
  sellingHouseRebuildKind: "self_rebuild",
  sellingHouseExistingAcquisitionDate: "2015-03-01",
  selfRebuildDemolitionDate: "2024-03-01",
} as const;

describe("§154⑧1호 — 기산일", () => {
  it("공사기간을 빼고 앞당긴다", () => {
    const start = resolveExemptionHoldingStartDate({
      acquisitionDate: new Date("2025-09-01"),
      transferDate: new Date("2026-06-01"),
      selfRebuiltHouse: { previousAcquisitionDate: new Date("2023-01-01"), demolitionDate: new Date("2024-01-01") },
    } as never);
    expect(start.toISOString().slice(0, 10)).toBe("2024-09-01");
  });
});

describe("§154⑧1호 — ⑧", () => {
  const asset = { assetKind: "housing", acquisitionDate: "2025-09-01", ...REBUILD } as const;

  it("정상", () => expect(selfRebuildIssue(asset)).toBeNull());
  it("멸실일 > 새 주택 취득일", () => {
    expect(selfRebuildIssue({ ...asset, selfRebuildDemolitionDate: "2025-10-01" })?.field).toBe("selfRebuildDemolitionDate");
  });
  it("거주 개월 초과", () => {
    expect(selfRebuildIssue({ ...asset, selfRebuildPriorResidenceMonths: "200" })?.field).toBe("selfRebuildPriorResidenceMonths");
  });
});

const TODAY = "2026-06-10";
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async () => loadFallbackTransferRates(new Date("2026-06-01")) as Awaited<ReturnType<typeof preloadTaxRates>>);
});
const judge = async (asset: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  const form = buildCaseForm(
    mkCase(TODAY, {
      isOneHousehold: true,
      transferDate: "2026-06-01",
      contractTotalPrice: "900000000",
      ...extra,
      asset: { assetKind: "housing", acquisitionDate: "2025-09-01", addressJibun: "서울특별시 종로구 청운동 1", regionCode: "1111010100", fixedAcquisitionPrice: "500000000", ...asset },
    }),
  );
  const r = await withToday(TODAY, () => runJudgment(form));
  const calc = await withToday(TODAY, () => runCalc(handoff(form)));
  return { ...r, calc, text: JSON.stringify(r.data) };
};

describe("§154⑧1호 — 판정 메뉴 → 계산기", () => {
  it("멸실일 입력 → 비과세", async () => {
    const r = await judge(REBUILD);
    expect(r.status).toBe(200);
    expect(r.data.judgment.isExempt).toBe(true);
    expect(r.calc.isExempt).toBe(true);
    // 새 주택 취득일(2025-09-01)도 비조정 — 기준일을 어느 쪽으로 읽어도 비과세라 고지하지 않는다
    expect(r.text).not.toContain("154-8-1-self-rebuild");
  });
  it("기준일이 결론을 가르면 확인 필요 — 새 주택 취득일(2025-11-01)은 조정 지정 중", async () => {
    const r = await judge({ ...REBUILD, acquisitionDate: "2025-11-01" });
    expect(r.data.judgment.isExempt).toBe(true);
    expect(r.text).toContain("154-8-1-self-rebuild-residence-reference-date-unverified");
    expect(r.calc.warnings.join()).toContain("직접 해석을 확인하지 못해");
  });
  it("멸실일 미입력 → 과세 + 확인 필요", async () => {
    const r = await judge({ ...REBUILD, selfRebuildDemolitionDate: "" });
    expect(r.data.judgment.isExempt).toBe(false);
    expect(r.calc.isExempt).toBe(false);
    expect(r.text).toContain("154-8-1-self-rebuild-demolition-date-missing");
    expect(r.calc.warnings.join()).toContain("멸실일이 없어");
  });
  it("결론과 무관하면 고지하지 않는다 — 비조정 · 새 주택만으로 2년 보유", async () => {
    const chuncheon = { acquisitionDate: "2020-09-01", addressJibun: "강원특별자치도 춘천시 효자동 1", regionCode: "5111010100" };
    for (const selfRebuildDemolitionDate of ["2019-03-01", ""]) {
      const r = await judge({ ...REBUILD, ...chuncheon, selfRebuildDemolitionDate });
      expect(r.data.judgment.isExempt).toBe(true);
      expect(r.text).not.toContain("154-8-1-self-rebuild");
      expect(r.calc.warnings ?? []).not.toContainEqual(expect.stringContaining("헐"));
    }
  });
  it("비거주자 — 통산 고지를 싣지 않는다", async () => {
    const form = { ...REBUILD };
    for (const selfRebuildDemolitionDate of ["2024-03-01", ""]) {
      const r = await judge({ ...form, selfRebuildDemolitionDate }, { transferorNonResident: true });
      expect(r.data.judgment.isExempt).toBe(false);
      expect(r.data.judgment.undetermined.map((u: { id: string }) => u.id).join()).not.toContain("self-rebuild");
    }
  });
  it("공사기간은 세지 않는다 — 1년 + 9개월", async () => {
    const r = await judge({ ...REBUILD, sellingHouseExistingAcquisitionDate: "2023-03-01" });
    expect(r.data.judgment.isExempt).toBe(false);
  });
  // 종로구 2017-08-03 투기과열·2025 조정 — 기준일이 헐기 전 취득일이면 2015년 취득은 거주요건 없음, 2021년 취득은 있음
  const later = { ...REBUILD, sellingHouseExistingAcquisitionDate: "2021-03-01" };
  it("조정 지정 중 취득 · 거주 없음 → 과세", async () => {
    expect((await judge(later)).data.judgment.isExempt).toBe(false);
  });
  it("조정 지정 중 취득 · 헐린 주택 거주 24개월 → 비과세", async () => {
    const r = await judge({ ...later, selfRebuildPriorResidenceMonths: "24" });
    expect(r.data.judgment.isExempt).toBe(true);
    expect(r.calc.isExempt).toBe(true);
  });
});
