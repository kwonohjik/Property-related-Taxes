/**
 * SR1225-34 · SR1225-138 — 토지만 출자한 원조합원의 청산금 수령 단독신고.
 *
 * 청산금은 종전 부동산(토지) 일부의 양도다(법규재산2012-358). 소득세법 제104조 제7항의 대상은 「주택(이에 딸린 토지를 포함한다)」이라 토지만 출자한
 * 조합원의 청산금에는 다주택 중과를 걸지 않는다(사용자 결정 Q-18). 직접 정한 해석은 찾지 못해 고지로 남긴다.
 *
 * 수정 전 관측(route 경유 · 시드 세율): 2억 단독신고 2026-07-01 — 1주택 12,306,666 · 2주택 44,296,111 · 3주택 55,157,222, 고지 0건.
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

import { isLandContributedReceiveOnlyFiling } from "@/lib/calc/redev-field-scope";
import { surchargeReliefAssetIndexes } from "@/lib/calc/surcharge-relief-scope";
import { isLandContributedReceiveOnly } from "@/lib/tax-engine/transfer-tax-redevelopment-settlement";
import { APT, LAND, receiveOnly, redevForm, runRedevForm, withBundledLand, type J } from "./_helpers/sr1225-redev-route";

const NOT_HOUSE = "토지만 출자한 조합원의 청산금은 종전 토지의 양도로 보아 다주택 중과를 적용하지 않았습니다.";
const NON_BUSINESS = "출자한 토지가 비사업용 토지이면 세율이 달라질 수 있습니다";

const run = async (date: string, asset: J, n: number, top: J = {}, mut?: (b: J) => void) => {
  const o = await runRedevForm(redevForm(date, asset, n, top), mut);
  expect(o.issues, o.issues.join(" / ")).toEqual([]);
  expect(o.status, JSON.stringify(o.json).slice(0, 400)).toBe(200);
  return { ...o, tax: o.result.calculatedTax as number, has: (s: string) => o.warnings.filter((w) => w.includes(s)).length };
};

describe("SR1225-34 토지 출자 청산금 단독신고 — 다주택 중과 없음", () => {
  it.each([
    [0, 0],
    [1, 1],
    [2, 1],
  ])("F1-34-1: 다른 주택 %i채 — 산출세액 12,306,666, 중과 고지 %i건", async (n, count) => {
    const o = await run("2026-07-01", { ...LAND, ...receiveOnly("2026-07-01") }, n);
    expect(o.tax).toBe(12_306_666);
    expect(o.result.surchargeType).toBeUndefined();
    expect(o.result.lthdExclusionReason).toBeUndefined();
    expect(o.has(NOT_HOUSE)).toBe(count);
    expect(o.has("정면으로 정한 해석은 찾지 못했습니다")).toBe(count);
  });

  it("F1-34-1b: 준공일을 입력해도 · 주택 목록 없이 주택 수만 보내도 같다", async () => {
    const withCompletion = await run("2026-07-01", { ...LAND, ...receiveOnly("2026-07-01"), redevCompletionDate: "2020-06-01" }, 1);
    expect(withCompletion.tax).toBe(12_306_666);
    const noRoster = await run("2026-07-01", { ...LAND, ...receiveOnly("2026-07-01") }, 1, {}, (b) => {
      delete b.houses;
      delete b.sellingHouseId;
    });
    expect(noRoster.tax).toBe(12_306_666);
    expect(noRoster.has(NOT_HOUSE)).toBe(1);
  });

  it("F1-34-1c: 적용하지 않은 중과의 판정 경고 · 기산일 근거를 결과에 싣지 않는다", async () => {
    const o = await run("2026-07-01", { ...LAND, ...receiveOnly("2026-07-01"), standardPriceAtTransfer: "" }, 1);
    expect(o.has("중과배제")).toBe(0);
    expect(o.result.multiHouseSurchargeEvaluation.holdingStart).toBeUndefined();
    const inWindow = await run("2026-03-02", { ...LAND, ...receiveOnly("2026-03-02") }, 1);
    expect(inWindow.tax).toBe(12_306_666);
    expect(inWindow.result.isSurchargeSuspended).toBe(false);
    // 유예 기간의 양도는 그 토지가 주택의 부수토지였어도 중과가 없다 — 고지하지 않는다
    expect(inWindow.has(NOT_HOUSE)).toBe(0);
  });

  it("F1-34-2: 토지와 함께 양도 — 1주택 세대와 같은 24,207,222", async () => {
    for (const n of [0, 1]) {
      const o = await runRedevForm(withBundledLand(redevForm("2026-07-01", { ...LAND, ...receiveOnly("2026-06-02") }, n), 200_000_000));
      expect(o.issues).toEqual([]);
      expect(o.status).toBe(200);
      expect(o.result.calculatedTax).toBe(24_207_222);
    }
  });

  it("F1-34-4 대조: 주택을 출자한 조합원의 청산금은 그대로 중과한다", async () => {
    const o = await run("2026-07-01", { ...APT, ...receiveOnly("2026-07-01") }, 1);
    expect(o.tax).toBe(44_296_111);
    expect(o.has(NOT_HOUSE)).toBe(0);
    expect(o.has(NON_BUSINESS)).toBe(0);
  });
});

describe("SR1225-34 폼 — 중과 가산율 완화 질문", () => {
  it("F1-34-6: 토지 출자 단독신고에는 묻지 않고 주택 출자에는 묻는다(폼 술어 = 엔진 술어)", () => {
    const asked = (asset: J) => surchargeReliefAssetIndexes(redevForm("2026-07-01", { ...asset, ...receiveOnly("2026-07-01") }, 1));
    expect(asked(LAND)).toEqual([]);
    expect(asked(APT)).toEqual([0]);
    for (const [asset, expected] of [[LAND, true], [APT, false], [{ ...LAND, redevIsSuccessorMember: "yes" }, false]] as [J, boolean][]) {
      const form = redevForm("2026-07-01", { ...asset, ...receiveOnly("2026-07-01") }, 1);
      expect(isLandContributedReceiveOnlyFiling(form.assets[0])).toBe(expected);
      const redev = { subject: "apt", isSuccessorMember: asset.redevIsSuccessorMember === "yes", originalAssetType: asset.redevOriginalAssetType, receiveOnlyMode: true } as const;
      expect(isLandContributedReceiveOnly({ propertyType: "redevelopment_apt", redevelopment: redev })).toBe(expected);
    }
  });
});

describe("SR1225-138 토지 출자 청산금 단독신고 — 비사업용 토지 확인 필요", () => {
  it("F1-138: 2.4억 · 권리가액 10억 · 1주택 — 산출세액 18,965,000에 고지가 붙는다", async () => {
    const o = await run("2026-07-20", { ...LAND, ...receiveOnly("2026-07-20", { redevSettlementAmount: "240000000" }), redevRightsValue: "1000000000" }, 0);
    expect(o.tax).toBe(18_965_000);
    expect(o.has(NON_BUSINESS)).toBe(1);
  });

  it("F1-138b: 신축주택 양도와 동시신고하는 결과에는 없다", async () => {
    const o = await run("2026-04-01", { ...LAND, ...receiveOnly("2026-04-01", { redevReceiveOnlyMode: "no", redevCompletionDate: "2020-06-01" }) }, 1);
    expect(o.has(NON_BUSINESS)).toBe(0);
    expect(o.has(NOT_HOUSE)).toBe(0);
  });
});
