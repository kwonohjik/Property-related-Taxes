/**
 * 사례 45(2026판) — 실지거래가액 재개발 완공 APT의 양도비는 전액 인가 후 분 (2026-12-23 사용자 결정).
 *
 * 교재 정답(신고서 화면): 기타 필요경비 9,000,000 · 과세대상 양도차익 148,199,999 · 장기보유특별공제 76,619,368.
 *   인가 전 분 200,000,000 × 0.2 = 40,000,000 × 60% = 24,000,000
 *   인가 후 기존건물분 74,031,579 × 60% = 44,418,947
 *   청산금분 34,168,421 × 24%(인가일 2013.10.23.~ 12년, 표1) = 8,200,421
 * 과세대상 양도차익은 앱이 합계 먼저(R-c08-12) 148,200,000 — 교재와 1원 차(양도소득금액 71,580,632 vs 71,580,631).
 * 종전(평가액 비율 안분, Q-2)은 장특 76,530,693 · 총세액 11,924,696이었다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { makeMockRates, baseTransferInput } from "../../_helpers/mock-rates";
import { case45RedevelopmentInfo } from "./_helpers";

const run = (estimated: boolean) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt",
      transferPrice: 1_500_000_000,
      transferDate: new Date("2026-02-16"),
      acquisitionDate: new Date("2007-04-09"),
      acquisitionPrice: 450_000_000,
      expenses: 0,
      useEstimatedAcquisition: estimated,
      isOneHousehold: true,
      householdHousingCount: 1,
      residencePeriodMonths: 66,
      redevelopment: { ...case45RedevelopmentInfo(), postApprovalExpenses: 0, transferExpense: 9_000_000 },
    }),
    makeMockRates(),
  );

describe("사례 45(2026) — 양도비 전액 인가 후 (실지거래가액)", () => {
  const r = run(false);
  const d = r.redevelopmentDetail!;

  it("분기별 필요경비 — 인가 전 0 · 인가 후 두 몫 합 9,000,000", () => {
    expect(d.preApproval.expenses).toBe(0);
    expect((d.postApprovalExistingHouse.expenses ?? 0) + (d.settlement.expenses ?? 0)).toBe(9_000_000);
  });

  it("장기보유특별공제 24,000,000 + 44,418,947 + 8,200,421 = 76,619,368 (교재)", () => {
    expect(d.preApproval.lthd).toBe(24_000_000);
    expect(d.postApprovalExistingHouse.lthd).toBe(44_418_947);
    expect(d.settlement.lthd).toBe(8_200_421);
    expect(r.longTermHoldingDeduction).toBe(76_619_368);
  });

  it("과세표준 69,080,632 · 산출세액 10,819,351 · 지방소득세 1,081,935", () => {
    expect(r.taxBase).toBe(69_080_632);
    expect(r.calculatedTax).toBe(10_819_351);
    expect(r.localIncomeTax).toBe(1_081_935);
  });
});
