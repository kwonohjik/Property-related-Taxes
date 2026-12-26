/**
 * 컴패니언(함께양도) 겸용주택 · 1세대1주택 — 주택 토지 카드의 비과세 보유기간은 **주택(건물) 취득일**부터 센다.
 *
 * 「소득세법 시행령」 §154① — 비과세 보유기간은 「해당 주택」의 보유기간이다. 토지를 먼저 샀어도 주택 취득 전의 토지 보유는
 * 주택부수토지로서의 보유가 아니다. 종전엔 파트 카드가 자기 취득일로 판정해, 토지 2015·건물 2023-09(주택 보유 2년 미만)에서
 * 주택 토지 카드만 비과세됐다. 단건 겸용(건물 취득일로 판정)·분리취득(`split-part-rate.anchor` A-13)은 전액 과세다.
 * 토지를 나중에 샀으면(2년 미만) 토지 카드는 과세·건물 카드는 비과세 — 분리취득 G-3과 같다(A-12b).
 * §154③ 본문으로 주택이 된 상가 카드는 비과세만 주택이고 세율은 상가 토지·건물 그대로다(`nonHousingForRate`).
 * primary = 토지(독립 나대지) · companion = 겸용주택(매매) · 1세대1주택 · 양도 2024-06-01. route 경유(⑧ → ④ → ⑫ → ⑭).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

async function pipeline(form: TransferFormData, patch?: (b: unknown) => void) {
  let captured: unknown = null;
  const orig = global.fetch;
  global.fetch = (async (_u: unknown, init: { body?: string }) => {
    captured = JSON.parse(init?.body ?? "{}");
    return { ok: true, status: 200, json: async () => ({ success: true, data: {} }) };
  }) as unknown as typeof fetch;
  try {
    await callTransferTaxAPI(form);
  } catch {
    /* body만 필요하다 */
  }
  global.fetch = orig;
  patch?.(captured);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      body: JSON.stringify(captured),
      headers: { "content-type": "application/json" },
    }),
  );
  return {
    body: captured as { companionAssets?: Array<{ assetKind?: string; mixedUse?: Record<string, unknown> }> },
    status: res.status,
    json: (await res.json()) as Record<string, unknown>,
  };
}


/** 겸용주택 — 주택 60㎡ · 상가 40㎡ · 정착 50㎡ · 대지 600㎡(배율초과 발생). */
const MIXED_FIELDS = {
  assetKind: "housing",
  isMixedUseHouse: true,
  acquisitionCause: "purchase",
  acquisitionDate: "2009-03-01",
  useEstimatedAcquisition: false,
  residentialFloorArea: "60",
  nonResidentialFloorArea: "40",
  buildingFootprintArea: "50",
  mixedUseTotalLandArea: "600",
  // 부수토지가 정착면적의 3배 초과 ⇒ 용도지역 필수 (2026-09-06 · UI 리뷰). 주제와 무관한 축이라 값만 채운다.
  mixedZoneType: "general_residential", mixedIsMetropolitanArea: true,
  mixedTransferHousingPrice: "900000000",
  mixedTransferCommercialBuildingPrice: "300000000",
  mixedTransferLandPricePerSqm: "2000000",
  mixedAcqHousingPrice: "300000000",
  mixedAcqCommercialBuildingPrice: "100000000",
  mixedAcqLandPricePerSqm: "1000000",
};

function asset(i: number, over: Record<string, unknown> = {}) {
  return {
    ...makeDefaultAsset(i), addressJibun: "서울 강남구 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2015-03-01",
    useEstimatedAcquisition: false,
    fixedAcquisitionPrice: "300000000",
    actualSalePrice: "600000000",
    standardPriceAtTransfer: "500000000",
    standardPriceAtAcq: "250000000",
    ...over,
  };
}

/** primary 주택 + companion 겸용주택. 기준시가를 같게 두어 안분이 50:50. */
function bundledForm(): TransferFormData {
  // S3-2 ④ — 나목은 폼 필드에서 실려 간다(body shim 아님).
  return withIdentityHousingBuildingStdOnForm({
    ...createDefaultTransferFormData(),
    assets: [
      asset(1),
      asset(2, { ...MIXED_FIELDS, standardPriceAtTransfer: "500000000", actualSalePrice: "600000000" }),
    ],
    transferDate: "2024-06-01",
    filingDate: "2024-08-31",
    contractTotalPrice: "1200000000",
    householdHousingCount: "2",
  } as TransferFormData);
}

type Card = { propertyId: string; isExempt: boolean; transferGain: number; rateGroup: string; appliedRate: number };

/** 토지·건물 취득일이 다를 때 — 실거래가로 파트 취득가액을 직접 넣는다. */
const SEP = (building: string, land: string) => ({
  acquisitionDate: building,
  landAcquisitionDate: land,
  hasSeperateLandAcquisitionDate: true,
  mixedAcqLandPricePerSqmAtBuildingAcq: "1500000",
  useEstimatedAcquisition: false,
  fixedAcquisitionPrice: "400000000",
  landAcquisitionPrice: "250000000",
  buildingAcquisitionPrice: "150000000",
});

const ONE = {
  householdHousingCount: "1",
  isOneHousehold: true,
  householdNoOtherHousesConfirmed: true,
  householdNoPresaleRightsConfirmed: true,
  residencePeriodMonths: "0",
};

/**
 * 함께 양도 주택(겸용) 자신의 거주기간 — NH-14 후속 2(F-1)부터 ② 섹션이 함께 양도 주택 기준으로 열려 ⑧이 그 카드의 거주를 묻는다.
 * 종전 엔진값(컴패니언 거주 미전송 = 0개월)과 같은 사실을 직접 입력으로 넣는다 — 기대 세액 불변.
 */
const COMPANION_RESIDENCE_NONE = { residenceInputMode: "direct", residencePeriodMonthsAsset: "0" };

async function calc(over: Record<string, unknown>) {
  const base = bundledForm();
  const land = { ...base.assets[0], assetKind: "land", landType: "building_site", isNonBusinessLand: false, landNature: "standalone" };
  const f = { ...base, ...ONE, assets: [land, { ...base.assets[1], ...COMPANION_RESIDENCE_NONE, ...over }] } as TransferFormData;
  expect([0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => i.message))).toEqual([]);
  const r = await pipeline(f);
  expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  const a = (r.json as { data: { aggregated: { totalTax: number; properties: Card[] } } }).data.aggregated;
  const card = (id: string) => a.properties.find((p) => String(p.propertyId).startsWith(id))!;
  return { a, card };
}

describe("컴패니언 겸용주택 1세대1주택 — 주택 토지 카드 비과세 보유 기산일", () => {
  it("대조: 토지·건물 같은 날(2009) → 주택 카드 둘 다 비과세", async () => {
    const { a, card } = await calc({ acquisitionDate: "2009-03-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "400000000", mixedBuildingUnit: "gu" }); // PR-C: 총세액 99,834,623은 OH-17의 «전체 기준·비사업용» 값 — 1동이면 안분(§12)이므로 이 케이스만 1구. 나머지(보유 미달 = 비OH-17)는 1동 기본값 그대로
    expect(card("mu-house-land").isExempt).toBe(true);
    expect(card("mu-house-bld").isExempt).toBe(true);
    expect(a.totalTax).toBe(99_834_623);
  }, 60_000);

  it("토지 먼저(2015)·건물 2023-09(주택 보유 2년 미만) → 주택 토지 카드도 과세(종전 비과세 · 151,400,608)", async () => {
    const { a, card } = await calc(SEP("2023-09-01", "2015-03-01"));
    expect(card("mu-house-land").isExempt).toBe(false);
    expect(card("mu-house-land").transferGain).toBe(26_785_714);
    expect(card("mu-house-bld").isExempt).toBe(false);
  // §102② 차손 안분 잔액 1원의 자리 — 입력상 마지막 카드가 아니라 소수부가 큰 카드로(최대잉여법, 계획서 `transfer-split-basic-deduction-units-and-order-rounding.plan.md` §6). 종전 167,681,142.
    expect(a.totalTax).toBe(167_681_141);
  }, 60_000);

  it("토지 나중(2023-10, 보유 2년 미만)·건물 2009 → 토지 카드 과세 · 건물 카드 비과세(분리취득 G-3과 같음)", async () => {
    const { a, card } = await calc(SEP("2009-03-01", "2023-10-01"));
    expect(card("mu-house-land").isExempt).toBe(false);
    expect(card("mu-house-land").appliedRate).toBe(0.7);
    expect(card("mu-house-bld").isExempt).toBe(true);
    // §154③ 본문으로 주택이 된 상가 토지 카드도 비과세에서 빠지지만 세율은 상가 토지(1년 미만 50%) — §154③은 §89①3호 적용 규정이다.
    // 종전 주택 단기세율 70% · 187,004,712.
    expect(card("mu-comm-land").isExempt).toBe(false);
    expect(card("mu-comm-land").appliedRate).toBe(0.5);
    expect(a.totalTax).toBe(183_076_140);
  }, 60_000);

  it("토지 먼저(2015)·건물 2021-09(주택 보유 2년 이상) → 건물·주택 토지 카드 모두 취득 당시 조정대상지역 거주요건(자기 소재지·건물 취득일)으로 과세", async () => {
    const { a, card } = await calc(SEP("2021-09-01", "2015-03-01"));
    // 토지 카드는 주택 판정을 따른다 — 종전에는 토지 취득일(2015, 2017.8.3 전)로 거주요건을 판정해 토지만 비과세였다(136,356,000).
    // 주택이 거주요건 미달이면 딸린 토지도 과세(설계 `later-land-residence-requirement.plan.md` R15·R16). 카드 순서를 바꿔도 같은 총액이고,
    // 토지·건물 카드의 양도차익·장특은 같은 겸용의 단건 `housingPart`와 원 단위로 같다(장특 4,821,428 · 주택분 소득 86,250,000).
    expect(card("mu-house-land").isExempt).toBe(false);
    // 종전: 컴패니언이 주 자산(토지 · 판정 없음)의 「취득 당시 비조정」을 복사받아 둘 다 비과세(126,927,428)였다.
    // 지금: 컴패니언 겸용주택 자기 소재지(강남)·자기 취득일(2021-09-01 지정 중)로 판정 → 거주 0이라 건물 카드 과세 — 같은 사실의 단건 겸용주택(housingPart.isExempt false)과 같다.
    // 계획서 `docs/00-pm/regulated-companion-house-address.plan.md` §9.
    expect(card("mu-house-bld").isExempt).toBe(false);
    expect(a.totalTax).toBe(152_463_143);
  }, 60_000);
});
