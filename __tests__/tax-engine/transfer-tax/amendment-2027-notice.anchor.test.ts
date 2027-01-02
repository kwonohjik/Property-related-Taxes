/**
 * 2026.12.22. 공포 개정세법 「개정 미반영」 고지 — 발동 경계와 **세액 불변** (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * 세액 기대값은 개정 전 규정의 현행값이다(계획서 §4 매트릭스 「현행」 열). 이 PR은 고지만 하고 세액을 바꾸지 않는다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { amendment2027Lines, amendment2027Notices, isAffectedByAmendment2027, stockAmendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Facts } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { calcMixedUseTransferTaxIdN as calcMixedUseTransferTax } from "../_helpers/mixed-use-identity-std";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { baseTransferInput } from "../_helpers/mock-rates";
import { mixedUseCase14, mixedUseExcessLand, mixedUseLowHousingPrice } from "../_helpers/mixed-use-fixture";

const D = (s: string) => new Date(s);
const calc = (o: Partial<TransferTaxInput>) => {
  const input = baseTransferInput(o);
  return calculateTransferTax(input, loadFallbackTransferRates(input.transferDate));
};
const ids = (r: { lawChangeNotices?: { id: string }[] }) => (r.lawChangeNotices ?? []).map((n) => n.id);

/** 계획서 B-1 — 1주택 20억/10억, 보유 12년·거주 10년 */
const oneHouse = (transferDate: string, o: Partial<TransferTaxInput> = {}): Partial<TransferTaxInput> => ({
  transferPrice: 2_000_000_000, acquisitionPrice: 1_000_000_000, transferDate: D(transferDate), acquisitionDate: D("2014-12-01"),
  residencePeriodMonths: 120, isOneHousehold: true, householdHousingCount: 1, isRegulatedArea: false, ...o,
});
/** 계획서 S-1 — 조정대상지역 2주택 10억/5억 */
const twoHouses = (transferDate: string, o: Partial<TransferTaxInput> = {}): Partial<TransferTaxInput> => ({
  transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: D(transferDate), acquisitionDate: D("2014-01-01"),
  residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 2, isRegulatedArea: true, ...o,
});
const land = (transferDate: string, o: Partial<TransferTaxInput> = {}): Partial<TransferTaxInput> => ({
  propertyType: "land", transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: D(transferDate), acquisitionDate: D("2014-01-01"),
  residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 0, isRegulatedArea: false, ...o,
});

describe("단건 — 발동 경계", () => {
  it("장기거주 1주택: 2026-12-31 없음 → 2027-01-01 기본공제 고지, 세액은 같다(12,840,000)", () => {
    const before = calc(oneHouse("2026-12-31"));
    const after = calc(oneHouse("2027-01-01"));
    expect(before.lawChangeNotices).toBeUndefined();
    expect(ids(after)).toEqual(["basic_deduction", "capital_area_relocation"]);
    expect(before.calculatedTax).toBe(12_840_000);
    expect(after.calculatedTax).toBe(12_840_000);
  });
  it("거주 119개월·양도가액 30억 1원은 기본공제 고지 대상이 아니다", () => {
    expect(ids(calc(oneHouse("2027-06-01", { residencePeriodMonths: 119 })))).not.toContain("basic_deduction");
    expect(ids(calc(oneHouse("2027-06-01", { transferPrice: 3_000_000_000 })))).toContain("basic_deduction");
    expect(ids(calc(oneHouse("2027-06-01", { transferPrice: 3_000_000_001 })))).not.toContain("basic_deduction");
  });
  it("전액 비과세면 고지하지 않는다", () => {
    const r = calc(oneHouse("2027-06-01", { transferPrice: 1_100_000_000 }));
    expect(r.isExempt).toBe(true);
    expect(r.lawChangeNotices).toBeUndefined();
  });
  it("수도권 밖 주택이면 수도권 이주 감면을 고지하지 않는다", () => {
    expect(ids(calc(oneHouse("2027-06-01", { regionCode: "2611010100" })))).toEqual(["basic_deduction"]);
  });
  it("다주택 중과: 2026-05-09(유예)·2029 없음, 2026-11-30 부칙, 2027·2028 완화 — 세액 272,560,000 불변", () => {
    expect(ids(calc(twoHouses("2026-05-09")))).toEqual([]);
    expect(ids(calc(twoHouses("2026-11-30")))).toEqual(["surcharge_relief"]);
    expect(ids(calc(twoHouses("2027-06-01")))).toEqual(["surcharge_relief", "purchased_rental_apartment"]);
    expect(ids(calc(twoHouses("2028-06-01")))).toEqual(["surcharge_relief", "purchased_rental_apartment"]);
    expect(ids(calc(twoHouses("2029-06-01")))).toEqual([]);
    for (const d of ["2026-11-30", "2027-06-01", "2028-06-01", "2029-06-01"]) expect(calc(twoHouses(d)).calculatedTax).toBe(272_560_000);
  });
  it("가산율은 연도별로 적는다", () => {
    const text = (d: string) => amendment2027Lines(calc(twoHouses(d)).lawChangeNotices)[0];
    expect(text("2027-06-01")).toContain("2주택 5%p·3주택 이상 10%p");
    expect(text("2028-06-01")).toContain("2주택 10%p·3주택 이상 15%p");
  });
  it("토지: 공공매입임대 감면은 반영했으므로(PR-7) 미반영 고지가 없다", () => {
    for (const d of ["2026-08-13", "2027-06-01", "2028-12-31"]) expect(ids(calc(land(d)))).toEqual([]);
  });
  it("비사업용 토지: +20%p · 공제 배제는 반영 — 2028-01-01부터 지정지역 확인만 안내한다", () => {
    const at = (d: string) => calc(land(d, { isNonBusinessLand: true }));
    expect(ids(at("2027-12-31"))).toEqual([]);
    expect(ids(at("2028-01-01"))).toEqual(["nbl_designated_area"]);
    // 2027-12-31: 5억 − 표1 28% − 250만 = 3억5,750만 × 50% − 25,940,000 / 2028-01-01: 4억9,750만 × 60% − 25,940,000
    expect([at("2027-12-31").calculatedTax, at("2028-01-01").calculatedTax]).toEqual([152_810_000, 272_560_000]);
  });
  it("상가 건물은 2028년부터 기업승계 고지만 있다", () => {
    expect(calc(land("2027-06-01", { propertyType: "building" })).lawChangeNotices).toBeUndefined();
    expect(ids(calc(land("2028-06-01", { propertyType: "building" })))).toEqual(["business_succession"]);
  });
  it("주택 공제 개편: 중과가 아닌 주택만 2028-01-01부터, 문구는 2028·2029가 다르다", () => {
    const at = (d: string) => calc(twoHouses(d, { isRegulatedArea: false }));
    expect(ids(at("2027-12-31"))).toEqual([]);
    expect(ids(at("2028-01-01"))).toEqual(["long_residence_deduction"]);
    expect(at("2028-01-01").lawChangeNotices![0].text).toContain("각각 20억원");
    expect(at("2029-01-01").lawChangeNotices![0].text).toContain("각각 10억원");
  });
});

describe("고지하지 않아야 하는 사실 조합 (독립 검토 지적)", () => {
  it("1주택 + 분양권, 1세대 아님, 비거주자 — 1세대1주택 항목 없음", () => {
    const right = [{ id: "r1", type: "presale_right" as const, acquisitionDate: D("2022-01-01"), region: "non_capital" as const }];
    const oneHouseIds = (o: Partial<TransferTaxInput>) => ids(calc(oneHouse("2027-06-01", o))).filter((i) => i === "basic_deduction" || i === "capital_area_relocation");
    expect(oneHouseIds({})).toHaveLength(2);
    expect(oneHouseIds({ presaleRights: right as unknown as TransferTaxInput["presaleRights"] })).toEqual([]);
    expect(oneHouseIds({ isOneHousehold: false })).toEqual([]);
    expect(oneHouseIds({ transferorNonResidentAtTransfer: true })).toEqual([]);
  });
  it("미등기 — 70% 단일세율이라 아무 항목도 없다", () => {
    expect(ids(calc(twoHouses("2027-06-01", { isUnregistered: true })))).toEqual([]);
    expect(ids(calc(land("2028-06-01", { isUnregistered: true, isNonBusinessLand: true })))).toEqual([]);
  });
  it("건물·주택에 딸린 토지 카드 — 공공매입임대 토지 고지 없음, 비사업용 고지는 유지", () => {
    for (const o of [{ lawChangeNoticeFacts: { partOfBuildingSale: true as const } }, { landNature: "appurtenant_to_housing" as const }, { oneHouseUnitRole: "appurtenant_excess" as const }])
      expect(ids(calc(land("2027-06-01", o)))).toEqual([]);
    expect(ids(calc(land("2028-06-01", { lawChangeNoticeFacts: { partOfBuildingSale: true }, isNonBusinessLand: true })))).toEqual(["business_succession", "nbl_designated_area"]);
  });
  it("2009.3.16.~2012.12.31. 취득 비사업용 토지 — 가산율은 배제돼도 공제는 배제한다", () => {
    const r = calc(land("2028-06-01", { isNonBusinessLand: true, acquisitionDate: D("2010-06-01") }));
    expect(r.nblSurchargeExcluded).toBe(true);
    expect(r.longTermHoldingDeduction).toBe(0);
    expect(ids(r)).toEqual(["nbl_designated_area"]);
  });
  it("주택 공제 개편이 닿지 않는 자산 — 보유 3년 미만·위기취득 중과주택·승계 입주권·토지 출자 입주권", () => {
    const has = (o: Partial<TransferTaxInput>) => ids(calc(o)).includes("long_residence_deduction");
    expect(has(twoHouses("2028-06-01", { isRegulatedArea: false }))).toBe(true);
    expect(has(twoHouses("2028-06-01", { isRegulatedArea: false, acquisitionDate: D("2026-06-01") }))).toBe(false);
    expect(has(twoHouses("2028-06-01", { acquisitionDate: D("2010-06-01") }))).toBe(false);
    const right = { propertyType: "right_to_move_in" as const, isRegulatedArea: false };
    expect(has(twoHouses("2028-06-01", { ...right, isSuccessorRightToMoveIn: true }))).toBe(false);
  });
  it("단건 양도차손 — 없음", () => {
    expect(ids(calc(oneHouse("2028-06-01", { acquisitionPrice: 2_500_000_000 })))).toEqual([]);
    expect(ids(calc(twoHouses("2027-06-01", { acquisitionPrice: 1_500_000_000 })))).toEqual([]);
  });
});

describe("집계(다건·일괄 공용) — 자산별 고지를 한 번씩만 합친다", () => {
  const agg = (transferDate: string) =>
    calculateTransferTaxAggregate(
      {
        taxYear: D(transferDate).getUTCFullYear(),
        properties: [twoHouses(transferDate), twoHouses(transferDate), land(transferDate, { isNonBusinessLand: true })].map((o, i) => ({
          ...baseTransferInput(o), propertyId: `p${i}`, propertyLabel: `양도 ${i + 1}번`,
        })),
        annualBasicDeductionUsed: 0, basicDeductionAllocation: "FIRST", priorReductionUsage: [],
      } as unknown as AggregateTransferInput,
      loadFallbackTransferRates(D(transferDate)),
    );
  it("2028년 — 같은 항목은 하나", () => expect(ids(agg("2028-06-01"))).toEqual(["surcharge_relief", "purchased_rental_apartment", "nbl_designated_area"]));
  it("2025년 — 키가 없다", () => expect("lawChangeNotices" in agg("2025-06-01")).toBe(false));
});

describe("겸용주택", () => {
  const run = (a: MixedUseAssetInput, d = "2028-06-01", price = 2_300_000_000) =>
    calcMixedUseTransferTax(price, D(d), { isOneHouseExempt: true, ...a }, loadFallbackTransferRates(D(d)));
  it("과세 주택분 — 2027년 기본공제·이주, 2028년 공제 개편", () => {
    const longResidence = { actualOneHouse: true, residenceMonths: 300 };
    expect(ids(run({ ...mixedUseCase14(), longResidence }, "2027-06-01", 4_000_000_000))).toEqual(["basic_deduction", "capital_area_relocation"]);
    expect(ids(run(mixedUseCase14(), "2028-06-01", 4_000_000_000))).toContain("long_residence_deduction");
  });
  it("주택분이 비과세면 주택 항목은 없다", () => {
    const r = run(mixedUseLowHousingPrice());
    expect(r.housingPart.isExempt).toBe(true);
    expect(ids(r)).toEqual(["business_succession"]); // 상가분(D-1)
  });
  it("배율 초과 부수토지 — 비사업용 고지", () => {
    const r = run(mixedUseExcessLand());
    expect(r.nonBusinessLandPart).not.toBeNull();
    expect(ids(r)).toContain("nbl_designated_area");
  });
});

describe("leaf", () => {
  const base: Amendment2027Facts = {
    transferDate: D("2027-06-01"), assetClass: "housing", isFullyExempt: false, isOneHouse: false,
    isMultiHouseSurchargeApplied: false, isNonBusinessLand: false, isUnregistered: false,
  };
  const of = (o: Partial<Amendment2027Facts>) => amendment2027Notices({ ...base, ...o }).map((n) => n.id);
  it("지방소득세 감면 고지 — 계산에 반영했으므로 머리표는 「개정 미반영」이 아니라 「확인 필요」다", () => {
    const [line] = amendment2027Lines(amendment2027Notices({ ...base, transferDate: D("2030-01-01"), hasTaxCreditReduction: true }));
    expect(line.startsWith("[확인 필요] ")).toBe(true);
  });
  it("감면·장기임대·분양권·용도변경", () => {
    // 지특법 §167의2는 2029.12.31. 양도분까지 — 다음 날부터 고지한다
    expect(of({ hasTaxCreditReduction: true, transferDate: D("2030-01-01") })).toContain("local_tax_reduction");
    expect(of({ hasTaxCreditReduction: true, transferDate: D("2029-12-31") })).not.toContain("local_tax_reduction");
    expect(of({ hasTaxCreditReduction: true })).toEqual([]);
    expect(of({ longTermRentalRelief: "97_3" })).toEqual(["purchased_rental_apartment_97_3"]);
    expect(of({ assetClass: "presale_right" })).toEqual(["compensation_presale_right_asset"]);
    expect(of({ assetClass: "other", usageConversion: "house_to_non_house" })).toEqual([]);
    expect(of({ assetClass: "other", usageConversion: "house_to_non_house", transferDate: D("2028-01-01") })).toEqual(["usage_conversion"]);
  });
  it("장기임대 — §97의4만 고르면 §97의3 특례 변경을 말하지 않는다", () => {
    const text = (longTermRentalRelief: "97_3" | "97_4") => amendment2027Notices({ ...base, longTermRentalRelief })[0].text;
    expect(text("97_3")).toContain("임대기간분 공제율이 30%");
    expect(text("97_4")).not.toContain("30%");
  });
  it("용도변경 — 방향마다 근거 조문이 다르다", () => {
    const basis = (usageConversion: "house_to_non_house" | "non_house_to_house") =>
      amendment2027Notices({ ...base, assetClass: "other", usageConversion, transferDate: D("2028-01-01") })[0].legalBasis;
    expect(basis("house_to_non_house")).toBe("소득세법 §95 ⑪");
    expect(basis("non_house_to_house")).toBe("소득세법 §95 ⑩");
  });
  it("주식 — 국내주식은 2027년부터, 9호 주식 가산율은 반영해 고지하지 않는다", () => {
    const s = (d: string, isDomesticStock: boolean, isNonBusinessLandStock: boolean) =>
      stockAmendment2027Notices({ transferDate: D(d), isDomesticStock, isNonBusinessLandStock }).map((n) => n.id);
    expect(s("2026-12-31", true, false)).toEqual([]);
    expect(s("2027-01-01", true, false)).toEqual(["treasury_stock", "exit_tax_reentry"]);
    expect(s("2027-12-31", false, true)).toEqual([]);
    expect(s("2028-01-01", false, true)).toEqual([]);
  });
  it("재계산 안내 대상 — 2027년 이후 양도 또는 2026-05-10 이후 중과", () => {
    expect(isAffectedByAmendment2027(D("2025-06-01"), true)).toBe(false);
    expect(isAffectedByAmendment2027(D("2026-05-09"), true)).toBe(false);
    expect(isAffectedByAmendment2027(D("2026-05-10"), true)).toBe(true);
    expect(isAffectedByAmendment2027(D("2026-12-31"), false)).toBe(false);
    expect(isAffectedByAmendment2027(D("2027-01-01"), false)).toBe(true);
  });
  it("모든 문구에 유리·불리·절감 표현이 없다", () => {
    const all = [
      ...["2026-11-30", "2027-06-01", "2028-06-01", "2029-06-01"].flatMap((d) => [
        ...amendment2027Notices({ ...base, transferDate: D(d), isOneHouse: true, residenceMonths: 120, isMultiHouseSurchargeApplied: true, hasTaxCreditReduction: true, longTermRentalRelief: "97_3", usageConversion: "house_to_non_house", isNonBusinessLand: true }),
        ...amendment2027Notices({ ...base, transferDate: D(d), assetClass: "land" }),
        ...amendment2027Notices({ ...base, transferDate: D(d), assetClass: "presale_right" }),
        ...stockAmendment2027Notices({ transferDate: D(d), isDomesticStock: true, isNonBusinessLandStock: true }),
      ]),
    ];
    expect(all.length).toBeGreaterThan(20);
    for (const n of all) expect(n.text).not.toMatch(/유리|불리|절감|절세/);
  });
});
