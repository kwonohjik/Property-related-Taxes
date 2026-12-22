/**
 * 공장 지방 이전(§80) 화면 입력 — 후속 리뷰 anchor (docs/review/acquisition-reduction-followup-2026-12/report.md)
 * AF-02 동시 취득 칸 · AF-06 건축물 정당한 사유 · Q-2 법인·특수 단계 「과밀억제권역 소재」 모순 · AF-07 조업일·철거일 선후 ·
 * AF-08 이전 후 합계 ↔ 이번 취득 과세표준 · AF-26 저장본 이상값(목록 밖 enum·형식 밖 날짜) — 술어 · ④ · ⑧ · ⑫ · 엔진
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { factoryRelocDatePreview } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 법인 토지 매매 12억 · 2026-12-15 · 공장 지방 이전 · 토지만 취득(착공 2027-02-01) · 초과액 없음 */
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
} as FormState);
const frExcess = (p: Partial<FormState> = {}) => fr({
  factoryRelocExceeds: "yes", factoryRelocValueBasis: "actual_price",
  factoryRelocOldTotal: "1,800,000,000", factoryRelocNewLandTotal: "1,200,000,000", factoryRelocNewBuildingTotal: "800,000,000", ...p,
});
const kc = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation",
  constructionCost: "1000000000", usageApprovalDate: "2026-12-15",
  isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, knowledgeCenterRegionCode: "51150",
  ...p,
} as FormState);
const su = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "corporation",
  constructionCost: "1000000000", usageApprovalDate: "2026-12-15",
  isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: "yes", startupOutsideCongestion: "yes",
  startupIndustry: "manufacturing", startupIndustryExcluded: "no", startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true,
  startupDirectUseWhole: true,
  ...p,
} as FormState);
const parse = (f: FormState) => {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success).toBe(true);
  return { body, data: (parsed.success ? parsed.data : {}) as Record<string, unknown> };
};
const engineOf = (f: FormState) => calcAcquisitionTax(parse(f).data as unknown as AcquisitionTaxInput);

describe("AF-02 토지·건축물 동시 취득 — 규칙 §8②4호 「동시에 취득하였을 때에는 … 6개월 이내에 사업을 시작」", () => {
  it("술어 — 토지면 동시 취득 질문 · 「아니오」일 때만 착공일 칸(정당한 사유 없으면 필수) · 건축물은 묻지 않는다", () => {
    const un = factoryRelocFlags(fr({ factoryRelocLandWithBuilding: "" }));
    expect([un.landWithBuilding, un.constructionDate, un.constructionStart]).toEqual([true, false, false]);
    const yes = factoryRelocFlags(fr({ factoryRelocLandWithBuilding: "yes" }));
    expect([yes.landWithBuilding, yes.constructionDate, yes.constructionStart]).toEqual([true, false, false]);
    const no = factoryRelocFlags(fr());
    expect([no.landWithBuilding, no.constructionDate, no.constructionStart]).toEqual([true, true, true]);
    expect(factoryRelocFlags(fr({ factoryRelocJustCause: true })).constructionStart).toBe(false);
    expect(factoryRelocFlags(fr({ propertyType: "building" })).landWithBuilding).toBe(false);
    expect(factoryRelocFlags(fr({ propertyType: "building" })).constructionDate).toBe(false);
  });
  it("⑧ — 토지인데 미응답이면 차단(정당한 사유가 있으면 묻지 않는다) · 「예」면 착공일 없어도 통과", () => {
    expect(validateStep(5, fr({ factoryRelocLandWithBuilding: "" }))).toMatch(/건축물과 동시에 취득했는지/);
    expect(validateStep(5, fr({ factoryRelocLandWithBuilding: "", factoryRelocJustCause: true, factoryRelocConstructionStartDate: "" }))).toBeNull();
    expect(validateStep(5, fr({ factoryRelocLandWithBuilding: "yes", factoryRelocConstructionStartDate: "" }))).toBeNull();
    expect(validateStep(5, fr({ factoryRelocConstructionStartDate: "" }))).toMatch(/착공일/);
    // 저장본 이상값은 미응답으로 읽는다
    expect(validateStep(5, fr({ factoryRelocLandWithBuilding: "maybe" as never }))).toMatch(/건축물과 동시에 취득했는지/);
  });
  it("④ — 「예」면 답을 싣고 숨은 착공일은 싣지 않는다 · 「아니오」면 착공일까지 · 건축물이면 키 없음 · ⑫ 통과", () => {
    const yes = parse(fr({ factoryRelocLandWithBuilding: "yes" })).body;
    expect(yes).toMatchObject({ factoryRelocLandWithBuilding: "yes" });
    expect(yes).not.toHaveProperty("factoryRelocConstructionStartDate");
    expect(parse(fr()).body).toMatchObject({ factoryRelocLandWithBuilding: "no", factoryRelocConstructionStartDate: "2027-02-01" });
    expect(buildAcquisitionTaxBody(fr({ factoryRelocLandWithBuilding: "" }))).not.toHaveProperty("factoryRelocLandWithBuilding");
    expect(buildAcquisitionTaxBody(fr({ propertyType: "building", factoryRelocLandWithBuilding: "yes" }))).not.toHaveProperty("factoryRelocLandWithBuilding");
    const { body, data } = parse(fr({ factoryRelocLandWithBuilding: "yes" }));
    for (const k of Object.keys(body)) expect(data, k).toHaveProperty(k);
  });
  it("엔진(화면 body) — 토지 10억 + 건물 5억 동시 매입 · 사업 시작 2027-01-10 · 착공 없음 → 토지분 34,000,000 · 납부 6,900,000", () => {
    const r = engineOf(fr({ reportedPrice: "1000000000", factoryRelocLandWithBuilding: "yes", factoryRelocConstructionStartDate: "" }));
    expect(r.reductionType).toBe("factory_relocation");
    expect(r.reductionAmount).toBe(34_000_000);
    expect(r.localEducationTaxReduction).toBe(3_400_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_700_000);
    expect(r.totalTaxAfterReduction).toBe(6_900_000);
  });
  it("미리보기 — 동시 취득이면 사업 시작 기한 · 토지만이면 착공 기한", () => {
    expect(factoryRelocDatePreview(fr({ factoryRelocLandWithBuilding: "yes" }), "2026-12-15")).toContain("사업 시작 기한 2027-06-15까지");
    expect(factoryRelocDatePreview(fr(), "2026-12-15")).toContain("착공 기한 2027-06-15까지");
  });
  it("③ 복원 — 저장 문자열 보존 · 옛 저장본은 미응답", () => {
    expect(normalizeAcquisitionForm({ ...fr({ factoryRelocLandWithBuilding: "yes" }) } as unknown as Record<string, unknown>).factoryRelocLandWithBuilding).toBe("yes");
    const legacy = { ...fr() } as Record<string, unknown>;
    delete legacy.factoryRelocLandWithBuilding;
    expect(normalizeAcquisitionForm(legacy).factoryRelocLandWithBuilding).toBe("");
  });
});

describe("AF-06 건축물 취득에도 규칙 §8②4호 단서 「정당한 사유」 — 칸 표시 · ④ 전송", () => {
  /** 법인 건축물 매매 8억 · 잔금 2026-06-01 · 사업 시작 2027-03-01(6개월 기한 2026-12-01 넘음) */
  const bld = (p: Partial<FormState> = {}) => fr({
    propertyType: "building", reportedPrice: "800000000", balancePaymentDate: "2026-06-01",
    factoryRelocNewBusinessStartDate: "2027-03-01", factoryRelocOldClosedDate: "2027-05-01", ...p,
  });
  it("술어·④ — 건축물도 정당한 사유 칸이 보이고 켜면 body에 실린다", () => {
    expect(factoryRelocFlags(bld()).justCause).toBe(true);
    expect(parse(bld({ factoryRelocJustCause: true })).body).toMatchObject({ factoryRelocJustCause: true });
    expect(buildAcquisitionTaxBody(bld())).not.toHaveProperty("factoryRelocJustCause");
  });
  it("엔진(화면 body) — 정당한 사유 없으면 불성립 · 있으면 32,000,000 × 85% = 27,200,000", () => {
    expect(engineOf(bld()).factoryRelocDetail?.isEligible).toBe(false);
    const r = engineOf(bld({ factoryRelocJustCause: true }));
    expect(r.factoryRelocDetail?.isEligible).toBe(true);
    expect(r.reductionAmount).toBe(27_200_000);
  });
});

describe("Q-2 — 법인·특수 단계 「과밀억제권역 소재」·「공장 신설·증설(§13①)」과 §80 「이전지 과밀억제권역 밖=예」는 모순 → ⑧ 차단", () => {
  it("법인 — 과밀억제권역 소재 또는 공장 신설·증설을 켜고 이전지 「예」면 차단", () => {
    expect(validateStep(5, fr({ isMetropolitanCongestion: true }))).toMatch(/법인·특수/);
    expect(validateStep(5, fr({ isNonUrbanFactory: true, factoryComponent: "land" }))).toMatch(/법인·특수/);
  });
  it("막지 않는 경우 — 이전지 「아니오」(엔진 불성립) · 개인(법인·특수 칸이 없고 전송도 안 함) · 카드 꺼짐", () => {
    expect(validateStep(5, fr({ isMetropolitanCongestion: true, factoryRelocToOutsideCongestion: "no" }))).toBeNull();
    expect(validateStep(5, fr({ isMetropolitanCongestion: true, acquiredBy: "individual" }))).toBeNull();
    expect(validateStep(5, fr({ isMetropolitanCongestion: true, isFactoryRelocReduction: false }))).toBeNull();
  });
});

describe("AF-07 — 조업 시작·중단일이 대도시 공장 철거·폐쇄일 뒤면 모순", () => {
  const bad = fr({ factoryRelocOldOperationStartDate: "2026-11-01", factoryRelocOldOperationStopDate: "2027-12-01" });
  it("⑧ 차단 · 같은 날은 통과", () => {
    expect(validateStep(5, bad)).toMatch(/조업 중단일.*철거·폐쇄일/);
    expect(validateStep(5, fr({ factoryRelocOldOperationStartDate: "2027-05-01", factoryRelocOldOperationStopDate: "2027-12-01" }))).toMatch(/철거·폐쇄일/);
    expect(validateStep(5, fr({ factoryRelocOldOperationStopDate: "2027-03-31" }))).toBeNull();
  });
  it("미리보기가 모순을 「충족」으로 보이지 않는다", () => {
    const p = factoryRelocDatePreview(bad, "2026-12-15") ?? "";
    expect(p).not.toContain("이후라 충족");
    expect(p).toContain("철거·폐쇄일 2027-03-31 뒤");
  });
  it("엔진(화면 body) — 불성립", () => {
    expect(engineOf(fr({ factoryRelocOldOperationStartDate: "2026-11-01", factoryRelocOldOperationStopDate: "2027-03-31" })).factoryRelocDetail?.isEligible).toBe(false);
  });
});

describe("AF-08 — 초과액 「예」인데 이전 후 이번 쪽 합계가 이번 취득 과세표준과 모순이면 ⑧ 차단", () => {
  it("사실상 취득가격 — 토지 12억 취득인데 이전 후 토지 합계 0 · 10억 → 차단 · 12억 이상은 통과", () => {
    expect(validateStep(5, frExcess({ factoryRelocNewLandTotal: "0", factoryRelocNewBuildingTotal: "2,000,000,000" }))).toMatch(/이번 취득/);
    expect(validateStep(5, frExcess({ factoryRelocNewLandTotal: "1,000,000,000" }))).toMatch(/이번 취득/);
    expect(validateStep(5, frExcess())).toBeNull();
    // 건축물 취득이면 건축물 합계와 대조
    expect(validateStep(5, frExcess({ propertyType: "building", reportedPrice: "800000000", factoryRelocNewBuildingTotal: "500,000,000" }))).toMatch(/이번 취득/);
  });
  it("시가표준액 — 합계는 시가표준액이라 과세표준과 직접 비교하지 않고 0원만 막는다 · 과세표준을 모르면 0원만 막는다", () => {
    expect(validateStep(5, frExcess({ factoryRelocValueBasis: "standard_value", factoryRelocNewLandTotal: "1,000,000,000" }))).toBeNull();
    expect(validateStep(5, frExcess({ factoryRelocValueBasis: "standard_value", factoryRelocNewLandTotal: "0" }))).toMatch(/이번 취득/);
    expect(validateStep(5, frExcess({ isRelatedParty: true, factoryRelocNewLandTotal: "1,000,000,000" }))).toBeNull();
  });
  it("초과액 「아니오」면 막지 않는다(네 칸은 숨고 싣지 않는다)", () => {
    expect(validateStep(5, fr({ factoryRelocNewLandTotal: "0" }))).toBeNull();
  });
});

describe("AF-26 저장본 이상값 — 목록 밖 enum·형식 밖 날짜는 ⑧이 막는다(⑫ 400 선차단) · 숨은 칸은 막지 않는다", () => {
  const cases: [string, FormState][] = [
    ["지식산업센터 용도", kc({ knowledgeCenterPurpose: "foo" as never })],
    ["지식산업센터 설립승인일", kc({ knowledgeCenterRegionCode: "41111", knowledgeCenterApprovalDate: "2026/03/01" })],
    ["창업 구분", su({ startupKind: "foo" as never })],
    ["창업 업종", su({ startupIndustry: "foo" as never })],
    ["창업일", su({ startupDate: "20220301" })],
    ["벤처 확인일", su({ startupKind: "startup_venture", startupVentureQualified: true, ventureConfirmDate: "abc" })],
    ["가액 기준", frExcess({ factoryRelocValueBasis: "foo" as never })],
    ["조업 시작일", fr({ factoryRelocOldOperationStartDate: "2015.03.01" })],
    ["조업 중단일", fr({ factoryRelocOldOperationStopDate: "2026-12-1" })],
    ["사업 시작일", fr({ factoryRelocNewBusinessStartDate: "2027/01/10" })],
    ["철거·폐쇄일", fr({ factoryRelocOldClosedDate: "2027-3-31" })],
    ["착공일", fr({ factoryRelocConstructionStartDate: "2027.02.01" })],
  ];
  it.each(cases)("%s — ⑧ 차단 (그대로 보내면 ⑫ 400)", (_label, f) => {
    expect(acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f)).success).toBe(false);
    expect(validateStep(5, f)).toMatch(/다시/);
  });
  it("숨은 칸의 이상값은 막지 않고 싣지도 않는다", () => {
    for (const f of [
      su({ ventureConfirmDate: "abc" }), fr({ factoryRelocValueBasis: "foo" as never }), fr({ factoryRelocLandWithBuilding: "yes", factoryRelocConstructionStartDate: "2027.02.01" }),
      kc({ knowledgeCenterApprovalDate: "2026/03/01" }),
    ]) {
      expect(validateStep(5, f)).toBeNull();
      expect(acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f)).success).toBe(true);
    }
  });
});

describe("AF-13 (a) 초과액 질문 「아니오」 응답 — 「입력하지 않아」 고지가 아니라 답한 사실과 맞는 문구", () => {
  it("화면 폼 「아니오」 → ④가 네 칸을 빼도 엔진 고지는 「입력하지 않아」·확인 필요가 아니다 · 초과액 없음으로 계산한 사실만 알린다", () => {
    const r = engineOf(fr({ factoryRelocExceeds: "no" }));
    expect(r.factoryRelocDetail?.isEligible).toBe(true);
    const ws = r.factoryRelocDetail?.warnings ?? [];
    expect(ws.join(" ")).not.toContain("입력하지 않아");
    const note = ws.find((w) => w.includes("초과액 없음으로 계산"));
    expect(note).toBeDefined();
    expect(note).not.toContain("확인 필요");
    expect(r.reductionAmount).toBe(40_800_000);
  });
});
