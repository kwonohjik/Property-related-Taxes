/**
 * 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 화면 입력 —
 * 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑫ 통과 격자 · 엔진 결과
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §4·§7·§8 · D-9·D-10·D-11)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { hasRegionCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { effectiveRegionCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { POPULATION_DECLINE_AREA_CODES } from "@/lib/tax-engine/data/population-decline-areas";
import { POPULATION_INTEREST_AREA_CODES } from "@/lib/tax-engine/data/population-decline-areas";
import { expandSigunguAliases } from "@/lib/geo/sigungu-code-alias";
import { lookupSigungu } from "@/lib/korean-law/sigungu-codes";
import { localReductionNames } from "@/lib/calc/acquisition-local-reduction-fields";
import { ordinanceRateOf } from "@/lib/calc/acquisition-local-reduction-fields";
import { popDeclineAreaLine } from "@/lib/calc/acquisition-local-reduction-fields";
import { popDeclineFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { regionCodeFromPnu } from "@/lib/calc/acquisition-local-reduction-fields";
import { ruralAreaLine } from "@/lib/calc/acquisition-local-reduction-fields";
import { ruralHousingFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { unsoldAptCheckLines } from "@/lib/calc/acquisition-local-reduction-fields";
import { unsoldAptFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { vacantHouseFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { vacantPeriodPreview } from "@/lib/calc/acquisition-local-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 시군구 코드 시료 — 고성군(수도권 밖 인구감소지역) · 경주시(수도권 밖) · 수원(수도권) · 연천군(수도권 접경) */
const SGG = { decline: "51820", nonCapital: "47130", capital: "41110", capitalBorder: "41800" };

/** PD-1 — 2026-06-01 개인 · 주택 84㎡ 매매 2억 · 1주택(취득 후) · 인구감소지역 · 무주택 */
const pd = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "200000000", balancePaymentDate: "2026-06-01", areaSqm: "84", natHousingKind: "collective", houseCountAfter: "1",
  regionCode: SGG.decline, isPopDeclineReduction: true, popDeclineHousehold: "no_house",
  ...p,
});
/** UA-1 — 분양 4억 84㎡ · 경주 · 2026-06-01 */
const ua = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "400000000", balancePaymentDate: "2026-06-01", areaSqm: "84", natHousingKind: "collective", houseCountAfter: "1",
  regionCode: SGG.nonCapital, isUnsoldAptReduction: true, unsoldAptIsApartment: true, unsoldAptConfirmed: true,
  unsoldAptFirstFromBuilder: true, unsoldAptOccupiedUnderYear: true,
  ...p,
});
/** RH-1 — 주택 신축 120㎡ 공사비 1억 · 사용승인 2026-06-01 · 과밀 아님 */
const rh = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "new_construction", acquiredBy: "individual",
  constructionCost: "100000000", usageApprovalDate: "2026-06-01", areaSqm: "120", ruralHousingGrossArea: "120", houseCountAfter: "1",
  isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingOvercrowded: "no",
  ...p,
});
/** VH-1 — 주택 신축 공사비 2억 100㎡ · 사용승인 2027-06-01 · 철거 2026-03-10 */
const vh = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "new_construction", acquiredBy: "individual",
  constructionCost: "200000000", usageApprovalDate: "2027-06-01", areaSqm: "100", houseCountAfter: "1",
  isVacantHouseReduction: true, vacantHouseConfirmed: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseMultiUnit: "no",
  ...p,
});

const KEYS = /^(is(PopDecline|UnsoldApt|RuralHousing|VacantHouse)Reduction|popDecline|unsoldApt|ruralHousing|vacantHouse|regionCode)/;
const keys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => KEYS.test(k)).sort();
const parse = (f: FormState) => {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success).toBe(true);
  return { body, data: (parsed.success ? parsed.data : {}) as Record<string, unknown> };
};
const engineOf = (f: FormState) => calcAcquisitionTax(parse(f).data as unknown as AcquisitionTaxInput);

describe("술어 격자 — 카드 노출 (원인 × 취득자 × 물건)", () => {
  const grid: [string, Partial<FormState>, boolean, boolean, boolean, boolean][] = [
    // 이름, 변경, §75의5, §33의3, §16, §75의6
    ["개인 주택 매매", {}, true, true, false, false],
    ["공매·경매", { acquisitionCause: "auction" }, true, false, false, false],
    ["교환", { acquisitionCause: "exchange" }, true, false, false, false],
    ["신축", { acquisitionCause: "new_construction" }, true, false, true, true],
    ["증축", { acquisitionCause: "extension" }, false, false, true, false],
    ["개축", { acquisitionCause: "reconstruction" }, false, false, true, false],
    ["증여", { acquisitionCause: "gift" }, false, false, false, false],
    ["부담부증여", { acquisitionCause: "burdened_gift" }, false, false, false, false],
    ["상속", { acquisitionCause: "inheritance" }, false, false, false, false],
    ["법인 매매", { acquiredBy: "corporation" }, false, false, false, false],
    ["법인 신축", { acquiredBy: "corporation", acquisitionCause: "new_construction" }, false, false, false, true],
    // AF-24 — §75의6①은 취득자 제한 문언이 없다(엔진도 취득자를 보지 않는다) → 비영리법인도 카드가 보인다
    ["비영리법인 신축", { acquiredBy: "nonprofit", acquisitionCause: "new_construction" }, false, false, false, true],
    ["비영리법인 건물 신축", { acquiredBy: "nonprofit", propertyType: "building", acquisitionCause: "new_construction" }, false, false, false, true],
    ["국가·지자체 신축", { acquiredBy: "government", acquisitionCause: "new_construction" }, false, false, false, false],
    ["토지 매매", { propertyType: "land" }, false, false, false, false],
    ["건물 신축", { propertyType: "building", acquisitionCause: "new_construction" }, false, false, false, true],
    ["건물 매매", { propertyType: "building" }, false, false, false, false],
  ];
  it.each(grid)("%s", (_n, p, pop, unsold, rural, vacant) => {
    const f = { ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", ...p } as FormState;
    expect([popDeclineFlags(f).visible, unsoldAptFlags(f).visible, ruralHousingFlags(f).visible, vacantHouseFlags(f).visible]).toEqual([pop, unsold, rural, vacant]);
  });
  it("범위 — §75의5 2025.1.1.~2028.12.31. · §33의3 2025.12.31.~2026.12.31. · §16 2019.1.1.~2027.12.31.", () => {
    const at = (d: string, p: Partial<FormState> = {}) => pd({ balancePaymentDate: d, ...p });
    expect(popDeclineFlags(at("2024-12-31")).outOfRange).toBe(true);
    expect(popDeclineFlags(at("2025-01-01")).on).toBe(true);
    expect(popDeclineFlags(at("2028-12-31")).on).toBe(true);
    expect(popDeclineFlags(at("2029-01-01")).outOfRange).toBe(true);
    expect(unsoldAptFlags(ua({ balancePaymentDate: "2025-12-30" })).outOfRange).toBe(true);
    expect(unsoldAptFlags(ua({ balancePaymentDate: "2025-12-31" })).on).toBe(true);
    expect(unsoldAptFlags(ua({ balancePaymentDate: "2026-12-31" })).on).toBe(true);
    expect(unsoldAptFlags(ua({ balancePaymentDate: "2027-01-01" })).outOfRange).toBe(true);
    expect(ruralHousingFlags(rh({ usageApprovalDate: "2018-12-31" })).outOfRange).toBe(true);
    expect(ruralHousingFlags(rh({ usageApprovalDate: "2019-01-01" })).residentAtAcq).toBe(true);
    expect(ruralHousingFlags(rh({ usageApprovalDate: "2021-12-31" })).residentAtAcq).toBe(true);
    expect(ruralHousingFlags(rh({ usageApprovalDate: "2022-01-01" })).residentAtAcq).toBe(false);
    expect(ruralHousingFlags(rh({ usageApprovalDate: "2027-12-31" })).on).toBe(true);
    expect(ruralHousingFlags(rh({ usageApprovalDate: "2028-01-01" })).outOfRange).toBe(true);
  });
  it("조건부 칸 — 1주택일 때만 같은 시·군·구 · 증축일 때만 기존 연면적 · 과밀 예일 때만 1년 거주 · 공동주택 예일 때만 모든 세대", () => {
    expect(popDeclineFlags(pd({ popDeclineHousehold: "one_house" })).existingSame).toBe(true);
    expect(popDeclineFlags(pd()).existingSame).toBe(false);
    expect(ruralHousingFlags(rh({ acquisitionCause: "extension" })).existingArea).toBe(true);
    expect(ruralHousingFlags(rh()).existingArea).toBe(false);
    expect(ruralHousingFlags(rh({ ruralHousingOvercrowded: "yes" })).resided1Year).toBe(true);
    expect(ruralHousingFlags(rh()).resided1Year).toBe(false);
    expect(vacantHouseFlags(vh({ vacantHouseMultiUnit: "yes" })).allUnits).toBe(true);
    expect(vacantHouseFlags(vh()).allUnits).toBe(false);
  });
});

describe("④ 변환 — 카드가 보이고 켜진 경우만 · 숨은 칸·꺼진 카드는 키가 없다", () => {
  it("PD-1 — 토글·세대·시군구 코드가 실리고 한 줄도 남지 않는 키가 없다", () => {
    const { body } = parse(pd());
    expect(body).toMatchObject({ isPopDeclineReduction: true, popDeclineHousehold: "no_house", regionCode: SGG.decline });
    expect(keys(body)).toEqual(["isPopDeclineReduction", "popDeclineHousehold", "regionCode"]);
  });
  it("1주택 + 같은 시·군·구 응답 — yes/no가 boolean으로 실린다 · 무주택으로 바꾸면 사라진다", () => {
    expect(parse(pd({ popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "no" })).body).toMatchObject({ popDeclineExistingSameSigungu: false });
    expect(parse(pd({ popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "yes" })).body).toMatchObject({ popDeclineExistingSameSigungu: true });
    expect(buildAcquisitionTaxBody(pd({ popDeclineExistingSameSigungu: "yes" }))).not.toHaveProperty("popDeclineExistingSameSigungu");
  });
  it("조례 — 토글 ON + 율(%)만 비율로 실린다 · 토글 OFF·빈칸·범위 밖은 싣지 않는다", () => {
    expect(buildAcquisitionTaxBody(pd({ popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "15" }))).toMatchObject({ popDeclineOrdinanceRate: 0.15 });
    expect(buildAcquisitionTaxBody(pd({ popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "0" }))).toMatchObject({ popDeclineOrdinanceRate: 0 });
    for (const rate of ["", "26", "-1", "abc"]) {
      expect(buildAcquisitionTaxBody(pd({ popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: rate }))).not.toHaveProperty("popDeclineOrdinanceRate");
    }
    expect(buildAcquisitionTaxBody(pd({ popDeclineOrdinanceOn: false, popDeclineOrdinanceRate: "15" }))).not.toHaveProperty("popDeclineOrdinanceRate");
    expect(ordinanceRateOf(true, "12.5")).toBe(0.125);
    expect(ordinanceRateOf(true, "25")).toBe(0.25);
  });
  it("PD-3 — 원인을 증여·상속·법인으로 바꾸면 카드 키와 시군구 코드가 모두 사라진다", () => {
    expect(keys(buildAcquisitionTaxBody(pd({ acquisitionCause: "gift", contractDate: "2026-06-01" })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(pd({ acquisitionCause: "inheritance" })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(pd({ acquiredBy: "corporation" })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(pd({ propertyType: "land" })))).toEqual([]);
  });
  it("토글 OFF → 키 없음 · 범위 밖 취득일 → 키 없음 · 시군구 코드는 §75의5·§33의3 카드가 켜졌을 때만", () => {
    expect(keys(buildAcquisitionTaxBody(pd({ isPopDeclineReduction: false })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(pd({ balancePaymentDate: "2029-01-01" })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(rh({ regionCode: SGG.decline })))).not.toContain("regionCode");
    expect(keys(buildAcquisitionTaxBody(vh({ regionCode: SGG.decline })))).not.toContain("regionCode");
  });
  it("UA-1 — 네 확인이 boolean으로 · 시군구 코드 · 전용면적이 실린다", () => {
    expect(parse(ua()).body).toMatchObject({
      isUnsoldAptReduction: true, unsoldAptIsApartment: true, unsoldAptConfirmed: true, unsoldAptFirstFromBuilder: true,
      unsoldAptOccupiedUnderYear: true, regionCode: SGG.nonCapital, areaSqm: 84,
    });
    expect(keys(buildAcquisitionTaxBody(ua({ acquisitionCause: "auction" })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(ua({ balancePaymentDate: "2027-01-01" })))).toEqual([]);
  });
  it("RH — 증축일 때만 기존 연면적 · 과밀 예일 때만 1년 거주 · 2019~2021만 취득일 거주", () => {
    expect(buildAcquisitionTaxBody(rh())).toMatchObject({ isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingOvercrowded: false });
    expect(buildAcquisitionTaxBody(rh())).not.toHaveProperty("ruralHousingExistingArea");
    expect(buildAcquisitionTaxBody(rh({ acquisitionCause: "extension", ruralHousingExistingArea: "100" }))).toMatchObject({ ruralHousingExistingArea: 100 });
    expect(buildAcquisitionTaxBody(rh({ ruralHousingOvercrowded: "yes", ruralHousingResided1Year: "no" }))).toMatchObject({ ruralHousingOvercrowded: true, ruralHousingResided1Year: false });
    expect(buildAcquisitionTaxBody(rh({ ruralHousingResided1Year: "yes" }))).not.toHaveProperty("ruralHousingResided1Year");
    expect(buildAcquisitionTaxBody(rh({ usageApprovalDate: "2020-06-01", ruralHousingResidentAtAcq: "yes" }))).toMatchObject({ ruralHousingResidentAtAcq: true });
    expect(buildAcquisitionTaxBody(rh({ ruralHousingResidentAtAcq: "yes" }))).not.toHaveProperty("ruralHousingResidentAtAcq");
    expect(keys(buildAcquisitionTaxBody(rh({ acquisitionCause: "purchase", reportedPrice: "100000000", balancePaymentDate: "2026-06-01" })))).toEqual([]);
  });
  it("VH — 철거일·구분·빈집 확인 · 공동주택 예일 때만 모든 세대 · 건물도 실린다", () => {
    expect(parse(vh()).body).toMatchObject({ isVacantHouseReduction: true, vacantHouseConfirmed: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseDemolishDateKind: "actual" });
    expect(buildAcquisitionTaxBody(vh())).not.toHaveProperty("vacantHouseAllUnitsVacant");
    expect(buildAcquisitionTaxBody(vh())).toMatchObject({ vacantHouseMultiUnit: false });
    expect(buildAcquisitionTaxBody(vh({ vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "yes" }))).toMatchObject({ vacantHouseMultiUnit: true });
    expect(buildAcquisitionTaxBody(vh({ vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "yes" }))).toMatchObject({ vacantHouseAllUnitsVacant: true });
    expect(buildAcquisitionTaxBody(vh({ vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "no" }))).toMatchObject({ vacantHouseAllUnitsVacant: false });
    expect(buildAcquisitionTaxBody(vh({ vacantHouseDemolishDateKind: "registry" }))).toMatchObject({ vacantHouseDemolishDateKind: "registry" });
    expect(buildAcquisitionTaxBody(vh({ propertyType: "building" }))).toMatchObject({ isVacantHouseReduction: true });
    expect(keys(buildAcquisitionTaxBody(vh({ acquisitionCause: "extension" })))).toEqual([]);
  });
});

describe("⑫ Zod — body가 strip 없이 통과한다", () => {
  it("격자", () => {
    const forms = [
      pd(), pd({ popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "no", popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "25" }),
      ua({ unsoldAptOrdinanceOn: true, unsoldAptOrdinanceRate: "10" }), rh(), rh({ acquisitionCause: "extension", ruralHousingExistingArea: "100", areaSqm: "40" }),
      rh({ ruralHousingOvercrowded: "yes", ruralHousingResided1Year: "yes" }), vh(), vh({ vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "yes", vacantHouseOrdinanceOn: true, vacantHouseOrdinanceRate: "5" }),
    ];
    for (const f of forms) {
      const { body, data } = parse(f);
      for (const k of Object.keys(body)) expect(data, k).toHaveProperty(k);
    }
  });
});

describe("엔진 결과 — 화면 body로 계산 (케이스 매트릭스)", () => {
  it("PD-1 2억 25% — 감면 500,000 · 합계 2,200,000 → 1,650,000", () => {
    const r = engineOf(pd());
    expect(r.reductionType).toBe("population_decline");
    expect(r.reductionAmount).toBe(500_000);
    expect(r.totalTaxAfterReduction).toBe(1_650_000);
  });
  it("PD-2 5억 — 75만원 한도 · 조례 25%면 합산 150만원 한도", () => {
    expect(engineOf(pd({ reportedPrice: "500000000" })).reductionAmount).toBe(750_000);
    expect(engineOf(pd({ reportedPrice: "500000000", popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "25" })).reductionAmount).toBe(1_500_000);
  });
  it("PD 수도권 접경은 3억 한도 — 5억 불성립 · 시군구 코드 없으면 불성립 + 입력 필요", () => {
    expect(engineOf(pd({ reportedPrice: "500000000", regionCode: SGG.capitalBorder })).popDeclineDetail?.isEligible).toBe(false);
    expect(engineOf(pd({ regionCode: "" })).popDeclineDetail?.isEligible).toBe(false);
  });
  it("UA-1 분양 4억 — 감면 1,000,000 · 합계 4,400,000 → 3,300,000", () => {
    const r = engineOf(ua());
    expect(r.reductionType).toBe("unsold_apt");
    expect(r.reductionAmount).toBe(1_000_000);
    expect(r.totalTaxAfterReduction).toBe(3_300_000);
  });
  it("RH-1 신축 1억 — 280만원 이하 전액 면제 · 합계 0 · RH-2 3억 — 280만원 공제 · 합계 6,400,000", () => {
    const r1 = engineOf(rh());
    expect(r1.reductionType).toBe("rural_housing");
    expect(r1.totalTaxAfterReduction).toBe(0);
    expect(engineOf(rh({ constructionCost: "300000000" })).totalTaxAfterReduction).toBe(6_400_000);
  });
  it("RH-3 150㎡ 성립 · 150.01㎡ 불성립 · 증축 기존 100 + 새 60 불성립", () => {
    // 150㎡는 §16 카드의 연면적 칸으로 판정한다(1단계 면적은 농특세용 주거전용면적 — 계획 §15 Q10)
    expect(engineOf(rh({ ruralHousingGrossArea: "150" })).ruralHousingDetail?.isEligible).toBe(true);
    expect(engineOf(rh({ ruralHousingGrossArea: "150.01" })).ruralHousingDetail?.isEligible).toBe(false);
    expect(engineOf(rh({ acquisitionCause: "extension", ruralHousingGrossArea: "60", areaSqm: "60", ruralHousingExistingArea: "100" })).ruralHousingDetail?.isEligible).toBe(false);
    expect(engineOf(rh({ acquisitionCause: "extension", ruralHousingGrossArea: "50", areaSqm: "50", ruralHousingExistingArea: "100" })).ruralHousingDetail?.isEligible).toBe(true);
    // 1단계 면적(전용)이 150을 넘어도 연면적 칸이 150 이하면 성립 — 두 면적은 서로 대신하지 않는다
    expect(engineOf(rh({ areaSqm: "151", ruralHousingGrossArea: "120" })).ruralHousingDetail?.isEligible).toBe(true);
  });
  it("VH-1 철거 후 신축 — 감면 750,000 · 합계 5,565,000 · VH-2 2026-01-01 전 철거·3년 초과·일몰 불성립", () => {
    const r = engineOf(vh());
    expect(r.reductionType).toBe("vacant_house");
    expect(r.reductionAmount).toBe(750_000);
    expect(r.totalTaxAfterReduction).toBe(5_565_000);
    expect(engineOf(vh({ vacantHouseDemolishDate: "2025-12-31" })).vacantHouseDetail?.isEligible).toBe(false);
    expect(engineOf(vh({ vacantHouseDemolishDate: "2026-01-01", usageApprovalDate: "2029-01-02" })).vacantHouseDetail?.isEligible).toBe(false);
    expect(engineOf(vh({ vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "no" })).vacantHouseDetail?.isEligible).toBe(false);
  });
});

describe("⑧ 검증 — 엔진 「…입력 필요」 1:1 (범위 밖 값·「아니오」 응답은 막지 않는다)", () => {
  it("채운 폼은 통과", () => {
    for (const f of [pd(), ua(), rh(), vh(), pd({ popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "no" }), rh({ acquisitionCause: "extension", areaSqm: "40", ruralHousingGrossArea: "40", ruralHousingExistingArea: "100" })]) {
      expect(validateStep(5, f), f.acquisitionCause).toBeNull();
    }
  });
  const blocks: [string, FormState, RegExp][] = [
    ["§75의5 시군구 코드 없음(주소 직접 입력)", pd({ regionCode: "" }), /주소를 검색/],
    ["§75의5 세대 미선택", pd({ popDeclineHousehold: "" }), /세대 구분/],
    ["§75의5 이상한 세대 값", pd({ popDeclineHousehold: "x" as never }), /세대 구분/],
    ["§75의5 1주택인데 같은 시·군·구 미응답", pd({ popDeclineHousehold: "one_house" }), /같은 시·군·구/],
    ["§75의5 조례 ON 율 미입력", pd({ popDeclineOrdinanceOn: true }), /조례 추가 경감율/],
    ["§75의5 조례율 26%", pd({ popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "26" }), /조례 추가 경감율/],
    ["§33의3 시군구 코드 없음", ua({ regionCode: "" }), /주소를 검색/],
    ["§33의3 아파트 확인 OFF", ua({ unsoldAptIsApartment: false }), /아파트인지/],
    ["§33의3 미분양 확인 OFF", ua({ unsoldAptConfirmed: false }), /분양되지 않은/],
    ["§33의3 최초 직접 취득 OFF", ua({ unsoldAptFirstFromBuilder: false }), /최초로 유상거래/],
    ["§33의3 입주 1년 미만 OFF", ua({ unsoldAptOccupiedUnderYear: false }), /1년 미만/],
    ["§33의3 전용면적 미입력", ua({ areaSqm: "" }), /전용면적/],
    ["§33의3 조례 ON 율 미입력", ua({ unsoldAptOrdinanceOn: true }), /조례 추가 경감율/],
    ["§16 대상자 선정 OFF", rh({ ruralHousingSelected: false }), /대상자로 선정/],
    ["§16 상시 거주 목적 OFF", rh({ ruralHousingResideIntent: false }), /상시 거주할 목적/],
    ["§16 연면적 미입력", rh({ ruralHousingGrossArea: "" }), /연면적/],
    ["§16 연면적 칸 미입력 — 1단계 면적이 대신하지 않는다", rh({ ruralHousingGrossArea: "", areaSqm: "120" }), /이 카드의 연면적 칸/],
    ["§16 증축 기존 연면적 미입력", rh({ acquisitionCause: "extension" }), /기존 주거용 건축물 연면적/],
    ["§16 과밀 미응답", rh({ ruralHousingOvercrowded: "" }), /과밀억제권역/],
    ["§16 과밀 예인데 1년 거주 미응답", rh({ ruralHousingOvercrowded: "yes" }), /1년 이상 계속 거주/],
    ["§16 2019~2021 취득일 거주 미응답", rh({ usageApprovalDate: "2020-06-01" }), /취득일 현재 해당 시·군·구에 거주/],
    ["§75의6 빈집 확인 OFF", vh({ vacantHouseConfirmed: false }), /빈집/],
    ["§75의6 철거일 미입력", vh({ vacantHouseDemolishDate: "" }), /철거된 날/],
    ["§75의6 공동주택 여부 미응답", vh({ vacantHouseMultiUnit: "" }), /공동주택·오피스텔인지/],
    ["§75의6 공동주택인데 모든 세대 미응답", vh({ vacantHouseMultiUnit: "yes" }), /모든 세대/],
    ["§75의6 조례 ON 율 미입력", vh({ vacantHouseOrdinanceOn: true }), /조례 추가 경감율/],
  ];
  it.each(blocks)("%s → 차단", (_n, f, re) => {
    expect(validateStep(5, f)).toMatch(re);
  });
  it("범위 밖 값은 막지 않는다 — 가액 12억 초과·150㎡ 초과·「아니오」 응답·철거일 3년 초과", () => {
    for (const f of [
      pd({ reportedPrice: "5000000000" }), rh({ areaSqm: "200" }), rh({ ruralHousingOvercrowded: "yes", ruralHousingResided1Year: "no" }),
      pd({ popDeclineHousehold: "other" }), vh({ vacantHouseDemolishDate: "2026-01-01", usageApprovalDate: "2029-06-01" }),
      pd({ popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "yes" }),
    ]) expect(validateStep(5, f)).toBeNull();
  });
  it("숨은 카드·꺼진 카드·범위 밖 취득일은 막지 않는다 (3중 패턴)", () => {
    expect(validateStep(5, pd({ regionCode: "", acquisitionCause: "gift", contractDate: "2026-06-01" }))).toBeNull();
    expect(validateStep(5, pd({ regionCode: "", isPopDeclineReduction: false }))).toBeNull();
    expect(validateStep(5, pd({ regionCode: "", balancePaymentDate: "2029-01-01" }))).toBeNull();
    expect(validateStep(5, ua({ unsoldAptConfirmed: false, balancePaymentDate: "2027-01-01" }))).toBeNull();
    expect(validateStep(5, rh({ ruralHousingSelected: false, isRuralHousingReduction: false }))).toBeNull();
    expect(validateStep(5, vh({ vacantHouseConfirmed: false, acquisitionCause: "extension" }))).toBeNull();
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본은 기본값", () => {
  it("저장된 값 그대로 복원된다", () => {
    const saved = {
      ...INITIAL_FORM,
      regionCode: SGG.decline,
      isPopDeclineReduction: true, popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "no", popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "15",
      isUnsoldAptReduction: true, unsoldAptIsApartment: true, unsoldAptConfirmed: true, unsoldAptFirstFromBuilder: true, unsoldAptOccupiedUnderYear: true,
      unsoldAptOrdinanceOn: true, unsoldAptOrdinanceRate: "7.5",
      isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingExistingArea: "100",
      ruralHousingOvercrowded: "yes", ruralHousingResided1Year: "no", ruralHousingResidentAtAcq: "yes",
      isVacantHouseReduction: true, vacantHouseConfirmed: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseDemolishDateKind: "registry",
      vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "yes",
    } as unknown as Record<string, unknown>;
    expect(normalizeAcquisitionForm(saved)).toMatchObject({
      regionCode: SGG.decline, isPopDeclineReduction: true, popDeclineHousehold: "one_house", popDeclineExistingSameSigungu: "no",
      popDeclineOrdinanceOn: true, popDeclineOrdinanceRate: "15",
      isUnsoldAptReduction: true, unsoldAptIsApartment: true, unsoldAptConfirmed: true, unsoldAptFirstFromBuilder: true,
      unsoldAptOccupiedUnderYear: true, unsoldAptOrdinanceOn: true, unsoldAptOrdinanceRate: "7.5",
      isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingExistingArea: "100",
      ruralHousingOvercrowded: "yes", ruralHousingResided1Year: "no", ruralHousingResidentAtAcq: "yes",
      isVacantHouseReduction: true, vacantHouseConfirmed: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseDemolishDateKind: "registry",
      vacantHouseMultiUnit: "yes", vacantHouseAllUnitsVacant: "yes",
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값 · 이상한 값은 보존하되 ⑧·④가 미응답으로 읽는다", () => {
    expect(normalizeAcquisitionForm({ propertyType: "housing" })).toMatchObject({
      regionCode: "", isPopDeclineReduction: false, popDeclineHousehold: "", vacantHouseDemolishDateKind: "actual", ruralHousingOvercrowded: "", vacantHouseMultiUnit: "",
    });
    const bad = rh({ ruralHousingOvercrowded: "maybe" as never });
    expect(normalizeAcquisitionForm(bad as unknown as Record<string, unknown>).ruralHousingOvercrowded).toBe("maybe");
    expect(validateStep(5, bad)).toMatch(/과밀억제권역/);
    expect(buildAcquisitionTaxBody(bad)).not.toHaveProperty("ruralHousingOvercrowded");
  });
});

describe("소재지 코드 · 표시 보조", () => {
  it("regionCodeFromPnu — 앞 5자리 · 없으면 빈 문자열", () => {
    expect(regionCodeFromPnu("5182025021100010000")).toBe("51820");
    expect(regionCodeFromPnu("")).toBe("");
    expect(regionCodeFromPnu(undefined)).toBe("");
    expect(regionCodeFromPnu("abc")).toBe("");
    expect(hasRegionCode({ regionCode: "51820", regionCodeManual: "" })).toBe(true);
    expect(hasRegionCode({ regionCode: "", regionCodeManual: "" })).toBe(false);
  });
  it("소재지 판정 줄 — 인구감소지역·수도권 접경·해당 없음·주소 없음", () => {
    const line = (f: FormState) => popDeclineAreaLine(f, popDeclineFlags(f).acquisitionDate, popDeclineFlags(f).regime);
    expect(line(pd())).toContain("인구감소지역(수도권 밖) · 가액 한도 12억원");
    expect(line(pd({ regionCode: SGG.capitalBorder }))).toContain("수도권 접경");
    expect(line(pd({ regionCode: SGG.capitalBorder }))).toContain("3억원");
    expect(line(pd({ regionCode: SGG.capital }))).toContain("해당 지역 아님");
    expect(line(pd({ regionCode: "" }))).toContain("주소를 검색하거나 위 「소재지 시·군·구」를 고르면 판정합니다");
  });
  it("AF-18 지정 고시엔 있으나 수도권·광역시로 빠지는 곳 — 「지정됐지만 대상 아님」(엔진 사유와 같은 술어)", () => {
    const line = (f: FormState) => popDeclineAreaLine(f, popDeclineFlags(f).acquisitionDate, popDeclineFlags(f).regime);
    expect(line(pd({ regionCode: "26200" }))).toContain("인구감소지역으로 지정됐지만 광역시(군 지역 제외) 소재라 대상이 아닙니다");
    expect(line(pd({ regionCode: "41650" }))).toContain("인구감소관심지역으로 지정됐지만 수도권 소재라 대상이 아닙니다");
    expect(line(pd({ regionCode: "", regionCodeManual: "12210", balancePaymentDate: "2026-08-01" }))).toContain("인구감소관심지역으로 지정됐지만 광역시 소재라");
    expect(engineOf(pd({ regionCode: "26200" })).popDeclineDetail?.ineligibleReasons.join(" ")).toContain("인구감소지역으로 지정된 곳이지만 광역시");
  });
  it("AF-17 보완 2025년 취득분 관심지역 시군구 — 관심지역 지정 전이라 「관심지역」이라 쓰지 않는다", () => {
    const line = (f: FormState) => popDeclineAreaLine(f, popDeclineFlags(f).acquisitionDate, popDeclineFlags(f).regime);
    const l = line(pd({ regionCode: "51150", balancePaymentDate: "2025-06-01" }));
    expect(l).toContain("해당 지역 아님");
    expect(l).not.toContain("인구감소관심지역 —");
    expect(line(pd({ regionCode: "51150", balancePaymentDate: "2026-06-01" }))).toContain("인구감소관심지역");
  });
  it("AF-25 저장본 철거일 형식 이상값 — normalize는 보존 · ⑧이 형식에서 막는다(⑫ 400 선차단) · 달력에 없는 날은 엔진 사유", () => {
    for (const bad of ["2026.03.10", "abc", "2026-3-10"]) {
      const f = vh({ vacantHouseDemolishDate: bad });
      expect(normalizeAcquisitionForm(f as unknown as Record<string, unknown>).vacantHouseDemolishDate).toBe(bad);
      expect(validateStep(5, f)).toMatch(/빈집 정비 감면.*철거.*날짜/);
      expect(acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f)).success).toBe(false);
    }
    // 형식이 맞으면 ⑧ 통과 · ⑫ 통과(달력에 없는 날은 엔진 불성립 사유 — 형제 대조)
    expect(validateStep(5, vh())).toBeNull();
    const feb30 = vh({ vacantHouseDemolishDate: "2026-02-30" });
    expect(validateStep(5, feb30)).toBeNull();
    expect(engineOf(feb30).vacantHouseDetail?.ineligibleReasons.join(" ")).toContain("달력에 없는 날짜");
  });
  it("AF-24 비영리법인 건물 신축 2억 · 철거 2026-03-10 → ④ body에 빈집 칸이 실리고 엔진 750,000 경감(법인과 같음)", () => {
    const f = vh({ acquiredBy: "nonprofit", propertyType: "building" });
    expect(validateStep(5, f)).toBeNull();
    expect(parse(f).body).toMatchObject({ isVacantHouseReduction: true, vacantHouseDemolishDate: "2026-03-10" });
    expect(engineOf(f).vacantHouseDetail?.amount).toBe(750_000);
    expect(engineOf(vh({ acquiredBy: "corporation", propertyType: "building" })).vacantHouseDetail?.amount).toBe(750_000);
    // 미응답은 ⑧이 막는다(카드가 보이므로 술어 동기화)
    expect(validateStep(5, vh({ acquiredBy: "nonprofit", propertyType: "building", vacantHouseMultiUnit: "" }))).toMatch(/공동주택·오피스텔인지/);
  });
  it("AF-23 미분양 가액 대조 줄 — 공동명의는 주택 전체 가액으로(엔진 판정과 같은 결론)", () => {
    const f = ua({ acquisitionOwnershipShare: "0.5" });
    const line = unsoldAptCheckLines(f)[2];
    expect(line).toContain("주택 전체 가액 800,000,000원");
    expect(line).toContain("6억원 이하 초과");
    expect(engineOf(f).unsoldAptDetail?.ineligibleReasons.join(" ")).toContain("800,000,000원이 6억원을 넘습니다");
    // 단독명의는 그대로(형제 대조)
    expect(unsoldAptCheckLines(ua())[2]).toBe("취득 당시의 가액: 400,000,000원 — 6억원 이하 충족");
  });
  it("미분양 대조 줄 · §16 연면적 줄 · 빈집 미리보기", () => {
    expect(unsoldAptCheckLines(ua()).join("|")).toMatch(/수도권 외.*85㎡ 이하 충족.*6억원 이하 충족/);
    expect(unsoldAptCheckLines(ua({ regionCode: SGG.capital, areaSqm: "85.01" })).join("|")).toMatch(/수도권 — 수도권 외의 지역만.*초과/);
    expect(ruralAreaLine(rh())).toBe("연면적: 120㎡ — 150㎡ 이하 충족");
    expect(ruralAreaLine(rh({ ruralHousingGrossArea: "" }))).toContain("위 연면적 칸 입력 전");
    expect(ruralAreaLine(rh({ acquisitionCause: "extension", ruralHousingGrossArea: "60", ruralHousingExistingArea: "100" }))).toContain("기존 100㎡ + 새로 증축한 60㎡ = 160㎡ — 150㎡ 이하 초과");
    expect(vacantPeriodPreview(vh())).toContain("3년 이내(2029-03-10까지)");
    // 현행 일몰(2028.12.31.)이 3년 끝(2029.1.1.)보다 먼저라 기간 밖은 일몰 문구로 나온다
    expect(vacantPeriodPreview(vh({ vacantHouseDemolishDate: "2026-01-01", usageApprovalDate: "2029-06-01" }))).toContain("감면 기한(2028.12.31.)");
  });
  it("§180 배너 이름 — 켜진 다른 감면만 · 자기 자신 제외", () => {
    expect(localReductionNames(pd({ isUnsoldAptReduction: true }))).toEqual(["인구감소지역 주택", "지방 미분양 아파트"]);
    expect(competingReductionNames(pd({ isUnsoldAptReduction: true, isFirstHome: true }), "인구감소지역 주택")).toEqual(["생애최초 주택", "지방 미분양 아파트"]);
    expect(competingReductionNames(pd(), "인구감소지역 주택")).toEqual([]);
  });
});

describe("주소 직접 입력 — 카드에서 고른 시·군·구(regionCodeManual)로 판정", () => {
  const manualPd = (p: Partial<FormState> = {}) => pd({ regionCode: "", regionCodeManual: SGG.decline, ...p });
  it("주소 검색 코드가 없으면 고른 코드가 ④ body·⑧·판정 줄·엔진까지 간다", () => {
    const f = manualPd();
    expect(effectiveRegionCode(f)).toBe(SGG.decline);
    expect(validateStep(5, f)).toBeNull();
    expect(parse(f).body).toMatchObject({ regionCode: SGG.decline });
    expect(popDeclineAreaLine(f, popDeclineFlags(f).acquisitionDate, popDeclineFlags(f).regime)).toContain("인구감소지역(수도권 밖) · 가액 한도 12억원");
    expect(engineOf(f).reductionAmount).toBe(engineOf(pd()).reductionAmount);
    const u = ua({ regionCode: "", regionCodeManual: SGG.nonCapital });
    expect(validateStep(5, u)).toBeNull();
    expect(parse(u).body).toMatchObject({ regionCode: SGG.nonCapital });
    expect(unsoldAptCheckLines(u)[0]).toContain("수도권 외");
  });
  it("주소 검색 코드가 있으면 그것이 우선한다 — 남은 직접 선택 값은 쓰지 않는다", () => {
    const f = manualPd({ regionCode: SGG.capital });
    expect(effectiveRegionCode(f)).toBe(SGG.capital);
    expect(parse(f).body).toMatchObject({ regionCode: SGG.capital });
  });
  it("목록에 없는 코드·빈 값은 없는 것으로 본다 — ⑧이 막고 ④에 싣지 않는다", () => {
    for (const bad of ["", "99999", "5182", "51820abc"]) {
      const f = manualPd({ regionCodeManual: bad });
      expect(hasRegionCode(f)).toBe(false);
      expect(validateStep(5, f)).toMatch(/소재지 시·군·구를 정하세요/);
      expect(buildAcquisitionTaxBody(f)).not.toHaveProperty("regionCode");
    }
  });
  it("카드가 꺼지면 고른 코드도 싣지 않는다 · ③ 저장본 보존", () => {
    expect(buildAcquisitionTaxBody(manualPd({ isPopDeclineReduction: false }))).not.toHaveProperty("regionCode");
    expect(normalizeAcquisitionForm({ propertyType: "housing" }).regionCodeManual).toBe("");
    expect(normalizeAcquisitionForm({ propertyType: "housing", regionCodeManual: SGG.decline }).regionCodeManual).toBe(SGG.decline);
  });
  it("인구감소지역·관심지역은 모두 시·군·구 목록에서 고를 수 있다 (구 코드는 현행 별칭으로)", () => {
    const unpickable = [...POPULATION_DECLINE_AREA_CODES, ...POPULATION_INTEREST_AREA_CODES]
      .filter((c) => !expandSigunguAliases(c).some((a) => lookupSigungu(a)));
    expect(unpickable).toEqual([]);
  });
  it("전남 인구감소지역을 현행 코드(12)로 고르면 판정된다 — 완도군 12850", () => {
    const f = manualPd({ regionCodeManual: "12850" });
    expect(lookupSigungu("12850")?.name).toBe("완도군");
    expect(popDeclineAreaLine(f, popDeclineFlags(f).acquisitionDate, popDeclineFlags(f).regime)).toContain("인구감소지역(수도권 밖)");
    expect(engineOf(f).popDeclineDetail?.isEligible).toBe(true);
  });
});
