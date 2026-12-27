/**
 * SR1225-93 — 부담부증여 × 공고 전 매매계약(11호) · 한시 유예 경과조치 나 · 다목.
 *
 * - 11호: 부담부증여의 채무액 부분은 영 §167의10①11호에 해당하지 않는다(서면-2021-법규재산-1989, 2023.06.26.).
 *   ⑤ · ⑧ · ④가 함께 읽는 범위 술어(`pre-designation-contract-scope.ts`)가 부담부증여면 닫고, API로 직접 보내면 ⑫ 400.
 * - 나 · 다목(결정 Q-41): 칸과 세액은 그대로 두고 「확인 필요」 문장을 단다.
 *
 * 수정 전 관측(route 경유 · 시드 세율): 부담부증여 구리 2026-07-20, 11호 계약 2026-06-20 → 산출 36,885,000(11호 배제).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preDesignationContractInScopeOf } from "@/lib/calc/pre-designation-contract-scope";
import { BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE } from "@/lib/tax-engine/burdened-gift-eligibility";
import { RH_ANSWERED_NO } from "./_helpers/phrp-154-10-answer";
import { redevForm, runRedevForm, type J } from "./_helpers/sr1225-redev-route";

const GURI = "4131010100";
/** 시가 10억 · 취득 5억(2014-01-01) · 채무 4억 부담부증여 */
const BG: J = {
  transferType: "burdened_gift",
  bgDonorRelation: "lineal_descendant",
  bgValuationMode: "sangjeungbeop_market",
  bgMarketValueAtTransfer: "1000000000",
  bgAcquisitionMethod: "actual",
  bgActualAcquisitionTotal: "500000000",
  bgLendingDepositTotal: "0",
  bgMortgageDebtAmount: "400000000",
  rentalHousingException: RH_ANSWERED_NO,
  acquisitionDate: "2014-01-01",
  fixedAcquisitionPrice: "500000000",
  actualSalePrice: "1000000000",
  standardPriceAtTransfer: "700000000",
};
const SALE: J = { acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000", standardPriceAtTransfer: "700000000" };
const PD: J = { sellingHouseExclusion: { saleDepositReceived: true, saleContractDate: "2026-06-20" } };
const RIGHT = { id: "r1", type: "presale_right", acquisitionDate: "2022-06-01", region: "capital", regionCode: "1168010600" };

const formOf = (asset: J, n: number, top: J = {}) => redevForm("2026-07-20", asset, n, { contractTotalPrice: "1000000000", ...top });
const run = async (form: J, mut?: (b: J) => void) => {
  const o = await runRedevForm(form, mut);
  return { ...o, tax: o.result.calculatedTax as number, total: o.result.totalTax as number };
};

describe("SR1225-93 부담부증여 × 공고 전 매매계약(11호)", () => {
  it("F3-93-1: 부담부증여 구리 2주택 — 11호 칸이 닫혀 실리지 않고 중과로 계산된다", async () => {
    const form = formOf({ ...BG, regionCode: GURI }, 1, PD);
    expect(preDesignationContractInScopeOf(form)).toBe(false);
    const o = await run(form);
    expect(o.status).toBe(200);
    expect(o.body.houses?.[0]?.saleDepositReceived).toBeUndefined();
    expect(o.tax).toBe(94_610_000);
    expect(o.total).toBe(104_071_000);
  });

  it("F3-93-2: 3주택 · 주택 1 + 권리 1도 11호 없는 값과 같다", async () => {
    const three = await run(formOf({ ...BG, regionCode: GURI }, 2, PD));
    const threeNo = await run(formOf({ ...BG, regionCode: GURI }, 2));
    expect(three.status).toBe(200);
    expect(three.tax).toBe(threeNo.tax);
    expect(three.result.surchargeRate).toBe(0.3);
    const rightTop = { presaleRights: [RIGHT], householdNoPresaleRightsConfirmed: false, householdNoOtherHousesConfirmed: true };
    const withRight = await run(formOf({ ...BG, regionCode: GURI }, 0, { ...PD, ...rightTop }));
    const withRightNo = await run(formOf({ ...BG, regionCode: GURI }, 0, rightTop));
    expect(withRight.status).toBe(200);
    expect(withRight.tax).toBe(withRightNo.tax);
    expect(withRight.result.surchargeRate).toBe(0.2);
  });

  it("F3-93-3 대조: 매매 구리 11호는 그대로 배제된다", async () => {
    const form = formOf({ ...SALE, regionCode: GURI }, 1, PD);
    expect(preDesignationContractInScopeOf(form)).toBe(true);
    const o = await run(form);
    expect(o.tax).toBe(125_060_000);
    expect(o.body.houses?.[0]?.saleDepositReceived).toBe(true);
  });

  it("F3-93-5: API로 부담부증여에 11호 사실을 직접 보내면 400", async () => {
    const o = await run(formOf({ ...BG, regionCode: GURI }, 1), (b) => {
      b.houses[0].contractDate = "2026-06-20";
      b.houses[0].saleDepositReceived = true;
    });
    expect(o.status).toBe(400);
    expect(JSON.stringify(o.json)).toContain("서면-2021-법규재산-1989");
  });
});

describe("SR1225-93 부담부증여 × 한시 유예 나 · 다목(결정 Q-41)", () => {
  it("F3-93-4: 다목 계약 2026-04-20 — 세액은 그대로, 확인 필요 문장이 붙는다", async () => {
    const o = await run(
      formOf(BG, 1, { gracePeriod: { contractDate: "2026-04-20", isLandPermitTarget: false, depositReceiptConfirmed: true } }),
    );
    expect(o.tax).toBe(36_885_000);
    expect(o.result.isSurchargeSuspended).toBe(true);
    const notice = o.warnings.find((w) => w.includes("한시 배제를 적용했습니다"));
    expect(notice).toContain(BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE);
    expect(BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE).toContain("확인이 필요합니다");
  });

  it("F3-93-4 대조: 매매의 다목 유예와 부담부증여 가목 유예에는 이 문장이 없다", async () => {
    const sale = await run(
      formOf(SALE, 1, { gracePeriod: { contractDate: "2026-04-20", isLandPermitTarget: false, depositReceiptConfirmed: true } }),
    );
    expect(sale.result.isSurchargeSuspended).toBe(true);
    expect(sale.warnings.join("\n")).not.toContain(BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE);
    const ga = await run(redevForm("2026-03-02", BG, 1, { contractTotalPrice: "1000000000" }));
    expect(ga.result.isSurchargeSuspended).toBe(true);
    expect(ga.warnings.join("\n")).not.toContain(BURDENED_GIFT_GRACE_PERIOD_UNVERIFIED_NOTICE);
  });
});
