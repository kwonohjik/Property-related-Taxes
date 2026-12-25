/**
 * 배우자·직계존비속 부담부증여 — 채무 상환능력 증명 시 채무 부분 유상 (지방세법 §7⑫ 단서 → §7⑪4호).
 * 근거: 대법원 2024두67238 · 행정안전부 회신 2026.5.26. · 법제처 16-0212.
 * 손계산: 시가 10억 · 채무 6억(주택) 또는 4억(토지).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { burdenedGiftDebtProofApplies } from "@/lib/tax-engine/acquisition-burdened-family";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { natHousingFieldFlags } from "@/lib/calc/acquisition-nat-housing-fields";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";

const base = {
  propertyType: "housing", acquisitionCause: "burdened_gift", acquiredBy: "individual", houseCountAfter: 1,
  reportedPrice: 0, marketValue: 1_000_000_000, standardValue: 700_000_000, wholeHouseStandardValue: 700_000_000,
  encumbrance: 600_000_000, isRegulatedArea: true, isMetropolitanRegion: true, contractDate: "2026-06-01",
  giftorRelation: "spouse",
} as unknown as AcquisitionTaxInput;
const run = (p: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...base, ...p });
const FAMILY = ["spouse", "lineal_ascendant", "lineal_descendant"] as const;
const PROVEN = { giftDebtRepaymentProven: true } as const;

describe("엔진 — 증명하면 유상·무상 분리, 아니면 전체 증여", () => {
  it.each(FAMILY)("%s 1주택·조정: 미증명 10억 × 12% = 120,000,000 → 증명 6억 × 3% + 4억 × 12% = 66,000,000", (giftorRelation) => {
    const whole = run({ giftorRelation });
    expect(whole.acquisitionTax).toBe(120_000_000);
    expect(whole.burdenedGiftBreakdown).toBeUndefined();
    const split = run({ giftorRelation, ...PROVEN });
    expect(split.acquisitionTax).toBe(66_000_000);
    expect(split.burdenedGiftBreakdown).toMatchObject({ onerousTaxBase: 600_000_000, gratuitousTaxBase: 400_000_000 });
  });

  it("false·미입력은 같다(전체 증여)", () => {
    expect(run({ giftDebtRepaymentProven: false }).totalTax).toBe(run({}).totalTax);
  });

  it("무상분 가족 증여 중과 배제(영 §28의6②)와 유상분 다주택 중과(§13의2①)를 따로 판정한다", () => {
    // 증여자 1세대1주택 배우자 → 무상분 3.5%
    expect(run({ ...PROVEN, giftorIs1HHHolder: true }).acquisitionTax).toBe(18_000_000 + 14_000_000);
    // 취득 후 3주택(조정) → 유상분 12%, 무상분은 배제로 3.5%
    expect(run({ ...PROVEN, giftorIs1HHHolder: true, houseCountAfter: 3 }).acquisitionTax).toBe(72_000_000 + 14_000_000);
    // 미증명이면 전체가 무상취득이라 다주택 중과가 없다
    expect(run({ giftorIs1HHHolder: true, houseCountAfter: 3 }).acquisitionTax).toBe(35_000_000);
  });

  it("토지 — 4억 × 4% + 6억 × 3.5% = 37,000,000 (미증명 35,000,000)", () => {
    const land = { propertyType: "land", encumbrance: 400_000_000, isRegulatedArea: false } as Partial<AcquisitionTaxInput>;
    expect(run(land).acquisitionTax).toBe(35_000_000);
    expect(run({ ...land, ...PROVEN }).acquisitionTax).toBe(37_000_000);
  });

  it("「그 외」와 부가세까지 같은 계산이다 — 고지·근거만 다르다", () => {
    const a = run({ ...PROVEN, areaSqm: 84.9 });
    const b = run({ giftorRelation: "other", areaSqm: 84.9 });
    expect([a.acquisitionTax, a.localEducationTax, a.ruralSpecialTax, a.totalTax]).toEqual([b.acquisitionTax, b.localEducationTax, b.ruralSpecialTax, b.totalTax]);
  });

  it("가족이 아니거나 부담부증여가 아니면 값이 남아 있어도 영향이 없다", () => {
    expect(run({ giftorRelation: "other", ...PROVEN })).toEqual(run({ giftorRelation: "other" }));
    const gift = { acquisitionCause: "gift", encumbrance: undefined } as Partial<AcquisitionTaxInput>;
    expect(run({ ...gift, ...PROVEN })).toEqual(run(gift));
  });

  it("이혼 재산분할은 증명 여부와 관계없이 전체 1.5%", () => {
    expect(run({ ...PROVEN, specialRateType: "divorce_division" }).acquisitionTax).toBe(15_000_000);
  });

  it("직접 API의 giftRelation(증여자 신분 미전송)도 같은 술어를 탄다", () => {
    expect(run({ giftorRelation: undefined, giftRelation: "spouse_or_lineal", ...PROVEN }).acquisitionTax).toBe(66_000_000);
    expect(run({ giftorRelation: undefined, giftRelation: "spouse_or_lineal" }).acquisitionTax).toBe(120_000_000);
  });
});

describe("고지·근거", () => {
  it("미증명 — 유상취득이 되는 요건과 확인 필요를 알린다", () => {
    const r = run({});
    expect(r.warnings.join("\n")).toMatch(/전체 무상 처리.*§7⑪4호.*증여받는 부동산 자체.*확인 필요/);
    expect(r.legalBasis).not.toContain("지방세법 §7⑪4호");
  });
  it("증명 — 분리 계산 사유와 지방자치단체 판단을 알리고, 전체 증여 문구는 없다", () => {
    const r = run(PROVEN);
    const w = r.warnings.join("\n");
    expect(w).toMatch(/채무 부분은 유상취득·나머지는 무상취득.*지방자치단체/);
    expect(w).not.toContain("전체 무상 처리");
    expect(JSON.stringify(r)).not.toContain("전체를 증여로 봅니다");
    expect(r.legalBasis).toEqual(expect.arrayContaining(["지방세법 §7⑫ 단서", "지방세법 §7⑪4호"]));
  });
  it("2018.1.1. 전 취득만 §7⑫ 단서 시행일 고지가 붙는다(계산은 같다)", () => {
    const has = (d: string) => run({ ...PROVEN, contractDate: d }).warnings.some((w) => w.includes("16-0212"));
    expect(has("2017-12-31")).toBe(true);
    expect(has("2018-01-01")).toBe(false);
  });
});

describe("화면 → 변환 → 검증 스키마", () => {
  const form = (p: Partial<FormState>): FormState => ({
    ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "burdened_gift", marketValue: "1000000000", encumbrance: "600000000",
    standardValue: "700000000", contractDate: "2026-06-01", giftorRelation: "spouse", giftDebtRepaymentProven: true, ...p,
  });
  it("배우자·직계존비속 부담부증여만 싣고, 스키마가 지우지 않는다", () => {
    const body = buildAcquisitionTaxBody(form({}));
    expect(body.giftDebtRepaymentProven).toBe(true);
    const parsed = acquisitionTaxInputSchema.safeParse(body);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
    expect((parsed.data as Record<string, unknown>).giftDebtRepaymentProven).toBe(true);
    for (const p of [{ giftorRelation: "other" }, { giftorRelation: "lineal_ascendant_spouse" }, { giftorRelation: "" }, { acquisitionCause: "gift" }, { specialRateType: "divorce_division" }, { giftDebtRepaymentProven: false }]) {
      expect(buildAcquisitionTaxBody(form(p as Partial<FormState>)), JSON.stringify(p)).not.toHaveProperty("giftDebtRepaymentProven");
    }
  });
  it("질문은 배우자·직계존비속 부담부증여에서만 보인다", () => {
    for (const r of FAMILY) expect(burdenedGiftDebtProofApplies(form({ giftorRelation: r }))).toBe(true);
    for (const r of ["lineal_ascendant_spouse", "lineal_descendant_step", "other", ""]) expect(burdenedGiftDebtProofApplies(form({ giftorRelation: r }))).toBe(false);
  });
  it("저장값 정규화 — 옛 저장값에는 없으므로 꺼짐", () => {
    expect(normalizeAcquisitionForm({ ...INITIAL_FORM, giftDebtRepaymentProven: undefined }).giftDebtRepaymentProven).toBe(false);
    expect(normalizeAcquisitionForm({ ...INITIAL_FORM, giftDebtRepaymentProven: true }).giftDebtRepaymentProven).toBe(true);
  });
  it("서민주택이 아닌 부분 과세표준 — 증명하면 유상분·무상분 2칸", () => {
    const nat = { areaSqm: "80", natHousingKind: "single_family", natHousingLandRatio: "over" } as Partial<FormState>;
    expect(natHousingFieldFlags(form(nat)).burdenedTwo).toBe(true);
    expect(natHousingFieldFlags(form({ ...nat, giftDebtRepaymentProven: false }))).toMatchObject({ nonScaleBase: true, burdenedTwo: false });
  });
  it("서민주택 부분 과세 — 증명하면 스키마가 유상분 몫을 요구한다", () => {
    const nat = { ...base, areaSqm: 80, natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 };
    expect(acquisitionTaxInputSchema.safeParse(nat).success).toBe(true);
    expect(acquisitionTaxInputSchema.safeParse({ ...nat, ...PROVEN }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...nat, ...PROVEN, natHousingNonScaleOnerousTaxBase: 60_000_000 }).success).toBe(true);
  });
});
