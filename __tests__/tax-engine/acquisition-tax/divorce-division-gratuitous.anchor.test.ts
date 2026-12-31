/**
 * 이혼 재산분할(§15①6호) — 취득원인을 「매매」 등 유상으로 넣어도 무상취득(§11①2호 3.5%)으로 계산한다. 사용자 결정 2026-12-25.
 *
 * - 「유상거래」는 「매매 또는 교환 등 취득에 대한 대가를 지급하는 거래」(§10의3① 「이하 이 장에서 같다」)이고, 재산분할은 부부공동재산의 청산이다
 *   (대법원 2016두36864 · 유상양도 아님 96누14401).
 * - 영 §28의6②2호가 무상취득 중과(§13의2②)에서 §15①6호를 빼 준다 = 입법자도 무상취득으로 본다. 조심 2026방0614 처분은 특례세율을 1천분의 15로 적었다.
 * - §13의2①(유상거래 주택)은 적용하지 않는다 → 표준 3.5% − 2% = 1.5%, 「증여」 입력과 같은 세율.
 * 과세표준·신고기한은 입력한 취득원인대로 두고 고지한다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";

const base = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", houseCountAfter: 1,
  reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10", specialRateType: "divorce_division",
} as unknown as AcquisitionTaxInput;
const run = (p: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...base, ...p });
const NOTICE = /이혼 재산분할은 .*무상취득.*으로 보아/;
const expect15 = (r: ReturnType<typeof run>) => {
  expect(r.appliedRate).toBeCloseTo(0.015, 10);
  expect(r.specialRateDetail?.basicRate).toBeCloseTo(0.035, 10);
  expect(r.acquisitionTax).toBe(15_000_000);
  expect(r.localEducationTax).toBe(3_000_000); // (3.5% − 2%) × 20%
  expect(r.ruralSpecialTax).toBe(2_000_000);
  expect(r.totalTax).toBe(20_000_000);
  expect(r.isSurcharged).toBe(false);
};

describe("재산분할 10억 → 취득원인·주택 수와 무관하게 1.5% · 20,000,000", () => {
  it.each([
    ["주택 매매 1주택(종전 1%)", {}],
    ["주택 매매 조정 2주택(종전 8%)", { houseCountAfter: 2, isRegulatedArea: true }],
    ["주택 매매 조정 3주택(종전 12%)", { houseCountAfter: 3, isRegulatedArea: true }],
    ["주택 교환 비조정 4주택", { acquisitionCause: "exchange", houseCountAfter: 4 }],
    ["토지 매매(종전 2%)", { propertyType: "land" }],
    ["농지 매매(종전 1%)", { propertyType: "land_farmland" }],
    ["건물 매매(종전 2%)", { propertyType: "building" }],
    ["2020-03 취득 5주택(종전 §11④2호)", { balancePaymentDate: "2020-03-10", houseCountAfter: 5 }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s", (_, p) => {
    const r = run(p);
    expect15(r);
    const w = r.warnings.join("\n");
    expect(w).toMatch(NOTICE);
    expect(w).toMatch(/과세표준.*신고기한.*입력한 취득원인/);
  });
  it("증여 입력 — 종전 그대로 1.5%, 전환 고지는 없다", () => {
    const r = run({ acquisitionCause: "gift", reportedPrice: undefined, standardValue: 1_000_000_000, wholeHouseStandardValue: 1_000_000_000, houseCountAfter: 3, isRegulatedArea: true });
    expect15(r);
    expect(r.warnings.join("\n")).not.toMatch(NOTICE);
  });
  it("중과 배제 사유는 재산분할(영 §28의6②2호) — 입력하지 않은 시가표준액 0원을 사유로 들지 않는다", () => {
    const ex = run({ houseCountAfter: 3, isRegulatedArea: true }).surchargeDetail?.surchargeExceptions?.join("\n") ?? "";
    expect(ex).toMatch(/이혼 재산분할.*§28의6 ②2호/);
    expect(ex).not.toContain("시가표준액 0원");
  });
  it("매매 입력의 신고기한·과세표준은 그대로(60일 · 입력 취득가액)", () => {
    const r = run({});
    const plain = run({ specialRateType: undefined });
    expect(r.taxBase).toBe(1_000_000_000);
    expect(r.filingDeadline).toBe(plain.filingDeadline);
  });
  it("고급주택 20억 → §13의2③ 아님 · §13⑤ 3.5% + 8%p = 11.5%", () => {
    const r = run({ reportedPrice: 2_000_000_000, houseCountAfter: 3, isRegulatedArea: true, isLuxuryProperty: true, luxuryType: "luxury_housing" });
    expect(r.appliedRate).toBeCloseTo(0.115, 10);
    expect(r.acquisitionTax).toBe(230_000_000);
    expect(r.localEducationTax).toBe(6_000_000);
    expect(r.ruralSpecialTax).toBe(20_000_000);
  });
});

describe("바뀌지 않는 것", () => {
  it("특례 없는 조정 3주택 매매 → 12% · 134,000,000", () => {
    const r = run({ specialRateType: undefined, houseCountAfter: 3, isRegulatedArea: true });
    expect(r.totalTax).toBe(134_000_000);
    expect(r.warnings.join("\n")).not.toMatch(NOTICE);
  });
  it("환매 특례 조정 3주택 매매는 유상거래 그대로 12%", () => {
    expect(run({ specialRateType: "redemption", houseCountAfter: 3, isRegulatedArea: true }).appliedRate).toBeCloseTo(0.12, 10);
  });
});

describe("⑥ 사이드바 예상 세율 — 결과의 특례 전 세율 3.5%", () => {
  const form: FormState = { ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: "1,000,000,000", specialRateType: "divorce_division" };
  it.each([
    ["1주택", {}],
    ["조정 3주택", { houseCountAfter: "3", isRegulatedArea: true }],
    ["토지", { propertyType: "land" }],
  ] as [string, Partial<FormState>][])("%s", (_, p) => {
    expect(computeAcquisitionSummary({ ...form, ...p }).estimatedBaseRate).toBe("3.5% (재산분할 — 무상취득 표준세율)");
  });
});
