/**
 * anchor T27-41 — 단건 «기사용 기본공제» 상한을 화면(⑧)에서도 검사한다.
 *
 * 종전: 2027년 양도일로 25,000,000원을 넣은 뒤 양도일을 2026년으로 바꾸면 모든 단계를 통과하고
 *       서버가 400 «annualBasicDeductionUsed: …»를 보냈다(영문 필드명 노출 · 칸으로 이동 없음).
 * 이제: ⑧과 ⑫가 같은 상한(`maxAnnualBasicDeductionUsed(요청 양도일 연도)`)을 본다.
 */
import { describe, it, expect } from "vitest";
import { collectWizardStepIssues } from "@/lib/calc/filing-unit-correction";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { formatFieldErrors } from "@/lib/calc/transfer-tax-error-format";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

function form(transferDate: string, used: string): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate,
    filingDate: transferDate,
    contractTotalPrice: "800000000",
    householdHousingCount: "2",
    isOneHousehold: true,
    isRegulatedArea: false,
    residencePeriodMonths: "60",
    annualBasicDeductionUsed: used,
    assets: [
      {
        ...makeDefaultAsset(1),
        assetKind: "housing",
        acquisitionCause: "purchase",
        acquisitionDate: "2015-06-01",
        fixedAcquisitionPrice: "400000000",
        actualSalePrice: "800000000",
      },
    ],
  };
}

const feIssue = (f: TransferFormData, embedded = false) =>
  collectWizardStepIssues(2, f, null, embedded).find((i) => i.field === "annualBasicDeductionUsed");

const serverIssue = (f: TransferFormData) => {
  const parsed = propertySchema.safeParse(buildTransferTaxRequestBody(f));
  return parsed.success ? undefined : parsed.error.issues.find((i) => i.path.join(".") === "annualBasicDeductionUsed");
};

describe("T27-41 — 단건 기사용 기본공제 상한", () => {
  it("2026년 양도에 25,000,000 → 감면·공제 단계에서 막고 칸을 가리킨다", () => {
    const issue = feIssue(form("2026-11-20", "25000000"));
    expect(issue?.step).toBe(2);
    expect(issue?.message).toContain("2,500,000");
    expect(issue?.message).not.toContain("annualBasicDeductionUsed");
  });

  it("다건에 끼워 넣은 화면은 칸이 없으므로 막지 않는다", () => {
    expect(feIssue(form("2026-11-20", "25000000"), true)).toBeUndefined();
  });

  it("⑧ = ⑫ (연도 × 금액 격자)", () => {
    const years = ["2025-11-20", "2026-12-31", "2027-01-01", "2028-03-02"];
    const amounts = ["0", "2500000", "2500001", "25000000", "25000001"];
    for (const date of years) {
      for (const used of amounts) {
        const f = form(date, used);
        expect([date, used, !!feIssue(f)]).toEqual([date, used, !!serverIssue(f)]);
      }
    }
    // 격자가 비어 있지 않다
    expect(serverIssue(form("2026-12-31", "2500001"))).toBeDefined();
    expect(serverIssue(form("2027-01-01", "25000000"))).toBeUndefined();
  });

  it("청산금 수령분 단독 신고는 요청 양도일(고시일 다음날)의 연도를 본다 — ⑧ = ⑫", () => {
    const base = form("2027-04-20", "25000000");
    const f: TransferFormData = {
      ...base,
      assets: [
        {
          ...base.assets[0],
          assetKind: "redevelopment_apt",
          redevSubject: "apt",
          redevReceiveOnlyMode: "yes",
          redevSettlementSaleDate: "2026-11-20",
          redevSettlementAmount: "100000000",
        },
      ],
    };
    const body = buildTransferTaxRequestBody(f);
    expect(body.transferDate).toBe("2026-11-20");
    expect(serverIssue(f)).toBeDefined();
    expect(feIssue(f)).toBeDefined();
  });

  it("서버 400이 도달해도 영문 필드명이 보이지 않는다", () => {
    const msg = formatFieldErrors({ annualBasicDeductionUsed: ["연간 기본공제 한도(2,500,000)를 초과할 수 없습니다"] }, "입력값이 올바르지 않습니다");
    expect(msg).toContain("기사용 기본공제");
    expect(msg).not.toContain("annualBasicDeductionUsed");
  });
});
