/**
 * 지방세법 §15① 단서 — 세율특례 각 호 + §13②(순수 대도시 법인 중과)가 겹치면
 * 「본문 계산방법으로 산출한 세율 × 300%」(건물 (4% − 2%) × 3 = 6%)이지 §13② 본문 8%가 아니다.
 *
 * 이전에는 최종 세율을 §16⑤ 「높은 세율」로 골라 8%가 남았다(경고 문구는 이미 6%). 단서는 비주택에서 항상
 * §13② 본문보다 2%p 낮아 높은 세율을 고르면 단서가 한 번도 적용되지 않는다.
 * 공유물분할(§15①4호)은 행정안전부 운영 예규 법13-5 2호에 따라 §13② 비해당 → 본문 특례 세율만(표준세율 §11①5호 2.3% → 특례 0.3%, 2026-12-24 결정).
 *
 * 법인 건물 매매 10억 · 과밀억제권역 + 설립 5년 이내 · 취득 2026-06-10.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const base: AcquisitionTaxInput = {
  propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10",
  isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true,
} as AcquisitionTaxInput;

const run = (p: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...base, ...p });

describe("§15① 단서 — 특례 + 순수 §13② → 본문 세율 × 300% = 6%", () => {
  it("합병 → 6% · 본세 60,000,000 · 교육세 12,000,000(가목 유지) · 농특세 0(1~3호 비과세) · 72,000,000", () => {
    const r = run({ specialRateType: "corp_merger" });
    expect(r.appliedRate).toBeCloseTo(0.06, 10);
    expect(r.acquisitionTax).toBe(60_000_000);
    expect(r.localEducationTax).toBe(12_000_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(72_000_000);
    expect(r.isSurcharged).toBe(true);
  });
  it("환매 → 72,000,000", () => {
    const r = run({ specialRateType: "redemption" });
    expect(r.acquisitionTax).toBe(60_000_000);
    expect(r.totalTax).toBe(72_000_000);
  });
  it("건축물 이전 → 본세 60,000,000 · 교육세 12,000,000 · 농특세 4,000,000(§5①6호 일반식) · 76,000,000", () => {
    const r = run({ specialRateType: "building_relocation" });
    expect(r.acquisitionTax).toBe(60_000_000);
    expect(r.localEducationTax).toBe(12_000_000);
    expect(r.ruralSpecialTax).toBe(4_000_000);
    expect(r.totalTax).toBe(76_000_000);
    expect(r.warnings.join("\n")).toMatch(/§5①6호 적용 확인 필요/);
  });
  it("재산분할 → 매매 입력도 무상취득 3.5%(2026-12-25 결정) · (3.5% − 2%) × 3 = 4.5% · 45,000,000 + 9,000,000 + 3,000,000 = 57,000,000", () => {
    const r = run({ specialRateType: "divorce_division" });
    expect(r.acquisitionTax).toBe(45_000_000);
    expect(r.localEducationTax).toBe(9_000_000);
    expect(r.ruralSpecialTax).toBe(3_000_000);
    expect(r.totalTax).toBe(57_000_000);
  });
  it("계산 과정·사유가 8%가 아니라 §15① 단서 6%를 말한다", () => {
    const r = run({ specialRateType: "corp_merger" });
    const text = [r.surchargeReason, ...r.steps.map((s) => s.formula)].join("\n");
    expect(text).not.toMatch(/8\.0%|8%/);
    const bonse = r.steps.find((s) => s.label === "취득세 본세")!;
    expect(bonse.formula).toContain("§15① 단서 세율 6% (세율특례 + 대도시 법인 중과 — 본문 계산 세율의 300%) = 60,000,000");
    expect(bonse.legalBasis).toBe("지방세법 §15① 단서");
    expect(r.surchargeReason).toContain("본문 계산 세율(2%)의 300% = 6% 적용");
  });
  it("주택 증여(시가표준 2억) + 재산분할 → (3.5% − 2%) × 3 = 4.5% · 9,000,000 + 1,800,000 + 600,000 = 11,400,000", () => {
    const r = run({ propertyType: "housing", acquisitionCause: "gift", reportedPrice: undefined, standardValue: 200_000_000, wholeHouseStandardValue: 200_000_000, specialRateType: "divorce_division" });
    expect(r.appliedRate).toBeCloseTo(0.045, 10);
    expect(r.acquisitionTax).toBe(9_000_000);
    expect(r.localEducationTax).toBe(1_800_000);
    expect(r.ruralSpecialTax).toBe(600_000);
    expect(r.totalTax).toBe(11_400_000);
  });
  it("특례 없는 §13② 단독 → 8% 98,000,000 불변", () => {
    const r = run({});
    expect(r.appliedRate).toBeCloseTo(0.08, 10);
    expect(r.totalTax).toBe(98_000_000);
  });
});

describe("공유물분할(§15①4호) — 운영 예규 법13-5 2호 → §13② 비해당", () => {
  it("본문 특례 0.3%만 · 본세 3,000,000 · 교육세 600,000(가목 아님) · 농특세 2,000,000 · 5,600,000", () => {
    const r = run({ specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.localEducationTax).toBe(600_000);
    expect(r.ruralSpecialTax).toBe(2_000_000);
    expect(r.totalTax).toBe(5_600_000);
    expect(r.isSurcharged).toBe(false);
    expect(r.corpSurchargeDetail).toBeUndefined();
    const w = r.warnings.join("\n");
    expect(w).toMatch(/법13-5/);
    expect(w).toMatch(/확인 필요/);
  });
  it("§13② 직접 표시(사치성 아님)도 예규를 따른다 → 0.3% · 5,600,000", () => {
    const r = run({ specialRateType: "co_ownership_split", isCorpMetroSurcharge: true });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.totalTax).toBe(5_600_000);
    expect(r.warnings.join("\n")).toMatch(/법13-5/);
  });
  it("§13② 판정 없이 직접 표시만 + 공유물분할 → 0.3% · 5,600,000", () => {
    const r = run({ isMetropolitanCongestion: false, isWithin5YearsOfEstablishment: false, specialRateType: "co_ownership_split", isCorpMetroSurcharge: true });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.totalTax).toBe(5_600_000);
  });
  it("주택 증여(시가표준 2억) + 공유물분할 → 공유물분할 표준세율 2.3% − 2% = 0.3%(취득 원인 입력과 무관하게 §11①5호)", () => {
    const r = run({ propertyType: "housing", acquisitionCause: "gift", reportedPrice: undefined, standardValue: 200_000_000, wholeHouseStandardValue: 200_000_000, specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.acquisitionTax).toBe(600_000);
    // 교육세 본문 (2.3% − 2%) × 20% = 120,000 · 농특세 §5①6호 2% × 10% = 400,000 (4호는 §4 10호의4 비과세 밖)
    expect(r.localEducationTax).toBe(120_000);
    expect(r.ruralSpecialTax).toBe(400_000);
    expect(r.totalTax).toBe(1_120_000);
  });
});

describe("2020.8.12. 전 취득 주택 — 종전 §13²에도 §15① 단서(2019.1.1. 시행본 같은 문언)", () => {
  const pre = { propertyType: "housing", balancePaymentDate: "2019-06-10" } as const;
  it("매매 + 환매 → (3% × 50%) × 3 = 4.5% · 45,000,000 + 교육세 9,000,000(가목 그대로) + 농특세 0 = 54,000,000 (종전 괄호 7%가 아님)", () => {
    const r = run({ ...pre, specialRateType: "redemption" });
    expect(r.appliedRate).toBeCloseTo(0.045, 10);
    expect(r.acquisitionTax).toBe(45_000_000);
    expect(r.localEducationTax).toBe(9_000_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(54_000_000);
    expect(r.surchargeDetail?.surchargeExceptions?.join("\n")).toMatch(/종전 §13② 괄호 .* = 7% — 세율특례와 함께 해당하여 지방세법 §15① 단서 세율\(본문 계산 세율의 300% = 4\.5%\) 적용/);
  });
  it("증여(시가표준 2억) + 재산분할 → 4.5% · 11,400,000 (종전 §13② 본문 6.5%가 아님)", () => {
    const r = run({ ...pre, acquisitionCause: "gift", reportedPrice: undefined, standardValue: 200_000_000, specialRateType: "divorce_division" });
    expect(r.appliedRate).toBeCloseTo(0.045, 10);
    expect(r.totalTax).toBe(11_400_000);
  });
  it("매매 + 공유물분할 → 예규로 §13② 비해당 · 2.3% − 2% = 0.3% · 5,600,000 (종전 괄호 7%가 아님)", () => {
    const r = run({ ...pre, specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.totalTax).toBe(5_600_000);
    expect(r.warnings.join("\n")).toMatch(/법13-5/);
  });
  it("특례 없음 → 종전 괄호 7% · 85,000,000 불변", () => {
    const r = run({ ...pre });
    expect(r.appliedRate).toBeCloseTo(0.07, 10);
    expect(r.totalTax).toBe(85_000_000);
  });
});

describe("부담부증여 — 공유물분할은 특례를 빼고 종전 세액, 재산분할은 전체를 한 세율로(2026-12-25 결정)", () => {
  const bg = {
    acquisitionCause: "burdened_gift", reportedPrice: 0, standardValue: 1_000_000_000, marketValue: 1_000_000_000,
    encumbrance: 400_000_000, giftRelation: "other", contractDate: "2026-11-01", balancePaymentDate: "2026-11-01",
  } as unknown as Partial<AcquisitionTaxInput>;
  it("이혼 재산분할 → 「증여」 입력과 같은 세액(§15① 단서 (3.5% − 2%) × 3 = 4.5%)", () => {
    const r = run({ ...bg, specialRateType: "divorce_division" });
    expect(r.appliedRate).toBeCloseTo(0.045, 10);
    expect(r.totalTax).toBe(run({ ...bg, acquisitionCause: "gift", encumbrance: undefined, specialRateType: "divorce_division" }).totalTax);
  });
  it("공유물분할 → 86,600,000 · 예규·§5①6호 고지 없음", () => {
    const r = run({ ...bg, specialRateType: "co_ownership_split" });
    expect(r.totalTax).toBe(86_600_000);
    expect(r.appliedRate).toBeCloseTo(0.08, 10);
    const w = r.warnings.join("\n");
    expect(w).not.toMatch(/법13-5/);
    expect(w).not.toMatch(/§5①6호/);
  });
});

describe("불변 경로", () => {
  it("§13①(본점 신축) + §13② + 특례 → §13⑥ 12% 유지(AT-16-5-03)", () => {
    const r = run({ specialRateType: "corp_merger", isHeadquarterNewBuild: true });
    expect(r.appliedRate).toBeCloseTo(0.12, 10);
    expect(r.acquisitionTax).toBe(120_000_000);
  });
  it("법인 주택 유상 → §13의2① 12% 불변", () => {
    const r = run({ propertyType: "housing", specialRateType: "corp_merger" });
    expect(r.appliedRate).toBeCloseTo(0.12, 10);
  });
  it("골프장 §13⑦(토글) + 특례 없음 → 16% 186,000,000 불변", () => {
    const r = run({ isLuxuryProperty: true, luxuryType: "golf_course", isCorpMetroSurcharge: true });
    expect(r.appliedRate).toBeCloseTo(0.16, 10);
    expect(r.totalTax).toBe(186_000_000);
  });
  // 사용자 결정(2026-12-24): 사치성이어도 공유물분할(지분 이내)은 운영예규 법13-5 2호로 §13② 비해당 → §13⑦(②+⑤) 불성립, §13⑤만
  // (기준 = 표준세율 §11①5호 2.3% → 10.3%, 교육세 600,000 · 농특세 10,000,000)
  it("골프장 + 공유물분할 + §13² 직접 표시 → 예규로 §13② 비해당 · §13⑤만 10.3% · 113,600,000", () => {
    const r = run({ isLuxuryProperty: true, luxuryType: "golf_course", isCorpMetroSurcharge: true, specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.103, 10);
    expect(r.totalTax).toBe(113_600_000);
    expect(r.warnings.join("\n")).toMatch(/법13-5/);
  });
  it("골프장 + 공유물분할 + 진짜 §13²(직접 표시 없음) → 10.3% · 113,600,000 · 예규 고지", () => {
    const r = run({ isLuxuryProperty: true, luxuryType: "golf_course", specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.103, 10);
    expect(r.totalTax).toBe(113_600_000);
    const w = r.warnings.join("\n");
    expect(w).toMatch(/법13-5/);
    expect(w).toMatch(/사치성 재산 중과\(§13⑤\)만 남아/);
    expect(w).not.toMatch(/특례 세율만 적용했습니다/);
  });
  it.each(["building_relocation"] as const)(
    "골프장 + %s + §13² → §13⑦ 표준세율 기준 16% (종전 22% = 단서 6%에 ×3 이중 적용) · §5①6호 단서 고지 없음 · 특례 문구에 실제 적용 세율 16% 표기",
    (sp) => {
      const r = run({ isLuxuryProperty: true, luxuryType: "golf_course", specialRateType: sp });
      expect(r.appliedRate).toBeCloseTo(0.16, 10);
      expect(r.totalTax).toBe(186_000_000);
      const w = r.warnings.join("\n");
      expect(w).not.toMatch(/§5①6호/);
      expect(w).toMatch(/= 6% — 다른 중과 세율\(16%\)이 더 높아 그 세율을 적용했습니다\(지방세법 §16⑤\)/);
      expect(r.specialRateDetail?.message).toMatch(/다른 중과 세율\(16%\)/);
    },
  );

  it("법인 주택 유상 + 환매 + §13² → 12% 유지 · 특례 문구에 12% 표기", () => {
    const r = run({ propertyType: "housing", specialRateType: "redemption" });
    expect(r.appliedRate).toBeCloseTo(0.12, 10);
    expect(r.totalTax).toBe(124_000_000);
    expect(r.warnings.join("\n")).toMatch(/= 4\.5% — 다른 중과 세율\(12%\)이 더 높아/);
  });
});

// 운영 예규 법13-5 2호는 §13②만 뺀다 — §13① 표시가 함께 있어도 §13②(§13⑥·§13⑦)는 빠지고 §13①·§13⑤는 남는다.
describe("공유물분할 + §13① + §13② — 예규로 §13②만 제외", () => {
  const split = { specialRateType: "co_ownership_split" } as const;
  const golf = { isLuxuryProperty: true, luxuryType: "golf_course" } as const;

  it("본점 + 대도시 → §13① 2.3% + 4%p = 6.3% · 63,000,000 + 6,000,000 + 600,000 = 69,600,000 (5년 이내를 끈 것과 같다)", () => {
    const r = run({ ...split, isHeadquarterNewBuild: true });
    expect(r.appliedRate).toBeCloseTo(0.063, 10);
    expect(r.acquisitionTax).toBe(63_000_000);
    expect(r.localEducationTax).toBe(600_000);
    expect(r.totalTax).toBe(69_600_000);
    expect(r.totalTax).toBe(run({ ...split, isHeadquarterNewBuild: true, isWithin5YearsOfEstablishment: false }).totalTax);
    const w = r.warnings.join("\n");
    expect(w).toMatch(/법13-5/);
    expect(w).toMatch(/본점·주사무소 중과\(§13①\)만 남아 §13⑥/);
  });
  it.each([
    ["본점 + 대도시", { isHeadquarterNewBuild: true }],
    ["본점 + 대도시 + §13⑦ 직접 표시", { isHeadquarterNewBuild: true, isCorpMetroSurcharge: true }],
    ["본점(5년 이내 아님) + §13⑦ 직접 표시", { isHeadquarterNewBuild: true, isWithin5YearsOfEstablishment: false, isCorpMetroSurcharge: true }],
    ["공장 + §13⑦ 직접 표시", { isNonUrbanFactory: true, isCorpMetroSurcharge: true }],
  ])("골프장 + %s → §13⑤ 10.3% · 113,600,000", (_label, extra) => {
    const r = run({ ...split, ...golf, ...extra });
    expect(r.appliedRate).toBeCloseTo(0.103, 10);
    expect(r.totalTax).toBe(113_600_000);
    const w = r.warnings.join("\n");
    expect(w).toMatch(/법13-5/);
    expect(w).toMatch(/§13⑦\(§13②와 §13⑤ 동시\)/);
  });
  it("공유물분할이 아니면 그대로 — 본점 + 대도시 12% · 골프장이면 §13⑦ 16%", () => {
    expect(run({ isHeadquarterNewBuild: true }).appliedRate).toBeCloseTo(0.12, 10);
    expect(run({ isHeadquarterNewBuild: true, ...golf }).appliedRate).toBeCloseTo(0.16, 10);
  });
});
