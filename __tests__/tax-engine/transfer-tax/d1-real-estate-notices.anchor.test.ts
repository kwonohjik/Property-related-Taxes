/**
 * D-1 — 2027·2028년 시행 개정 중 이 계산이 반영하지 않는 부동산 규정 고지(세액 불변).
 *  · 조특법 §30의8② 기업승계 사업용 자산 감면 (2028.1.1.~2030.12.31. 양도)
 *  · 조특법 §97의11 매입임대아파트 (감면을 고르지 않은 조정대상지역 과세 주택 · 2027~2028년) + 지특법 §167의7 (2028.1.1. 시행)
 *  · 조특법 §97의12② 현물보상분양권을 가진 세대의 주택 양도
 * 결정 Q-10 — 매입임대아파트는 조정대상지역 과세 주택 전부, 기업승계는 주택이 아닌 건물과 겸용주택의 상가분(주택 부수토지·배율 초과 토지 제외).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { amendment2027Lines, amendment2027Notices, mergeAmendment2027Notices, type Amendment2027Facts } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const calc = (o: Partial<TransferTaxInput>) => {
  const input = baseTransferInput(o);
  return calculateTransferTax(input, loadFallbackTransferRates(input.transferDate));
};
const ids = (r: { lawChangeNotices?: { id: string }[] }) => (r.lawChangeNotices ?? []).map((n) => n.id);

const base = (transferDate: string, o: Partial<TransferTaxInput>): Partial<TransferTaxInput> => ({
  transferPrice: 2_000_000_000, acquisitionPrice: 1_000_000_000, transferDate: D(transferDate), acquisitionDate: D("2005-01-01"),
  residencePeriodMonths: 0, isOneHousehold: false, householdHousingCount: 0, isRegulatedArea: false, ...o,
});
const building = (td: string, o: Partial<TransferTaxInput> = {}) => base(td, { propertyType: "building", ...o });
const land = (td: string, o: Partial<TransferTaxInput> = {}) => base(td, { propertyType: "land", ...o });
const twoHouses = (td: string, o: Partial<TransferTaxInput> = {}): Partial<TransferTaxInput> => ({
  transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: D(td), acquisitionDate: D("2014-01-01"),
  residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 2, isRegulatedArea: true, ...o,
});

describe("N1-1 기업승계 사업용 자산 — 시행일 경계", () => {
  it.each([
    ["2027-12-31", false], ["2028-01-01", true], ["2030-12-31", true], ["2031-01-01", false],
  ])("상가 건물 %s → %s, 산출세액 257,010,000 불변", (td, shown) => {
    const r = calc(building(td));
    expect(ids(r)).toEqual(shown ? ["business_succession"] : []);
    expect(r.calculatedTax).toBe(257_010_000);
  });

  it("문구 — 20% · 경영 연수 × 5천만원 · 시행령 미공포", () => {
    const line = amendment2027Lines(calc(building("2028-06-01")).lawChangeNotices)[0];
    expect(line).toContain("20%");
    expect(line).toContain("경영 연수 × 5천만원");
    expect(line).toContain("조특법 §30의8");
  });

  it("상업용 건물 · 일반건물 종류도 같다", () => {
    for (const propertyType of ["commercial_building", "general_building"] as const)
      expect(ids(calc(base("2028-06-01", { propertyType })))).toContain("business_succession");
  });

  it("건물과 함께 양도한 토지 파트는 싣고, 단독 토지 · 주택 부수토지 · 배율 초과 토지는 싣지 않는다", () => {
    expect(ids(calc(land("2028-06-01", { lawChangeNoticeFacts: { partOfBuildingSale: true } })))).toContain("business_succession");
    expect(ids(calc(land("2028-06-01")))).not.toContain("business_succession");
    for (const o of [
      { landNature: "appurtenant_to_housing" as const },
      { oneHouseUnitRole: "appurtenant_land" as const },
      { oneHouseUnitRole: "appurtenant_excess" as const },
    ])
      expect(ids(calc(land("2028-06-01", { lawChangeNoticeFacts: { partOfBuildingSale: true }, ...o })))).not.toContain("business_succession");
    expect(ids(calc(land("2028-06-01", { lawChangeNoticeFacts: { partOfBuildingSale: true, businessAsset: false } })))).not.toContain("business_succession");
  });

  it("주택 · 양도차손 · 미등기에는 싣지 않는다", () => {
    expect(ids(calc(twoHouses("2028-06-01")))).not.toContain("business_succession");
    expect(ids(calc(building("2028-06-01", { acquisitionPrice: 2_100_000_000 })))).not.toContain("business_succession");
    expect(ids(calc(building("2028-06-01", { isUnregistered: true })))).not.toContain("business_succession");
  });
});

describe("N1-2 매입임대아파트 — 감면을 고르지 않은 조정대상지역 과세 주택", () => {
  it.each([
    ["2026-11-30", false], ["2027-01-01", true], ["2028-12-31", true], ["2029-01-01", false],
  ])("%s → %s, 산출세액 272,560,000 불변", (td, shown) => {
    const r = calc(twoHouses(td));
    expect(ids(r).includes("purchased_rental_apartment")).toBe(shown);
    expect(r.calculatedTax).toBe(272_560_000);
  });

  it("지특법 §167의7 문장은 2028.1.1. 이후 양도에만 붙는다", () => {
    const text = (td: string) => calc(twoHouses(td)).lawChangeNotices!.find((n) => n.id === "purchased_rental_apartment")!;
    expect(text("2027-12-31").text).not.toContain("지방소득세");
    expect(text("2027-12-31").legalBasis).toBe("조특법 §97의11");
    expect(text("2028-01-01").text).toContain("1%p");
    expect(text("2028-01-01").legalBasis).toContain("지방세특례제한법 §167의7");
    expect(text("2027-06-01").text).toContain("도시형 생활주택 제외");
  });

  it("감면(§97의3)을 고른 결과의 문구에도 2028년부터 §167의7이 붙는다", () => {
    const facts = (td: string): Amendment2027Facts => ({
      transferDate: D(td), assetClass: "housing", isFullyExempt: false, isOneHouse: false, isMultiHouseSurchargeApplied: false,
      isNonBusinessLand: false, isUnregistered: false, longTermRentalRelief: "97_3",
    });
    const text = (td: string) => amendment2027Notices(facts(td)).find((n) => n.id === "purchased_rental_apartment_97_3")!.text;
    expect(text("2027-12-31")).not.toContain("지방소득세");
    expect(text("2028-01-01")).toContain("지방소득세");
  });

  it("조정대상지역이 아니거나 전액 비과세면 싣지 않고, 과세되는 1주택(12억 초과)은 싣는다", () => {
    expect(ids(calc(twoHouses("2027-06-01", { isRegulatedArea: false })))).not.toContain("purchased_rental_apartment");
    const one = { householdHousingCount: 1, residencePeriodMonths: 60 };
    expect(ids(calc(twoHouses("2027-06-01", one)))).not.toContain("purchased_rental_apartment");
    expect(ids(calc(twoHouses("2027-06-01", { ...one, transferPrice: 2_000_000_000 })))).toContain("purchased_rental_apartment");
  });
});

describe("N1-3 현물보상분양권을 가진 세대의 주택 양도", () => {
  const right = (acq: string) => [{ id: "r1", type: "presale_right" as const, acquisitionDate: D(acq), region: "capital" as const }];
  const house = (td: string, o: Partial<TransferTaxInput> = {}): Partial<TransferTaxInput> => ({
    transferPrice: 1_000_000_000, acquisitionPrice: 600_000_000, transferDate: D(td), acquisitionDate: D("2023-01-01"),
    residencePeriodMonths: 48, isOneHousehold: true, householdHousingCount: 1, isRegulatedArea: true, regionCode: "1168010100",
    presaleRights: right("2022-01-01"), ...o,
  });

  it("2027-01-01부터 싣고 2026-12-31에는 싣지 않는다", () => {
    expect(ids(calc(house("2026-12-31")))).not.toContain("compensation_presale_right");
    const r = calc(house("2027-06-01"));
    expect(ids(r)).toContain("compensation_presale_right");
    expect(r.calculatedTax).toBe(212_560_000);
    expect(amendment2027Lines(r.lawChangeNotices).join("\n")).toContain("시행기간 중 거주");
  });

  it("분양권이 없거나 2021년 전 취득 분양권 · 조합원입주권만 있으면 싣지 않는다", () => {
    expect(ids(calc(house("2027-06-01", { presaleRights: [] })))).not.toContain("compensation_presale_right");
    expect(ids(calc(house("2027-06-01", { presaleRights: right("2020-12-31") })))).not.toContain("compensation_presale_right");
    expect(ids(calc(house("2027-06-01", { presaleRights: [{ ...right("2022-01-01")[0], type: "redevelopment_right" }] })))).not.toContain("compensation_presale_right");
  });
});

describe("N1-4 합산 — 자산 순서와 무관하게 서로 다른 문구가 모두 남는다", () => {
  const facts = (o: Partial<Amendment2027Facts>): Amendment2027Facts => ({
    transferDate: D("2027-06-01"), assetClass: "housing", isFullyExempt: false, isOneHouse: false, isMultiHouseSurchargeApplied: false,
    isNonBusinessLand: false, isUnregistered: false, isRegulatedArea: true, ...o,
  });
  const merged = (...list: Partial<Amendment2027Facts>[]) =>
    mergeAmendment2027Notices(list.map((o) => amendment2027Notices(facts(o))))!.map((n) => n.text);
  const textsOf = (o: Partial<Amendment2027Facts>) => amendment2027Notices(facts(o)).map((n) => n.text);

  it.each([
    ["감면 미선택 + §97의3", {}, { longTermRentalRelief: "97_3" as const }],
    ["감면 미선택 + §97의4", {}, { longTermRentalRelief: "97_4" as const }],
    ["§97의3 + §97의4", { longTermRentalRelief: "97_3" as const }, { longTermRentalRelief: "97_4" as const }],
    ["보유 세대 + 분양권 양도", { holdsPresaleRight: true }, { assetClass: "presale_right" as const }],
  ])("%s", (_, a, b) => {
    const expected = new Set([...textsOf(a), ...textsOf(b)]);
    for (const list of [merged(a, b), merged(b, a)]) expect(new Set(list)).toEqual(expected);
  });

  it("특례 기간 중 공제는 장기거주 소득공제로 적는다", () => {
    const general = amendment2027Notices(facts({})).find((n) => n.id === "purchased_rental_apartment")!;
    expect(general.text).toContain("장기거주 소득공제(소득세법 §95②)를 적용");
    expect(general.text).not.toContain("보유기간 공제");
  });
});
