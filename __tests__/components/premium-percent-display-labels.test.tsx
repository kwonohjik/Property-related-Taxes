/**
 * §63③ 최대주주 할증 — 표시 라벨이 정수 퍼센트 echo에서만 파생된다(0.1·0.15·0.3에서 「120%」·「× 1.2」 고정 금지).
 * 상장 미리보기 · 간편 미리보기 · 상장 별지 갑지 적용 할증률 줄 · 헬퍼.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ListedStockValuationPreviewCard } from "@/components/calc/inheritance/listed-stock/ListedStockValuationPreviewCard";
import { UnlistedStockSimpleFields } from "@/components/calc/UnlistedStockSimpleFields";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation-stock";
import { listedPremiumRateLine } from "@/components/calc/inheritance/listed-stock/besshi/listed-besshi-constants";
import { premiumMultiplierDecimal } from "@/lib/calc/max-shareholder-premium-display";
import { premiumMultiplierFixed2 } from "@/lib/calc/max-shareholder-premium-display";
import { premiumMultiplierPercentLabel } from "@/lib/calc/max-shareholder-premium-display";
import { resolvePremiumPercent } from "@/lib/calc/max-shareholder-premium-display";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const listed = (p: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "ls-label",
    category: "listed_stock",
    name: "삼성전자",
    listedStockShares: 30_000,
    listedStockAvgPrice: 61_465,
    listedStockCode: "005930",
    stockClass: "common",
    companyName: "삼성전자",
    isMaxShareholder: true,
    companySize: "large",
    ...p,
  }) as EstateItem;

describe("헬퍼 — 부동소수 꼬리 없이 110·115·120·130", () => {
  it.each([
    [10, "110%", "1.1", "1.10"],
    [15, "115%", "1.15", "1.15"],
    [20, "120%", "1.2", "1.20"],
    [30, "130%", "1.3", "1.30"],
  ])("%s%% → %s · %s · %s", (p, pct, dec, fx) => {
    expect(premiumMultiplierPercentLabel(p)).toBe(pct);
    expect(premiumMultiplierDecimal(p)).toBe(dec);
    expect(premiumMultiplierFixed2(p)).toBe(fx);
  });

  it("정수 echo가 없는 구 저장 결과는 소수 할증률에서 복원", () => {
    expect(resolvePremiumPercent({ rate: 0.15 })).toBe(15);
    expect(resolvePremiumPercent({ rate: 0.2 })).toBe(20);
    expect(resolvePremiumPercent({ rate: 0 })).toBe(0);
    expect(resolvePremiumPercent({ percent: 30, rate: 0.2 })).toBe(30);
  });
});

describe("상장 미리보기 카드 — 평가기준일별 가산율 산식", () => {
  it.each([
    ["1999-06-01", {}, "× 1.1)", "67,611"], // 일률 10%
    ["2004-06-01", { companySize: "small", isMaxShareholderOver50: true } as const, "× 1.15)", "70,684"],
    ["2004-06-01", { companySize: "small", isMaxShareholderOver50: false } as const, "× 1.1)", "67,611"],
    ["2010-06-01", { isMaxShareholderOver50: true } as const, "× 1.3)", "79,904"],
    ["2010-06-01", { isMaxShareholderOver50: false } as const, "× 1.2)", "73,758"],
  ])("평가기준일 %s %j → %s = %s", (date, extra, mult, amount) => {
    render(<ListedStockValuationPreviewCard item={listed(extra)} valuationDate={date} />);
    const f = screen.getByTestId("ls-preview-per-share-formula").textContent ?? "";
    expect(f).toContain(mult);
    expect(f).toContain(amount);
    expect(screen.getByText(/⑩ 최대주주 1주당 평가액/)).toBeTruthy();
  });
});

describe("상장 별지 갑지 — 적용 할증률 줄", () => {
  const page1 = (date: string, extra: Partial<EstateItem>) =>
    evaluateListedStock(listed(extra), { valuationDate: date }).besshiData!.page1Values;

  it.each([
    ["1999-06-01", {}, "§63③ 적용 할증률: 10% (⑩ = ⑨ × 110%)"],
    ["2004-06-01", { companySize: "small", isMaxShareholderOver50: true } as const, "§63③ 적용 할증률: 15% (⑩ = ⑨ × 115%)"],
    ["2010-06-01", { isMaxShareholderOver50: true } as const, "§63③ 적용 할증률: 30% (⑩ = ⑨ × 130%)"],
    ["2021-06-01", {}, "§63③ 적용 할증률: 20% (⑩ = ⑨ × 120%)"],
  ])("평가기준일 %s → %s", (date, extra, line) => {
    expect(listedPremiumRateLine(page1(date, extra))).toBe(line);
  });

  it("할증이 없으면(배제·비최대주주) 줄 없음", () => {
    expect(listedPremiumRateLine(page1("2021-06-01", { companySize: "small" }))).toBeUndefined();
    expect(listedPremiumRateLine(page1("2021-06-01", { isMaxShareholder: false }))).toBeUndefined();
  });

  it("정수 echo가 없는 구 저장 결과도 소수 할증률로 복원", () => {
    expect(
      listedPremiumRateLine({ majorShareholderRate: 0.3, perShareMajorShareholderUnlisted: 1 }),
    ).toBe("§63③ 적용 할증률: 30% (⑩ = ⑨ × 130% · ⑰ = ⑯ × 130%)");
  });
});

describe("간편 미리보기 — 할증 후 1주당 산식 라벨", () => {
  const simple = (p: Partial<EstateItem>): EstateItem =>
    ({
      id: "simple-label",
      category: "unlisted_stock",
      name: "테스트법인",
      unlistedValuationMode: "simple",
      unlistedStockData: {
        totalShares: 10_000,
        ownedShares: 5_000,
        weightedNetIncome: 0,
        netIncomeY1: 80_000_000,
        netIncomeY2: 80_000_000,
        netIncomeY3: 80_000_000,
        capitalizationRate: 0.08,
        netAssetValue: 800_000_000,
      },
      isMaxShareholder: true,
      companySize: "large",
      ...p,
    }) as unknown as EstateItem;

  it.each([
    ["2010-06-01", { isMaxShareholderOver50: true }, "130%"],
    ["2010-06-01", { isMaxShareholderOver50: false }, "120%"],
    ["2003-06-01", { companySize: "small", isMaxShareholderOver50: false }, "110%"],
    ["2003-06-01", { companySize: "small", isMaxShareholderOver50: true }, "115%"],
  ] as const)("평가기준일 %s %j → × %s", (date, extra, label) => {
    render(<UnlistedStockSimpleFields item={simple(extra)} onUpdate={() => {}} mode="inheritance" valuationDate={date} />);
    expect(screen.getByTestId("simple-preview-premium").textContent).toContain(`× ${label})`);
  });
});
