/**
 * anchor — 다주택 중과 리뷰 후속: 구·군 없이 동·도로명만 적은 광역시(·도) 주소(「광주광역시 치평동」).
 *
 * 둘째 어절을 시·군·구로 읽어 지정 기간에도 「미지정(high)」이 되어 중과 · 거주요건이 고지 없이 빠졌다. 둘째 어절이 「시·군·구」로 끝나지 않고
 * 지역 항목도 맞지 않으면 시·군·구가 없는 주소다 — 기존 D-58(결정 #60: 그 시·도에 그날 지정된 곳이 있으면 조정대상지역 · 확인 필요)을 적용한다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { checkRegulatedArea } from "@/lib/regulated-area";
import { regulatedAddressAssumptions } from "@/lib/calc/effective-regulated-at-acquisition";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { runSingle } from "./_helpers/single-multi-route-parity";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const j = (a: string, d = "2021-06-10") => checkRegulatedArea(a, d);

describe("구·군 없는 주소 — D-58 적용", () => {
  it.each([
    "광주광역시 치평동",
    "광주 치평동 1200",
    "부산광역시 우동",
    "대구광역시 범어동",
    "대전광역시 둔산동",
    "인천광역시 송도동",
    "울산광역시 삼산동",
    "경기도 정자동",
    "광주광역시 상무대로 100",
    "경기도 성남 정자동",
  ])("%s → 지정 · low(확인 필요)", (a) => {
    const r = j(a);
    expect(r).toMatchObject({ isRegulated: true, confidence: "low" });
    expect(r.basis).toContain("시·군·구가 없어");
  });

  it("그 시·도에 그날 지정된 곳이 없으면 미지정(high)", () => {
    expect(j("광주광역시 치평동", "2024-06-01")).toMatchObject({ isRegulated: false, confidence: "high" });
  });

  it("대조 — 구를 적은 주소 · 서울 전역 · 세종 단층시 · 일반구 생략(medium) · 「군」(미지정) · 미수록 시·도는 종전 그대로", () => {
    expect(j("광주광역시 서구 치평동 1")).toMatchObject({ isRegulated: true, confidence: "high" });
    expect(j("서울특별시 역삼동 1")).toMatchObject({ isRegulated: true, confidence: "high" });
    expect(j("세종특별자치시 어진동 1")).toMatchObject({ isRegulated: true, confidence: "medium" });
    expect(j("경기도 성남시 정자동 1")).toMatchObject({ isRegulated: true, confidence: "medium" });
    expect(j("경기도 연천군 전곡읍 1")).toMatchObject({ isRegulated: false, confidence: "high" });
    expect(j("제주특별자치도 연동 1")).toMatchObject({ isRegulated: false, confidence: "high" });
  });
});

describe("계산기 route — 구를 뺀 주소도 중과 · 거주요건이 적용되고 확인 필요를 알린다", () => {
  const form = (addressJibun: string, o: { houses: number; acq: string; td: string }) => {
    const f = createDefaultTransferFormData();
    Object.assign(f, {
      transferDate: o.td, isOneHousehold: true, contractTotalPrice: "1000000000", householdNoPresaleRightsConfirmed: true,
      householdNoOtherHousesConfirmed: o.houses === 1, householdHousingCount: String(o.houses), residencePeriodMonths: "0",
    });
    Object.assign(f.assets[0], {
      assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: o.acq, actualSalePrice: "1000000000", fixedAcquisitionPrice: "500000000",
      regionCode: "", addressJibun, residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "0",
    });
    if (o.houses === 2) {
      f.houses = [{ ...createHouseEntry("b"), region: "capital", regionCode: "1168010100", acquisitionDate: "2012-05-10", officialPrice: "900000000", acquisitionOrigin: "general" }];
    }
    return f;
  };
  it.each([
    ["1주택 · 2021-03-01 취득 · 거주 0 · 2023-06-10 양도 — 광주", "광주광역시 서구 치평동 1", "광주광역시 치평동 1", { houses: 1, acq: "2021-03-01", td: "2023-06-10" }],
    ["1주택 · 2021-03-01 취득 · 거주 0 · 2023-06-10 양도 — 부산", "부산광역시 해운대구 우동 1", "부산광역시 우동 1", { houses: 1, acq: "2021-03-01", td: "2023-06-10" }],
    ["2주택 · 2014-05-10 취득 · 2021-06-10 양도 — 광주 중과", "광주광역시 서구 치평동 1", "광주광역시 치평동 1", { houses: 2, acq: "2014-05-10", td: "2021-06-10" }],
  ] as const)("%s", async (_l, withGu, withoutGu, o) => {
    const a = await runSingle(form(withGu, o));
    const f = form(withoutGu, o);
    const b = await runSingle(f);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.totalTax).toBeGreaterThan(0);
    expect(b.totalTax).toBe(a.totalTax);
    expect(regulatedAddressAssumptions(f).some((r) => r.isRegulated)).toBe(true);
  });
});
