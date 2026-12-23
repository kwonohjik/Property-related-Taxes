/**
 * anchor — 다필지 상속·증여 필지의 「환산취득가」 선택 차단(계획서 docs/00-pm/multi-parcel-inherit-estimated-method.plan.md · Q-1 a · Q-2 b · Q-3 a).
 *
 * 「소득세법」 §97①1호 단서: 나목(환산취득가액)은 가목(실지거래가액)을 확인할 수 없을 때만이다. 「소득세법 시행령」 §163⑨는
 * 상속·증여 평가액을 실지거래가액으로 본다 ⇒ 상속·증여 다필지 필지는 늘 실가(평가액)다. 의제취득일 전 필지의 ③ 환산은 실가 필지의
 * §163⑨ 단서 1호 카드가 3자 max로 비교한다(V-7). 단건은 환산 플래그를 켜도 엔진이 평가액으로 덮는다(계획서 §3 E·G·I).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | ME-1 | 상속 2015 · 환산으로 저장된 필지 · 평가액 1억 | ④ 실가 · 107,460,000(단건과 같음 · 종전 57,952,400) |
 * | ME-2 | 증여 2015 | 같음 |
 * | ME-3 | 매매 2015 · 환산(대조군) | 지금과 같은 57,952,400 · ④ 환산 |
 * | ME-4 | 상속 1988 · 환산 저장 | 85,510,000(종전 109,675,548) |
 * | ME-6 | 상속 1980 · 평가액 빈칸(Q-2 b) | ⑧이 평가액 요구 — 선언으로 비울 수 없다 |
 * | ME-7 | 증여 1980 · 평가액 빈칸 | 같음 |
 * | ME-8 | ⑫ API 직접 — 상속·증여 + 환산 필지 | 400 · 매매·부담부증여는 통과 |
 * | ME-10 | ⑥ 사이드바 | 상속 환산 저장 필지 = 평가액 합(pending 아님) · 매매 환산은 pending |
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
  return {
    fe8: allIssues(f).map((i) => i.field), status: r.status,
    tax: (r.json?.data?.aggregated?.determinedTax ?? (r.result as Loose | undefined)?.calculatedTax) as number | undefined,
    method: (body.parcels as Loose[] | undefined)?.map((p) => p.acquisitionMethod),
  };
}
/** 환산으로 저장된 필지(새 필지 기본값) — 실가 칸에는 평가액 1억이 남아 있다 */
const EST = (d: string, cause = "inheritance", price = "100,000,000"): Loose => ({
  ...PARCEL, acquisitionCause: cause, acquisitionDate: d, inheritanceStartDate: d,
  decedentAcquisitionDate: cause === "inheritance" ? "1970-01-01" : "",
  parcels: [{ ...PARCEL.parcels[0], acquisitionDate: d, acquisitionMethod: "estimated", acquisitionPrice: price, standardPricePerSqmAtAcq: d < "1990" ? "47776" : "1000000" }],
});

describe("ME 다필지 상속·증여 필지 — 환산취득가 차단", () => {
  it("ME-1·2·4 상속·증여 환산 저장 필지 — ④ 실가 · 평가액으로 계산(단건과 같음)", async () => {
    expect(await run(EST("2015-01-01"))).toEqual({ fe8: [], status: 200, tax: 107_460_000, method: ["actual"] });
    expect(await run(EST("2015-01-01", "gift"))).toEqual({ fe8: [], status: 200, tax: 107_460_000, method: ["actual"] });
    expect(await run(EST("1988-06-01"))).toEqual({ fe8: [], status: 200, tax: 85_510_000, method: ["actual"] });
  });
  it("ME-3 매매 환산(대조군) — 지금과 같음", async () => {
    expect(await run(EST("2015-01-01", "purchase"))).toEqual({ fe8: [], status: 200, tax: 57_952_400, method: ["estimated"] });
  });
  it("ME-6·7 1980 상속·증여 · 평가액 빈칸 — ⑧이 평가액 요구(Q-2 b)", () => {
    for (const cause of ["inheritance", "gift"]) {
      const issues = allIssues(form(EST("1980-01-01", cause, "")));
      expect(issues.map((i) => i.field), cause).toEqual(["parcels.0.acquisitionPrice"]);
      expect(issues[0].message).toContain("현재 평가액을 입력하세요");
    }
  });
  it("ME-8 ⑫ API 직접 — 상속·증여 + 환산 필지는 400 · 매매·부담부증여 양도는 통과", async () => {
    for (const [cause, transferType, status] of [["inheritance", undefined, 400], ["gift", undefined, 400], ["purchase", undefined, 200]] as const) {
      const body = (await captureBody(form(EST("2015-01-01", cause)))) as Loose;
      body.parcels = (body.parcels as Loose[]).map((p) => ({ ...p, acquisitionMethod: "estimated", standardPricePerSqmAtAcq: 1_000_000, standardPricePerSqmAtTransfer: 2_000_000 }));
      if (transferType) body.transferType = transferType;
      const r = await postTransfer(body);
      expect(r.status, cause).toBe(status);
      if (status === 400) expect(JSON.stringify(r.json)).toContain("환산취득가액은 쓸 수 없습니다");
    }
    const { addPropertyRefines } = await import("@/lib/api/transfer-tax-schema-refines");
    const issues: string[] = [];
    const ctx = { addIssue: (i: { message?: string }) => issues.push(i.message ?? "") } as never;
    addPropertyRefines({ useEstimatedAcquisition: false, acquisitionDate: "2015-01-01", transferDate: "2023-02-16", acquisitionCause: "gift", transferType: "burdened_gift", parcels: [{ acquisitionMethod: "estimated" }] }, ctx);
    expect(issues.filter((m) => m.includes("환산취득가액은 쓸 수 없습니다"))).toEqual([]);
  });
  it("ME-11 가업상속공제 자산 — 같이 실가 고정(§97의2④ 산식에도 환산 자리가 없다 · 리뷰 LOW-3)", async () => {
    const { parcelEffectiveMethod } = await import("@/lib/calc/multi-parcel-sec163-9");
    const fb = { ...form(EST("2015-01-01")).assets[0], familyBusinessInheritance: {} } as unknown as AssetForm;
    expect(parcelEffectiveMethod(fb, { acquisitionMethod: "estimated" })).toBe("actual");
    expect(parcelEffectiveMethod({ ...fb, acquisitionCause: "purchase" } as AssetForm, { acquisitionMethod: "estimated" })).toBe("estimated");
  });
  it("ME-10 ⑥ 사이드바 — 상속 환산 저장 필지는 평가액 합 · 매매 환산은 pending", () => {
    const row = (a: Loose) => {
      const r = computeTransferPerAssetSummary(form(a), null).rows[0];
      return [r.acqPrice, r.acqPending];
    };
    expect(row(EST("2015-01-01"))).toEqual([100_000_000, false]);
    expect(row(EST("2015-01-01", "purchase"))[1]).toBe(true);
  });
});
