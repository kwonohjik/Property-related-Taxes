/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 화면 입력 —
 * 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑫ 통과 격자 · 엔진 결과
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §4·§7·§8 · D-6·D-8·D-8a·D-10·D-11)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { businessReductionNames } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocDatePreview } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocIndustryText } from "@/lib/calc/acquisition-business-reduction-fields";
import { knowledgeCenterAreaLine } from "@/lib/calc/acquisition-business-reduction-fields";
import { knowledgeCenterFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { startupFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { startupPeriodPreview } from "@/lib/calc/acquisition-business-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 시군구 코드 시료 — 강릉시(비수도권) · 수원시 장안구(수도권) · 연천군(수도권 접경 인구감소지역) — 모두 시·군·구 목록에 있는 코드 */
const SGG = { nonCapital: "51150", capital: "41111", capitalDecline: "41800" };

/** B1 — 법인 건물 신축 공사비 10억 · 사용승인 2026-12-15 · 지식산업센터 설립자 직접 사용 · 강릉 */
const kc = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation",
  constructionCost: "1000000000", usageApprovalDate: "2026-12-15",
  isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true,
  knowledgeCenterRegionCode: SGG.nonCapital,
  ...p,
});
/** B4 — 개인 건물 분양 2억 · ② 최초 분양 입주자 */
const kcBuyer = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "200000000", balancePaymentDate: "2026-12-15",
  isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true, knowledgeCenterSme: true, knowledgeCenterBusinessFacility: true,
  ...p,
});
/** A — 법인 건물 신축 10억 · 창업중소기업 75% · 창업일 2022-03-01 청년 */
const su = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation",
  constructionCost: "1000000000", usageApprovalDate: "2026-12-15",
  isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: "yes", startupOutsideCongestion: "yes",
  startupIndustry: "manufacturing", startupIndustryExcluded: "no", startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true,
  startupDirectUseWhole: true,
  ...p,
});
/** C1 — 법인 토지 매매 12억 · 공장 지방 이전 · 토지만 취득(동시 취득 아님 — 착공일 판정) · 초과액 없음 */
const fr = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: "1200000000", balancePaymentDate: "2026-12-15",
  isFactoryRelocReduction: true, factoryRelocFromMajorCity: true, factoryRelocToOutsideCongestion: "yes", factoryRelocMovedAfter2022: true,
  factoryRelocIndustryScale: true, factoryRelocOldOperationStartDate: "2015-03-01", factoryRelocOldOperationStopDate: "2026-12-01", factoryRelocOldLeased: "no",
  factoryRelocNewBusinessStartDate: "2027-01-10", factoryRelocOldClosedDate: "2027-03-31",
  factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: "2027-02-01",
  factoryRelocExceeds: "no", minTaxSameOwnerPriorTax: "0",
  ...p,
});
/** C3 — 초과액 있음: 이전 전 18억 · 이전 후 토지 12억 + 건축물 8억(사실상 취득가격) */
const frExcess = (p: Partial<FormState> = {}) => fr({
  factoryRelocExceeds: "yes", factoryRelocValueBasis: "actual_price",
  factoryRelocOldTotal: "1,800,000,000", factoryRelocNewLandTotal: "1,200,000,000", factoryRelocNewBuildingTotal: "800,000,000", ...p,
});

const KEYS = /^(isKnowledgeCenterReduction|knowledgeCenter|isStartupReduction|startup|ventureConfirmDate|isFactoryRelocReduction|factoryReloc|minTaxSameOwnerPriorTax)/;
const keys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => KEYS.test(k)).sort();
const parse = (f: FormState) => {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success).toBe(true);
  return { body, data: (parsed.success ? parsed.data : {}) as Record<string, unknown> };
};
const engineOf = (f: FormState) => calcAcquisitionTax(parse(f).data as unknown as AcquisitionTaxInput);

describe("술어 격자 — 카드 노출 (원인 × 취득자 × 물건)", () => {
  const grid: [string, Partial<FormState>, boolean, boolean, boolean][] = [
    // 이름, 변경, §58의2, §58의3, §80
    ["법인 건물 신축", {}, true, true, true],
    ["건물 증축", { acquisitionCause: "extension" }, true, true, true],
    ["건물 개축", { acquisitionCause: "reconstruction" }, false, true, true],
    ["건물 매매(분양)", { acquisitionCause: "purchase" }, true, true, true],
    ["건물 공매·경매", { acquisitionCause: "auction" }, false, true, true],
    ["건물 교환", { acquisitionCause: "exchange" }, false, true, true],
    ["토지 매매", { propertyType: "land", acquisitionCause: "purchase" }, true, true, true],
    ["토지 신축", { propertyType: "land" }, false, true, true],
    ["건물 증여", { acquisitionCause: "gift" }, false, false, false],
    ["건물 부담부증여", { acquisitionCause: "burdened_gift" }, false, false, false],
    ["건물 상속", { acquisitionCause: "inheritance" }, false, false, false],
    ["개인 건물 신축", { acquiredBy: "individual" }, true, true, true],
    ["국가·지자체", { acquiredBy: "government" }, false, false, false],
    ["주택 매매", { propertyType: "housing", acquisitionCause: "purchase" }, false, false, false],
    ["농지", { propertyType: "farmland", acquisitionCause: "purchase" }, false, false, false],
  ];
  it.each(grid)("%s", (_n, p, k, s, f) => {
    const form = { ...INITIAL_FORM, propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation", ...p } as FormState;
    expect([knowledgeCenterFlags(form).visible, startupFlags(form).visible, factoryRelocFlags(form).visible]).toEqual([k, s, f]);
  });
  it("§58의2 범위 — 2017.1.1.~2028.12.31. · §80 범위 — 2022.1.1.~2027.12.31.", () => {
    const at = (d: string) => kc({ usageApprovalDate: d });
    expect(knowledgeCenterFlags(at("2016-12-31")).outOfRange).toBe(true);
    expect(knowledgeCenterFlags(at("2017-01-01")).on).toBe(true);
    expect(knowledgeCenterFlags(at("2028-12-31")).on).toBe(true);
    expect(knowledgeCenterFlags(at("2029-01-01")).outOfRange).toBe(true);
    const frAt = (d: string) => fr({ balancePaymentDate: d });
    expect(factoryRelocFlags(frAt("2021-12-31")).outOfRange).toBe(true);
    expect(factoryRelocFlags(frAt("2022-01-01")).on).toBe(true);
    expect(factoryRelocFlags(frAt("2027-12-31")).on).toBe(true);
    expect(factoryRelocFlags(frAt("2028-01-01")).outOfRange).toBe(true);
  });
  it("조건부 칸 — 소재지는 2026.1.1. 이후 설립자만 · 설립승인일은 수도권(인구감소지역 제외)만 · 분양·임대는 중소기업 칸", () => {
    expect(knowledgeCenterFlags(kc()).region).toBe(true);
    expect(knowledgeCenterFlags(kc({ usageApprovalDate: "2025-12-31" })).region).toBe(false);
    expect(knowledgeCenterFlags(kcBuyer()).region).toBe(false);
    expect(knowledgeCenterFlags(kc()).approvalDate).toBe(false);
    expect(knowledgeCenterFlags(kc({ knowledgeCenterRegionCode: SGG.capital })).approvalDate).toBe(true);
    expect(knowledgeCenterFlags(kc({ knowledgeCenterRegionCode: SGG.capitalDecline })).approvalDate).toBe(false);
    expect(knowledgeCenterFlags(kc({ knowledgeCenterRegionCode: "99999" })).approvalDate).toBe(false);
    expect(knowledgeCenterFlags(kc({ knowledgeCenterPurpose: "lease_sale_to_sme" })).leaseToSme).toBe(true);
    expect(knowledgeCenterFlags(kc()).leaseToSme).toBe(false);
  });
  it("조건부 칸 — 토지만 취득일 때 착공일 · 정당한 사유는 토지·건축물 모두(AF-06) · 정당한 사유가 있으면 착공일 불필요 · 초과액 예일 때만 네 칸", () => {
    expect(factoryRelocFlags(fr()).justCause).toBe(true);
    expect(factoryRelocFlags(fr()).constructionStart).toBe(true);
    expect(factoryRelocFlags(fr({ factoryRelocJustCause: true })).constructionStart).toBe(false);
    expect(factoryRelocFlags(fr({ propertyType: "building" })).justCause).toBe(true);
    expect(factoryRelocFlags(fr({ propertyType: "building" })).constructionStart).toBe(false);
    expect(factoryRelocFlags(fr()).exceeds).toBe(false);
    expect(factoryRelocFlags(frExcess()).exceeds).toBe(true);
  });
  it("벤처 구분일 때만 확인일·벤처 요건", () => {
    expect(startupFlags(su()).venture).toBe(false);
    expect(startupFlags(su({ startupKind: "startup_venture" })).venture).toBe(true);
  });
});

describe("④ 변환 — 카드가 보이고 켜진 경우만 · 숨은 칸·꺼진 카드는 키가 없다", () => {
  it("KC 설립자(비수도권) — 용도·사업시설·소재지가 실리고 승인일·분양 칸은 없다 · Step0 regionCode는 안 건드린다", () => {
    const { body } = parse(kc());
    expect(body).toMatchObject({ isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, knowledgeCenterRegionCode: SGG.nonCapital });
    expect(keys(body)).toEqual(["isKnowledgeCenterReduction", "knowledgeCenterBusinessFacility", "knowledgeCenterPurpose", "knowledgeCenterRegionCode"]);
    expect(body).not.toHaveProperty("regionCode");
    expect(parse(kc({ regionCode: SGG.capital })).body).toMatchObject({ knowledgeCenterRegionCode: SGG.nonCapital });
  });
  it("KC 수도권 — 설립승인일이 실린다 · 인구감소지역 접경이면 승인일을 싣지 않는다 · 목록 밖 코드는 싣지 않는다", () => {
    expect(parse(kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01" })).body).toMatchObject({ knowledgeCenterApprovalDate: "2026-03-01" });
    expect(buildAcquisitionTaxBody(kc({ knowledgeCenterRegionCode: SGG.capitalDecline, knowledgeCenterApprovalDate: "2026-03-01" }))).not.toHaveProperty("knowledgeCenterApprovalDate");
    expect(buildAcquisitionTaxBody(kc({ knowledgeCenterRegionCode: SGG.nonCapital, knowledgeCenterApprovalDate: "2026-03-01" }))).not.toHaveProperty("knowledgeCenterApprovalDate");
  });
  it("KC — 2025 취득 설립자는 소재지를 싣지 않는다 · 분양·임대일 때만 중소기업 확인", () => {
    const old = kc({ usageApprovalDate: "2025-12-31", knowledgeCenterRegionCode: SGG.capital });
    expect(buildAcquisitionTaxBody(old)).not.toHaveProperty("knowledgeCenterRegionCode");
    expect(buildAcquisitionTaxBody(kc())).not.toHaveProperty("knowledgeCenterSme");
    expect(buildAcquisitionTaxBody(kc({ knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterSme: true }))).toMatchObject({ knowledgeCenterSme: true });
  });
  it("KC ② 입주자 — 최초 분양·중소기업·사업시설만 · 소재지·용도 없음", () => {
    const { body } = parse(kcBuyer());
    expect(keys(body)).toEqual(["isKnowledgeCenterReduction", "knowledgeCenterBusinessFacility", "knowledgeCenterFirstSale", "knowledgeCenterSme"]);
    expect(buildAcquisitionTaxBody(kcBuyer({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterPurpose: "direct_use" }))).not.toHaveProperty("knowledgeCenterRegionCode");
  });
  it("SU 창업중소기업 — 확인 칸이 boolean · 창업 장소는 문자열 · 벤처 칸은 빠진다", () => {
    const { body } = parse(su());
    expect(body).toMatchObject({
      isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: true, startupOutsideCongestion: "yes",
      startupIndustry: "manufacturing", startupIndustryExcluded: false, startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true, startupDirectUseWhole: true,
    });
    expect(body).not.toHaveProperty("ventureConfirmDate");
    expect(body).not.toHaveProperty("startupVentureQualified");
    const venture = buildAcquisitionTaxBody(su({ startupKind: "startup_venture", ventureConfirmDate: "2023-05-01", startupVentureQualified: true }));
    expect(venture).toMatchObject({ startupKind: "startup_venture", ventureConfirmDate: "2023-05-01", startupVentureQualified: true });
  });
  it("SU 미응답은 싣지 않는다 — 청년·창업 장소·업종 제외 질문", () => {
    const b = buildAcquisitionTaxBody(su({ startupYouth: "", startupOutsideCongestion: "", startupIndustryExcluded: "", startupIndustry: "" }));
    for (const k of ["startupYouth", "startupOutsideCongestion", "startupIndustryExcluded", "startupIndustry"]) expect(b).not.toHaveProperty(k);
    expect(buildAcquisitionTaxBody(su({ startupYouth: "no", startupOutsideCongestion: "no", startupIndustryExcluded: "yes" }))).toMatchObject({ startupYouth: false, startupOutsideCongestion: "no", startupIndustryExcluded: true });
  });
  it("AF-01 창업벤처는 창업 장소(과밀억제권역) 질문이 없다 — 술어 꺼짐 · ⑧ 통과 · ④ 미전송 · 엔진 성립 7,900,000", () => {
    const venture = (p: Partial<FormState> = {}) =>
      su({ startupKind: "startup_venture", ventureConfirmDate: "2023-06-01", startupVentureQualified: true, ...p });
    expect(startupFlags(su()).outsideCongestion).toBe(true);
    expect(startupFlags(su({ startupKind: "" })).outsideCongestion).toBe(false);
    for (const where of ["", "no", "yes"] as const) {
      const f = venture({ startupOutsideCongestion: where });
      expect(startupFlags(f).outsideCongestion, where).toBe(false);
      expect(validateStep(5, f), where).toBeNull();
      expect(buildAcquisitionTaxBody(f), where).not.toHaveProperty("startupOutsideCongestion");
      const r = engineOf(f);
      expect(r.startupDetail?.isEligible, where).toBe(true);
      expect(r.reductionAmount).toBe(21_000_000);
      expect(r.totalTaxAfterReduction).toBe(7_900_000);
    }
  });
  it("AF-11 ⑧ 신축·증축 설립자의 설립승인일이 사용승인일(취득일) 뒤면 차단 · 같은 날·앞·토지 매입 뒤 승인은 통과", () => {
    const cap = (p: Partial<FormState>) => kc({ knowledgeCenterRegionCode: SGG.capital, ...p });
    expect(validateStep(5, cap({ knowledgeCenterApprovalDate: "2026-12-20" }))).toMatch(/설립승인일\(2026-12-20\)이 사용승인일\(취득일 2026-12-15\) 뒤입니다/);
    expect(validateStep(5, cap({ acquisitionCause: "extension", knowledgeCenterApprovalDate: "2026-12-20" }))).toMatch(/사용승인일/);
    expect(validateStep(5, cap({ knowledgeCenterApprovalDate: "2026-12-15" }))).toBeNull();
    expect(validateStep(5, cap({ knowledgeCenterApprovalDate: "2026-03-01" }))).toBeNull();
    const land = cap({ propertyType: "land", acquisitionCause: "purchase", constructionCost: "", usageApprovalDate: "", reportedPrice: "500000000", balancePaymentDate: "2026-12-15", knowledgeCenterApprovalDate: "2027-03-01" });
    expect(knowledgeCenterFlags(land).approvalDate).toBe(true);
    expect(validateStep(5, land)).toBeNull();
  });
  it("FR 초과액 없음(아니오) — 날짜·확인·최소납부 합산만 · 초과액 네 칸·화면 전용 질문은 없다", () => {
    const { body } = parse(fr());
    expect(body).toMatchObject({
      isFactoryRelocReduction: true, factoryRelocFromMajorCity: true, factoryRelocToOutsideCongestion: "yes", factoryRelocMovedAfter2022: true, factoryRelocIndustryScale: true,
      factoryRelocOldOperationStartDate: "2015-03-01", factoryRelocOldOperationStopDate: "2026-12-01", factoryRelocOldLeased: "no",
      factoryRelocNewBusinessStartDate: "2027-01-10", factoryRelocOldClosedDate: "2027-03-31", factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: "2027-02-01", minTaxSameOwnerPriorTax: 0,
    });
    for (const k of ["factoryRelocExceeds", "factoryRelocValueBasis", "factoryRelocOldTotal", "factoryRelocNewLandTotal", "factoryRelocNewBuildingTotal", "factoryRelocJustCause", "factoryRelocTrialRunDays"]) {
      expect(body).not.toHaveProperty(k);
    }
  });
  it("FR 초과액 예 — 가액 기준과 세 합계가 실린다 · 미응답(\"\")이면 싣지 않는다", () => {
    expect(parse(frExcess()).body).toMatchObject({
      factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 1_800_000_000, factoryRelocNewLandTotal: 1_200_000_000, factoryRelocNewBuildingTotal: 800_000_000,
    });
    const un = buildAcquisitionTaxBody(frExcess({ factoryRelocExceeds: "" }));
    for (const k of ["factoryRelocValueBasis", "factoryRelocOldTotal", "factoryRelocNewLandTotal", "factoryRelocNewBuildingTotal"]) expect(un).not.toHaveProperty(k);
    // 합계 0은 0으로 싣는다(빈칸과 구분)
    expect(buildAcquisitionTaxBody(frExcess({ factoryRelocOldTotal: "0" }))).toMatchObject({ factoryRelocOldTotal: 0 });
  });
  it("FR 토지·정당한 사유·시운전 — 건축물이면 착공일은 싣지 않고 정당한 사유는 싣는다(AF-06) · 시운전은 정수일 때만", () => {
    expect(buildAcquisitionTaxBody(fr({ propertyType: "building" }))).not.toHaveProperty("factoryRelocConstructionStartDate");
    expect(buildAcquisitionTaxBody(fr({ propertyType: "building", factoryRelocJustCause: true }))).toMatchObject({ factoryRelocJustCause: true });
    expect(buildAcquisitionTaxBody(fr({ propertyType: "building" }))).not.toHaveProperty("factoryRelocJustCause");
    expect(buildAcquisitionTaxBody(fr({ factoryRelocJustCause: true }))).toMatchObject({ factoryRelocJustCause: true });
    expect(buildAcquisitionTaxBody(fr({ factoryRelocTrialRunDays: "30" }))).toMatchObject({ factoryRelocTrialRunDays: 30 });
    expect(buildAcquisitionTaxBody(fr({ factoryRelocTrialRunDays: "0" }))).toMatchObject({ factoryRelocTrialRunDays: 0 });
    expect(buildAcquisitionTaxBody(fr({ factoryRelocTrialRunDays: "" }))).not.toHaveProperty("factoryRelocTrialRunDays");
  });
  it("원인·물건·취득자를 바꾸면 세 카드 키가 모두 사라진다", () => {
    const all = (p: Partial<FormState>) => ({ ...su(), ...fr(), ...kc(), ...p }) as FormState;
    expect(keys(buildAcquisitionTaxBody(all({ propertyType: "land", acquisitionCause: "purchase", reportedPrice: "100000000", balancePaymentDate: "2026-12-15" })))).not.toEqual([]);
    for (const p of [
      { acquisitionCause: "inheritance" }, { acquisitionCause: "gift", contractDate: "2026-06-01" }, { acquiredBy: "government" },
      { propertyType: "housing", acquisitionCause: "purchase", reportedPrice: "100000000", balancePaymentDate: "2026-12-15", houseCountAfter: "1" },
    ] as Partial<FormState>[]) {
      expect(keys(buildAcquisitionTaxBody(all(p))), JSON.stringify(p)).toEqual([]);
    }
  });
  it("토글 OFF → 키 없음 · 범위 밖 취득일(KC·FR) → 키 없음", () => {
    expect(keys(buildAcquisitionTaxBody(kc({ isKnowledgeCenterReduction: false })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(su({ isStartupReduction: false })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(fr({ isFactoryRelocReduction: false })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(kc({ usageApprovalDate: "2029-01-01" })))).toEqual([]);
    expect(keys(buildAcquisitionTaxBody(fr({ balancePaymentDate: "2028-01-01" })))).toEqual([]);
  });
});

describe("⑫ Zod — body가 strip 없이 통과한다", () => {
  it("격자", () => {
    const forms = [
      kc(), kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01" }), kc({ knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterSme: true }),
      kcBuyer(), su(), su({ startupKind: "startup_venture", ventureConfirmDate: "2023-05-01", startupVentureQualified: true }),
      fr(), frExcess(), fr({ factoryRelocJustCause: true, factoryRelocConstructionStartDate: "", factoryRelocTrialRunDays: "30" }), fr({ propertyType: "building" }),
    ];
    for (const f of forms) {
      const { body, data } = parse(f);
      for (const k of Object.keys(body)) expect(data, k).toHaveProperty(k);
    }
  });
});

describe("엔진 결과 — 화면 body로 계산 (계획 §8 케이스 매트릭스)", () => {
  it("B1 설립자 비수도권 35% — 감면 9,800,000 · 합계 31,600,000 → 20,540,000", () => {
    const r = engineOf(kc());
    expect(r.reductionType).toBe("knowledge_center");
    expect(r.reductionAmount).toBe(9_800_000);
    expect(r.totalTaxAfterReduction).toBe(20_540_000);
  });
  it("B2 수도권 + 설립승인 2026-03-01 → 15% 4,200,000 → 26,860,000 · B3 승인 2025-12-31 → 35%", () => {
    expect(engineOf(kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01" })).totalTaxAfterReduction).toBe(26_860_000);
    expect(engineOf(kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2025-12-31" })).totalTaxAfterReduction).toBe(20_540_000);
  });
  it("B4 ② 입주자 분양 2억 35% → 2,800,000 → 5,980,000", () => {
    const r = engineOf(kcBuyer());
    expect(r.knowledgeCenterDetail?.path).toBe("first_buyer");
    expect(r.reductionAmount).toBe(2_800_000);
    expect(r.totalTaxAfterReduction).toBe(5_980_000);
  });
  it("A 창업 75% — 감면 21,000,000 → 7,900,000 · N2 4년 초과(청년 아님) 불성립", () => {
    const r = engineOf(su());
    expect(r.reductionType).toBe("startup");
    expect(r.reductionAmount).toBe(21_000_000);
    expect(r.totalTaxAfterReduction).toBe(7_900_000);
    const n2 = engineOf(su({ startupYouth: "no" }));
    expect(n2.startupDetail?.isEligible).toBe(false);
    expect(n2.reductionAmount).toBe(0);
  });
  it("C1 §80 토지 12억 · 초과액 없음 → 85% 40,800,000 → 8,280,000", () => {
    const r = engineOf(fr());
    expect(r.reductionType).toBe("factory_relocation");
    expect(r.reductionAmount).toBe(40_800_000);
    expect(r.totalTaxAfterReduction).toBe(8_280_000);
  });
  it("C3 §80 초과액 — 초과 1.2억 · 초과 세액 4,800,000 · 감면 36,720,000 → 12,972,000", () => {
    const r = engineOf(frExcess());
    expect(r.factoryRelocDetail?.excess).toBe(120_000_000);
    expect(r.reductionAmount).toBe(36_720_000);
    expect(r.totalTaxAfterReduction).toBe(12_972_000);
  });
  it("FR-3 날짜 요건 미충족 — 조업 3개월(6개월 미만) → 불성립 사유 · 철거일이 기한 뒤 → 불성립", () => {
    const short = engineOf(fr({ factoryRelocOldOperationStartDate: "2026-09-01", factoryRelocOldOperationStopDate: "2026-12-01" }));
    expect(short.factoryRelocDetail?.isEligible).toBe(false);
    expect(short.factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("계속 조업하지 않았습니다");
    expect(short.reductionAmount).toBe(0);
    const late = engineOf(fr({ factoryRelocOldClosedDate: "2027-07-11" }));
    expect(late.factoryRelocDetail?.ineligibleReasons.join(" ")).toContain("철거·폐쇄일");
  });
});

describe("⑧ 검증 — 엔진 「…입력 필요」 1:1 (범위 밖 값·「아니오」 응답은 막지 않는다)", () => {
  it("채운 폼은 통과", () => {
    for (const f of [
      kc(), kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01" }), kc({ knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterSme: true }),
      kcBuyer(), su(), su({ startupKind: "startup_venture", ventureConfirmDate: "2023-05-01", startupVentureQualified: true }),
      fr(), frExcess(), fr({ factoryRelocJustCause: true, factoryRelocConstructionStartDate: "" }),
    ]) {
      expect(validateStep(5, f), f.acquisitionCause).toBeNull();
    }
  });
  const blocks: [string, FormState, RegExp][] = [
    ["§58의2 용도 미선택", kc({ knowledgeCenterPurpose: "" }), /용도/],
    ["§58의2 사업시설용 OFF", kc({ knowledgeCenterBusinessFacility: false }), /사업시설용/],
    ["§58의2 분양·임대 중소기업 OFF", kc({ knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterSme: false }), /중소기업/],
    ["§58의2 소재지 미선택(2026+)", kc({ knowledgeCenterRegionCode: "" }), /소재지 시·군·구/],
    ["§58의2 수도권 설립승인일 미입력", kc({ knowledgeCenterRegionCode: SGG.capital }), /설립승인일/],
    ["§58의2② 최초 분양 OFF", kcBuyer({ knowledgeCenterFirstSale: false }), /최초로 분양/],
    ["§58의2② 중소기업 OFF", kcBuyer({ knowledgeCenterSme: false }), /중소기업/],
    ["§58의2② 사업시설 OFF", kcBuyer({ knowledgeCenterBusinessFacility: false }), /사업시설용/],
    ["§58의3 구분 미선택", su({ startupKind: "" }), /구분/],
    ["§58의3 창업일 미입력", su({ startupDate: "" }), /창업일/],
    ["§58의3 벤처 확인일 미입력", su({ startupKind: "startup_venture", startupVentureQualified: true }), /확인일/],
    ["§58의3 청년 미응답", su({ startupYouth: "" }), /청년창업/],
    ["§58의3 창업 장소 미응답", su({ startupOutsideCongestion: "" }), /과밀억제권역 밖/],
    ["§58의3 업종 미선택", su({ startupIndustry: "" }), /창업 업종/],
    ["§58의3 업종 제외 미응답", su({ startupIndustryExcluded: "" }), /제외 항목/],
    ["§58의3 창업 제외 사유 확인 OFF", su({ startupNotExcludedCase: false }), /창업으로 보지 않는 경우/],
    ["§58의3 업종 계속 OFF", su({ startupSameBusiness: false }), /계속 영위/],
    ["§58의3 중소기업 OFF", su({ startupSme: false }), /중소기업/],
    ["§58의3 벤처 요건 OFF", su({ startupKind: "startup_venture", ventureConfirmDate: "2023-05-01" }), /창업벤처 대상 기업/],
    ["§58의3 전부 직접 사용 OFF", su({ startupDirectUseWhole: false }), /전부를 직접 사용/],
    ["§80 대도시 공장 OFF", fr({ factoryRelocFromMajorCity: false }), /대도시/],
    ["§80 2022 이후 이전 OFF", fr({ factoryRelocMovedAfter2022: false }), /2022\.1\.1\. 이후 이전/],
    ["§80 업종·규모 OFF", fr({ factoryRelocIndustryScale: false }), /200㎡/],
    ["§80 이전지 과밀억제권역 미응답", fr({ factoryRelocToOutsideCongestion: "" }), /이전지가 과밀억제권역/],
    ["§80 조업 시작일 미입력", fr({ factoryRelocOldOperationStartDate: "" }), /조업 시작일/],
    ["§80 조업 중단일 미입력", fr({ factoryRelocOldOperationStopDate: "" }), /조업 중단일/],
    ["§80 임차 여부 미응답", fr({ factoryRelocOldLeased: "" }), /임차한 공장/],
    ["§80 이전지 사업 시작일 미입력", fr({ factoryRelocNewBusinessStartDate: "" }), /사업 시작일/],
    ["§80 시운전 일수 형식 오류", fr({ factoryRelocTrialRunDays: "1.5" }), /시운전/],
    ["§80 철거·폐쇄일 미입력", fr({ factoryRelocOldClosedDate: "" }), /철거·폐쇄일/],
    ["§80 토지 착공일 미입력", fr({ factoryRelocConstructionStartDate: "" }), /착공일/],
    ["§80 초과액 질문 미응답", fr({ factoryRelocExceeds: "" }), /이전 전보다 큰지/],
    ["§80 초과액 예 + 가액 기준 미선택", frExcess({ factoryRelocValueBasis: "" }), /가액 기준/],
    ["§80 초과액 예 + 이전 전 합계 미입력", frExcess({ factoryRelocOldTotal: "" }), /이전 전 공장용 부동산 가액 합계/],
    ["§80 초과액 예 + 토지 합계 미입력", frExcess({ factoryRelocNewLandTotal: "" }), /토지 가액 합계/],
    ["§80 초과액 예 + 건축물 합계 미입력", frExcess({ factoryRelocNewBuildingTotal: "" }), /건축물 가액 합계/],
    ["§80 최소납부 합산 미입력", fr({ minTaxSameOwnerPriorTax: "" }), /동일 소유자·연접/],
  ];
  it.each(blocks)("%s → 차단", (_n, f, re) => {
    expect(validateStep(5, f)).toMatch(re);
  });
  it("§80 초과액 「아니오」면 네 칸이 비어 있어도 통과하고 body에도 없다 (3중 패턴)", () => {
    const f = fr({ factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: "", factoryRelocNewLandTotal: "", factoryRelocNewBuildingTotal: "" });
    expect(validateStep(5, f)).toBeNull();
    expect(buildAcquisitionTaxBody(f)).not.toHaveProperty("factoryRelocOldTotal");
  });
  it("범위 밖 값은 막지 않는다 — 조업 3개월·철거 기한 뒤·4년 초과·「아니오」 응답·이전지 「아니오」", () => {
    for (const f of [
      fr({ factoryRelocOldOperationStartDate: "2026-09-01" }), fr({ factoryRelocOldClosedDate: "2027-12-31" }), su({ startupYouth: "no" }),
      su({ startupOutsideCongestion: "no" }), su({ startupIndustryExcluded: "yes" }), fr({ factoryRelocToOutsideCongestion: "no" }),
      kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2025-12-31" }),
    ]) expect(validateStep(5, f)).toBeNull();
  });
  it("숨은 칸·꺼진 카드·범위 밖 취득일·원인 불일치는 막지 않는다 (3중 패턴)", () => {
    expect(validateStep(5, kc({ knowledgeCenterRegionCode: "", usageApprovalDate: "2025-12-31" }))).toBeNull();
    expect(validateStep(5, kc({ knowledgeCenterRegionCode: "", usageApprovalDate: "2029-01-01" }))).toBeNull();
    expect(validateStep(5, kcBuyer({ knowledgeCenterRegionCode: "" }))).toBeNull();
    expect(validateStep(5, kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "", isKnowledgeCenterReduction: false }))).toBeNull();
    expect(validateStep(5, su({ startupDate: "", isStartupReduction: false }))).toBeNull();
    expect(validateStep(5, su({ startupDate: "", acquisitionCause: "inheritance" }))).toBeNull();
    expect(validateStep(5, fr({ factoryRelocOldClosedDate: "", balancePaymentDate: "2028-01-01" }))).toBeNull();
    expect(validateStep(5, fr({ factoryRelocOldClosedDate: "", acquiredBy: "government" }))).toBeNull();
    expect(validateStep(5, fr({ factoryRelocConstructionStartDate: "", propertyType: "building" }))).toBeNull();
    expect(validateStep(5, su({ startupVentureQualified: false }))).toBeNull();
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본은 기본값", () => {
  it("저장된 값 그대로 복원된다", () => {
    const saved = {
      ...frExcess({
        factoryRelocTrialRunDays: "30", factoryRelocJustCause: true,
        isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01",
        isStartupReduction: true, startupKind: "startup_venture", ventureConfirmDate: "2023-05-01", startupYouth: "yes", startupIndustry: "manufacturing", startupVentureQualified: true,
      }),
    } as unknown as Record<string, unknown>;
    expect(normalizeAcquisitionForm(saved)).toMatchObject({
      isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "lease_sale_to_sme", knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01",
      isStartupReduction: true, startupKind: "startup_venture", ventureConfirmDate: "2023-05-01", startupYouth: "yes", startupIndustry: "manufacturing", startupVentureQualified: true,
      isFactoryRelocReduction: true, factoryRelocExceeds: "yes", factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: "1,800,000,000", factoryRelocTrialRunDays: "30",
      factoryRelocJustCause: true, factoryRelocOldLeased: "no",
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값 · 이상한 값은 보존하되 ⑧·④가 미응답으로 읽는다", () => {
    expect(normalizeAcquisitionForm({ propertyType: "building" })).toMatchObject({
      isKnowledgeCenterReduction: false, knowledgeCenterRegionCode: "", startupKind: "", startupYouth: "", factoryRelocExceeds: "", factoryRelocOldTotal: "",
    });
    const bad = su({ startupYouth: "maybe" as never });
    expect(normalizeAcquisitionForm(bad as unknown as Record<string, unknown>).startupYouth).toBe("maybe");
    expect(validateStep(5, bad)).toMatch(/청년창업/);
    expect(buildAcquisitionTaxBody(bad)).not.toHaveProperty("startupYouth");
  });
});

describe("표시 보조 · §180 배너 이름", () => {
  it("소재지 판정 줄", () => {
    const line = (f: FormState) => knowledgeCenterAreaLine(f, knowledgeCenterFlags(f).acquisitionDate);
    expect(line(kc())).toContain("수도권 밖");
    expect(line(kc({ knowledgeCenterRegionCode: SGG.capital }))).toContain("수도권(인구감소지역 제외)");
    expect(line(kc({ knowledgeCenterRegionCode: SGG.capitalDecline }))).toContain("인구감소지역");
    expect(line(kc({ knowledgeCenterRegionCode: "" }))).toContain("소재지 시·군·구를 고르면");
  });
  it("창업 기간 미리보기 · §80 기한 미리보기", () => {
    expect(startupPeriodPreview(su(), "2026-12-15")).toContain("5년 이내(2027-03-01까지)");
    expect(startupPeriodPreview(su({ startupYouth: "no" }), "2026-12-15")).toContain("기간 밖");
    expect(startupPeriodPreview(su({ startupYouth: "" }), "2026-12-15")).toContain("청년창업 여부를 선택");
    expect(factoryRelocDatePreview(fr(), "2026-12-15")).toMatch(/계속 조업 6개월 만료일 2015-09-01.*충족.*철거·폐쇄 기한 2027-07-10까지.*착공 기한 2027-06-15까지/);
  });
  it("§180 배너 이름 — 켜진 다른 감면만 · 자기 자신 제외", () => {
    expect(businessReductionNames({ ...kc(), isStartupReduction: true, isFactoryRelocReduction: true })).toEqual(["지식산업센터", "창업중소기업", "공장 지방 이전"]);
    expect(competingReductionNames({ ...kc(), isStartupReduction: true }, "지식산업센터")).toEqual(["창업중소기업"]);
    expect(competingReductionNames({ ...kc(), isVacantHouseReduction: true }, "지식산업센터")).toEqual(["빈집 정비"]);
    expect(competingReductionNames(kc(), "지식산업센터")).toEqual([]);
    // 기존 카드 쪽 배너도 새 감면을 안다
    expect(competingReductionNames(kc(), "빈집 정비")).toEqual(["지식산업센터"]);
  });
});

describe("저장본 이상값 — ⑧이 막아야 ⑫ 400·엔진 막다른 길이 없다 (동기화 점검 2026-12-22)", () => {
  it("목록에 없는 소재지 코드 — ⑧ 차단 · ④ 미전송 (경기 5자리 41110이 엔진에서 수도권 「설립승인일 입력 필요」로 빠지던 길)", () => {
    for (const code of ["41110", "abc", "1234"]) {
      const f = kc({ knowledgeCenterRegionCode: code });
      expect(validateStep(5, f), code).toMatch(/소재지 시·군·구/);
      expect(buildAcquisitionTaxBody(f), code).not.toHaveProperty("knowledgeCenterRegionCode");
    }
    expect(validateStep(5, kc({ knowledgeCenterRegionCode: SGG.capital, knowledgeCenterApprovalDate: "2026-03-01" }))).toBeNull();
  });
  it("§80 음수 가액·최소납부 합산 — ⑧ 차단 (화면 칸은 음수를 만들지 않는다)", () => {
    expect(validateStep(5, frExcess({ factoryRelocOldTotal: "-1" }))).toMatch(/가액 합계는 0 이상/);
    expect(validateStep(5, frExcess({ factoryRelocNewBuildingTotal: "-800,000,000" }))).toMatch(/가액 합계는 0 이상/);
    expect(validateStep(5, fr({ minTaxSameOwnerPriorTax: "-5" }))).toMatch(/취득세 합계는 0 이상/);
    // 초과액 「아니오」면 숨은 네 칸의 음수 저장값은 막지 않고 싣지도 않는다
    const hidden = fr({ factoryRelocOldTotal: "-1" });
    expect(validateStep(5, hidden)).toBeNull();
    expect(buildAcquisitionTaxBody(hidden)).not.toHaveProperty("factoryRelocOldTotal");
  });
  it("시운전 일수 — 안전 정수를 넘는 수는 ⑧ 차단 · ④ 미전송 (Zod 4 int()가 400)", () => {
    const big = fr({ factoryRelocTrialRunDays: "99999999999999999999" });
    expect(validateStep(5, big)).toMatch(/시운전 기간/);
    expect(buildAcquisitionTaxBody(big)).not.toHaveProperty("factoryRelocTrialRunDays");
    expect(acquisitionTaxInputSchema.safeParse({ ...buildAcquisitionTaxBody(fr()), factoryRelocTrialRunDays: 1e20 }).success).toBe(false);
    expect(parse(fr({ factoryRelocTrialRunDays: "30" })).body).toMatchObject({ factoryRelocTrialRunDays: 30 });
  });
});

describe("V-9 규칙 §8① 공장 업종 문구 — 취득일로 시행본이 갈린다(지특칙 부칙 제601호 제2조)", () => {
  it("2025-12-31 취득은 「지방세법 시행규칙」 별표 2 업종(29호 제외 포함) · 2026-01-01 취득은 한국표준산업분류", () => {
    const before = factoryRelocIndustryText("2025-12-31");
    expect(before).toContain("「지방세법 시행규칙」 별표 2");
    expect(before).toContain("수도사업");
    expect(before).toContain("29호");
    expect(before).toContain("산업용 기계 및 장비 수리업은 없음");
    expect(before).not.toContain("한국표준산업분류");
    const from = factoryRelocIndustryText("2026-01-01");
    expect(from).toContain("한국표준산업분류의 제조업 또는 전기·가스·증기 및 공기조절 공급업");
    expect(from).not.toContain("별표 2");
    expect(factoryRelocIndustryText("2022-01-01")).toBe(before);
  });
});
