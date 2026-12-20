/**
 * 농업용 시설(§6②)·귀농인(§6④)·자경농지(§6①) 화면 입력 — 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑫ 통과 격자
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4·§7·§8)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { agriFieldFlags } from "@/lib/calc/acquisition-agri-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** F-1 — 2026-06-01 건물(온실) 매매 1억 · 자경농민(5년·소득 요건) · 본인 경작 농지 인근 거주 · 시설이 도시지역 밖 */
const facility = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "100000000", balancePaymentDate: "2026-06-01",
  isAgriFacilityReduction: true, agriFacilityKind: "greenhouse",
  farmingYears: "5", nonFarmIncomeBelowLimit: true, farmerResidesNearOwnFarmland: true, farmlandOutsideUrbanArea: true,
  ...p,
});
/** R-1 — 2026-06-01 농지 매매 2억 · 귀농일 2024-06-01 · 요건 3개 · 도시지역 밖 · 같은 시·군·구 거주 · 3,000㎡ · 기존 0 (§6① 신청은 끈다) */
const returnFarm = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "200000000", balancePaymentDate: "2026-06-01",
  isReturnFarmerReduction: true, returnFarmDate: "2024-06-01",
  returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true,
  farmlandOutsideUrbanArea: true, residesInSameOrAdjacentJurisdiction: true, farmlandArea: "3000", existingFarmlandArea: "0",
  ...p,
});
/** §6① 자경농지 — 농지 매매 2억 · 자경농민 */
const selfFarm = (p: Partial<FormState> = {}): FormState => returnFarm({
  isReturnFarmerReduction: false, returnFarmDate: "", returnFarmerPriorResidence: false, returnFarmerNoFarming1yr: false, returnFarmerRuralResidence: false,
  isSelfCultivatedFarmer: true, farmingYears: "5", nonFarmIncomeBelowLimit: true, ...p,
});

const agriKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => [
  "isAgriFacilityReduction", "agriFacilityKind", "farmerResidesNearOwnFarmland", "isReturnFarmerReduction", "returnFarmDate",
  "returnFarmerPriorResidence", "returnFarmerNoFarming1yr", "returnFarmerRuralResidence", "isSelfCultivatedFarmer",
  "selfCultivationLandKind", "farmingYears", "isSuccessorFarmer", "nonFarmIncomeBelowLimit", "farmlandOutsideUrbanArea",
  "residesInSameOrAdjacentJurisdiction", "farmlandLocationDistance", "farmlandArea", "existingFarmlandArea", "isFarmlandPromotionArea",
].includes(k));
const parse = (f: FormState) => {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success).toBe(true);
  return { body, data: (parsed.success ? parsed.data : {}) as Record<string, unknown> };
};
const engineOf = (f: FormState) => calcAcquisitionTax(parse(f).data as unknown as AcquisitionTaxInput);

describe("칸 플래그 — 카드 노출 · 시점 · 공통 블록 (엔진 era 헬퍼 경로)", () => {
  it("개인 건물 → §6② 카드 · 개인 농지·임야 → §6①·§6④ 카드 · 법인은 모두 숨김", () => {
    expect(agriFieldFlags(facility())).toMatchObject({ facilityCard: true, selfCultCard: false, returnCard: true });
    expect(agriFieldFlags(returnFarm())).toMatchObject({ facilityCard: false, selfCultCard: true, returnCard: true });
    expect(agriFieldFlags(returnFarm({ propertyType: "land" }))).toMatchObject({ selfCultCard: true, returnCard: true, subject: "임야" });
    const corp = agriFieldFlags(facility({ acquiredBy: "corporation" }));
    expect([corp.facilityCard, corp.selfCultCard, corp.returnCard]).toEqual([false, false, false]);
    expect(agriFieldFlags(facility({ propertyType: "housing" })).facilityCard).toBe(false);
  });
  it("간주취득·원시취득 원인은 카드를 숨긴다(§6④ 농지·임야) — 시설 신축은 허용", () => {
    expect(agriFieldFlags(facility({ acquisitionCause: "deemed_renovation" })).facilityCard).toBe(false);
    expect(agriFieldFlags(returnFarm({ acquisitionCause: "new_construction" })).returnCard).toBe(false);
    expect(agriFieldFlags(facility({ acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01" })).facilityCard).toBe(true);
  });
  it("§6④ 시설은 2022.1.1. 이후 취득만 카드 노출(경계 당일 노출)", () => {
    const b = (d: string) => facility({ isAgriFacilityReduction: false, isReturnFarmerReduction: true, returnFarmDate: "2020-01-01", balancePaymentDate: d });
    expect(agriFieldFlags(b("2021-12-31")).returnCard).toBe(false);
    expect(agriFieldFlags(b("2022-01-01")).returnCard).toBe(true);
  });
  it("온실 → 주소지 거리 칸 숨김 · 도시지역 밖 칸은 유지(Q-2) · 창고는 거리 칸 노출", () => {
    expect(agriFieldFlags(facility())).toMatchObject({ outsideUrban: true, residence: false, farmArea: false, facilityKind: true, qualification: true, nearOwnFarmland: true });
    expect(agriFieldFlags(facility({ agriFacilityKind: "livestock" })).residence).toBe(false);
    expect(agriFieldFlags(facility({ agriFacilityKind: "warehouse" })).residence).toBe(true);
    expect(agriFieldFlags(facility({ agriFacilityKind: "" })).residence).toBe(true);
  });
  it("§6② 2019.1.1. 전 취득은 시설 기준이 없어 위치 칸이 없다 · 일몰(2027.1.1.)은 칸 없이 범위 밖", () => {
    expect(agriFieldFlags(facility({ balancePaymentDate: "2018-12-31", agriFacilityKind: "warehouse" }))).toMatchObject({ outsideUrban: false, residence: false });
    expect(agriFieldFlags(facility({ balancePaymentDate: "2019-01-01", agriFacilityKind: "warehouse" })).outsideUrban).toBe(true);
    const sunset = agriFieldFlags(facility({ balancePaymentDate: "2027-01-01" }));
    expect(sunset).toMatchObject({ facility: false, facilityOutOfRange: true, facilityKind: false, qualification: false, outsideUrban: false });
  });
  it("귀농인 농지 — 2022.1.1. 이후 위치·면적 칸 · 2021 취득은 칸 없음 · 자격 블록은 §6①·§6②만", () => {
    expect(agriFieldFlags(returnFarm())).toMatchObject({ returnFarmer: true, selfCult: false, outsideUrban: true, residence: true, farmArea: true, promotion: true, qualification: false, facilityKind: false });
    expect(agriFieldFlags(returnFarm({ balancePaymentDate: "2021-12-31" }))).toMatchObject({ returnFarmer: true, outsideUrban: false, farmArea: false, landKindUsed: true });
    expect(agriFieldFlags(returnFarm({ selfCultivationLandKind: "pasture" })).promotion).toBe(false);
  });
  it("§6④ 일몰 경계 — 2027-12-31 칸 열림 · 2028-01-01 범위 밖", () => {
    expect(agriFieldFlags(returnFarm({ balancePaymentDate: "2027-12-31" })).returnFarmer).toBe(true);
    expect(agriFieldFlags(returnFarm({ balancePaymentDate: "2028-01-01" }))).toMatchObject({ returnFarmer: false, returnOutOfRange: true });
  });
  it("§6①과 §6④ 동시 ON → 배너 플래그", () => {
    expect(agriFieldFlags(returnFarm({ isSelfCultivatedFarmer: true })).selfCultAndReturn).toBe(true);
    expect(agriFieldFlags(returnFarm()).selfCultAndReturn).toBe(false);
  });
});

describe("④ 변환", () => {
  it("F-1 온실 — 거리·연접 키는 body에 없고(숨은 칸) 나머지는 실린다", () => {
    const b = buildAcquisitionTaxBody(facility({ farmlandLocationDistance: "50", residesInSameOrAdjacentJurisdiction: true }));
    expect(b).toMatchObject({
      isAgriFacilityReduction: true, agriFacilityKind: "greenhouse", farmingYears: 5, nonFarmIncomeBelowLimit: true,
      farmerResidesNearOwnFarmland: true, farmlandOutsideUrbanArea: true,
    });
    expect(b).not.toHaveProperty("farmlandLocationDistance");
    expect(b).not.toHaveProperty("residesInSameOrAdjacentJurisdiction");
    expect(b).not.toHaveProperty("farmlandArea");
    expect(b).not.toHaveProperty("selfCultivationLandKind");
  });
  it("창고 — 거리 칸이 보이므로 거리가 실린다(0km도 값)", () => {
    expect(buildAcquisitionTaxBody(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "10" }))).toMatchObject({ farmlandLocationDistance: 10 });
    expect(buildAcquisitionTaxBody(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "0" }))).toMatchObject({ farmlandLocationDistance: 0 });
    expect(buildAcquisitionTaxBody(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "" }))).not.toHaveProperty("farmlandLocationDistance");
  });
  it("R-1 §6① OFF + §6④ ON — 위치·면적 칸이 body에 실려야 엔진이 판정한다", () => {
    const b = buildAcquisitionTaxBody(returnFarm());
    expect(b).toMatchObject({
      isReturnFarmerReduction: true, returnFarmDate: "2024-06-01", returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true,
      returnFarmerRuralResidence: true, farmlandOutsideUrbanArea: true, residesInSameOrAdjacentJurisdiction: true,
      farmlandArea: 3000, existingFarmlandArea: 0, selfCultivationLandKind: "field",
    });
    expect(b).not.toHaveProperty("isSelfCultivatedFarmer");
    // 자격 칸(영농 연수·소득)은 §6④에 묻지 않는다 — 남은 값은 실리지 않는다
    expect(buildAcquisitionTaxBody(returnFarm({ farmingYears: "9", nonFarmIncomeBelowLimit: true, isSuccessorFarmer: true }))).not.toHaveProperty("farmingYears");
  });
  it("임야(토지) + §6④ — selfCultivationLandKind=forest가 실려야 엔진이 대상으로 읽는다", () => {
    expect(buildAcquisitionTaxBody(returnFarm({ propertyType: "land" }))).toMatchObject({ selfCultivationLandKind: "forest", isReturnFarmerReduction: true });
  });
  it("2021 취득 귀농인 농지 — 위치·면적 칸은 안 가고 지목만 간다(2022 전 기준 없음)", () => {
    const b = buildAcquisitionTaxBody(returnFarm({ balancePaymentDate: "2021-06-01" }));
    expect(b).toMatchObject({ isReturnFarmerReduction: true, selfCultivationLandKind: "field" });
    for (const k of ["farmlandOutsideUrbanArea", "farmlandArea", "existingFarmlandArea", "residesInSameOrAdjacentJurisdiction"]) expect(b).not.toHaveProperty(k);
  });
  it("§6① 자경농지 기존 body 불변 — 모든 칸이 그대로 실린다", () => {
    const b = buildAcquisitionTaxBody(selfFarm({ farmlandLocationDistance: "10", residesInSameOrAdjacentJurisdiction: false }));
    expect(b).toMatchObject({
      isSelfCultivatedFarmer: true, selfCultivationLandKind: "field", farmingYears: 5, nonFarmIncomeBelowLimit: true,
      farmlandOutsideUrbanArea: true, farmlandLocationDistance: 10, farmlandArea: 3000, existingFarmlandArea: 0,
    });
  });
  it("카드 OFF·물건 유형·원인·법인이 바뀌면 body 키가 없다", () => {
    expect(agriKeys(buildAcquisitionTaxBody(facility({ isAgriFacilityReduction: false })))).toEqual([]);
    expect(agriKeys(buildAcquisitionTaxBody(returnFarm({ isReturnFarmerReduction: false })))).toEqual([]);
    expect(agriKeys(buildAcquisitionTaxBody(facility({ propertyType: "housing", areaSqm: "59" })))).toEqual([]);
    expect(agriKeys(buildAcquisitionTaxBody(facility({ acquiredBy: "corporation" })))).toEqual([]);
    expect(agriKeys(buildAcquisitionTaxBody(facility({ acquisitionCause: "deemed_renovation", deemedRenovationDate: "2026-06-01" })))).toEqual([]);
    expect(agriKeys(buildAcquisitionTaxBody(returnFarm({ acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01" })))).toEqual([]);
  });
  it("증여로 바꿔도(2022 이후) 귀농인 농지는 카드 유지 — 증여 전환으로 사라지는 것은 서민주택(별도 테스트)", () => {
    expect(agriKeys(buildAcquisitionTaxBody(returnFarm({ acquisitionCause: "gift", contractDate: "2026-06-01" })))).toContain("isReturnFarmerReduction");
  });
  it("body가 Zod(⑫)를 strip 없이 통과한다 — 새 12칸 모두", () => {
    const all = parse(facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "10" }));
    for (const k of Object.keys(all.body)) expect(all.data, k).toHaveProperty(k);
    const r = parse(returnFarm());
    for (const k of Object.keys(r.body)) expect(r.data, k).toHaveProperty(k);
  });
});

describe("엔진 결과 — 화면 body로 계산", () => {
  it("F-1 온실 1억 — 취득세 4,000,000 → 감면 2,000,000 · 합계 2,300,000", () => {
    const r = engineOf(facility());
    expect(r.acquisitionTax).toBe(4_000_000);
    expect(r.reductionType).toBe("agri_facility");
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
    expect(r.agriFacilityDetail?.isEligible).toBe(true);
  });
  it("F-3 창고 · 거리 35km → 불성립 · F-5 25km(2021~ 30km) → 성립", () => {
    const wh = (d: string, km: string) => facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: km, balancePaymentDate: d });
    expect(engineOf(wh("2026-06-01", "35")).agriFacilityDetail?.isEligible).toBe(false);
    expect(engineOf(wh("2021-06-01", "25")).agriFacilityDetail?.isEligible).toBe(true);
    expect(engineOf(wh("2020-06-01", "25")).agriFacilityDetail?.isEligible).toBe(false);
  });
  it("R-1 귀농인 농지 2억 — 취득세 6,000,000 → 감면 3,000,000 · 합계 3,400,000", () => {
    const r = engineOf(returnFarm());
    expect(r.acquisitionTax).toBe(6_000_000);
    expect(r.reductionType).toBe("return_farmer");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.totalTaxAfterReduction).toBe(3_400_000);
  });
  it("R-2 §6①+§6④ 동시 ON — 감면 1건(자경농지 표시 · 귀농인 성립 고지)", () => {
    const r = engineOf(returnFarm({ isSelfCultivatedFarmer: true, farmingYears: "5", nonFarmIncomeBelowLimit: true }));
    expect(r.reductionType).toBe("self_cultivation");
    expect(r.reductionAmount).toBe(3_000_000);
    // 리뷰 AR-08 — 진 감면 상세는 「적용 안 됨」(요건 충족 사실은 사유에 남긴다)
    expect(r.returnFarmerDetail?.isEligible).toBe(false);
    expect(r.returnFarmerDetail?.ineligibleReasons.join(" ")).toContain("요건은 충족하지만");
    expect(r.warnings.join(" ")).toContain("귀농인 감면도 요건을 충족");
  });
  it("R-7 4만㎡ — 경감대상 3/4 → 감면 2,250,000", () => {
    const r = engineOf(returnFarm({ farmlandArea: "40000" }));
    expect(r.reductionAmount).toBe(2_250_000);
    expect(r.returnFarmerDetail?.eligibleAreaShare).toEqual({ eligibleArea: 30000, totalArea: 40000 });
  });
});

describe("⑧ 검증 — 엔진 「(확인 필요)」 필수값 1:1", () => {
  it("채운 폼은 통과(§6①·§6②·§6④)", () => {
    for (const f of [facility(), facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "10" }), returnFarm(), selfFarm()]) expect(validateStep(5, f)).toBeNull();
  });
  it("토글 OFF·카드 숨김이면 막지 않는다", () => {
    expect(validateStep(5, facility({ isAgriFacilityReduction: false, agriFacilityKind: "" }))).toBeNull();
    expect(validateStep(5, facility({ acquiredBy: "corporation", agriFacilityKind: "" }))).toBeNull();
    expect(validateStep(5, facility({ propertyType: "housing", agriFacilityKind: "" }))).toBeNull();
    expect(validateStep(5, returnFarm({ isReturnFarmerReduction: false, returnFarmDate: "" }))).toBeNull();
  });
  const blocks: [string, FormState, RegExp][] = [
    ["§6② 시설 종류", facility({ agriFacilityKind: "" }), /시설 종류/],
    ["§6② 창고 거리", facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "" }), /시설까지 거리\(km\)/],
    ["§6④ 귀농일", returnFarm({ returnFarmDate: "" }), /귀농일/],
    ["§6④ 취득 면적", returnFarm({ farmlandArea: "" }), /취득 논·밭·과수원 면적/],
    ["§6④ 기존 소유 면적", returnFarm({ existingFarmlandArea: "" }), /이미 소유한 논·밭·과수원 면적/],
    ["§6④ 거리", returnFarm({ residesInSameOrAdjacentJurisdiction: false, farmlandLocationDistance: "" }), /거리\(km\)/],
    ["§6④ 시설(2022~) 종류", facility({ isAgriFacilityReduction: false, isReturnFarmerReduction: true, returnFarmDate: "2024-06-01", agriFacilityKind: "" }), /시설 종류/],
    ["§6① 면적(종전 메시지)", selfFarm({ farmlandArea: "" }), /자경농민 감면 — 취득 논·밭·과수원 면적\(㎡\)을 입력하세요/],
    ["§6① 기존 면적(종전 메시지)", selfFarm({ existingFarmlandArea: "" }), /이미 소유한 논·밭·과수원 면적을 입력하세요/],
  ];
  it.each(blocks)("%s 미입력 차단", (_n, f, re) => {
    expect(validateStep(5, f)).toMatch(re);
  });
  it("온실은 거리 미입력이어도 막지 않는다(칸이 없다) · 귀농인 2021 취득은 면적·거리 칸이 없어 막지 않는다 · 일몰은 막지 않는다", () => {
    expect(validateStep(5, facility({ farmlandLocationDistance: "" }))).toBeNull();
    expect(validateStep(5, returnFarm({ balancePaymentDate: "2021-06-01", farmlandArea: "", existingFarmlandArea: "", residesInSameOrAdjacentJurisdiction: false }))).toBeNull();
    expect(validateStep(5, facility({ balancePaymentDate: "2027-01-01", agriFacilityKind: "" }))).toBeNull();
  });
  it("⑧ 통과 body는 엔진이 입력 누락 사유로 불성립 처리하지 않는다 — 격자", () => {
    const grids: FormState[] = [
      facility(), facility({ agriFacilityKind: "warehouse", farmlandLocationDistance: "10" }), facility({ agriFacilityKind: "livestock" }),
      facility({ agriFacilityKind: "sorting", residesInSameOrAdjacentJurisdiction: true }), facility({ balancePaymentDate: "2018-06-01", agriFacilityKind: "warehouse" }),
      returnFarm(), returnFarm({ balancePaymentDate: "2021-06-01" }), returnFarm({ propertyType: "land", selfCultivationLandKind: "field" }),
      returnFarm({ residesInSameOrAdjacentJurisdiction: false, farmlandLocationDistance: "5" }),
      facility({ isAgriFacilityReduction: false, isReturnFarmerReduction: true, returnFarmDate: "2024-06-01", returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true, returnFarmerRuralResidence: true, agriFacilityKind: "greenhouse" }),
    ];
    for (const f of grids) {
      expect(validateStep(5, f), `${f.propertyType}/${f.agriFacilityKind}/${f.balancePaymentDate}`).toBeNull();
      const r = engineOf(f);
      const reasons = [...(r.agriFacilityDetail?.ineligibleReasons ?? []), ...(r.returnFarmerDetail?.ineligibleReasons ?? [])];
      expect(reasons.filter((x) => /입력되지 않았|선택되지 않았|입력하세요|없어 면적/.test(x)), `${f.propertyType}/${f.agriFacilityKind}/${f.balancePaymentDate}`).toEqual([]);
    }
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본 기본값", () => {
  it("저장된 칸이 그대로 복원된다", () => {
    const saved = facility({ returnFarmDate: "2024-06-01", returnFarmerRuralResidence: true });
    const n = normalizeAcquisitionForm({ ...saved } as unknown as Record<string, unknown>);
    expect(n).toMatchObject({
      isAgriFacilityReduction: true, agriFacilityKind: "greenhouse", farmerResidesNearOwnFarmland: true,
      returnFarmDate: "2024-06-01", returnFarmerRuralResidence: true,
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값(미선택 \"\" · 토글 OFF)", () => {
    expect(normalizeAcquisitionForm({ propertyType: "building" })).toMatchObject({
      isAgriFacilityReduction: false, agriFacilityKind: "", farmerResidesNearOwnFarmland: false, isReturnFarmerReduction: false,
      returnFarmDate: "", returnFarmerPriorResidence: false, returnFarmerNoFarming1yr: false, returnFarmerRuralResidence: false,
    });
  });
});
