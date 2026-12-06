/**
 * 양도세 부담부증여 × 임대평가 환산율(상증칙 §15의2 — 2009.4.22. 이전 증여 18%) — 화면 경로가 양도일(= 증여일)을 싣는다.
 *   ⑥ 사이드바 채무비율 · ⑧ 초과부담부 검사 · ④ 컴패니언 채무 재배분 · ⑫⑭ 라우트 → 엔진.
 *
 * 시료(기준시가 평가 · 주택): 양도시 기준시가 3억 · 임대보증금 2억 · 연 임대료 3,600만.
 *   12% — 증여가액 5억(임대평가) · 채무비율 0.4 / 18% — 증여가액 4억 · 채무비율 0.5
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { allIssues, captureBody, postTransfer } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { computeTransferSummary, createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

type A = Partial<AssetForm> & Record<string, unknown>;

const RENTED: A = {
  addressJibun: "서울 강남구 테스트동 1-1",
  assetKind: "housing",
  transferType: "burdened_gift",
  bgDonorRelation: "lineal_descendant",
  bgValuationMode: "sangjeungbeop_standard",
  acquisitionCause: "purchase",
  acquisitionDate: "2000-03-01",
  standardPriceAtTransfer: "300000000",
  standardPriceAtAcq: "100000000",
  bgLendingDepositTotal: "200000000",
  bgMortgageDebtAmount: "0",
  bgAnnualRentTotal: "36000000",
};

function form(transferDate: string, assets: A[] = [RENTED]): TransferFormData {
  return Object.assign(createDefaultTransferFormData(), {
    transferDate,
    filingDate: transferDate.replace(/-\d\d$/, "-30"),
    totalTransferExpense: "0",
    householdHousingCount: "2",
    isOneHousehold: false,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a }) as AssetForm),
  }) as TransferFormData;
}

describe("⑥ 사이드바 채무비율 — 양도일의 율", () => {
  it("2009.4.1. → 0.5 (증여가액 4억) · 2009.4.23. → 0.4 (5억)", () => {
    expect(computeTransferSummary(form("2009-04-01"), null).burdenedGift?.debtRatio).toBe(0.5);
    expect(computeTransferSummary(form("2009-04-23"), null).burdenedGift?.debtRatio).toBe(0.4);
  });
});

describe("⑧ 초과부담부 검사 — 엔진과 같은 율", () => {
  // 채무 4.5억(보증금 2억 + 담보채무 2.5억 · 채권최고액 1억 → 담보평가 3억)
  const heavy: A = { ...RENTED, bgMortgageDebtAmount: "250000000", bgMortgageSetAmount: "100000000" };
  const excess = (f: TransferFormData) => allIssues(f).find((i) => /채무액\(450,000,000원\)이 증여가액/.test(i.message));

  it("2009.4.1. → 「증여가액(400,000,000원)을 초과」로 막는다", () => {
    expect(excess(form("2009-04-01", [heavy]))?.message).toContain("증여가액(400,000,000원)");
  });
  it("2009.4.23. → 증여가액 5억이라 막지 않는다", () => {
    expect(excess(form("2009-04-23", [heavy]))).toBeUndefined();
  });
});

describe("④ 컴패니언 채무 재배분 — 자산가액 비율이 율을 따른다", () => {
  // 자산 1: 기준시가 4.5억 · 보증금 2억 · 연 3,600만(12% 임대 5억 / 18% 보충 4.5억) · 자산 2: 기준시가 3억 · 담보채무 1억
  const a1: A = { ...RENTED, standardPriceAtTransfer: "450000000" };
  const a2: A = { ...RENTED, addressJibun: "서울 강남구 테스트동 2-2", bgLendingDepositTotal: "0", bgAnnualRentTotal: "0", bgMortgageDebtAmount: "100000000" };
  const primaryOverride = async (d: string) =>
    ((await captureBody(form(d, [a1, a2]))).burdenedGiftInfo as { assumedDebtOverride?: number }).assumedDebtOverride;

  it("2009.4.1. → 3억 × 4.5억/7.5억 = 180,000,000 · 2009.4.23. → 3억 × 5억/8억 = 187,500,000", async () => {
    expect(await primaryOverride("2009-04-01")).toBe(180_000_000);
    expect(await primaryOverride("2009-04-23")).toBe(187_500_000);
  });

  it("⑧·⑫ 승자 혼합 판정 — 2009.4.1.은 두 자산 모두 보충 승이라 ⑧·⑫ 통과 · 2009.4.23.은 임대+보충 혼합이라 ⑧·⑫ 모두 막는다", async () => {
    const mixed = /평가 방식이 달라/;
    expect(allIssues(form("2009-04-01", [a1, a2])).filter((i) => mixed.test(i.message))).toEqual([]);
    expect((await postTransfer(await captureBody(form("2009-04-01", [a1, a2])))).status).toBe(200);
    expect(allIssues(form("2009-04-23", [a1, a2])).some((i) => mixed.test(i.message))).toBe(true);
    expect((await postTransfer(await captureBody(form("2009-04-23", [a1, a2])))).status).toBe(400);
  });
});

describe("⑫⑭ 라우트 → 엔진 — 증여가액", () => {
  it("2009.4.1. 양도 → 증여가액 400,000,000 · 2009.4.23. → 500,000,000", async () => {
    const giftValue = async (d: string) => {
      const r = await postTransfer(await captureBody(form(d)));
      expect(r.status).toBe(200);
      return r.json?.data?.result?.transferBurdenedGiftBreakdown?.giftValuation?.max;
    };
    expect(await giftValue("2009-04-01")).toBe(400_000_000);
    expect(await giftValue("2009-04-23")).toBe(500_000_000);
  });
});
