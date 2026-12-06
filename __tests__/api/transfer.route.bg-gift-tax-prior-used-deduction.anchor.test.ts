/**
 * anchor — 양도세 화면 부담부증여의 수증자 증여세에 §53 후단 「10년 내 기사용 증여재산공제」가 닿는다 (2026-12-06 리뷰 F-1).
 *
 * 종전에는 `buildBurdenedGiftGiftTax`가 `deductionInput: { donorRelation }`만 넘겨, 같은 공제 구분의 다른 증여자(조부모 등)에게서
 * 받은 증여가 있어도 한도 전액을 다시 공제했다. 칸 ①②③④⑤ + ⑫ + 엔진 1줄을 더했다 — ⑭는 info를 통째로 넘긴다(재조립 없음).
 *
 * 오라클(손계산 · 주택 기준시가 10억 − 보증금 2억 − 차입금 2억 = 무상분 6억, 직계존속 성년 한도 5천만, 신고세액공제 3%):
 *   기사용 0     → 공제 5천만 · 과세표준 5.5억 · 산출 1억 5백만(9천만 + 0.5억 × 30%) × 0.97 = 101,850,000
 *   기사용 5천만 → 공제 0     · 과세표준 6억   · 산출 1억 2천만(9천만 + 1억 × 30%)   × 0.97 = 116,400,000
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { captureBody } from "../calc/_one-house-pr3a-calc-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { buildBurdenedGiftInfo } from "@/lib/calc/transfer-tax-api-burdened-gift";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { createDefaultTransferFormData, type AssetForm, type TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const house = (used: string) =>
  Object.assign({ ...makeDefaultAsset(1) }, {
    assetId: "h1", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
    fixedAcquisitionPrice: "300000000", actualSalePrice: "", standardPriceAtTransfer: "1000000000", standardPriceAtAcq: "500000000", useEstimatedAcquisition: false,
    transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_standard", bgDonorRelation: "lineal_ascendant_adult",
    bgLendingDepositTotal: "200000000", bgMortgageDebtAmount: "200000000", bgMortgageSetAmount: "200000000", bgPriorUsedDeduction: used,
  }) as unknown as AssetForm;
const FORM = { transferDate: "2026-02-16", filingDate: "2026-04-30", totalTransferExpense: "0", isOneHousehold: false, householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true };

async function giftTax(used: string) {
  const body = await captureBody(Object.assign(createDefaultTransferFormData(), FORM, { assets: [house(used)] }) as TransferFormData);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }),
  );
  expect(res.status).toBe(200);
  const j = (await res.json()) as { data: { result: { transferBurdenedGiftBreakdown: { giftTax: { deduction: number; finalTax: number; priorUsedDeduction?: number } } } } };
  return j.data.result.transferBurdenedGiftBreakdown.giftTax;
}

describe("부담부증여 증여세 — §53 후단 10년 내 기사용 공제", () => {
  it("공란이면 종전과 같다(대조군)", async () => {
    const g = await giftTax("");
    expect(g).toMatchObject({ deduction: 50_000_000, finalTax: 101_850_000 });
    expect(g.priorUsedDeduction).toBeUndefined();
  });

  it("화면 값이 ④ → ⑫ → ⑭ → 엔진까지 닿아 한도에서 빠진다", async () => {
    const g = await giftTax("50,000,000");
    expect(g).toMatchObject({ deduction: 0, finalTax: 116_400_000, priorUsedDeduction: 50_000_000 });
  });

  it("일부만 썼으면 남은 한도만 공제한다", async () => {
    expect((await giftTax("30,000,000")).deduction).toBe(20_000_000);
  });

  it("④ — 공란·0은 보내지 않고, 콤마 금액은 정수로", () => {
    expect(buildBurdenedGiftInfo(house("")).priorUsedDeduction).toBeUndefined();
    expect(buildBurdenedGiftInfo(house("0")).priorUsedDeduction).toBeUndefined();
    expect(buildBurdenedGiftInfo(house("50,000,000")).priorUsedDeduction).toBe(50_000_000);
  });

  it("⑫ — 스키마가 키를 strip하지 않는다", () => {
    const parsed = burdenedGiftInfoSchema.safeParse({ ...buildBurdenedGiftInfo(house("50,000,000")) });
    expect(parsed.success && parsed.data.priorUsedDeduction).toBe(50_000_000);
  });

  it("②③ — 새 자산과 옛 저장 자산 모두 공란", async () => {
    expect(makeDefaultAsset(1).bgPriorUsedDeduction).toBe("");
    const { migrateAsset } = await import("@/lib/stores/calc-wizard-asset-migrate");
    const legacy = { ...makeDefaultAsset(1) } as Record<string, unknown>;
    delete legacy.bgPriorUsedDeduction;
    expect((migrateAsset(legacy as never) as AssetForm).bgPriorUsedDeduction).toBe("");
  });
});
