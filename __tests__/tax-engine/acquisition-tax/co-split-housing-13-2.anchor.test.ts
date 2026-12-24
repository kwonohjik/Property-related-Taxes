/**
 * 공유물·합유물 분할(§15①4호, 당초 지분 이내) 주택 × §13의2 — 사용자 결정 2026-12-24.
 *
 * §13의2①은 「제11조제1항제8호에 따른 주택」을 「유상거래를 원인으로」, §13의2②는 「제11조제1항제2호에 따른 무상취득」을 원인으로
 * 취득하는 경우의 세율이다. 공유물·합유물 분할의 표준세율은 §11①5호·6호(1천분의 23)라 어느 쪽도 아니다 → 취득원인 입력과 관계없이 0.3%.
 * 당초 지분을 넘는 부분은 부동산세제과-3646(2020.12.29.)에 따라 §13의2 대상이 될 수 있어 따로 계산하도록 고지한다.
 *
 * 합병 × 사치성: 세율(12%·16%)은 그대로 두고, 「직접 답한 해석례가 없다」는 문구만 운영 예규 법15-1 2호·지방세운영과-3603으로 바로잡는다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";

const house = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10", specialRateType: "co_ownership_split",
} as unknown as AcquisitionTaxInput;
const run = (p: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...house, ...p });
const NOTICE = /당초 지분 이내 공유물·합유물 분할이라 .*§13의2.* 중과를 적용하지 않았습니다/;
const corp = { acquiredBy: "corporation" } as const;

const expectSplitRate = (r: ReturnType<typeof run>) => {
  expect(r.appliedRate).toBeCloseTo(0.003, 10);
  expect(r.acquisitionTax).toBe(3_000_000);
  expect(r.localEducationTax).toBe(600_000);
  expect(r.ruralSpecialTax).toBe(2_000_000);
  expect(r.totalTax).toBe(5_600_000);
  expect(r.isSurcharged).toBe(false);
};

describe("공유물분할 주택 10억 → §13의2① 미적용 · 0.3% · 5,600,000", () => {
  it.each([
    ["법인 매매", { ...corp }],
    ["법인 교환", { ...corp, acquisitionCause: "exchange" }],
    ["개인 조정 2주택", { houseCountAfter: 2, isRegulatedArea: true }],
    ["개인 조정 3주택", { houseCountAfter: 3, isRegulatedArea: true }],
    ["개인 비조정 4주택", { houseCountAfter: 4, isRegulatedArea: false }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s", (_, p) => {
    const r = run(p);
    expectSplitRate(r);
    const w = r.warnings.join("\n");
    expect(w).toMatch(NOTICE);
    expect(w).toMatch(/직접 답한 해석례는 없어 확인 필요/);
    expect(w).toContain("부동산세제과-3646");
  });
  it("개인 1주택 — 원래 중과가 없으므로 §13의2 고지도 없다", () => {
    const r = run({ houseCountAfter: 1 });
    expectSplitRate(r);
    expect(r.warnings.join("\n")).not.toMatch(NOTICE);
  });
  it("원인 「증여」 + 조정 3억 이상 → §13의2②(§11①2호 무상취득)도 아니다 · 0.3%", () => {
    const r = run({ acquisitionCause: "gift", reportedPrice: undefined, standardValue: 1_000_000_000, wholeHouseStandardValue: 1_000_000_000, isRegulatedArea: true });
    expectSplitRate(r);
    expect(r.warnings.join("\n")).toMatch(NOTICE);
  });
  it("법인 고급주택 → §13의2③ 불성립 · §13⑤ 2.3% + 8%p = 10.3% · 113,600,000", () => {
    const r = run({ ...corp, isLuxuryProperty: true, luxuryType: "luxury_housing" });
    expect(r.appliedRate).toBeCloseTo(0.103, 10);
    expect(r.totalTax).toBe(113_600_000);
    expect(r.warnings.join("\n")).toMatch(NOTICE);
  });
  it("2020-03 취득 5주택 — 종전 §11④2호(8호 주택 4%)도 5호 분할에는 닿지 않는다 · 0.3%", () => {
    const r = run({ balancePaymentDate: "2020-03-10", houseCountAfter: 5 });
    expectSplitRate(r);
    expect(r.warnings.join("\n")).not.toMatch(NOTICE);
  });
});

describe("바뀌지 않는 것", () => {
  it.each([
    ["특례 없는 법인 주택", { ...corp, specialRateType: undefined }],
    ["법인 주택 + 재산분할(별도 조사 대상)", { ...corp, specialRateType: "divorce_division" }],
    ["개인 조정 3주택 + 재산분할(별도 조사 대상)", { houseCountAfter: 3, isRegulatedArea: true, specialRateType: "divorce_division" }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s → 12%% · 134,000,000", (_, p) => {
    const r = run(p);
    expect(r.appliedRate).toBeCloseTo(0.12, 10);
    expect(r.totalTax).toBe(134_000_000);
  });
});

describe("합병 × 사치성 고지 — 세율 불변, 근거 표시만 정정", () => {
  const golf = { ...corp, propertyType: "building", isLuxuryProperty: true, luxuryType: "golf_course" } as Partial<AcquisitionTaxInput>;
  const metro = { isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true } as const;
  it.each([
    ["대도시 아님", {}, 0.12, 124_000_000, "2%"],
    ["대도시 5년 이내", metro, 0.16, 172_000_000, "6%"],
  ] as const)("%s", (_, extra, rate, total, special) => {
    const r = run({ ...golf, ...extra, specialRateType: "corp_merger" });
    expect(r.appliedRate).toBeCloseTo(rate, 10);
    expect(r.totalTax).toBe(total);
    const w = r.warnings.join("\n");
    expect(w).toContain("지방세운영과-3603");
    expect(w).toMatch(/법15-1 2호/);
    expect(w).toContain(`특례 세율 ${special}만 적용됩니다`);
    expect(w).not.toContain("직접 답한 해석례가 없어");
  });
  it("환매는 종전 문구 그대로", () => {
    const w = run({ ...golf, specialRateType: "redemption" }).warnings.join("\n");
    expect(w).toContain("이 경우의 세율에 직접 답한 해석례가 없어 확인 필요입니다");
    expect(w).not.toContain("3603");
  });
});

describe("⑥ 사이드바 예상 세율 — 결과와 같게 2.3%", () => {
  const form: FormState = { ...INITIAL_FORM, propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: "1,000,000,000", specialRateType: "co_ownership_split" };
  it.each([
    ["법인", { acquiredBy: "corporation" }],
    ["조정 3주택", { houseCountAfter: "3", isRegulatedArea: true }],
  ] as [string, Partial<FormState>][])("%s", (_, p) => {
    expect(computeAcquisitionSummary({ ...form, ...p }).estimatedBaseRate).toBe("2.3% (공유물분할 표준세율)");
  });
});
