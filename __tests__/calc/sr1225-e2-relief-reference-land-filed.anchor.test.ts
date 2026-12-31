/**
 * anchor: SR1225-121 — 「완화 대상으로 계산하면」 병기가 같은 신고의 조특법 §97의10 토지도 2027.1.1. 이후 신고로 보았음을 밝힌다(계획서 E §3.4 E2-121).
 *
 * 함께 양도(2026-11-30): 중과 주택(10억 · 5억, 2014-01-01 취득, 다른 주택 1채) + 공공매입임대 건설용 토지(20억 · 4억, 요건 충족, 개정규정 선택).
 * 병기는 주택의 신고 시기를 「예」로 가정하므로 같은 신고의 토지 감면 행도 같은 가정으로 계산한다(`withLandFiledFrom2027` — 리뷰 이후 이미 반영).
 * 그 가정이 금액에 들어갔을 때만 병기 문장에 적는다 — 가정이 둘인데 「완화 대상으로 계산하면」뿐이면 금액의 전제를 알 수 없다.
 * 병기 금액 = 두 답 모두 「예」인 실제 계산(결정 593,183,792 · 총 671,120,912 — 리뷰 probe 값과 같다).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { NextRequest } from "next/server";
import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { stepIssues, row, type J } from "./_helpers/sr1225-e2-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});
afterEach(() => vi.unstubAllGlobals());

const PRL = { type: "public_rental_land", prlQualified: "yes", prlRule: "amended" };
const LAND_SENTENCE = " 같은 신고의 조특법 §97의10 토지도 2027.1.1. 이후 신고한 것으로 보았습니다.";
function bundle(house: string, filed: string, prlRule = "amended"): TransferFormData {
  const base = { ...makeDefaultAsset(1), acquisitionCause: "purchase", residenceInputMode: "direct", residencePeriodMonthsAsset: "0", regionCode: "1168010600" };
  return {
    ...createDefaultTransferFormData(), transferDate: "2026-11-30", filedFrom2027: filed, contractTotalPrice: "3000000000", isOneHousehold: true,
    householdHousingCount: "2", isRegulatedArea: true, houses: [row("h1", "2016-03-01")], householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual",
    assets: [
      { ...base, assetKind: "housing", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000", addressJibun: "서울특별시 강남구 역삼동 1", surchargeReliefHouse: house },
      {
        ...makeDefaultAsset(2), ...base, assetKind: "land", landNature: "standalone", acquisitionDate: "2005-01-01", fixedAcquisitionPrice: "400000000", actualSalePrice: "2000000000",
        addressJibun: "서울특별시 강남구 역삼동 2", acquisitionArea: "100", transferArea: "100", surchargeReliefHouse: "", reductions: [{ ...PRL, prlRule }],
      },
    ],
  } as unknown as TransferFormData;
}
async function calc(f: TransferFormData) {
  expect(stepIssues(f)).toEqual([]);
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(f)) }));
  expect(res.status).toBe(200);
  const d = ((await res.json()) as J).data;
  const a = d.aggregated ?? d.result;
  const relief = (a.lawChangeNotices ?? []).find((n: J) => n.id === "surcharge_relief")?.text as string | undefined;
  return { det: a.determinedTax, tot: a.totalTax, ref: a.surchargeReliefReference, relief };
}

describe("SR1225-121 병기의 §97의10 토지 신고 시기 가정", () => {
  it("E2-121 주택 미답 · 신고 미답 — 병기 593,183,792 / 671,120,912(두 답 「예」와 같음) + 토지 가정 문장", async () => {
    const both = await calc(bundle("yes", "yes"));
    expect([both.det, both.tot]).toEqual([593_183_792, 671_120_912]);
    const r = await calc(bundle("", ""));
    expect([r.det, r.tot, r.ref?.determinedTax, r.ref?.totalTax]).toEqual([666_814_000, 742_256_600, 593_183_792, 671_120_912]);
    expect(r.relief).toContain(`총 납부세액 671,120,912원입니다.${LAND_SENTENCE}`);
  });

  it("짝: 신고 「예」 · 주택 미답 — 토지 행은 이미 「예」라 가정 문장 없음 · 토지 종전 규정(10%) 선택 — 신고 시기가 감면율을 바꾸지 않아 없음", async () => {
    const filed = await calc(bundle("", "yes"));
    expect(filed.ref?.totalTax).toBe(671_120_912);
    expect(filed.relief).toBeDefined();
    expect(filed.relief).not.toContain(LAND_SENTENCE);
    const prior = await calc(bundle("", "", "prior"));
    expect(prior.relief).toBeDefined();
    expect(prior.relief).not.toContain(LAND_SENTENCE);
  });
});
