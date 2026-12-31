/**
 * 묶음 C1 — 장기임대주택(영 §167의3①2호) 판정 술어 anchor(계산기 폼 → ⑧ → ④ → ⑫ → route → 엔진).
 *
 * SR1225-01 도시형 생활주택인 아파트(마목 2021.3.16. 이후 신청 · 아·자목)는 아파트 결격이 아니다.
 * SR1225-02 사목은 「등록 말소 이후 1년 이내 양도하는」 그 주택만이다 — 다른 주택 판정에 쓰지 않고, 1년은 날짜로 본다.
 * SR1225-14 양도일 뒤에 한 사업자등록 · 임대사업자 등록 · 임대개시는 2호 · 3호 · ④ 의제를 세우지 않는다.
 * SR1225-17 3호 주택의 ④ 의제도 3호 후단(⑪ 아파트 양도기한)을 본다.
 * SR1225-21 마목 2) · 3), 라목 6) · 7), 바목 단서는 2020.10.7. 이후 양도분부터다(대통령령 제31083호 부칙 제2조).
 * SR1225-64 라목도 2020.7.11. 이후 신청한 아파트는 결격이다.
 * 기준 시료와 금액: `_helpers/sr1225-c1-rental-forms.ts`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { EX, M2, M3, TD, form, g2, gen, hasWarning, own, rental, ltr, run, tax, two, type J } from "./_helpers/sr1225-c1-rental-forms";

const go = async (houses: J[], td = TD, top: J = {}, asset: J = {}) => {
  const o = await run(form(td, houses, top, asset));
  expect(o.issues).toEqual([]);
  expect(o.status, JSON.stringify(o.error ?? null).slice(0, 300)).toBe(200);
  return o;
};

describe("SR1225-01 도시형 생활주택인 아파트", () => {
  const urban: J = { isApartment: true, isUrbanLifeHousingApartment: true };
  it.each([["2021-11-01"], ["2021-03-16"]])("C1-01a·b 다른 2채 마목 도시형 · 신청 %s → 배제 + 확인 필요", async (d) => {
    const o = await go(two((id) => rental(id, "E", d, urban)));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, /보유 주택\(2003-03-01 취득 · 같은 날 1번째\): 도시형 생활주택인 아파트라 아파트 제외 규정을 적용하지 않았습니다/)).toBe(true);
  });
  it.each([["2021-03-15"], ["2020-07-20"]])("C1-01c 짝: 신청 %s → 3주택 중과", async (d) => {
    expect(tax(await go(two((id) => rental(id, "E", d, urban))))).toBe(M3);
  });
  it("C1-01d 다른 2채 아목 · 자목 도시형 2025-07-01 → 배제 + 확인 필요", async () => {
    const o = await go([
      rental("h1", "H", "2025-07-01", { ...urban, rentalStartOfficialPrice: "350000000" }),
      rental("h2", "I", "2025-07-01", { ...urban, rentalStartOfficialPrice: "350000000", hasMinimum2Units: true, rentalLandArea: "100", rentalTotalFloorArea: "80" }),
    ]);
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, /도시형 생활주택인 아파트라 아파트 제외 규정을 적용하지 않았습니다/)).toBe(true);
  });
  it("C1-01e 짝: 도시형 아닌 아파트(마 2021-11-01 · 아 2025-07-01) → 3주택 중과", async () => {
    const o = await go([
      rental("h1", "E", "2021-11-01", { isApartment: true }),
      rental("h2", "H", "2025-07-01", { isApartment: true, rentalStartOfficialPrice: "350000000" }),
    ]);
    expect(tax(o)).toBe(M3);
  });
});

describe("SR1225-02 사목", () => {
  const S: J = { saMokBaseArticle: "가", rentalCancellationDate: "2026-06-01", hasHalfDutyPeriodMet: true, isApartment: true };
  it("C1-02a 다른 2채 사목 · 말소 2026-06-01 → 3주택 중과 + 고지", async () => {
    const o = await go(two((id) => rental(id, "G", "2017-01-01", S)));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, /사목은 말소 후 1년 이내에 그 주택을 양도하는 경우만 정합니다/)).toBe(true);
  });
  it("C1-02b 다른 1채 사목 → 2주택 중과 + 고지", async () => {
    const o = await go([rental("h1", "G", "2017-01-01", S)]);
    expect(tax(o)).toBe(M2);
    expect(hasWarning(o, /사목은 말소 후 1년 이내에 그 주택을 양도하는 경우만 정합니다/)).toBe(true);
  });
  it.each([["2025-11-30"], ["2021-01-01"], ["2026-12-02"], ["2027-06-01"]])("C1-02c 양도 주택 사목 · 말소 %s → 3주택 중과", async (c) => {
    expect(tax(await go(g2(), TD, own(ltr("G", "2017-01-01", { ...S, rentalCancellationDate: c }))))).toBe(M3);
  });
  it.each([["2025-12-01"], ["2026-06-01"], ["2026-12-01"]])("C1-02d 짝: 양도 주택 사목 · 말소 %s → 배제(날짜로 판정)", async (c) => {
    expect(tax(await go(g2(), TD, own(ltr("G", "2017-01-01", { ...S, rentalCancellationDate: c }))))).toBe(EX);
  });
  it("C1-02e 옛 입력 「1년 이내」 칸이 본문에 남아 있어도 날짜로 판정한다", async () => {
    const o = await run(form(TD, g2(), own(ltr("G", "2017-01-01", S))), (b) => {
      for (const h of b.houses ?? []) if (h.rentalType === "G") h.isSoldWithin1YearOfCancellation = false;
    });
    expect(o.status).toBe(200);
    expect(tax(o)).toBe(EX);
  });
});

describe("SR1225-14 양도일 뒤의 등록과 임대개시", () => {
  it.each([["2026-12-02"], ["2027-06-01"]])("C1-14a 마목 등록 · 개시 %s → 3주택 중과", async (d) => {
    expect(tax(await go(two((id) => rental(id, "E", d))))).toBe(M3);
  });
  it.each([
    ["사업자등록만 뒤", { businessRegistrationDate: "2027-06-01" }],
    ["지자체 등록일만 뒤", { rentalRegisteredDate: "2027-06-01" }],
    ["임대개시일만 뒤", { rentalStartDate: "2027-06-01" }],
  ])("C1-14a %s → 3주택 중과", async (_l, over) => {
    expect(tax(await go(two((id) => rental(id, "E", "2022-01-01", over))))).toBe(M3);
  });
  it("C1-14a 3호 개시일이 양도일 뒤 → 3주택 중과", async () => {
    const o = await go(two((id) => gen(id, { isTaxIncentiveRental: true, isNationalSizeHousing: true, rentalStartDate: "2027-06-01" })));
    expect(tax(o)).toBe(M3);
  });
  it.each([["2026-11-30"], ["2026-12-01"]])("C1-14b 짝: 등록 · 개시 %s(양도일 당일 포함) → 배제", async (d) => {
    expect(tax(await go(two((id) => rental(id, "E", d))))).toBe(EX);
  });
});

describe("SR1225-17 3호 주택의 ④ 의제와 ⑪ 아파트 양도기한", () => {
  const T3: J = {
    isTaxIncentiveRental: true, isNationalSizeHousing: true, isApartment: true, isTaxIncentiveRentalPurchase: true,
    taxIncentiveRentalRegistrationType: "long_term_general", isUrbanLifeHousingApartment: false, taxIncentiveRentalAptDeadlineExtension: { status: "none" },
    rentalStartDate: "2024-06-01",
  };
  it("C1-17a 3호 아파트 · 개시 2024-06-01 · 양도 2028-01-03 → 3주택 중과", async () => {
    expect(tax(await go(two((id) => gen(id, T3)), "2028-01-03"))).toBe(M3);
  });
  it("C1-17b 같은 구성 · 연장 사실 미답 → 3주택 중과 + 연장 사실 확인 필요", async () => {
    const o = await go(two((id) => gen(id, { ...T3, taxIncentiveRentalAptDeadlineExtension: undefined })), "2028-01-03");
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, /연장/)).toBe(true);
  });
  it("C1-17c 짝: 양도 2027-12-31 → 배제", async () => {
    expect(tax(await go(two((id) => gen(id, T3)), "2027-12-31"))).toBe(EX);
  });
});

describe("SR1225-21 2020.10.7. 전 양도 · SR1225-64 라목", () => {
  const one = (t: string, s: string, o: J = {}) => [rental("h1", t, s, { acquisitionDate: "2015-03-02", isApartment: true, ...o })];
  it.each([["2020-07-31"], ["2020-10-06"]])("C1-21a 2주택 · 마목 아파트 신청 2020-07-20 · 양도 %s → 286,950,000", async (td) => {
    expect(tax(await go(one("E", "2020-07-20"), td))).toBe(286_950_000);
  });
  it("C1-21b 짝: 양도 2020-10-07 → 535,300,000", async () => {
    expect(tax(await go(one("E", "2020-07-20"), "2020-10-07"))).toBe(535_300_000);
  });
  it.each([["2020-10-06", 286_950_000], ["2020-10-07", 535_300_000]])("C1-21c 마목 단기→장기 변경 · 양도 %s", async (td, want) => {
    expect(tax(await go(one("E", "2018-01-20", { isApartment: false, isExcludedShortToLongChange: true }), td))).toBe(want);
  });
  const D: J = {
    region: "non_capital", regionCode: "4711110100", acquisitionOfficialPrice: "200000000", firstSaleContractDate: "2009-01-10",
    rentalLandArea: "100", rentalTotalFloorArea: "80", hasMinimum5UnitsInCity: true, isApartment: true,
  };
  it("C1-64 라목 아파트 신청 2020-08-01 · 칩 끔 → 3주택 중과", async () => {
    expect(tax(await go(two((id) => rental(id, "D", "2020-08-01", D))))).toBe(M3);
  });
  it("C1-64 짝: 라목 아파트 신청 2020-07-10 → 배제", async () => {
    expect(tax(await go(two((id) => rental(id, "D", "2020-07-10", D))))).toBe(EX);
  });
  it("C1-64 라목 도시형 아파트 신청 2021-06-01 → 배제 + 도시형 확인 필요(SR1225-01)", async () => {
    const o = await go(two((id) => rental(id, "D", "2021-06-01", { ...D, isUrbanLifeHousingApartment: true })));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, /보유 주택\(2003-03-01 취득 · 같은 날 1번째\): 도시형 생활주택인 아파트라 아파트 제외 규정을 적용하지 않았습니다/)).toBe(true);
  });
  it("C1-64 짝: 라목 도시형 아닌 아파트 신청 2021-06-01 → 3주택 중과 · 도시형 고지 없음", async () => {
    const o = await go(two((id) => rental(id, "D", "2021-06-01", D)));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, /도시형 생활주택인 아파트라/)).toBe(false);
  });
});
