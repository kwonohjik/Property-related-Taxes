/**
 * anchor — 다필지 상속·증여 토지의 자산 단위 §163⑨ 칸(3차 C-4 · PR-F · 계획서 docs/00-pm/inheritance-incidental-remaining-closed.plan.md Q-4 a).
 *
 * 다필지 엔진은 필지 칸 `parcels[].acquisitionPrice`만 읽는다. 자산 단위 ① 평가액·②③ 입력은 세액에 닿지 않는데 ⑧이 요구했고,
 * 의제취득일 전이면 ④가 보낸 빈 ①을 ⑫가 400으로 막았다(V-6). 수정: `multiParcelIgnoresAssetSec163_9` 하나로 ④ 전송 중단 · ⑧ 요구 해제 · ⑤ 칸 숨김.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | IC3-8a | 상속 2015 · 평가액 빈칸·3억·5억 | ⑧ 통과 · 200 · `inheritedAcquisition` 미전송 · 세액 42,950,000 동일 |
 * | IC3-8b | 상속 1980(의제취득일 전) · 빈칸·3억·9억 | 빈칸도 ⑧·⑫ 통과(종전 400) · 세액 32,685,000 동일 |
 * | IC3-8c | 증여 2015 · 신고가액 빈칸·5억 | 미전송 · 세액 42,950,000 동일 |
 * | IC3-8d | 사이드바(계산 전) | 필지 칸 합계 300,000,000 — 평가액과 무관 |
 * | IC3-8e | 술어 경계 | 다필지 해제·필지 0개·부담부증여는 대상 아님 — 다필지 해제 상속은 ⑧이 평가액을 계속 요구 |
 * | IC3-8f | 상속·증여 1988 · 숨은 §164④ 등급 5칸이 남은 폼(리뷰 M-1) | `pre1990Land` 미전송 · 결과에 쓰이지 않는 「1990.8.30. 이전 취득 토지 기준시가 환산」 단계 없음 · 세액 112,780,000 동일 |
 * | IC3-8g | 사이드바 · 필지 칸 빈칸(리뷰 L-2) | 숨은 평가액(300,000,000)을 읽지 않고 0 · pending |
 * | IC3-9 | 가업상속 안내 | §97의2④ 산식과 「더하는 항목이 없어 계산에 넣지 않습니다」 |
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
import { multiParcelIgnoresAssetSec163_9 } from "@/lib/calc/multi-parcel-sec163-9";
import { inheritanceIncidentalCostClosedNote } from "@/lib/calc/inheritance-incidental-cost";

function form(a: Loose): TransferFormData {
  return rosterForDeclaredCount(Object.assign(createDefaultTransferFormData(), { ...HH, contractTotalPrice: "500000000", assets: [{ ...makeDefaultAsset(1), ...a }] as AssetForm[] })) as TransferFormData;
}
async function run(a: Loose) {
  const f = form(a);
  const body = (await captureBody(f)) as Loose;
  const r = await postTransfer(body);
  return {
    fe8: allIssues(f).map((i) => i.field), status: r.status,
    tax: (r.json?.data?.aggregated?.determinedTax ?? (r.result as Loose | undefined)?.calculatedTax) as number | undefined,
    sent: "inheritedAcquisition" in body, p90: "pre1990Land" in body,
    steps: (((r.result as Loose | undefined)?.steps ?? []) as Loose[]).map((x) => x.label as string).filter((l) => l.includes("1990")),
  };
}
const PRE: Loose = {
  ...PARCEL, acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1970-01-01",
  parcels: [{ ...PARCEL.parcels[0], acquisitionDate: "1980-01-01" }],
};
const GIFT: Loose = { ...PARCEL, acquisitionCause: "gift", publishedValueAtInheritance: "", decedentAcquisitionDate: "" };

describe("IC3-8 다필지 상속·증여 — 자산 단위 §163⑨ 칸", () => {
  it.each([
    ["IC3-8a 상속 2015", PARCEL, "publishedValueAtInheritance", ["", "300,000,000", "500,000,000"], 42_950_000],
    ["IC3-8b 상속 1980(의제취득일 전)", PRE, "publishedValueAtInheritance", ["", "300,000,000", "900,000,000"], 32_685_000],
    ["IC3-8c 증여 2015", GIFT, "fixedAcquisitionPrice", ["", "500,000,000"], 42_950_000],
  ] as const)("%s — 빈칸도 통과 · 미전송 · 세액 동일", async (_n, base, field, values, tax) => {
    for (const v of values) {
      const r = await run({ ...base, [field]: v });
      expect(r, `${field}=${v}`).toEqual({ fe8: [], status: 200, tax, sent: false, p90: false, steps: [] });
    }
  });
  it("IC3-8d 사이드바(계산 전) — 필지 칸 합계 · 평가액과 무관", () => {
    for (const v of ["", "500,000,000"]) {
      expect(computeTransferPerAssetSummary(form({ ...PARCEL, publishedValueAtInheritance: v }), null).rows[0].acqPrice).toBe(300_000_000);
    }
  });
  it("IC3-8f 1988 상속·증여 · 숨은 §164④ 등급 5칸 — 미전송 · 환산 단계 없음 · 세액 동일", async () => {
    const P88: Loose = {
      ...PARCEL, acquisitionDate: "1988-06-01", inheritanceStartDate: "1988-06-01", decedentAcquisitionDate: "1980-01-01",
      parcels: [{ ...PARCEL.parcels[0], acquisitionDate: "1988-06-01", acquisitionPrice: "1,000,000" }],
    };
    const GRADES = { pre1990Enabled: true, pre1990PricePerSqm_1990: "100000", pre1990Grade_current: "100", pre1990Grade_prev: "90", pre1990Grade_atAcq: "80" };
    for (const a of [P88, { ...P88, ...GRADES }, { ...P88, ...GRADES, acquisitionCause: "gift", decedentAcquisitionDate: "" }]) {
      expect(await run(a)).toEqual({ fe8: [], status: 200, tax: 112_780_000, sent: false, p90: false, steps: [] });
    }
  });
  it("IC3-8g 사이드바 · 필지 칸 빈칸 — 숨은 평가액을 읽지 않는다(0 · pending)", () => {
    const row = computeTransferPerAssetSummary(form({ ...PARCEL, parcels: [{ ...PARCEL.parcels[0], acquisitionPrice: "" }] }), null).rows[0];
    expect([row.acqPrice, row.acqPending]).toEqual([0, true]);
  });
  it("IC3-8e 술어 경계 — 다필지 해제·필지 0개·부담부증여·매매는 대상 아님 · 다필지 해제 상속은 ⑧이 평가액을 계속 요구", async () => {
    expect(multiParcelIgnoresAssetSec163_9(PARCEL as AssetForm)).toBe(true);
    expect(multiParcelIgnoresAssetSec163_9(GIFT as AssetForm)).toBe(true);
    expect(multiParcelIgnoresAssetSec163_9({ ...PARCEL, parcelMode: false } as AssetForm)).toBe(false);
    expect(multiParcelIgnoresAssetSec163_9({ ...PARCEL, parcels: [] } as unknown as AssetForm)).toBe(false);
    expect(multiParcelIgnoresAssetSec163_9({ ...PARCEL, transferType: "burdened_gift" } as AssetForm)).toBe(false);
    expect(multiParcelIgnoresAssetSec163_9({ ...PARCEL, acquisitionCause: "purchase" } as AssetForm)).toBe(false);
    const off = await run({ ...PARCEL, parcelMode: false, publishedValueAtInheritance: "" });
    expect(off.fe8).toEqual(["publishedValueAtInheritance"]);
  });
});

describe("IC3-9 가업상속 안내 정밀화(Q-3 a)", () => {
  it("§97의2④ 산식 · 더하는 항목이 없어 계산에 넣지 않는다", () => {
    const t = inheritanceIncidentalCostClosedNote("family_business");
    expect(t).toContain("피상속인의 취득가액 × 가업상속공제적용률 + 상속개시일 현재 해당 자산가액 × (1 − 가업상속공제적용률)");
    expect(t).toContain("소득세법 §97조의2 ④");
    expect(t).toContain("더하는 항목이 없어 계산에 넣지 않습니다");
    expect(t).not.toContain("아직 지원하지 않습니다");
  });
});
