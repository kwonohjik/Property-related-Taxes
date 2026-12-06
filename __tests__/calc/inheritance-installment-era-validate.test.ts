/**
 * Anchor — ⑧ 연부연납 희망 기간 상한이 상속개시일 시기를 따른다 (상증법 §71②, 법률 제18591호 부칙 제2조)
 * 입력 선택지·결과 카드·엔진과 같은 헬퍼(installmentMaxYearsFor → inheritanceGeneralMaxYears)를 쓴다.
 */
import { describe, it, expect } from "vitest";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, installmentMaxYearsFor } from "@/components/calc/inheritance/shared";

const form = (deathDate: string, installmentYears: string) => ({
  ...INITIAL_FORM,
  deathDate,
  installmentEnabled: true,
  installmentYears,
});
const periodError = (errors: string[]) => errors.find((e) => e.includes("연부연납 희망 기간"));

describe("⑧ 연부연납 기간 상한 시기 구분", () => {
  it("2021-12-31 상속 — 5년 통과, 6년 차단", () => {
    expect(installmentMaxYearsFor("2021-12-31")).toBe(5);
    expect(periodError(collectStepErrors(4, form("2021-12-31", "5")))).toBeUndefined();
    expect(periodError(collectStepErrors(4, form("2021-12-31", "6")))).toMatch(/1~5년/);
  });

  it("2022-01-01 상속 — 10년 통과", () => {
    expect(installmentMaxYearsFor("2022-01-01")).toBe(10);
    expect(periodError(collectStepErrors(4, form("2022-01-01", "10")))).toBeUndefined();
  });
});
