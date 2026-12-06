/**
 * 상속·증여 재산평가 어댑터(evaluateStockAsPropertyResult)가 주식 보충평가 엔진의 고지를 결과 warnings에 싣는다.
 * 종전: 평가액(숫자)만 받아 상장 §63③ 고지(1997~1999 「평가기준일 전 3개월」 확인 필요 등)가 결과에서 사라졌다.
 */
import { describe, it, expect } from "vitest";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const listed = (over: Partial<EstateItem> = {}): EstateItem => ({
  id: "L",
  name: "향기전자",
  category: "listed_stock",
  listedStockAvgPrice: 8_452,
  listedStockShares: 100,
  isMaxShareholder: true,
  ...over,
});

describe("주식 보충평가 고지 → 상속·증여 평가 결과 warnings", () => {
  it("🔑 1998 상장 최대주주 → 929,700 + 「평가기준일 전 3개월」 확인 필요", () => {
    const [r] = evaluateAllEstateItems([listed()], "1998-06-01");
    expect(r.valuatedAmount).toBe(929_700);
    expect(r.warnings.some((w) => w.includes("「평가기준일 전 3개월」"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("일률 100분의 10"))).toBe(true);
  });

  it("시가를 직접 넣으면 보충평가를 안 했으니 보충평가 고지도 없다 — 1998 시가엔 할증 없음 고지만", () => {
    const [r] = evaluateAllEstateItems([listed({ marketValue: 1_000_000 })], "1998-06-01");
    expect(r.valuatedAmount).toBe(1_000_000);
    expect(r.warnings.some((w) => w.includes("평가기준일 전 3개월"))).toBe(false);
    expect(r.warnings.some((w) => w.includes("일률 100분의 10"))).toBe(false);
    // 2009.1.1. 전 시가에는 §63③ 할증이 없다(법률 제9269호 부칙 §3) — 그 사실만 고지
    expect(r.warnings).toEqual([expect.stringContaining("평가기준일 2008.12.31. 이전 — 시가에는 최대주주 할증을 가산하지 않았습니다")]);
  });

  it("최대주주 아닌 2026 상장 → 고지 없음", () => {
    const [r] = evaluateAllEstateItems([listed({ isMaxShareholder: false })], "2026-06-01");
    expect(r.warnings).toEqual([]);
  });

  it("간편평가(V1) §54 연혁 고지는 한 번만 (종전 직접 추가분과 겹치지 않음)", () => {
    const v1 = {
      id: "U",
      name: "간편",
      category: "unlisted_stock",
      unlistedStockData: { totalShares: 100_000, ownedShares: 10_000, weightedNetIncome: 200_000_000, netAssetValue: 500_000_000, capitalizationRate: 0.1 },
    } as unknown as EstateItem;
    const [r] = evaluateAllEstateItems([v1], "2016-06-01");
    expect(r.warnings.filter((w) => w.includes("2017.4.1. 전"))).toHaveLength(1);
  });
});
