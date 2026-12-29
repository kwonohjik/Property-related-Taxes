/**
 * 「n년 충족」 답은 답한 연수를 함께 본다 — 상속개시일을 2023.2.28. 뒤로 고치면 2년 답은 8년의 답이 아니다.
 */
import { describe, expect, it } from "vitest";
import { evaluateFarmingForDeduction } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { farmingInheritanceInputSchema } from "@/lib/validators/property-valuation-input";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";

const base: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const corporate: FarmingInheritanceInput = { ...base, type: "corporate", decedentCorporateMet: true, heirCorporateOfficer: true };

const decedentFail = (f: FarmingInheritanceInput, deathDate: string) =>
  JSON.stringify(evaluateFarmingForDeduction(f, deathDate)).includes("§16②");

describe("영농 — 답한 연수", () => {
  it.each([
    ["개인", { ...base, decedentFarmingAnsweredYears: 2 as const }],
    ["법인", { ...corporate, decedentCorporateAnsweredYears: 2 as const }],
  ])("%s: 2년 답은 2년 요건에만 선다", (_, f) => {
    expect(decedentFail(f, "2023-02-27")).toBe(false);
    expect(decedentFail(f, "2023-02-28")).toBe(true);
  });

  it.each([
    ["개인", { ...base, decedentFarmingAnsweredYears: 8 as const }],
    ["법인", { ...corporate, decedentCorporateAnsweredYears: 8 as const }],
  ])("%s: 8년 답은 두 시기에 모두 선다", (_, f) => {
    expect(decedentFail(f, "2023-02-27")).toBe(false);
    expect(decedentFail(f, "2026-06-01")).toBe(false);
  });

  it("연수가 없는 옛 입력은 켠 답을 그대로 본다", () => {
    expect(decedentFail(base, "2026-06-01")).toBe(false);
    expect(decedentFail(corporate, "2026-06-01")).toBe(false);
  });

  it("⑫ 스키마가 답한 연수를 버리지 않는다", () => {
    const parsed = farmingInheritanceInputSchema.parse({ ...base, decedentFarmingAnsweredYears: 2, decedentCorporateAnsweredYears: 8 });
    expect(parsed.decedentFarmingAnsweredYears).toBe(2);
    expect(parsed.decedentCorporateAnsweredYears).toBe(8);
  });
});
