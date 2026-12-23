/**
 * 완공 APT 양도 + 청산금 수령 동시신고 — 청산금분 양도일(소유권이전 고시일 다음날)이 **다른 해**면
 * 청산금분은 그 해의 별개 양도라 이 계산에서 뺀다(2026-12-23 사용자 결정 · `isAptSettlementOtherYear`).
 * 같은 해면 종전대로 합산한다(사례 42 anchor `case-42-apt-receive-land-actual.test.ts`).
 *
 * 교재 2026판(사례 42 — 토지 2억 2002.4.9. 출자 · 인가 2009.10.23. · 평가액 5억 · 청산금 1.14억 수령 · 양도 5.25억 2026.3.2.):
 *   나목 231,600,000 + 가목 139,000,000 = 370,600,000 × (1 − 30%) = 259,420,000 (교재 정답과 일치 — 사용자 확인)
 *   과세표준 256,920,000 × 38% − 19,940,000 = 77,689,600
 */
import { describe, expect, it } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import type { RedevelopmentInfo } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { baseTransferInput, makeMockRates } from "../../_helpers/mock-rates";

const rates = makeMockRates();
const run = (settlementSaleDate: string, over: Partial<RedevelopmentInfo> = {}) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt",
      transferPrice: 525_000_000,
      transferDate: new Date("2026-03-02"),
      acquisitionDate: new Date("2002-04-09"),
      acquisitionPrice: 200_000_000,
      expenses: 0,
      useEstimatedAcquisition: false,
      isOneHousehold: false,
      householdHousingCount: 2,
      residencePeriodMonths: 0,
      redevelopment: {
        subject: "apt",
        approvalLawBasis: "urban_renovation_art_74",
        approvalDate: new Date("2009-10-23"),
        rightsValue: 500_000_000,
        settlementDirection: "receive",
        settlementAmount: 114_000_000,
        settlementSaleDate: new Date(settlementSaleDate),
        preApprovalExpenses: 0,
        postApprovalExpenses: 0,
        originalAssetType: "land",
        completionDate: new Date("2013-12-30"),
        ...over,
      },
    }),
    rates,
  );
const excludedNotice = (w: readonly string[] | undefined) => (w ?? []).filter((x) => x.includes("이 계산에 들어 있지 않습니다"));

describe("완공 APT + 청산금 수령 — 청산금분 양도일이 다른 해", () => {
  it("청산금분을 빼고 교재 정답과 같은 세액", () => {
    const r = run("2014-01-01");
    const d = r.redevelopmentDetail!;
    expect([d.preApproval.gain, d.postApprovalExistingHouse.gain, d.settlement.gain]).toEqual([231_600_000, 139_000_000, 0]);
    expect(d.settlement.lthd).toBe(0);
    expect(d.settlementOtherYearExcluded).toBe(true);
    expect(d.settlementSeparateConsideration).toBeUndefined();
    expect([r.transferGain, r.longTermHoldingDeduction, d.total.taxableIncome]).toEqual([370_600_000, 111_180_000, 259_420_000]);
    expect([r.taxBase, r.calculatedTax, r.localIncomeTax]).toEqual([256_920_000, 77_689_600, 7_768_960]);
  });

  it("안내 문구가 한 번 나오고 고시일 다음날·단독 신고를 적는다", () => {
    const w = excludedNotice(run("2014-01-01").warnings);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("지급받은 청산금 114,000,000");
    expect(w[0]).toContain("2014-01-01");
    expect(w[0]).toContain("다른 해");
    expect(w[0]).toContain("청산금 수령분 단독 신고");
  });

  it("다른 해라도 청산금분 비과세 판정 불가 경고는 내지 않는다", () => {
    const r = run("2014-01-01", { exemptionEligibleAtApproval: true });
    expect((r.warnings ?? []).some((x) => x.includes("청산금분 비과세를 적용하지 않았습니다"))).toBe(false);
    expect(r.redevelopmentDetail!.settlementExemptionApplied).toBeFalsy();
  });

  it("같은 해면 종전대로 합산한다(사례 42)", () => {
    for (const sd of ["2026-03-02", "2026-01-15"]) {
      const r = run(sd);
      expect(r.redevelopmentDetail!.settlement.gain).toBe(68_400_000);
      expect(r.redevelopmentDetail!.settlementOtherYearExcluded).toBeUndefined();
      expect([r.taxBase, r.calculatedTax]).toEqual([304_800_000, 95_980_000]);
      expect(excludedNotice(r.warnings)).toEqual([]);
    }
  });

  it("단독 신고는 다른 해여도 청산금분을 계산한다", () => {
    const r = run("2014-01-01", { receiveOnlyMode: true });
    expect(r.redevelopmentDetail!.settlement.gain).toBe(68_400_000);
    expect(r.redevelopmentDetail!.settlementOtherYearExcluded).toBeUndefined();
  });
});
