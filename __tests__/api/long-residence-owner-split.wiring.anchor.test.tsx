// @vitest-environment jsdom
/**
 * anchor(배선): 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서 · ④) — 토지 · 건물 소유자가 다른 주택. 폼 → ④ → route → 엔진.
 *
 * 나머지 소유자가 배우자일 때만 2,500만원이다. 아니거나 모르면 지분 양도와 같이 250만원 + 사유(공제액을 나누는 방법이 정해지지 않았다).
 * 전체 22억원(건물 12억 · 토지 10억)에 취득 9억원(5억 · 4억), 보유 15년 · 거주 130개월 — 과세비율 10/22, 표2 80%.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

afterEach(cleanup);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const OK = { relatedBuyer: "no", nonResident: "no" };
const G = 2_500_000;

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const SAME_HOUSEHOLD = { buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: false };
type Own = "building_only" | "land_only";
/** @param land · building 양도가액(원) */
function form(own: Own, coOwnerSpouse?: string, land = 1_000_000_000, building = 1_200_000_000, o: J = {}): TransferFormData {
  const price = String(land + building);
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-11-20", contractTotalPrice: price, isOneHousehold: true, householdHousingCount: "1", householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual",
    assets: [{
      ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2012-02-01", addressJibun: "제주시 6-6", regionCode: "5011010100", residenceInputMode: "direct",
      residencePeriodMonthsAsset: "130", actualSalePrice: price, fixedAcquisitionPrice: "900000000", landAcqMode: "actual", buildingAcqMode: "actual", saleSplitMode: "actual", landAcquisitionDate: "2012-02-01",
      landTransferPrice: String(land), buildingTransferPrice: String(building), landAcquisitionPrice: "400000000", buildingAcquisitionPrice: "500000000", landStandardPriceAtTransfer: String(land),
      buildingStandardPriceAtTransfer: String(building), selfOwns: own, ...(own === "land_only" ? SAME_HOUSEHOLD : {}), longResidenceFacts: { ...OK, ...(coOwnerSpouse ? { coOwnerSpouse } : {}) }, ...o,
    }],
  } as unknown as TransferFormData;
}
const body = (f: TransferFormData): J => {
  expect([0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f).map((i) => `${s}:${i.message}`))).toEqual([]);
  return buildTransferTaxRequestBody(f);
};
const single = async (f: TransferFormData) => {
  const d = await post(SINGLE, body(f));
  return d.result ?? d.aggregated;
};
const multi = async (f: TransferFormData) =>
  post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }] });
/** 차익 없는 토지를 함께 양도 */
const bundled = (f: TransferFormData): TransferFormData => ({
  ...f, contractTotalPrice: String(Number(f.contractTotalPrice) + 50_000_000), assetSplitMode: "companion",
  assets: [...f.assets, {
    ...makeDefaultAsset(2), assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "50000000", actualSalePrice: "50000000",
    addressJibun: "제주시 9-9", regionCode: "5011010100",
  }],
}) as unknown as TransferFormData;
const notice = (r: J): string | undefined => r.lawChangeNotices?.find((n: J) => n.id.startsWith("basic_deduction"))?.text;
const question = (f: TransferFormData, onChange: J = () => {}) => render(<Step4 form={f} onChange={onChange} />).container.querySelector<HTMLElement>('[data-testid="long-residence-coOwnerSpouse"]');

describe("나머지 소유자가 배우자인가", () => {
  it.each([
    // 건물 7억 × 10/22 − 80% = 63,636,364 → − 25,000,000 = 38,636,364 × 15% − 1,260,000 / − 2,500,000 = 61,136,364 × 24% − 5,760,000
    ["건물만 본인", "building_only", 4_535_454, 8_912_727],
    // 토지 6억 × 10/22 − 80% = 54,545,455 → 29,545,455 × 15% − 1,260,000 / 52,045,455 × 24% − 5,760,000
    ["토지만 본인(같은 세대)", "land_only", 3_171_818, 6_730_909],
  ] as [string, Own, number, number][])("%s — 배우자 2,500만원, 아니오 · 모름 250만원 + 사유(단건 · 다건 · 함께 양도)", async (_n, own, spouse, other) => {
    for (const [answer, tax, reason] of [["yes", spouse, undefined], ["no", other, "co_owner"], [undefined, other, "co_owner_unknown"], ["unknown", other, "co_owner_unknown"]] as const) {
      const f = form(own, answer);
      const [r, m, b] = [await single(f), await multi(f), await single(bundled(f))];
      expect([r.calculatedTax, m.calculatedTax, b.calculatedTax], String(answer)).toEqual([tax, tax, tax]);
      expect([r.basicDeduction, r.longResidenceDeduction.reasons]).toEqual(reason ? [G, [reason]] : [25_000_000, []]);
      for (const x of [r, m, b]) expect(notice(x)).toContain(reason ? "토지 · 건물 한쪽" : "더 뺐습니다");
      if (reason === "co_owner") expect(notice(r)).toContain("§103④");
    }
  });
  it("전체 가액이 30억원을 넘으면 답과 무관하게 전체 가액 사유 — 질문은 없다", async () => {
    // 35억(토지 24억 · 건물 11억): 건물 6억 × 23/35 − 80% = 78,857,143 − 2,500,000 = 76,357,143 × 24% − 5,760,000 / 토지 20억 × 23/35 − 80% = 262,857,143 − 2,500,000 = 260,357,143 × 38% − 19,940,000
    for (const [own, tax] of [["building_only", 12_565_714], ["land_only", 78_995_714]] as const) {
      const f = form(own, "yes", 2_400_000_000, 1_100_000_000);
      const [r, m] = [await single(f), await multi(f)];
      expect([r.calculatedTax, m.calculatedTax, r.longResidenceDeduction]).toEqual([tax, tax, { applied: false, reasons: ["whole_price"] }]);
      for (const x of [r, m]) expect(notice(x)).toContain("물건 전체 양도가액이 30억원을 넘습니다");
      expect(question(f)).toBeNull();
    }
    // 특례로 1주택이 된 세대(일시적 2주택)도 본인 몫 가액으로 대상인지 본다
    const deemed = (await post(SINGLE, { ...body(form("building_only", "yes", 2_400_000_000, 1_100_000_000)), householdHousingCount: 2, temporaryTwoHouse: { previousAcquisitionDate: "2012-02-01", newAcquisitionDate: "2026-06-01" } })).result;
    expect([deemed.basicDeduction, deemed.longResidenceDeduction]).toEqual([G, { applied: false, reasons: ["deemed_one_house"] }]);
    // 본인 몫만으로 30억원을 넘으면 어느 기준으로도 대상이 아니다 — 고지도 없다
    const own31 = await single(form("land_only", "yes", 3_100_000_000, 1_100_000_000));
    expect([own31.basicDeduction, own31.longResidenceDeduction, notice(own31)]).toEqual([G, undefined, undefined]);
  });
  it("대조 — 토지 · 건물을 모두 소유하면 묻지 않고 종전대로 뺀다", async () => {
    // 13억 × 10/22 − 80% = 118,181,818 − 25,000,000 = 93,181,818 × 35% − 15,440,000
    const f = form("building_only", undefined, 1_000_000_000, 1_200_000_000, { selfOwns: "both", landAcquisitionDate: "", saleSplitMode: "apportioned", landTransferPrice: "", buildingTransferPrice: "" });
    expect(question(f)).toBeNull();
    expect((await single(f)).calculatedTax).toBe(17_173_636);
  });
});

describe("Step4 질문", () => {
  it("소유 상황에 맞춰 묻고 답을 저장한다", () => {
    const label = (f: TransferFormData) => {
      const t = question(f)?.querySelector("p")?.textContent;
      cleanup();
      return t;
    };
    expect(label(form("building_only"))).toBe("토지 소유자가 배우자입니까?");
    expect(label(form("land_only"))).toBe("건물 소유자가 배우자입니까?");
    const share = { ownershipNumerator: "1", ownershipDenominator: "2", ownershipRemainderThirdParty: "yes" };
    expect(label(form("building_only", undefined, undefined, undefined, share))).toBe("본인 소유가 아닌 지분과 토지를 모두 배우자가 소유합니까?");
    expect(label(form("building_only", undefined, undefined, undefined, { ...share, selfOwns: "both" }))).toBe("나머지 지분을 모두 배우자가 소유합니까?");
    // 다른 세대 소유 건물에 딸린 토지는 이 세대의 1주택이 아니라 묻지 않는다
    expect(label(form("land_only", undefined, undefined, undefined, { buildingOwnerSameHousehold: false, landOnlyBuildingSoldTogether: true }))).toBeUndefined();
    const onChange = vi.fn();
    fireEvent.click(within(question(form("building_only"), onChange)!).getByLabelText("예"));
    expect(onChange.mock.calls.at(-1)![0].assets[0].longResidenceFacts).toEqual({ ...OK, coOwnerSpouse: "yes" });
  });
});
