/**
 * 법인의 합병·분할에 따른 부동산 취득 — 「지방세법」 §11⑤ 「제1항제7호의 세율」(2023.3.14. 이후 취득).
 * 종전에는 합병을 고를 곳이 없어 「증여」로 입력하면 3.5%, 주택 「매매」는 §11①8호 1~3%로 계산했다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { validateStep, INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const base = {
  propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10", isMergerOrDivision: true,
} as AcquisitionTaxInput;
const run = (p: Partial<AcquisitionTaxInput> = {}) => calcAcquisitionTax({ ...base, ...p });

describe("§11⑤ — 표준세율 §11①7호", () => {
  it.each([
    ["land", 0.04, 46_000_000],
    ["building", 0.04, 46_000_000],
    ["land_farmland", 0.03, 34_000_000],
  ] as const)("%s → %s · 합계 %s", (propertyType, rate, total) => {
    const r = run({ propertyType });
    expect(r.appliedRate).toBeCloseTo(rate, 10);
    expect(r.totalTax).toBe(total);
    expect(r.warnings.join("\n")).toMatch(/§11⑤/);
    // 과세표준 근거 — 매매 조문(§10의3①)이 아니라 영 §18의4①2호
    expect(r.legalBasis).toContain("지방세법 시행령 §18의4①2호");
    expect(r.legalBasis).not.toContain("지방세법 §10의3①");
    expect(r.steps[0].formula).toMatch(/합병·분할/);
  });

  it("적격합병 특례 → 4% − 2% = 2% · 24,000,000 (토글 없이도)", () => {
    const r = run({ isMergerOrDivision: undefined, specialRateType: "corp_merger" });
    expect(r.appliedRate).toBeCloseTo(0.02, 10);
    expect(r.totalTax).toBe(24_000_000);
  });

  // 국민주택 규모 초과(100㎡) 주택 · 중과 제외(§28의2 2호 등)가 없으면 법인 12%가 그대로다
  it("법인 주택 → §13의2① 12% 불변", () => {
    expect(run({ propertyType: "housing", areaSqm: 100 }).appliedRate).toBeCloseTo(0.12, 10);
  });

  it("중과 제외 주택(13호의3 합병) → §11①8호가 아니라 4% − 2% = 2% · 교육세 0.4% 본문", () => {
    const r = run({
      propertyType: "housing", areaSqm: 100, reportedPrice: 500_000_000,
      specialRateType: "corp_merger", acquiredHouseExclusion: "13_3",
    });
    expect(r.appliedRate).toBeCloseTo(0.02, 10);
    expect(r.acquisitionTax).toBe(10_000_000);
    expect(r.localEducationTax).toBe(2_000_000); // 5억 × (4% − 2%) × 20%
  });

  it("2023.3.14. 전 주택 — 종전 계산 그대로(1%) + 확인 필요", () => {
    const r = run({ propertyType: "housing", acquiredBy: "nonprofit", reportedPrice: 500_000_000, balancePaymentDate: "2023-03-13" });
    const plain = run({ propertyType: "housing", acquiredBy: "nonprofit", reportedPrice: 500_000_000, balancePaymentDate: "2023-03-13", isMergerOrDivision: false });
    expect(r.totalTax).toBe(plain.totalTax);
    expect(r.warnings.join("\n")).toMatch(/2023\.3\.14\. 전/);
  });

  it("개인·증여·비부동산 입력의 토글은 쓰지 않는다", () => {
    for (const p of [{ acquiredBy: "individual" }, { acquisitionCause: "gift", standardValue: 1_000_000_000 }] as Partial<AcquisitionTaxInput>[]) {
      expect(run(p).totalTax).toBe(run({ ...p, isMergerOrDivision: false }).totalTax);
    }
  });
});

const form = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, propertyType: "land", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: "1,000,000,000", balancePaymentDate: "2026-06-10", ...p,
});
const issueMessages = (body: unknown) => {
  const r = acquisitionTaxInputSchema.safeParse(body);
  return r.success ? "" : r.error.issues.map((i) => i.message).join("\n");
};

describe("④⑧⑫⑥", () => {
  it("④ 토글은 법인 부동산 매매에서만 보낸다", () => {
    expect(buildAcquisitionTaxBody(form({ isMergerOrDivision: true })).isMergerOrDivision).toBe(true);
    expect(buildAcquisitionTaxBody(form({ isMergerOrDivision: true, acquisitionCause: "gift" })).isMergerOrDivision).toBeUndefined();
    expect(buildAcquisitionTaxBody(form({ isMergerOrDivision: true, acquiredBy: "individual" })).isMergerOrDivision).toBeUndefined();
  });

  it.each([
    ["증여", { acquisitionCause: "gift", standardValue: "1,000,000,000", balancePaymentDate: "", contractDate: "2026-06-10" }],
    ["개인", { acquiredBy: "individual" }],
  ] as [string, Partial<FormState>][])("⑧⑫ 적격합병 특례 × %s → 차단", (_, p) => {
    const f = form({ ...p, specialRateType: "corp_merger" });
    expect(validateStep(4, f)).toMatch(/「법인」.*「매매」/);
    expect(issueMessages(buildAcquisitionTaxBody(f))).toMatch(/「법인」.*「매매」/);
  });

  it("⑧⑫ 법인 매매 + 적격합병은 통과 · 2023.3.14. 전 증여는 막지 않는다", () => {
    for (const f of [
      form({ specialRateType: "corp_merger" }),
      form({ specialRateType: "corp_merger", acquisitionCause: "gift", standardValue: "1,000,000,000", balancePaymentDate: "", contractDate: "2023-03-13" }),
    ]) {
      expect(validateStep(4, f)).toBeNull();
      expect(issueMessages(buildAcquisitionTaxBody(f))).toBe("");
    }
  });

  it("⑫ 합병·분할 × 연부 → 차단", () => {
    const body = {
      ...base,
      installments: [{ paymentDate: "2024-01-10", amount: 500_000_000 }, { paymentDate: "2026-06-10", amount: 500_000_000 }],
    };
    expect(issueMessages(body)).toMatch(/연부취득이 아닙니다/);
  });

  it("⑥ 사이드바 예상 세율 — 토지 4%", () => {
    expect(JSON.stringify(computeAcquisitionSummary(form({ isMergerOrDivision: true })))).toContain("4% (합병·분할 표준세율)");
  });
});
