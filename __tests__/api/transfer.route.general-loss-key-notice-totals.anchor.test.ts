/**
 * route 관측 — §104⑤1호를 채택한 신고의 차손 통산 「확인 필요」는 통산 키를 바꿔 다시 계산한 산출세액·결정세액·총 납부세액 중
 * 하나라도 달라지면 싣는다(사용자 결정). 함께 양도·다건 모두 화면 폼 → 변환 → route → 엔진 경로로 고정한다.
 *
 * 시료(2026-09-18 양도): 일반 토지 차익 10억(2018-01-01 취득) · 비사업용 토지 차손 6천만(2025-06-01) ·
 * 비사업용 토지 차익 3억(2015-01-01 · §77 현금보상 · 사업인정고시일 2025-01-01) · 비사업용 토지 차익 1.5억 2건(2025-06-01).
 * 산출세액은 바꾼 키로도 524,235,000 그대로이고 결정세액·총 납부세액만 달라진다. 세액은 고지와 무관하게 그대로다.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { callMultiTransferTaxAPI } from "@/lib/calc/multi-transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { MultiTransferFormData } from "@/lib/stores/multi-transfer-tax-store";
import { captureBody, postTransfer } from "../calc/_helpers/redev-one-house-route";

const TRANSFER_DATE = "2026-09-18";
vi.mocked(preloadTaxRates).mockResolvedValue(loadFallbackTransferRates(new Date(TRANSFER_DATE)) as never);

const SALE = 2_000_000_000;
const E77 = {
  type: "public_expropriation", expropriationCash: "2,000,000,000", expropriationBond: "0",
  expropriationBondHoldingYears: "none", expropriationApprovalDate: "2025-01-01",
} as const;

/** [차익, 취득일, 비사업용] */
const SAMPLE = [
  [1_000_000_000, "2018-01-01", false],
  [-60_000_000, "2025-06-01", true],
  [300_000_000, "2015-01-01", true],
  [150_000_000, "2025-06-01", true],
  [150_000_000, "2025-06-01", true],
] as const;

const landAsset = (i: number, reductions: boolean): AssetForm => {
  const [gain, acquisitionDate, nbl] = SAMPLE[i];
  return {
    ...makeDefaultAsset(i + 1), assetKind: "land", acquisitionCause: "purchase", acquisitionDate, isNonBusinessLand: nbl,
    isOneHousehold: false, actualSalePrice: String(SALE), fixedAcquisitionPrice: String(SALE - gain),
    reductions: reductions && i === 2 ? [E77] : [],
  } as AssetForm;
};

const formOf = (assets: AssetForm[], total: number): TransferFormData =>
  Object.assign(createDefaultTransferFormData(), {
    assets, transferDate: TRANSFER_DATE, contractTotalPrice: String(total), bundledSaleMode: "actual",
    householdHousingCount: "0", isOneHousehold: false, residencePeriodMonths: "0", houses: [],
  }) as TransferFormData;

type Agg = {
  comparedTaxApplied: string; calculatedTax: number; determinedTax: number; totalTax: number; warnings: string[];
};
const summary = (a: Agg) => [a.comparedTaxApplied, a.calculatedTax, a.determinedTax, a.totalTax];
const noticesOf = (a: Agg) => a.warnings.filter((w) => w.includes("차손 배분이 달라질 수"));

/** 함께 양도 — 토지 5건을 한 계약(구분 기재 가액)으로 */
async function bundled(reductions: boolean): Promise<Agg> {
  const body = await captureBody(formOf(SAMPLE.map((_, i) => landAsset(i, reductions)), SALE * SAMPLE.length));
  const res = await postTransfer(body);
  expect(res.status, JSON.stringify(res.json.error)).toBe(200);
  return res.json.data.aggregated as Agg;
}

/** 다건 — 신고 5건 */
async function multi(reductions: boolean): Promise<Agg> {
  let body: unknown;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_u: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ data: {} }) } as Response;
    }),
  );
  const mf = { taxYear: 2026, annualBasicDeductionUsed: "0", basicDeductionAllocation: "EARLIEST_TRANSFER" } as MultiTransferFormData;
  await callMultiTransferTaxAPI(
    mf,
    SAMPLE.map((_, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `자산 ${i + 1}`, form: formOf([landAsset(i, reductions)], SALE), completionPercent: 100 })),
  ).catch(() => undefined);
  vi.unstubAllGlobals();
  const res = await MULTI(
    new NextRequest("http://localhost/api/calc/transfer/multi", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
  );
  const json = (await res.json()) as { data: Agg };
  expect(res.status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.data;
}

describe.each([
  ["함께 양도", bundled],
  ["다건", multi],
])("%s — §104⑤1호 채택 신고의 통산 고지", (_name, calc) => {
  it("산출세액은 같고 결정세액·총 납부세액만 달라진다 — 알린다 · 세액 그대로", async () => {
    const a = await calc(true);
    expect(summary(a)).toEqual(["general", 524_235_000, 513_802_264, 567_269_037]);
    expect(noticesOf(a)).toHaveLength(1);
    expect(noticesOf(a)[0]).toContain("§104⑤ 2호 계산에서 적용한 세율");
  });

  it("감면이 없으면 셋 다 같다 — 알리지 않는다", async () => {
    const a = await calc(false);
    expect(summary(a).slice(0, 3)).toEqual(["general", 524_235_000, 524_235_000]);
    expect(noticesOf(a)).toEqual([]);
  });
});

/**
 * 통산 순서를 바꾼 재계산은 §127⑦ 감면 선택도 다시 한다. 감면이 겹치는 자산(§77 · §69)에서 채택한 감면을 고정하면, 바꾼 순서에서
 * 다른 감면을 고를 때 생기는 세액 차이를 놓쳐 고지가 빠진다. 세액은 고지와 무관하게 그대로다.
 */
describe("함께 양도 — 바꾼 통산 순서에서 감면 선택이 달라지는 신고", () => {
  /** [차익, 취득일, 비사업용, 감면이 겹치는가] */
  const ROWS = [
    [50_000_000, "2018-01-01", true, false],
    [-300_000_000, "2023-01-01", true, false],
    [300_000_000, "2025-06-01", true, true],
    [1_000_000_000, "2023-01-01", false, true],
  ] as const;

  it("고지를 싣는다", async () => {
    const assets = ROWS.map(([gain, acquisitionDate, nbl, overlapping], i) => ({
      ...makeDefaultAsset(i + 1), assetKind: "land", acquisitionCause: "purchase", acquisitionDate, isNonBusinessLand: nbl,
      isOneHousehold: false, actualSalePrice: String(SALE), fixedAcquisitionPrice: String(SALE - gain),
      reductions: overlapping ? [E77, { type: "self_farming", farmingYears: "10" }] : [],
    }) as AssetForm);
    const res = await postTransfer(await captureBody(formOf(assets, SALE * ROWS.length)));
    expect(res.status, JSON.stringify(res.json.error)).toBe(200);
    const a = res.json.data.aggregated as Agg;
    expect(summary(a)).toEqual(["general", 375_450_000, 275_450_000, 302_995_000]);
    expect(noticesOf(a)).toHaveLength(1);
  });
});
