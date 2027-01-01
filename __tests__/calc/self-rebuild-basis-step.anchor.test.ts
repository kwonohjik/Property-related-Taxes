/**
 * §154⑧1호 통산을 계산기 결과·인쇄에 근거 줄(계산 단계)로 싣는다 — 종전에는 판정 메뉴의 요건 검토에만 있었다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";

vi.mock("@/lib/db/tax-rates", async (orig) => ({ ...(await orig<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { withToday, runJudgment, handoff } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";

const TODAY = "2026-06-10";
const LABEL = "1세대1주택 보유·거주기간 — 헐린 주택 통산";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async () => loadFallbackTransferRates(new Date("2026-06-01")) as Awaited<ReturnType<typeof preloadTaxRates>>);
});

const calc = async (asset: Record<string, unknown>, price = "900000000") => {
  const form = buildCaseForm(
    mkCase(TODAY, {
      isOneHousehold: true,
      transferDate: "2026-06-01",
      contractTotalPrice: price,
      asset: {
        assetKind: "housing", acquisitionDate: "2025-09-01", addressJibun: "서울특별시 종로구 청운동 1", regionCode: "1111010100", fixedAcquisitionPrice: "500000000",
        sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2015-03-01", selfRebuildDemolitionDate: "2024-03-01",
        ...asset,
      },
    }),
  );
  await withToday(TODAY, () => runJudgment(form));
  const out = await withToday(TODAY, () => runCalc(handoff(form)));
  const step = (out.r.steps as { label: string; formula: string; legalBasis?: string }[] | undefined)?.find((s) => s.label === LABEL);
  return { out, step };
};

describe("§154⑧1호 근거 줄", () => {
  it("전액 비과세 — 헐기 전 취득일 · 공사기간 제외 보유기간", async () => {
    const { out, step } = await calc({});
    expect(out.isExempt).toBe(true);
    // 2015-03-01 ~ 2024-03-01(9년) + 2025-09-01 ~ 2026-06-01(9개월)
    expect(step?.formula).toContain("헐기 전 주택 취득일 2015-03-01");
    expect(step?.formula).toContain("보유기간 9년 9개월(공사기간 제외)");
    expect(step?.formula).not.toContain("거주기간");
    // 바로 아래 장특 줄의 보유기간(새 주택 취득일부터)과 모순으로 읽히지 않게 한다
    expect(step?.formula).toContain("장기보유특별공제와 세율의 취득일은 바뀌지 않습니다");
    expect(step?.legalBasis).toContain("⑧1호");
  });

  it("고가주택 일부 과세 — 헐린 주택 거주를 더한 개월", async () => {
    const { out, step } = await calc({ selfRebuildPriorResidenceMonths: "30" }, "1500000000");
    expect(out.status).toBe(200);
    expect(out.isExempt).toBe(false);
    expect(step?.formula).toContain("거주기간 30개월(헐린 주택 거주 30개월 포함)");
  });

  it("멸실일이 없어 통산하지 않으면 줄이 없다", async () => {
    expect((await calc({ selfRebuildDemolitionDate: "" })).step).toBeUndefined();
  });

  it("헐고 다시 지은 주택이 아니면 줄이 없다", async () => {
    const { step } = await calc({ sellingHouseRebuildKind: "", acquisitionDate: "2015-03-01" });
    expect(step).toBeUndefined();
  });
});
