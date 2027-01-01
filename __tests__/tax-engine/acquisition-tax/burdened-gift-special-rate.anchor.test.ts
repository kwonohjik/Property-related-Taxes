/**
 * 부담부증여 × 세율특례 §15① — 사용자 결정 2026-12-25 (`acquisition-burdened-special-rate.ts`).
 * 재산분할 = 전체 1.5% · 벌채용 입목 = 0% · 나머지 5종 = 함께 성립하지 않아 차단.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import { natHousingFieldFlags } from "@/lib/calc/acquisition-nat-housing-fields";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";

const base = {
  propertyType: "housing", acquisitionCause: "burdened_gift", acquiredBy: "individual", houseCountAfter: 1,
  reportedPrice: 0, marketValue: 1_000_000_000, standardValue: 1_000_000_000, wholeHouseStandardValue: 1_000_000_000,
  encumbrance: 400_000_000, giftorRelation: "other", contractDate: "2026-06-10", balancePaymentDate: "2026-06-10",
} as unknown as AcquisitionTaxInput;
const run = (p: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...base, ...p });
const BLOCKED = ["redemption", "inheritance_one_house", "corp_merger", "co_ownership_split", "building_relocation"] as const;

describe("이혼 재산분할 — 채무 부분을 나누지 않고 전체 1.5%", () => {
  it.each([
    ["1주택(종전 38,000,000)", {}],
    ["조정 3주택(종전 77,600,000)", { houseCountAfter: 3, isRegulatedArea: true }],
    ["토지(종전 42,400,000)", { propertyType: "land" }],
    ["증여자 관계 「배우자」", { giftorRelation: "spouse", houseCountAfter: 3, isRegulatedArea: true }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s → 20,000,000", (_, p) => {
    const r = run({ ...p, specialRateType: "divorce_division" });
    expect(r.taxBase).toBe(1_000_000_000);
    expect(r.acquisitionTax).toBe(15_000_000);
    expect(r.localEducationTax).toBe(3_000_000);
    expect(r.ruralSpecialTax).toBe(2_000_000);
    expect(r.totalTax).toBe(20_000_000);
    expect(r.appliedRate).toBeCloseTo(0.015, 10);
    expect(r.burdenedGiftBreakdown).toBeUndefined();
    const w = r.warnings.join("\n");
    expect(w).toMatch(/이혼 재산분할은 증여가 아니라 .*청산 범위를 넘거나.*확인 필요/);
    expect(w).not.toMatch(/매매세율|3\.0% - 2%|배우자·직계존비속 간 부담부증여/);
  });
  it("「증여」로 입력한 재산분할과 세액이 같다", () => {
    const a = run({ specialRateType: "divorce_division" });
    const b = run({ specialRateType: "divorce_division", acquisitionCause: "gift", encumbrance: undefined });
    expect([a.acquisitionTax, a.localEducationTax, a.ruralSpecialTax]).toEqual([b.acquisitionTax, b.localEducationTax, b.ruralSpecialTax]);
  });
  it("특례 없음은 종전 그대로 — 1주택 38,000,000 · 조정 3주택 134,000,000", () => {
    expect(run({}).totalTax).toBe(38_000_000);
    expect(run({ houseCountAfter: 3, isRegulatedArea: true }).totalTax).toBe(134_000_000);
  });
});

describe("벌채용 입목 — §12①5호 2% − 2% = 0%", () => {
  it.each(["other", "spouse"] as const)("증여자 %s: 취득세·지방교육세 0원", (giftorRelation) => {
    const r = run({ propertyType: "standing_tree", specialRateType: "timber", giftorRelation });
    expect(r.appliedRate).toBe(0);
    expect(r.acquisitionTax).toBe(0);
    expect(r.localEducationTax).toBe(0);
    expect(r.specialRateDetail?.basicRate).toBeCloseTo(0.02, 10);
    expect(r.legalBasis).toContain("지방세법 §12①5호");
    expect(r.warnings.join("\n")).not.toMatch(/매매세율/);
  });
});

describe("함께 성립하지 않는 특례 — 엔진은 특례를 빼고, 화면·API는 막는다", () => {
  it.each(BLOCKED)("%s: 엔진 = 특례 없음과 같은 세액(농특세 포함) + 이유", (specialRateType) => {
    const r = run({ specialRateType, isOneHouseHousehold: true });
    expect(r.totalTax).toBe(38_000_000);
    expect(r.ruralSpecialTax).toBe(2_000_000);
    expect(r.specialRateDetail).toBeUndefined();
    const w = r.warnings.join("\n");
    expect(w).toMatch(/부담부증여와 함께 적용할 수 없습니다/);
    expect(w).not.toMatch(/= 1%|× 50%/);
  });
  const form = (p: Partial<FormState>): FormState => ({ ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "burdened_gift", ...p }) as FormState;
  it.each(BLOCKED)("%s: ⑧ 4단계 차단 · ⑫ 거부", (specialRateType) => {
    expect(validateStep(4, form({ specialRateType }))).toMatch(/함께 적용할 수 없습니다/);
    const z = acquisitionTaxInputSchema.safeParse({ ...base, specialRateType });
    expect(z.success ? [] : z.error.issues.map((i) => i.path.join("."))).toContain("specialRateType");
  });
  it("재산분할·입목은 통과하고, 입목 특례는 물건이 입목일 때만", () => {
    expect(validateStep(4, form({ specialRateType: "divorce_division" }))).toBeNull();
    expect(validateStep(4, form({ propertyType: "standing_tree", specialRateType: "timber" }))).toBeNull();
    expect(validateStep(4, form({ specialRateType: "timber" }))).toMatch(/입목일 때만/);
    const z = acquisitionTaxInputSchema.safeParse({ ...base, specialRateType: "divorce_division", isMetropolitanRegion: true });
    expect(z.success ? [] : z.error.issues).toEqual([]);
  });
  it("매매 원인의 환매는 막지 않는다", () => {
    expect(validateStep(4, form({ acquisitionCause: "purchase", specialRateType: "redemption" }))).toBeNull();
  });
});

describe("화면 동기화", () => {
  const f = {
    ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "burdened_gift", giftorRelation: "other", marketValue: "1000000000",
    areaSqm: "80", natHousingKind: "single_family", natHousingLandRatio: "over",
  } as unknown as FormState;
  it("서민주택이 아닌 부분 과세표준 — 재산분할이면 1칸, 특례 없으면 2칸", () => {
    expect(natHousingFieldFlags(f).burdenedTwo).toBe(true);
    expect(natHousingFieldFlags({ ...f, specialRateType: "divorce_division" }).burdenedTwo).toBe(false);
  });
  it("사이드바 예상 세율은 특례를 적용한 결과 세율", () => {
    // 일부만 서민주택이면 과세표준을 직접 넣기 전에는 계산할 수 없어 세율을 비운다 — 여기서는 서민주택 판정을 끈다
    const filled = { ...f, natHousingKind: "", natHousingLandRatio: "", specialRateType: "divorce_division" } as FormState;
    expect(computeAcquisitionSummary(filled).estimatedBaseRate).toBe("1.5% (세율특례)");
  });
});
