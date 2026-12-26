/**
 * 묶음 C1 — 장기임대주택(영 §167의3①2호) 말소 · 고지 · §155⑳ 카드 행 anchor(계산기 폼 → ⑧ → ④ → ⑫ → route → 엔진).
 *
 * SR1225-13 ④ 의제로 배제했는데 양도일 전에 임대가 끝난 주택 — 결론은 두고 확인 필요(결정 Q-9).
 * SR1225-16 나목 자동말소는 단서 대상이 아니다 — 결론(중과)은 두고 가목 입력 안내(결정 Q-10).
 * SR1225-18 단서 · 사목은 법률 제17482호 부칙 제5조① 적용 주택(폐지된 두 유형)만이다 — 말소 전 등록 유형을 묻는다.
 * SR1225-19 · SR1225-20 · SR1225-65 · SR1225-141 말소 고지 문구 · SR1225-68 918 칩 · SR1225-69 부칙 제4조① 소급 범위(결정 Q-37).
 * ⑳ 카드 행(SR1225-01 · SR1225-14 · SR1225-18 · SR1225-21).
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
import {
  EX, M2, M3, TD, cardForm, detail, form, g2, gen, hasWarning, own, reg, rental, ltr, run, tax, two, warnings, type J,
} from "./_helpers/sr1225-c1-rental-forms";

const go = async (houses: J[], td = TD, top: J = {}, asset: J = {}) => {
  const o = await run(form(td, houses, top, asset));
  expect(o.issues).toEqual([]);
  expect(o.status, JSON.stringify(o.error ?? null).slice(0, 300)).toBe(200);
  return o;
};
const auto = (d: string, o: J = {}): J => ({ rentalCancelledDate: d, rentalCancellationReason: "auto", ...o });

describe("SR1225-13 임대가 끝난 주택의 ④ 의제", () => {
  const NOTICE = /양도일 현재 임대하지 않는 주택입니다/;
  it("C1-13 마목 2018-01~2020-01 임대 종료 → 배제 + 고지", async () => {
    const o = await go(two((id) => rental(id, "E", "2018-01-01", { rentalEndDate: "2020-01-01" })));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, NOTICE)).toBe(true);
  });
  it("C1-13 3호 2010-01~2012-01 임대 종료 → 배제 + 고지", async () => {
    const o = await go(two((id) => gen(id, { isTaxIncentiveRental: true, isNationalSizeHousing: true, isTaxIncentiveRentalPurchase: false, rentalStartDate: "2010-01-01", rentalEndDate: "2012-01-01" })));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, NOTICE)).toBe(true);
  });
  it("C1-13 짝: 임대 중인 마목(종료일 없음) → 배제 · 고지 없음", async () => {
    const o = await go(two((id) => rental(id, "E", "2018-01-01")));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, NOTICE)).toBe(false);
  });
});

describe("SR1225-16 나목 자동말소", () => {
  // 화면이 싣는 칸만 — 나목 행에는 5% · 임대개시 당시 공시가격 칸이 없다
  const B: J = { rentIncreaseUnder5Pct: undefined, rentalStartOfficialPrice: "", acquisitionOfficialPrice: "200000000", isNationalSizeHousing: true, hasMinimum2Units: true, ...auto("2020-08-18") };
  const NOTICE = /나목은 단서 대상이 아닙니다/;
  it("C1-16 다른 2채 나목 자동말소 → 3주택 중과 + 고지", async () => {
    const o = await go(two((id) => rental(id, "B", "2003-01-01", B)));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, NOTICE)).toBe(true);
  });
  it("C1-16 양도 주택 나목 자동말소 → 3주택 중과 + 고지", async () => {
    const o = await go(g2(), TD, own(ltr("B", "2003-01-01", B)));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, NOTICE)).toBe(true);
  });
  it("C1-16 대조: 가목 자동말소 → 배제", async () => {
    expect(tax(await go(two((id) => rental(id, "A", "2003-01-01", auto("2020-08-18", { terminatedRegistrationType: "short_term" })))))).toBe(EX);
  });
  it("C1-16 짝: 나목 요건을 못 갖춘 행(취득 당시 3억원 초과) → 고지 없음", async () => {
    const o = await go(two((id) => rental(id, "B", "2003-01-01", { ...B, acquisitionOfficialPrice: "350000000" })));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, NOTICE)).toBe(false);
  });
});

describe("SR1225-18 단서 · 사목의 대상(법률 제17482호 부칙 제5조①)", () => {
  it("C1-18a 다른 2채 마목 비아파트 2021-01-01 · 자동말소 2022-01-01 → 3주택 중과", async () => {
    expect(tax(await go(two((id) => rental(id, "E", "2021-01-01", auto("2022-01-01")))))).toBe(M3);
  });
  it("C1-18b 양도 주택 마목 비아파트 2021-06-01 · 자동말소 2026-06-01 → 3주택 중과", async () => {
    expect(tax(await go(g2(), TD, own(ltr("E", "2021-06-01", auto("2026-06-01")))))).toBe(M3);
  });
  it("C1-18d 짝: 마목 아파트 2012-06-01 · 자동말소 2020-08-18 → 배제(묻지 않는다)", async () => {
    expect(tax(await go(two((id) => rental(id, "E", "2012-06-01", auto("2020-08-18", { isApartment: true })))))).toBe(EX);
  });
  it("C1-18d 짝: 가목 비아파트 단기 2016-06-01 · 자동말소 2020-08-18 → 배제", async () => {
    expect(tax(await go(two((id) => rental(id, "A", "2016-06-01", auto("2020-08-18", { terminatedRegistrationType: "short_term" })))))).toBe(EX);
  });
  const U: J = { isApartment: true, isUrbanLifeHousingApartment: true, ...auto("2024-06-01") };
  it("C1-18f 가목 도시형 아파트 2016-06-01 · 자동말소 2024-06-01 · 말소 전 유형 미답 → ⑧ 1건 · 400", async () => {
    const o = await run(form(TD, two((id) => rental(id, "A", "2016-06-01", U))));
    expect(o.issues.length).toBeGreaterThanOrEqual(1);
    expect(o.issues.some((i: J) => /말소 전/.test(i.message))).toBe(true);
    expect(o.status).toBe(400);
  });
  it.each([["short_term", EX], ["long_term_general", M3]])("C1-18f 말소 전 유형 %s", async (t, want) => {
    expect(tax(await go(two((id) => rental(id, "A", "2016-06-01", { ...U, terminatedRegistrationType: t }))))).toBe(want);
  });
  // V-C1-03 — 명부 사목 행은 2호 칸이 도시형을 묻지 않아 ④가 그 값을 싣지 않는다. ⑧ · ⑤도 ④가 싣는 값으로 범위를 본다(⑧ = ⑫).
  const SA: J = { rentalCancellationDate: "2026-06-01", hasHalfDutyPeriodMet: true, isApartment: true, isUrbanLifeHousingApartment: true };
  const RA: J = { acquisitionOfficialPrice: "200000000", rentalLandArea: "100", rentalTotalFloorArea: "80", firstSaleContractDate: "2009-01-10" };
  it.each([["가", {}], ["라", RA]])("C1-18g 명부 사목(%s) 아파트 · 화면에 없는 도시형 값 · 말소 전 유형 미답 → ⑧ 0건 · 200 · 2주택 중과", async (b, over) => {
    const o = await run(form(TD, [rental("h1", "G", "2016-06-01", { ...SA, ...over, saMokBaseArticle: b })]));
    expect(o.issues).toEqual([]);
    expect(o.status).toBe(200);
    expect(o.body.houses.find((h: J) => h.rentalType === "G").isUrbanLifeHousingApartment).toBeUndefined();
    expect(tax(o)).toBe(M2);
  });
  it("C1-18g 짝: 명부 사목(가) 3호 선언 — 3호 칸이 도시형을 싣는다 → ⑧ 1건 · 400(같은 칸)", async () => {
    const o = await run(form(TD, [rental("h1", "G", "2016-06-01", {
      ...SA, saMokBaseArticle: "가", isTaxIncentiveRental: true, isTaxIncentiveRentalPurchase: true, taxIncentiveRentalRegistrationType: "long_term_general",
    })]));
    expect(o.issues.map((i: J) => i.message)).toEqual([expect.stringMatching(/^보유 주택 1: 말소 전 민간임대주택 등록 유형/)]);
    expect(o.status).toBe(400);
    expect(Object.keys(o.error?.fieldErrors ?? {})).toEqual(["houses.1.terminatedRegistrationType"]);
  });
});

describe("SR1225-19 · SR1225-20 · SR1225-65 · SR1225-141 말소 고지", () => {
  it("C1-19 의무기간이 끝난 주택을 사목으로 입력 → 3주택 중과 + 고지", async () => {
    const o = await go(g2(), TD, own(ltr("G", "2017-06-01", { saMokBaseArticle: "가", rentalCancellationDate: "2021-06-01", hasHalfDutyPeriodMet: true, terminatedRegistrationType: "short_term" })));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, /사목은 자진말소 후 1년 이내 양도만 정합니다/)).toBe(true);
  });
  it("C1-19 대조: 가목 + 자동말소 2021-06-01 → 배제", async () => {
    expect(tax(await go(g2(), TD, own(ltr("A", "2017-06-01", auto("2021-06-01", { terminatedRegistrationType: "short_term" })))))).toBe(EX);
  });
  it("C1-20 양도 주택 마목 · 재등록 2020-09-15 → 3주택 중과 + 고지", async () => {
    const o = await go(g2(), TD, own(ltr("E", "2020-09-15")));
    expect(tax(o)).toBe(M3);
    expect(hasWarning(o, /자동말소된 뒤 다시 등록한 주택이면 처음 등록일과 자동말소로 입력하세요/)).toBe(true);
  });
  it("C1-20 대조: 가목 2016-06-01 + 자동말소 2020-08-18 → 배제", async () => {
    expect(tax(await go(g2(), TD, own(ltr("A", "2016-06-01", auto("2020-08-18", { terminatedRegistrationType: "short_term" })))))).toBe(EX);
  });
  it("C1-65 양도 주택 가목 + 자진말소 → 3주택 중과 · 「양도 주택」 · 「사목은」 + 사목 안내", async () => {
    const o = await go(g2(), TD, own(ltr("A", "2017-01-01", { isApartment: true, rentalCancelledDate: "2026-06-01", rentalCancellationReason: "voluntary" })));
    expect(tax(o)).toBe(M3);
    const w = warnings(o).join("\n");
    expect(w).not.toMatch(/주택 selling/);
    expect(w).not.toMatch(/사목는/);
    expect(w).toMatch(/양도 주택: 자진말소/);
    expect(w).toMatch(/유형에서 사목을 고르세요/);
  });
  const N: J = { acquisitionOfficialPrice: "160000000", rentalStartOfficialPrice: "240000000", isNationalSizeHousing: true, hasMinimum2Units: true, ...auto("2007-11-20") };
  it("C1-141 나목 2002-11-20 · 의무기간 종료 2007-11-20 → 3주택 중과 + 「적용하지 않았습니다」", async () => {
    const o = await go(two((id) => rental(id, "B", "2002-11-20", N)));
    expect(tax(o)).toBe(M3);
    const w = warnings(o).join("\n");
    expect(w).toMatch(/단서 대상\(가·다·라·마목\)이 아니어서 적용하지 않았습니다/);
    expect(w).not.toMatch(/를 적용했습니다\(서면-2021-법규재산-6391/);
  });
  it("C1-141 대조: 가목 단기 → 배제 · 지금 문장(적용했습니다) 유지", async () => {
    const o = await go(two((id) => rental(id, "A", "2002-11-20", { ...N, terminatedRegistrationType: "short_term" })));
    expect(tax(o)).toBe(EX);
    expect(warnings(o).join("\n")).toMatch(/적용했습니다\(서면-2021-법규재산-6391/);
  });
});

describe("SR1225-68 918 칩 · SR1225-69 부칙 제4조①", () => {
  const CJ = "4311110100"; // 청주 상당구 — 2019-05 미지정(high)
  const b = (acq: string, start: string, code: string, over: J = {}) =>
    [rental("b", "E", start, { acquisitionDate: acq, regionCode: code, region: code === CJ ? "non_capital" : "capital", rentalStartOfficialPrice: "200000000", ...over })];
  it("C1-68 강남 2019-05-02 취득 · 칩 끔 → 배제 + 결격 확인 필요", async () => {
    const o = await go(b("2019-05-02", "2019-06-01", "1168010600"));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, /결격 사유일 수 있습니다/)).toBe(true);
  });
  it("C1-68 청주 상당구(미지정) 2019-05-02 취득 · 칩 켬 → 2주택 중과 + 고지", async () => {
    const o = await go(b("2019-05-02", "2019-06-01", CJ, { isExcluded918Rule: true }));
    expect(tax(o)).toBe(M2);
    expect(hasWarning(o, /지정된 적이 없는 지역으로 조회됩니다/)).toBe(true);
  });
  it("C1-68 강남 2018-05-02 취득 · 칩 켬 → 배제 + 고지(부칙 제4조②1호 종전 규정)", async () => {
    const o = await go(b("2018-05-02", "2018-06-01", "1168010600", { isExcluded918Rule: true }));
    expect(tax(o)).toBe(EX);
    expect(hasWarning(o, /2018년 9월 13일 이전에 취득/)).toBe(true);
  });
  const one = [rental("h1", "A", "2016-06-01", { acquisitionDate: "2015-03-02", isApartment: true, ...auto("2020-08-18", { terminatedRegistrationType: "short_term" }) })];
  it.each([["2020-08-17", false], ["2020-08-18", true], ["2020-10-06", true], ["2020-10-07", false]])("C1-69 양도 %s → 286,950,000 · 고지 %s", async (td, notice) => {
    const o = await go(one, td);
    expect(tax(o)).toBe(286_950_000);
    expect(hasWarning(o, /부칙 제4조 ?①/)).toBe(notice);
  });
});

describe("⑳ 카드 행 — SR1225-01 · SR1225-14 · SR1225-18 · SR1225-21", () => {
  const cardRun = async (td: string, over: J, res: string, n = 2, acq = "2020-01-02") => {
    const o = await run(cardForm(td, over, res, n, acq));
    expect(o.status, JSON.stringify(o.error ?? null).slice(0, 300)).toBe(200);
    return o;
  };
  it("C1-01f ⑳ 카드 도시형 아파트 · 거주 48개월 → ⑳ 성립 29,885,000", async () => {
    const o = await cardRun(TD, { isApartment: true, isUrbanLifeHousingApartment: true }, "48");
    expect(o.r.rentalHousingExceptionDetail?.applied).toBe(true);
    expect(tax(o)).toBe(29_885_000);
  });
  it("C1-14c ⑳ 카드 등록 2027-01-01 · 거주 0 → 3주택 중과", async () => {
    expect(tax(await cardRun(TD, { ...reg("2027-01-01"), rentalMonths: "0" }, "0"))).toBe(M3);
  });
  // 같은 세대 증여 승계 호는 행에 증여자 등록일이 실린다 — 본인 등록일은 rowFor가 카드 원본에서 따로 본다.
  const gift: J = {
    rentalSuccession: "household_gift", decedentRentalMonths: "100",
    donorBusinessRegistrationDate: "2015-01-01", donorRentalRegistrationDate: "2015-01-01", donorRentalRegisteredDate: "2015-01-01",
  };
  it("C1-14d ⑳ 카드 증여 승계 · 본인 등록 2027-01-01 · 거주 0 → 3주택 중과", async () => {
    const o = await cardRun(TD, { ...reg("2027-01-01"), rentalMonths: "0", ...gift }, "0");
    expect(o.issues).toEqual([]);
    expect(tax(o)).toBe(M3);
  });
  it("C1-14d 짝: 증여 승계 · 본인 등록 양도일 당일 2026-12-01 → 배제(10호)", async () => {
    const o = await cardRun(TD, { ...reg("2026-12-01"), rentalMonths: "0", ...gift }, "0");
    expect(o.issues).toEqual([]);
    expect(tax(o)).toBe(369_570_000);
    expect(detail(o).exclusionReasons?.map((r: J) => r.type)).toEqual(["only_one_remaining"]);
  });
  it("C1-18c ⑳ 카드 장기일반 비아파트 자동말소 · 거주 0 · 2026-05-20 → 3주택 중과", async () => {
    const o = await cardRun("2026-05-20", {
      ...reg("2018-06-01"), rentalMonths: "36", rentalAutoTermination: true, registrationCancellationDate: "2021-06-01",
      terminatedRegistrationType: "long_term_general", terminationReason: "auto",
    }, "0");
    expect(tax(o)).toBe(M3);
  });
  it.each([["2020-10-06", 15_300_000], ["2020-10-07", 425_550_000]])("C1-21d ⑳ 카드 아파트 · 양도 %s", async (td, want) => {
    expect(tax(await cardRun(td, { ...reg("2020-07-20"), rentalMonths: "1", isApartment: true }, "60", 1, "2010-01-04"))).toBe(want);
  });
});
