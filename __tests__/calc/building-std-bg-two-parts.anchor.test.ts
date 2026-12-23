/**
 * anchor — 부담부증여 · 「건물(토지 제외)」 · 양쪽 소유 · 같은 날: 양도시·취득시 기준시가 = 토지분 + 건물분.
 *
 * 계획서 docs/00-pm/building-std-land-only-other-paths.plan.md PR-3 (P3 · Q-4 a).
 * ④는 이 자산을 「단일 공시가격」으로 보낸다 — 총액을 건물 기준시가 자리에 통째로 싣는다(`transfer-tax-api-burdened-gift.ts`). 종전 위젯은
 * 총액에 토지분만 써서 §159 평가·채무비율 취득가액이 모두 토지분이었다(⑧ 통과).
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
import { allIssues } from "./_helpers/redev-one-house-route";
import { captureBody } from "./_helpers/redev-one-house-route";
import { postTransfer } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { withBuildingStdTotals, buildingStdBgTwoPartsApplies } from "@/lib/calc/building-std-two-parts";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

const BGB: Partial<AssetForm> = {
  addressJibun: "서울 강남구 테스트동 1-1", transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgValuationMode: "sangjeungbeop_standard",
  assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2010-03-15", bgMortgageDebtAmount: "200000000", bgLendingDepositTotal: "0",
  bgGiftBuildingStdPriceAtTransfer: "400000000",
};
const AREA = { acquisitionArea: "100", transferArea: "100" };
const LAND = [{ standardPricePerSqmAtAcq: "1500000" }, { standardPricePerSqmAtTransfer: "3000000" }];
const BUILDING = [{ buildingStandardPriceAtAcq: "50000000" }, { buildingStandardPriceAtTransfer: "100000000" }];

function typed(steps: Partial<AssetForm>[], base: Partial<AssetForm> = BGB): AssetForm {
  let a = { ...makeDefaultAsset(1), ...base } as AssetForm;
  for (const p of steps) a = { ...a, ...withBuildingStdTotals(a, p) } as AssetForm;
  return a;
}
const form = (a: AssetForm): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false, assets: [a],
  }) as TransferFormData;
const issues = (f: TransferFormData) => allIssues(f).filter((i) => !/다른 보유 주택이 없는지|분양권·입주권이 없는지/.test(i.message));
async function route(f: TransferFormData) {
  const r = await postTransfer(await captureBody(f));
  return { status: r.status, tax: r.json?.data?.result?.determinedTax as number | undefined };
}

describe("부담부증여 건물 — 기준시가 = 토지분 + 건물분", () => {
  it("B1 두 부분 → 양도시 400M · 취득시 200M · ⑧ 통과 · 결정세액 = 총액 400M/200M 입력(종전 S-2)과 같다 11,332,800", async () => {
    const a = typed([AREA, ...LAND, ...BUILDING]);
    expect(buildingStdBgTwoPartsApplies(a)).toBe(true);
    expect(a.standardPriceAtTransfer).toBe("400000000");
    expect(a.standardPriceAtAcq).toBe("200000000");
    const f = form(a);
    expect(issues(f)).toEqual([]);
    expect((await route(f)).tax).toBe(11_332_800);
  });

  it("B2 조회 결과만(토지분만 · 건물분 빈칸) — ⑧이 건물분 칸으로 막는다 (수정 전: 총액 300M/150M이 그대로 계산 — 세액이 다르다)", async () => {
    // 종전 위젯이 만들던 상태: 총액 = ㎡당 × 면적(토지분)
    const legacy = { ...makeDefaultAsset(1), ...BGB, ...AREA, standardPricePerSqmAtAcq: "1500000", standardPricePerSqmAtTransfer: "3000000",
      standardPriceAtTransfer: "300000000", standardPriceAtAcq: "150000000" } as AssetForm;
    const f = form(legacy);
    expect(issues(f)[0]?.field).toBe("buildingStandardPriceAtTransfer");
    // ⑧을 건너뛰면 그 총액이 그대로 계산된다 — 두 부분을 넣은 B1과 세액이 다르다(이 차이가 결함)
    const r = await route(f);
    expect(r.status).toBe(200);
    expect(r.tax).toBe(16_336_500); // 토지분만 — 두 부분(B1) 11,332,800보다 5,003,700 많다
  });

  it("B3 덮어쓴 취득시 총액(건물분은 있는데 총액이 토지분) — ⑧이 막는다", () => {
    const a = typed([AREA, ...LAND, ...BUILDING, { standardPriceAtAcq: "150000000" }]);
    expect(issues(form(a))[0]?.field).toBe("buildingStandardPriceAtAcq");
  });

  it("B4 범위 밖 — 토지만 소유(소유자 분리)·토지 자산·날짜 다름(파트 칸)", () => {
    const base = { ...makeDefaultAsset(1), ...BGB } as AssetForm;
    expect(buildingStdBgTwoPartsApplies({ ...base, assetKind: "land" } as AssetForm)).toBe(false);
    expect(buildingStdBgTwoPartsApplies({ ...base, selfOwns: "land_only" } as AssetForm)).toBe(false);
    expect(buildingStdBgTwoPartsApplies({ ...base, hasSeperateLandAcquisitionDate: true, landAcquisitionDate: "2005-01-01" } as AssetForm)).toBe(false);
    expect(buildingStdBgTwoPartsApplies({ ...base, transferType: "regular" } as AssetForm)).toBe(false);
  });
});
