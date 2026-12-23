/**
 * 입주권 양도 + 청산금 수령 — ① 청산금 상당분이 계산에 없음을 알리는 고지 ② 환산 산식의 개발 약어(PHD) 제거. 세액 불변.
 * 교재 사례 39의 2026년 판: 양도 3.2억(2026.03.02.) · 평가액 3억 · 청산금 0.5억 · 개별주택가격 1.2억/2억.
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { RedevelopmentInfo } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { baseTransferInput, makeMockRates } from "../../_helpers/mock-rates";

const rates = makeMockRates();
const HEAD = "지급받은 청산금 50,000,000에 대한 양도소득세는 이 계산에 들어 있지 않습니다";
const input = (over: Partial<RedevelopmentInfo> = {}, est = true) =>
  baseTransferInput({
    propertyType: over.subject === "apt" ? "redevelopment_apt" : "right_to_move_in",
    transferPrice: 320_000_000, transferDate: new Date("2026-03-02"), acquisitionDate: new Date("2008-04-09"),
    acquisitionPrice: est ? 0 : 180_000_000, expenses: 0, useEstimatedAcquisition: est,
    isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0,
    redevelopment: {
      subject: "right", approvalLawBasis: "urban_renovation_art_74", approvalDate: new Date("2013-10-23"), rightsValue: 300_000_000,
      settlementDirection: "receive", settlementAmount: 50_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "housing",
      ...(est ? { housingStdPriceAtAcq: 120_000_000, housingStdPriceAtApproval: 200_000_000 } : {}), ...over,
    },
  });
const hits = (w: readonly string[] | undefined) => (w ?? []).filter((x) => x.includes("이 계산에 들어 있지 않습니다"));

describe("입주권 양도 + 청산금 수령 고지", () => {
  it.each([["환산", true], ["실가", false]] as const)("%s — 한 번만 나오고 양도시기·계산 방법을 함께 적는다", (_n, est) => {
    const w = hits(calculateTransferTax(input({}, est), rates).warnings);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain(HEAD);
    expect(w[0]).toContain("소유권이전 고시일의 다음날");
    expect(w[0]).toContain("취득가액과 필요경비 중 평가액 대비 청산금 비율만큼을 빼서");
  });

  it("세액은 그대로다", () => {
    const r = calculateTransferTax(input(), rates);
    expect([r.taxBase, r.calculatedTax, r.localIncomeTax]).toEqual([154_800_000, 38_884_000, 3_888_400]);
  });

  it("청산금 납부·완공 APT 수령(계산에 포함됨)에는 나오지 않는다", () => {
    expect(hits(calculateTransferTax(input({ settlementDirection: "pay" }, false), rates).warnings)).toEqual([]);
    const apt = input({ subject: "apt", completionDate: new Date("2016-05-01"), settlementSaleDate: new Date("2026-03-02") }, false);
    expect(hits(calculateTransferTax(apt, rates).warnings)).toEqual([]);
  });

  it("여러 건 합산에도 나온다", () => {
    const item = (id: string, i: ReturnType<typeof input>) => ({ ...i, propertyId: id, propertyLabel: id });
    const r = calculateTransferTaxAggregate(
      { taxYear: 2026, annualBasicDeductionUsed: 0, properties: [item("a", input()), item("b", input({ settlementDirection: "pay" }, false))] } as unknown as Parameters<typeof calculateTransferTaxAggregate>[0],
      rates,
    );
    expect(hits(r.warnings)).toHaveLength(1);
  });
});

it("환산 산식 — 개발 약어 대신 한국어 이름", () => {
  const s = calculateTransferTax(input(), rates).redevelopmentDetail!.valuationMeta!.rationale!;
  expect(s).toContain("취득 당시 개별주택가격 120,000,000 ÷ 인가 당시 개별주택가격 200,000,000 = 180,000,000");
  expect(s).not.toContain("PHD");
});
