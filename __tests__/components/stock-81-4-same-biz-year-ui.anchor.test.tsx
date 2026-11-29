/**
 * ⑤ — 소칙 §81④1호 월할 가산 토글은 보유월수 12개월 초과면 그려지지 않는다 (법인세법 §6① 단서)
 *
 * 술어·④·⑧·⑫·엔진 anchor는 `__tests__/calc/stock-81-4-same-biz-year.anchor.test.ts`. 여기는 세 화면이 실제로
 * 그 술어를 읽는지만 본다 — 평가액은 같게 두고 취득일(또는 상장일)만 바꾼다.
 *   UI-ST  주식양도 비상장 간이(`EstimatedUnlistedBlock`) — 취득일→양도일
 *   UI-GB  증여 부담부(`StockBurdenedDebtSection` → 같은 블록) — 취득일→증여일 (어댑터가 취득일을 블록에 넘긴다)
 *   UI-PL  취득 후 상장(`PostListingValuationCard`) — 취득일→상장일
 */
import "fake-indexeddb/auto";
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { EstimatedUnlistedBlock } from "@/components/calc/stock-transfer/EstimatedUnlistedBlock";
import { PostListingValuationCard } from "@/components/calc/stock-transfer/PostListingValuationCard";
import { StockBurdenedDebtSection } from "@/components/calc/gift/StockBurdenedDebtSection";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const UNLISTED_TOGGLE = "같은 사업연도에 취득·양도 (소칙 §81④ 1호)";
const POST_LISTING_TOGGLE = "같은 사업연도에 취득·상장 (소칙 §81④ 1호)";

function stockForm(patch: Partial<StockTransferFormData>): StockTransferFormData {
  return { ...createInitialStockFormData(), ...patch } as StockTransferFormData;
}

describe("UI-ST: 주식양도 비상장 간이 — 취득일→양도일", () => {
  const form = (acquisitionDate: string) =>
    stockForm({
      marketType: "unlisted",
      acquisitionMode: "estimated",
      unlistedValuationMode: "simple",
      acquisitionDate,
      transferDate: "2025-06-02",
      shareCount: "8000",
      transferYearNetIncomePerShare: "150000",
      transferYearNetAssetPerShare: "200000",
      acquisitionYearNetIncomePerShare: "150000",
      acquisitionYearNetAssetPerShare: "200000",
    });
  it.each([
    ["2015-03-02", false], // 보유 123
    ["2024-06-01", false], // 보유 13(절상)
    ["2024-06-02", true], // 보유 12
  ])("취득 %s → 토글 노출 %s", (acq, shown) => {
    render(<EstimatedUnlistedBlock form={form(acq)} onChange={vi.fn()} />);
    expect(screen.queryByText(UNLISTED_TOGGLE) !== null).toBe(shown);
  });
});

describe("UI-GB: 증여 부담부 비상장 — 취득일→증여일", () => {
  const item = (acquisitionDate: string) =>
    ({
      id: "u1",
      name: "비상장",
      category: "unlisted_stock",
      marketValue: 5_000_000_000,
      assumedDebtForGift: 1_000_000_000,
      unlistedStockData: { totalShares: 100_000, ownedShares: 10_000 },
      burdenedGiftStockTransferTax: {
        marketType: "unlisted",
        acquisitionDate,
        acquisitionMode: "estimated",
        transferYearNetIncomePerShare: 150_000,
        transferYearNetAssetPerShare: 200_000,
        acquisitionYearNetIncomePerShare: 150_000,
        acquisitionYearNetAssetPerShare: 200_000,
        unlistedSameBizYearToggle: true,
      },
    }) as unknown as EstateItem;
  it.each([
    ["2015-03-02", false], // probe P2b — 보유 123
    ["2024-06-01", false],
    ["2024-06-02", true],
  ])("취득 %s → 토글 노출 %s", (acq, shown) => {
    render(<StockBurdenedDebtSection item={item(acq)} onUpdate={vi.fn()} mode="gift" transferDate="2025-06-02" />);
    expect(screen.queryByText(UNLISTED_TOGGLE) !== null).toBe(shown);
  });
});

describe("UI-PL: 취득 후 상장 — 취득일→상장일", () => {
  const form = (listingDate: string, unlistedDetailMode = "simple") =>
    stockForm({
      marketType: "kosdaq",
      acquisitionMode: "estimated",
      acquisitionStdMode: "post_listing",
      unlistedDetailMode,
      acquisitionDate: "2022-01-10",
      transferDate: "2025-06-10",
      listingDate,
      listingYearNetIncomePerShare: "0",
      listingYearNetAssetPerShare: "5000",
      acquisitionYearNetIncomePerShare: "0",
      acquisitionYearNetAssetPerShare: "5000",
    } as Partial<StockTransferFormData>);
  it.each([
    ["2023-05-02", "simple", false], // 보유 16
    ["2023-01-11", "simple", false], // 보유 13(절상)
    ["2023-01-10", "simple", true], // 보유 12
    ["2023-05-02", "full", false], // 결산서 모드도 같은 술어
    ["2023-01-10", "full", true],
  ])("상장 %s · %s → 토글 노출 %s", (listing, mode, shown) => {
    render(<PostListingValuationCard form={form(listing, mode)} onChange={vi.fn()} />);
    expect(screen.queryByText(POST_LISTING_TOGGLE) !== null).toBe(shown);
  });
});
