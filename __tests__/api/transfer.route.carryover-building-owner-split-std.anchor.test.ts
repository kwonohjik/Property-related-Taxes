/**
 * anchor — 이월과세(carryover_gift) · 건물(토지 제외) 소유자 분리: 증여자 환산이면 총액은 이월과세 블록 값(V-8) · 블록 총액 ≤ 토지분 차단(Q-3 a).
 * 계획서 docs/00-pm/building-std-remaining-fixes.plan.md §3 (PR-1 · Q-1~Q-3 a — 사용자 결정 2026-12-23). 짝 DOM: __tests__/components/carryover-building-owner-split-std.anchor.test.tsx
 *
 * 수정 전: 엔진은 건물분을 「블록 총액 − 토지분」으로 구해 소유자 분리 칸의 건물분·합계를 읽지 않는데(산출세액 189,810,000 불변) ⑧ V8-B가 그 칸 빈칸을 막았다.
 *   블록 총액이 토지분 이하면 건물 파트 취득가액 0으로 조용히 계산했다(265,410,000).
 */
import { describe, expect, it, vi } from "vitest";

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
import { allIssues } from "../calc/_helpers/redev-one-house-route";
import { captureBody } from "../calc/_helpers/redev-one-house-route";
import { postTransfer } from "../calc/_helpers/redev-one-house-route";
import { cAsset } from "../calc/_helpers/split-carryover-c-form";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { ownerSplitDonorEstimated } from "@/lib/calc/transfer-land-part-cause";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const STD = {
  acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtTransfer: "5600000", buildingStandardPriceAtTransfer: "840000000",
  standardPricePerSqmAtAcq: "2400000", standardPriceAtAcq: "480000000", buildingStandardPriceAtAcq: "360000000", standardPriceAtTransfer: "1400000000",
};
const c0 = cAsset() as unknown as Loose;
/** 증여자 2015-06-01 취득 · 취득가액 모름(일반 환산 — 증여자 취득 당시 3억 · 양도시 14억) · 증여 등기 2023-03-01 · 평가액 9억 */
const CARRY: Loose = {
  ...c0, ...STD, carryoverDonorSplit: false, landAcquisitionPrice: "", buildingAcquisitionPrice: "", saleSplitMode: "apportioned",
  landTransferPrice: "", buildingTransferPrice: "", landStandardPriceAtTransfer: "", acquisitionDate: "2023-03-01", buildingOwnerSameHousehold: true, buildingOwnerHouseholdMerged: false,
  carryover: {
    ...c0.carryover, donorAcquisitionPrice: "", useEstimatedAcquisition: true, estimationMode: "general",
    donorStandardPriceAtAcquisition: "300,000,000", donorStandardPriceAtTransfer: "1,400,000,000", giftDateValuation: "900,000,000",
  },
};
const HH = {
  transferDate: "2025-06-30", filingDate: "2025-08-31", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
  householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
};
const form = (a: Loose): TransferFormData =>
  rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { ...HH, contractTotalPrice: "1200000000", assets: [{ ...makeDefaultAsset(1), ...a } as AssetForm] })) as TransferFormData;

async function run(a: Loose) {
  const f = form(a);
  const r = await postTransfer((await captureBody(f)) as Loose);
  return {
    fields: allIssues(f).map((i) => i.field),
    status: r.status,
    tax: (r.result as Loose | undefined)?.calculatedTax as number | undefined,
    split: (r.result as Loose | undefined)?.splitDetail as Loose | undefined,
    zod: Object.keys((r.json as Loose)?.error?.fieldErrors ?? {}),
  };
}


/** 건물(토지 제외) · 건물만 소유 · 증여자 환산(일반) — 소유자 분리 칸의 건물분·합계는 비움(화면에 없다). */
const BLD = { ...CARRY, assetKind: "building", selfOwns: "building_only", buildingStandardPriceAtAcq: "", standardPriceAtAcq: "" };

describe("이월과세 환산 × 건물 소유자 분리 — 총액은 이월과세 블록", () => {
  it("C1 건물만 · 건물분·합계 빈칸 → ⑧ 0건 · 200 · 산출세액 189,810,000 (수정 전 ⑧ buildingStandardPriceAtAcq)", async () => {
    const r = await run(BLD);
    expect([r.fields, r.status, r.tax]).toEqual([[], 200, 189_810_000]);
  });
  it("C2 토지만 · 같은 입력 → ⑧ 0건 · 200 · 60,304,057 (수정 전 ⑧ buildingStandardPriceAtAcq)", async () => {
    const r = await run({ ...BLD, selfOwns: "land_only" });
    expect([r.fields, r.status, r.tax]).toEqual([[], 200, 60_304_057]);
  });
  it("C3 토지 ㎡당 빈칸 → ⑧ ㎡당 칸 ⇔ ⑫ 400 (엔진이 토지 칸은 읽는다 · 전후 같다)", async () => {
    const r = await run({ ...BLD, standardPricePerSqmAtAcq: "" });
    expect(r.fields).toEqual(["standardPricePerSqmAtAcq"]);
    expect([r.status, r.zod]).toEqual([400, ["standardPricePerSqmAtAcquisition"]]);
  });
  it("C4 블록 총액 ≤ 토지분 2.4억(2억 · 경계 2.4억) → ⑧ 블록 칸 (Q-3 a · 수정 전 통과 265,410,000) · 경계 바로 위 240,000,001은 통과", async () => {
    for (const v of ["200,000,000", "240,000,000"]) {
      const r = await run({ ...BLD, carryover: { ...CARRY.carryover, donorStandardPriceAtAcquisition: v } });
      expect(r.fields, v).toEqual(["carryover.donorStandardPriceAtAcquisition"]);
    }
    const above = await run({ ...BLD, carryover: { ...CARRY.carryover, donorStandardPriceAtAcquisition: "240,000,001" } });
    expect([above.fields, above.status]).toEqual([[], 200]);
  });
  it("C5 대조 — 증여자 실가면 건물분이 안분 비율에 쓰이므로 두 칸 그대로(건물분 빈칸 차단)", async () => {
    const r = await run({ ...BLD, carryover: { ...CARRY.carryover, useEstimatedAcquisition: false, estimationMode: null, donorAcquisitionPrice: "300,000,000" } });
    expect(r.fields).toEqual(["buildingStandardPriceAtAcq"]);
  });
  it("C6 대조 — 주택 환산은 종전 그대로 152,360,571", async () => {
    const r = await run({ ...CARRY, selfOwns: "building_only" });
    expect([r.fields, r.status, r.tax]).toEqual([[], 200, 152_360_571]);
  });
  it("C6b 대조 — 주택은 블록 총액이 토지분 이하여도 정상(개별주택가격을 비율로 나눈다) · 블록 2억 → 200 · 169,393,714 (V8-C는 건물만)", async () => {
    const r = await run({ ...CARRY, selfOwns: "building_only", carryover: { ...CARRY.carryover, donorStandardPriceAtAcquisition: "200,000,000" } });
    expect([r.fields, r.status, r.tax]).toEqual([[], 200, 169_393_714]);
  });
});

describe("함께 양도 자산(컴패니언) — 둘째 자산이 이월과세 환산 건물 소유자 분리", () => {
  const companion = (second: Loose) =>
    rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), {
      ...HH, contractTotalPrice: "1700000000",
      assets: [
        { ...makeDefaultAsset(1), ...CARRY, selfOwns: "both", actualSalePrice: "500,000,000", carryover: { ...CARRY.carryover, useEstimatedAcquisition: false, estimationMode: null, donorAcquisitionPrice: "100,000,000" } } as AssetForm,
        { ...makeDefaultAsset(2), ...second } as AssetForm,
      ],
    })) as TransferFormData;
  it("C7 건물분·합계 빈칸 → ⑧ 0건 · 200 · 둘째 자산 본문 취득시 기준시가 = 블록 300,000,000 · 건물 파트 취득가액 > 0", async () => {
    const f = companion(BLD);
    const body = (await captureBody(f)) as Loose;
    const r = await postTransfer(body);
    const sd = (r.json as Loose)?.data?.aggregated?.properties?.[1]?.splitDetail as Loose | undefined;
    expect([allIssues(f), r.status]).toEqual([[], 200]);
    expect((body.companionAssets as Loose[])[0].standardPriceAtAcquisition).toBe(300_000_000);
    expect(sd?.building.acquisitionPrice).toBeGreaterThan(0);
  });
  it("C8 둘째 자산 블록 2억 ≤ 토지분 → ⑧ 블록 칸", async () => {
    const f = companion({ ...BLD, carryover: { ...CARRY.carryover, donorStandardPriceAtAcquisition: "200,000,000" } });
    expect(allIssues(f).map((i) => i.field)).toEqual(["carryover.donorStandardPriceAtAcquisition"]);
  });
});

