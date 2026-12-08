/**
 * 국외전출세 §118의11 세율 연혁 anchor (RO2612 view-stock-10)
 *
 * 법령(KoreanLaw MCP 원문):
 *   · 소득세법 §118의11 (시행 2018.4.1., MST 199742 — 2018년 시행본): 「양도소득과세표준의 100분의 20에 해당하는 금액」
 *   · 소득세법 §118의11 (시행 2019.1.1., MST 206312): 3억원 이하 20퍼센트 / 3억원 초과 6천만원 + 초과액 × 25퍼센트
 *   · 법률 제16104호 부칙 제13조① — §118의11 개정규정은 「이 법 시행 이후 거주자가 출국하는 경우부터 적용」
 *   · 법률 제16104호 부칙 제1조 단서 — §118의11(§94①3호나목 중소기업 주식등에 한정) 개정규정은 2020.1.1. 시행
 *   · 법률 제14389호 부칙 제9조 — §118의9~§118의18은 2018.1.1. 이후 출국하는 경우부터 적용
 *
 * 경계: 2017-12-31 출국 = 적용 전(차단) / 2018-01-01·2018-12-31 = 20% 단일 / 2019-01-01 = 누진
 */

import { describe, it, expect } from "vitest";
import { calculateExitTax } from "@/lib/tax-engine/stock-transfer/exit-tax";
import type { ExitTaxInput } from "@/lib/tax-engine/stock-transfer/types/exit-tax.types";

function input(departure: string, o: Partial<ExitTaxInput> = {}): ExitTaxInput {
  return {
    marketType: "exit_tax",
    yearsResidentLast10: 8,
    departureDate: new Date(departure),
    isMajorShareholder: true,
    holdings: [
      {
        id: "h1",
        stockName: "테스트주식",
        marketType: "kospi",
        shareCount: 100_000,
        acquisitionDate: new Date("2010-01-01"),
        perShareAcquisitionPrice: 20_000,
        departureDayValuationMode: "market_price",
        departureDayMarketPrice: 50_000,
      },
    ],
    deferralRequested: false,
    deferralReason: "none",
    foreignTaxExclusionReason: "none",
    hasFiledHoldingsReport: true,
    reenteredWithin5Years: false,
    ...o,
  };
}

// 과세표준 = 100,000 × (50,000 − 20,000) − 2,500,000 = 2,997,500,000
describe("§118의11 2018년 출국분 = 100분의 20 단일세율", () => {
  it.each(["2018-01-01", "2018-06-01", "2018-12-31"])("출국 %s → 599,500,000 · 누진공제 0", (d) => {
    const r = calculateExitTax(input(d));
    expect(r.taxBase).toBe(2_997_500_000);
    expect(r.appliedRate).toBe(0.2);
    expect(r.progressiveDeduction).toBe(0);
    expect(r.incomeTax).toBe(599_500_000);
    // 지방세법 §103의3⑧(2018 시행본) 「과세표준의 100분의 2」 = 59,950,000
    expect(r.localIncomeTax).toBe(59_950_000);
    expect(r.flatRateBefore2019).toBe(true);
  });

  it("2019-01-01 출국 → 누진 734,375,000 (부칙 제16104호 제13조①)", () => {
    const r = calculateExitTax(input("2019-01-01"));
    expect(r.appliedRate).toBe(0.25);
    expect(r.progressiveDeduction).toBe(15_000_000);
    expect(r.incomeTax).toBe(734_375_000);
    expect(r.flatRateBefore2019).toBeUndefined();
  });

  it("2018년 출국 조정공제도 같은 세율 — (출국일 시가 − 실양도가) × 20%", () => {
    // 실양도 1주당 40,000 → 하락분 100,000 × 10,000 = 1,000,000,000 → 조정공제 200,000,000
    const r = calculateExitTax(input("2018-06-01", { actualTransferPricePerShare: 40_000 }));
    expect(r.adjustmentDeduction).toBe(200_000_000);
  });

  it("2017-12-31 출국 → 국외전출세 적용 전이라 계산하지 않는다(부칙 제14389호 제9조)", () => {
    expect(() => calculateExitTax(input("2017-12-31"))).toThrow(/2018/);
  });

  it("2019년 출국 + 비상장 종목 → 중소기업이면 종전 20% 단일세율(부칙 제1조 단서) 확인 필요 고지", () => {
    const r = calculateExitTax(
      input("2019-06-01", {
        holdings: [
          {
            id: "h1",
            stockName: "비상장",
            marketType: "unlisted",
            shareCount: 100_000,
            acquisitionDate: new Date("2010-01-01"),
            perShareAcquisitionPrice: 20_000,
            departureDayValuationMode: "unlisted_std",
            unlistedStdPricePerShare: 50_000,
          },
        ],
      }),
    );
    expect(r.incomeTax).toBe(734_375_000);
    expect(r.warnings.some((w) => w.includes("중소기업") && w.includes("확인 필요"))).toBe(true);
  });
});
