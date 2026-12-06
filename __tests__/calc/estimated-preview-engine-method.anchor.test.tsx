/**
 * 재산 카드 「예상 평가 우선순위 → 적용 방법」 = 서버 결과의 평가방법(evaluateAllEstateItems).
 *
 * 종전에는 재산 종류를 보지 않는 resolveValuationMethod(시가 → 감정 → 유사매매 → 기준시가)로 정해,
 * 가상자산·예금 법정평가·집합투자증권·무체재산권 취득가액이 「보충적 평가」 등으로 잘못 보였다.
 * 결과 화면 「재산 평가 내역」과 같은 라벨이어야 한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { EstimatedValuePreview } from "@/components/calc/property-valuation-preview";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

afterEach(cleanup);

const item = (over: Partial<EstateItem>): EstateItem =>
  ({ id: "p1", name: "재산", ...over }) as EstateItem;

function methodLabel(): string | null {
  return screen.getByText("적용 방법").nextElementSibling?.textContent ?? null;
}

describe("EstimatedValuePreview 적용 방법 = 엔진 평가방법", () => {
  it("[preview-method-crypto] 가상자산 시계열·고시사업장·2026 → 가상자산 법정평가", () => {
    render(
      <EstimatedValuePreview
        item={item({
          category: "crypto_asset",
          cryptoValuationMode: "timeseries",
          cryptoIsListedProvider: true,
          cryptoDailyPrices: [10000, 20000],
          cryptoQuantity: 1,
        })}
        valuationDate="2026-05-15"
      />,
    );
    expect(methodLabel()).toBe("가상자산 법정평가");
  });

  it("[preview-method-crypto-pre2022] 같은 입력·평가기준일 2021-05-15 → 시가(상증법 §60①)", () => {
    render(
      <EstimatedValuePreview
        item={item({
          category: "crypto_asset",
          cryptoValuationMode: "timeseries",
          cryptoIsListedProvider: true,
          cryptoDailyPrices: [10000, 20000],
          cryptoQuantity: 1,
        })}
        valuationDate="2021-05-15"
      />,
    );
    expect(methodLabel()).toBe("시가");
  });

  it("[preview-method-savings] 예금 §63④ 직접입력 → 예금·적금 법정평가", () => {
    render(
      <EstimatedValuePreview
        item={item({
          category: "financial",
          savingsValuationMode: "manual",
          savingsPrincipal: 10_000_000,
          savingsAccruedInterest: 100_000,
          savingsWithholdingTax: 15_400,
        })}
        valuationDate="2026-05-15"
      />,
    );
    expect(methodLabel()).toBe("예금·적금 법정평가");
  });

  it("[preview-method-fund] 집합투자증권 §58③ → 집합투자증권 기준가격", () => {
    render(
      <EstimatedValuePreview
        item={item({
          category: "financial",
          financialKind: "collective_investment",
          fundBasePrice: 1000,
          fundUnits: 1000,
          fundPriceUnitShares: 1,
        })}
        valuationDate="2026-05-15"
      />,
    );
    expect(methodLabel()).toBe("집합투자증권 기준가격");
  });

  it("[preview-method-intangible-cost] 무체재산권 감정가 < 취득가액 → 취득가액", () => {
    render(
      <EstimatedValuePreview
        item={item({
          category: "intangible_ip",
          intangibleIncomeMode: "appraisal",
          intangibleAppraisedValue: 1_000_000,
          intangibleAcquisitionCost: 5_000_000,
        })}
        valuationDate="2026-05-15"
      />,
    );
    expect(methodLabel()).toBe("취득가액");
  });
});
