/**
 * U-29 (비상장주식 리뷰 2026-11-28) — §54④로 ⑥ = ④가 된 분기에서 결과 카드 ⑥ 설명이
 *   「⑥-㉠과 ⑥-㉡ 중 큰 금액 — 가중평균 우선」으로 거짓이 되던 표시 결함.
 *
 * 법 근거(KoreanLaw MCP 본문 확인): 상증령 §54④ 1·2·6호 「제1항에도 불구하고 제2항에 따른 순자산가치에 따른다」 ·
 *   단서 「제3호 및 제5호의 경우에는 제1항 본문에 따라 평가한 가액이 1주당 순자산가치보다 낮은 경우로 한정한다」
 *   (2026.2.27. 신설 — 그 전 평가기준일은 단서 없음, U-03).
 * 엔진 echo netAssetOnlyBasis(산식 무변경)로 분기를 알리고 카드는 그 값만 읽는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PerShareValuationResultCard } from "@/components/calc/inheritance/unlisted-stock-v2/PerShareValuationResultCard";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { UnlistedNetAssetOnlyReason } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 자산 5억 · 부채 0 · 10,000주 → ④ 50,000 */
const base = (
  evaluationDate: string,
  reason: UnlistedNetAssetOnlyReason | undefined,
  income = 100_000_000,
): UnlistedStockValuationInput => ({
  corpName: "㈜시료",
  businessStartDate: new Date("2000-01-01"),
  evaluationDate: new Date(evaluationDate),
  faceValuePerShare: 5_000,
  totalShares: 10_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "Y-1", fiscalYearEndDate: new Date("2025-12-31"), taxableIncome: income },
    { fiscalYearLabel: "Y-2", fiscalYearEndDate: new Date("2024-12-31"), taxableIncome: income },
    { fiscalYearLabel: "Y-3", fiscalYearEndDate: new Date("2023-12-31"), taxableIncome: income },
  ],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 500_000_000, assetValuationDelta: 0,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
    retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: false,
  companySize: "large",
  netAssetOnlyReason: reason,
});

const NET_ASSET_ONLY_HINT = "§54④ — 1주당 순자산가치(④)로 평가";
const PROVISO_HINT = "가중평균(⑥-㉠) < 1주당 순자산가치(④) — §54④ 단서로 1주당 순자산가치(④)로 평가";

describe("U-29 엔진 echo netAssetOnlyBasis (산식 무변경)", () => {
  it("1호 청산 → unconditional · ⑥ = ④ 50,000", () => {
    const r = evaluateUnlistedStockV2(base("2026-06-01", "liquidation"));
    expect(r.netAssetOnlyBasis).toBe("unconditional");
    expect(r.finalPerShareValue).toBe(50_000);
  });
  it("3호 · 평가기준일 2025-12-01(단서 신설 전) → pre_proviso · ⑥ 50,000", () => {
    const r = evaluateUnlistedStockV2(base("2025-12-01", "real_estate_80"));
    expect(r.netAssetOnlyBasis).toBe("pre_proviso");
    expect(r.finalPerShareValue).toBe(50_000);
  });
  it("3호 · 2026-06-01 · 소득 각 1,000만(가중평균 26,000 < ④ 50,000) → proviso_triggered · ⑥ 50,000", () => {
    const r = evaluateUnlistedStockV2(base("2026-06-01", "real_estate_80", 10_000_000));
    expect(r.weightedAvgPerShare).toBe(26_000);
    expect(r.netAssetOnlyBasis).toBe("proviso_triggered");
    expect(r.finalPerShareValue).toBe(50_000);
  });
  it("3호 · 2026-06-01 · 가중평균 80,000 ≥ ④ → undefined (본문 평가 80,000) · 사유 없음도 undefined", () => {
    const r = evaluateUnlistedStockV2(base("2026-06-01", "real_estate_80"));
    expect(r.netAssetOnlyBasis).toBeUndefined();
    expect(r.finalPerShareValue).toBe(80_000);
    expect(evaluateUnlistedStockV2(base("2026-06-01", undefined)).netAssetOnlyBasis).toBeUndefined();
  });
});

describe("U-29 결과 카드 ⑥ 설명", () => {
  afterEach(() => cleanup());

  it("1호 청산 — 「§54④ — 1주당 순자산가치(④)로 평가」 · 「가중평균 우선」 없음 · 근거 §54 ④", () => {
    render(<PerShareValuationResultCard input={base("2026-06-01", "liquidation")} />);
    expect(screen.getByText(NET_ASSET_ONLY_HINT)).toBeInTheDocument();
    expect(screen.queryByText(/가중평균 우선/)).toBeNull();
    expect(screen.getAllByText("상증령 §54 ④").length).toBeGreaterThan(0);
  });

  it("3호 단서 신설 전 — 같은 순자산가치 설명", () => {
    render(<PerShareValuationResultCard input={base("2025-12-01", "real_estate_80")} />);
    expect(screen.getByText(NET_ASSET_ONLY_HINT)).toBeInTheDocument();
    expect(screen.queryByText(/가중평균 우선/)).toBeNull();
  });

  it("3호 단서 발동 — 「가중평균(⑥-㉠) < 1주당 순자산가치(④) — §54④ 단서…」", () => {
    render(<PerShareValuationResultCard input={base("2026-06-01", "real_estate_80", 10_000_000)} />);
    expect(screen.getByText(PROVISO_HINT)).toBeInTheDocument();
    expect(screen.queryByText(/가중평균 우선/)).toBeNull();
  });

  it("대조군 — 단서 미발동(가중평균 80,000)은 종전 「⑥-㉠과 ⑥-㉡ 중 큰 금액 — 가중평균 우선」", () => {
    render(<PerShareValuationResultCard input={base("2026-06-01", "real_estate_80")} />);
    expect(screen.getByText("⑥-㉠과 ⑥-㉡ 중 큰 금액 — 가중평균 우선")).toBeInTheDocument();
    expect(screen.queryByText(NET_ASSET_ONLY_HINT)).toBeNull();
  });
});

describe("U-29 형제 — 세액 경로 breakdown ⑥ note", () => {
  const note = (input: UnlistedStockValuationInput) => {
    const [r] = evaluateAllEstateItems([
      { id: "s-1", category: "unlisted_stock", name: "㈜시료", unlistedValuationMode: "formal", unlistedStockValuationV2: input } as EstateItem,
    ]);
    return r.breakdown.find((b) => b.label === "1주당 평가액 ⑥")?.note;
  };
  it("1호 청산 → 「§54④ 순자산가치」 (종전 「가중평균 본칙」) · 단서 미발동 대조군은 「가중평균 본칙」", () => {
    expect(note(base("2026-06-01", "liquidation"))).toBe("§54④ 순자산가치");
    expect(note(base("2026-06-01", "real_estate_80"))).toBe("가중평균 본칙");
  });
});
