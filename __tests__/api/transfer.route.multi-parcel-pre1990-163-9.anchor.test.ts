/**
 * anchor — 다필지 × 1990.8.30. 전 상속·증여 토지 — 「소득세법 시행령」 §163⑨ 단서 1호(필지별 · V-7).
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md §7 (Q-1~Q-4 a).
 *
 * 기준값은 같은 토지를 단건으로 넣은 결정세액이다(1990 등급 ㎡당 100,000 · 현재 100 · 직전 90 · 취득시 80 → §164④ 4,777,600).
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | MP90-1 | 상속 1988 · §164④ 4,777,600 | 단건과 같은 111,722,272 · 필지 취득가액 4,777,600 |
 * | MP90-2 | 증여 1988 | 단건과 같은 111,722,272 |
 * | MP90-3 | 상속 1980 · 양도시 ㎡당 4,000,000 | 단건과 같은 111,347,708 · ③ 5,972,000 채택 · 개산공제 |
 * | MP90-4 | 필지 2개(1988 상속 · 1995) | 1995 필지는 비교·전송 없음 |
 * | MP90-5 | §164④ 빈칸 | 지금과 같은 112,780,000 · ⑧ 통과 |
 * | MP90-6 | 부대비용 200,000 | §164④ 채택 뒤 가산 4,977,600 · ③ 채택이면 더하지 않음 |
 * | MP90-7 | 경계 — 1990-08-30 당일 · 부담부증여 · 매매 | 새 칸 미전송 · 비교 없음 · 「환산」으로 저장된 상속 필지는 실가로 비교(후속 Q-1 a) |
 * | MP90-8 | ⑥ 사이드바(계산 전) | 1985~1990은 max+부대비용 · 1985 전은 pending |
 * | MP90-10 | ⑧ 1985 전 · §164④ 넣고 양도시 ㎡당 빈칸 | 그 칸을 요구 |
 * 세율 mock.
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
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";

vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);

/** route body·응답 탐색용 느슨한 타입(기존 anchor와 같은 관례) */
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const HH = {
  transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
  householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
};
const H: Loose = {
  addressJibun: "제주특별자치도 강남구 테스트동 1-1", assetKind: "housing", acquisitionCause: "inheritance", acquisitionDate: "2015-01-01",
  decedentAcquisitionDate: "2005-01-01", actualSalePrice: "500,000,000", publishedValueAtInheritance: "300,000,000",
  inheritanceValuationMethod: "supplementary", standardPriceAtTransfer: "400,000,000", fixedAcquisitionPrice: "",
};
const L: Loose = { ...H, assetKind: "land", acquisitionArea: "100", transferArea: "100" };
const PARCEL: Loose = {
  ...L, parcelMode: true,
  parcels: [{
    id: "p1", acquisitionDate: "2015-01-01", acquisitionMethod: "actual", acquisitionPrice: "300,000,000", acquisitionArea: "100", transferArea: "100",
    standardPricePerSqmAtAcq: "1000000", standardPricePerSqmAtTransfer: "2000000", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
    useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
    compensationPerSqm: "", compensationBasisStdPrice: "",
  }],
};

import { computeTransferPerAssetSummary } from "@/lib/stores/transfer-per-asset-summary";

function form(a: Loose): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { ...HH, contractTotalPrice: "500000000", assets: [{ ...makeDefaultAsset(1), ...a }] as AssetForm[] })) as TransferFormData;
}
async function run(a: Loose) {
  const f = form(a);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  const res = r.result as Loose | undefined;
  return {
    fe8: allIssues(f).map((i) => i.field), status: r.status,
    tax: (r.json?.data?.aggregated?.determinedTax ?? res?.calculatedTax) as number | undefined,
    sentParcels: (body.parcels as Loose[] | undefined)?.map((p) => [p.inheritedSec164Value, p.inheritedIncidentalCost, p.standardPricePerSqmAtTransfer]),
    parcels: ((res?.parcelDetails ?? []) as Loose[]).map((p) => ({ acq: p.acquisitionPrice, ded: p.estimatedDeduction, sel: p.sec163_9Proviso1?.selected })),
  };
}
const P88: Loose = {
  ...PARCEL, acquisitionDate: "1988-06-01", inheritanceStartDate: "1988-06-01", decedentAcquisitionDate: "1980-01-01",
  parcels: [{ ...PARCEL.parcels[0], acquisitionDate: "1988-06-01", acquisitionPrice: "1,000,000" }],
};
const P80: Loose = {
  ...P88, acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1970-01-01",
  parcels: [{ ...P88.parcels[0], acquisitionDate: "1980-01-01" }],
};
const GIFT = (a: Loose): Loose => ({ ...a, acquisitionCause: "gift", decedentAcquisitionDate: "" });
const withParcel = (a: Loose, extra: Loose): Loose => ({ ...a, parcels: [{ ...a.parcels[0], ...extra }] });
const SEC164 = { inheritedSec164Value: "4,777,600" };

describe("MP90 다필지 × 1990.8.30. 전 상속·증여 — §163⑨ 단서 1호(필지별)", () => {
  it("MP90-1·2 1985~1990 상속·증여 — 단건과 같은 세액", async () => {
    for (const a of [withParcel(P88, SEC164), GIFT(withParcel(P88, SEC164))]) {
      expect(await run(a)).toEqual({
        fe8: [], status: 200, tax: 111_722_272, sentParcels: [[4_777_600, undefined, undefined]],
        parcels: [{ acq: 4_777_600, ded: 0, sel: "sec164" }],
      });
    }
  });
  it("MP90-3 1985 전 상속 — ③ 환산 채택 · 개산공제 · 단건과 같은 세액", async () => {
    const r = await run(withParcel(P80, { ...SEC164, standardPricePerSqmAtTransfer: "4000000" }));
    expect(r).toEqual({
      fe8: [], status: 200, tax: 111_347_708, sentParcels: [[4_777_600, undefined, 4_000_000]],
      parcels: [{ acq: 5_972_000, ded: 143_328, sel: "converted" }],
    });
  });
  it("MP90-4 필지 2개 — 1995 필지는 비교·전송 없음", async () => {
    const a: Loose = { ...P88, parcels: [{ ...P88.parcels[0], ...SEC164, transferArea: "50", acquisitionArea: "50" }, { ...P88.parcels[0], id: "p2", acquisitionDate: "1995-03-01", acquisitionPrice: "2,000,000", ...SEC164, transferArea: "50", acquisitionArea: "50" }] };
    const r = await run(a);
    expect([r.status, r.sentParcels, r.parcels.map((p) => [p.acq, p.sel])]).toEqual([
      200, [[4_777_600, undefined, undefined], [undefined, undefined, undefined]], [[4_777_600, "sec164"], [2_000_000, undefined]],
    ]);
  });
  it("MP90-5 §164④ 빈칸 — 평가액만 · 지금과 같은 세액 · ⑧ 통과", async () => {
    expect(await run(P88)).toEqual({
      fe8: [], status: 200, tax: 112_780_000, sentParcels: [[undefined, undefined, undefined]], parcels: [{ acq: 1_000_000, ded: 0, sel: undefined }],
    });
  });
  it("MP90-6 부대비용 — §164④ 채택 뒤 가산 · ③ 채택이면 더하지 않음", async () => {
    const a = await run(withParcel(P88, { ...SEC164, inheritedIncidentalCost: "200,000" }));
    expect([a.tax, a.sentParcels, a.parcels]).toEqual([111_666_272, [[4_777_600, 200_000, undefined]], [{ acq: 4_977_600, ded: 0, sel: "sec164" }]]);
    const b = await run(withParcel(P80, { ...SEC164, standardPricePerSqmAtTransfer: "4000000", inheritedIncidentalCost: "200,000" }));
    expect([b.tax, b.parcels]).toEqual([111_347_708, [{ acq: 5_972_000, ded: 143_328, sel: "converted" }]]);
  });
  it("MP90-7 경계 — 1990-08-30 당일·부담부증여·매매는 새 칸 미전송·비교 없음 · 「환산」 저장 상속 필지는 실가로 비교", async () => {
    const day = withParcel({ ...P88, acquisitionDate: "1990-08-30", inheritanceStartDate: "1990-08-30" }, { ...SEC164, acquisitionDate: "1990-08-30" });
    const purchase: Loose = { ...withParcel(P88, SEC164), acquisitionCause: "purchase", decedentAcquisitionDate: "" };
    const est = withParcel(P88, { ...SEC164, acquisitionMethod: "estimated", standardPricePerSqmAtAcq: "50000" });
    for (const a of [day, purchase]) {
      const r = await run(a);
      expect([r.status, r.sentParcels?.[0]?.[0], r.parcels[0]?.sel], JSON.stringify(a.parcels[0].acquisitionDate)).toEqual([200, undefined, undefined]);
    }
    // 상속·증여 필지는 「환산」으로 저장돼 있어도 실가(평가액)다(계획서 multi-parcel-inherit-estimated-method Q-1 a) — 비교가 그대로 적용된다.
    const r = await run(est);
    expect([r.status, r.sentParcels?.[0]?.[0], r.parcels[0]?.sel]).toEqual([200, 4_777_600, "sec164"]);
    // 부담부증여는 자산 술어에서 빠진다(PR-F와 같은 경계 — §159 경로는 범위 밖).
    const { multiParcelSec163_9Proviso1Asset } = await import("@/lib/calc/multi-parcel-sec163-9");
    expect(multiParcelSec163_9Proviso1Asset({ ...form(withParcel(P88, SEC164)).assets[0], transferType: "burdened_gift" } as AssetForm)).toBe(false);
    // 가업상속공제 자산 — ④가 familyBusinessInheritance를 싣는 조건이면 빠진다(§97의2④ 산식이 따로 있다).
    const base = form(withParcel(P88, SEC164)).assets[0];
    expect(multiParcelSec163_9Proviso1Asset(base)).toBe(true);
    expect(multiParcelSec163_9Proviso1Asset({ ...base, familyBusinessInheritance: {} } as unknown as AssetForm)).toBe(false);
  });
  it("MP90-8 ⑥ 사이드바(계산 전) — 1985~1990 max+부대비용 · 1985 전은 pending", () => {
    const row = (a: Loose) => {
      const r = computeTransferPerAssetSummary(form(a), null).rows[0];
      return [r.acqPrice, r.acqPending];
    };
    expect(row(withParcel(P88, { ...SEC164, inheritedIncidentalCost: "200,000" }))).toEqual([4_977_600, false]);
    expect(row(P88)).toEqual([1_000_000, false]);
    expect(row(withParcel(P80, { ...SEC164, standardPricePerSqmAtTransfer: "4000000" }))[1]).toBe(true);
  });
  it("MP90-10 ⑧ 1985 전 · §164④ 넣고 양도시 ㎡당 빈칸 — 그 칸을 요구", () => {
    // 픽스처 필지에는 양도시 ㎡당 2,000,000이 들어 있다 — 비워서 요구를 본다.
    const blank = { standardPricePerSqmAtTransfer: "" };
    expect(allIssues(form(withParcel(P80, { ...SEC164, ...blank }))).map((i) => i.field)).toEqual(["parcels.0.standardPricePerSqmAtTransfer"]);
    expect(allIssues(form(withParcel(P80, blank))).map((i) => i.field)).toEqual([]);
    expect(allIssues(form(withParcel(P88, { ...SEC164, ...blank }))).map((i) => i.field)).toEqual([]);
  });
});
