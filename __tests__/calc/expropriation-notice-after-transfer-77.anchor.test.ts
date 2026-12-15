/**
 * anchor: 협의매수 뒤 사업인정고시가 난 토지 — 고시일이 양도일보다 늦어도 ⑧이 막지 않는다.
 *
 * 조특법 §77①은 「사업인정고시일(사업인정고시일 전에 양도하는 경우에는 양도일)부터 소급하여 2년 이전에 취득」으로
 * 고시 전 양도를 정하고(집행기준 104의3-168의14-32는 같은 사건의 비사업용 토지 판정을 고시일 기준으로 둔다),
 * 엔진은 고시일·양도일 중 앞선 날을 기준으로 쓴다. 종전 ⑧은 「사업인정고시일은 양도일보다 이전이어야 합니다」로 이 사건을 막았다.
 */
import { describe, it, expect } from "vitest";
import { validateStep2Reductions } from "@/lib/calc/transfer-tax-validate-reductions";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { calculatePublicExpropriationReduction } from "@/lib/tax-engine/public-expropriation-reduction";
import { parseISO } from "@/lib/tax-engine/utc-date";

function landForm(noticeDate: string): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2024-03-01",
    assets: [
      {
        ...makeDefaultAsset(1),
        assetKind: "land",
        acquisitionCause: "purchase",
        acquisitionDate: "2015-06-01",
        transferCause: "public_expropriation",
        expropriationNoticeDate: noticeDate,
        reductions: [
          {
            type: "public_expropriation",
            expropriationCash: "100000000",
            expropriationBond: "0",
            expropriationBondHoldingYears: "none",
            expropriationApprovalDate: "",
          },
        ],
      } as never,
    ],
  };
}

describe("§77 고시일 ⑧ — 고시 전 양도(협의매수 뒤 사업인정고시)", () => {
  it("고시일이 양도일보다 늦어도 고시일 오류가 없다", () => {
    const issue = validateStep2Reductions(2, landForm("2024-09-01"));
    expect(issue?.message ?? "").not.toMatch(/사업인정고시일/);
  });

  it("고시일이 양도일과 같은 날이어도 고시일 오류가 없다", () => {
    const issue = validateStep2Reductions(2, landForm("2024-03-01"));
    expect(issue?.message ?? "").not.toMatch(/사업인정고시일/);
  });

  it("고시일 미입력은 그대로 막는다", () => {
    const issue = validateStep2Reductions(2, landForm(""));
    expect(issue?.message).toMatch(/사업인정고시일을 선택하세요/);
  });
});

describe("§77 엔진 — 고시 전 양도는 양도일부터 소급 2년", () => {
  const base = {
    cashCompensation: 100_000_000,
    bondCompensation: 0,
    transferDate: parseISO("2024-03-01"),
    businessApprovalDate: parseISO("2024-09-01"),
    calculatedTax: 10_000_000,
    transferIncome: 50_000_000,
    basicDeduction: 2_500_000,
    taxBase: 47_500_000,
  };

  it("양도일 2년 전 같은 날 취득 → 요건 충족", () => {
    expect(calculatePublicExpropriationReduction({ ...base, acquisitionDate: parseISO("2022-03-01") }).isEligible).toBe(true);
  });

  it("양도일 2년 전 다음 날 취득 → 고시일(더 늦은 날) 기준이면 충족이지만 양도일 기준이라 불충족", () => {
    expect(calculatePublicExpropriationReduction({ ...base, acquisitionDate: parseISO("2022-03-02") }).isEligible).toBe(false);
  });
});
