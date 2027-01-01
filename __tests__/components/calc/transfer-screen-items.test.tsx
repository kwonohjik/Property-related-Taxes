/**
 * 중과 리뷰 후속 화면 항목
 *   1. 토지 출자 청산금 × 이월과세 차단(서버 400) → 그 자산의 「따로 계산」 토글로 이동할 이슈
 *   3. 2028.1.1. 이후 양도 — 상세명세서 2단계 제목·합계 행 이름
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { postTransferCalc } from "@/lib/calc/transfer-tax-api-post";
import { redevSettlementServerIssues } from "@/lib/calc/redev-settlement-server-issue";
import { REDEV_LAND_SETTLEMENT_MESSAGE } from "@/lib/calc/redev-settlement-window";
import { RedevSettlementSeparateCard } from "@/components/calc/transfer/RedevSettlementSeparateCard";
import { DetailedCalculationStatementCard } from "@/components/calc/results/transfer/DetailedCalculationStatementCard";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function serverError(path: string, message: string) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { message, fieldErrors: { [path]: [message] } } }),
  }));
  return postTransferCalc({}).catch((e: unknown) => e);
}

describe("1. 청산금 차단 → 토글 이동 이슈", () => {
  it.each([
    ["redevelopment.settlementSaleDate", 0],
    ["companionAssets.1.redevelopment.settlementSaleDate", 2],
  ])("%s → 자산 %i의 토글", async (path, assetIndex) => {
    const e = await serverError(path, REDEV_LAND_SETTLEMENT_MESSAGE);
    expect((e as Error).message).toBe(REDEV_LAND_SETTLEMENT_MESSAGE);
    expect(redevSettlementServerIssues(e)).toEqual([
      { step: 0, assetIndex, field: "redevSettlementSeparate", message: REDEV_LAND_SETTLEMENT_MESSAGE },
    ]);
  });

  it("같은 경로의 다른 오류(날짜 형식)는 토글로 보내지 않는다", async () => {
    expect(redevSettlementServerIssues(await serverError("redevelopment.settlementSaleDate", "Invalid ISO date"))).toEqual([]);
  });

  it("다른 오류는 그대로 둔다", () => {
    expect(redevSettlementServerIssues(new Error(REDEV_LAND_SETTLEMENT_MESSAGE))).toEqual([]);
  });

  it("토글에 이동 앵커가 있다", () => {
    const asset = {
      ...makeDefaultAsset(1), assetKind: "redevelopment_apt" as const, redevSubject: "apt" as const, redevOriginalAssetType: "land" as const,
      redevSettlementDirection: "receive" as const, redevSettlementAmount: "200000000", redevIsSuccessorMember: "no" as const,
      redevReceiveOnlyMode: "no" as const, redevSettlementSaleDate: "2024-03-01",
    };
    const { container } = render(<RedevSettlementSeparateCard asset={asset} onChange={() => {}} transferDate="2024-03-01" />);
    expect(container.querySelector('[data-field="redevSettlementSeparate"] [role="switch"]')).not.toBeNull();
  });
});

describe("3. 2028.1.1. 이후 양도 — 공제 이름", () => {
  const renderCard = (transferDate: string) =>
    render(
      <DetailedCalculationStatementCard
        result={{
          isExempt: false, transferGain: 100_000_000, taxableGain: 100_000_000, longTermHoldingDeduction: 0, longTermHoldingRate: 0, basicDeduction: 2_500_000,
          taxBase: 97_500_000, appliedRate: 0.35, progressiveDeduction: 15_440_000, calculatedTax: 18_685_000, reductionAmount: 0, determinedTax: 18_685_000,
          penaltyTax: 0, penaltyBase: 0, localIncomeTax: 1_868_500, totalTax: 20_553_500, steps: [],
        } as unknown as TransferTaxResult}
        formData={{ transferDate, contractTotalPrice: "500000000", assets: [makeDefaultAsset(1)] } as unknown as TransferFormData}
      />,
    );

  it("2028.1.1. 이후", () => {
    renderCard("2028-01-01");
    expect(screen.getByText("2단계 — 장기거주·장기보유 소득공제 (§95②·③)")).toBeInTheDocument();
    expect(screen.getByText("장기거주·장기보유 소득공제")).toBeInTheDocument();
    const section = screen.getByText("2단계 — 장기거주·장기보유 소득공제 (§95②·③)").closest("section")!;
    expect(section.textContent).not.toContain("장기보유특별공제");
  });

  it("2027.12.31.까지는 종전 이름", () => {
    renderCard("2027-12-31");
    expect(screen.getByText("2단계 — 장기보유특별공제 (§95②)")).toBeInTheDocument();
    expect(screen.getByText("장기보유특별공제")).toBeInTheDocument();
  });
});
