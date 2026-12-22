/**
 * 공장 지방 이전(§80) 화면 입력 — 후속 리뷰 anchor (docs/review/acquisition-reduction-followup-2026-12/report.md)
 * AF-02 동시 취득 칸 · AF-06 건축물 정당한 사유 — 술어 · ④ · ⑧ · ⑫ · 엔진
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
