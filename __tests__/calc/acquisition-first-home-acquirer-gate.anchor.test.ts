/**
 * AR-01 (취득세 감면 코드 리뷰 2026-12 · R1-04·R4-01·R4-02) — 생애최초 감면(지특법 §36의3)은 개인만.
 * §36의3① 「주택 취득일 현재 본인(대한민국 국민으로 한정한다) 및 배우자 … 가 주택 … 을 소유한 사실이 없는 경우」 — 자연인 요건.
 * 개인으로 생애최초를 켠 뒤 취득자를 법인·비영리로 바꾸면 카드는 숨는데(⑤) 값은 폼에 남는다.
 *   - ④ body에 실려 엔진이 감면하고 §13의2 법인 중과(12%)까지 풀었다 → ④·⑧·⑫를 ⑤와 같은 술어로 막는다.
 *   - 엔진은 취득자를 보지 않았다(API 직접 호출 경로) → 엔진에 취득자 가드.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, isFirstHomeReductionVisible, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const form = (x: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  reportedPrice: "300000000",
  balancePaymentDate: "2024-06-01",
  areaSqm: "59",
  houseCountAfter: "1",
  isMetropolitanRegion: true,
  isFirstHome: true,
  ...x,
});

/** 화면 경로: ④ body → ⑫ Zod → 엔진 */
function runForm(f: FormState) {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(JSON.parse(JSON.stringify(body)));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.flatten().fieldErrors));
  return calcAcquisitionTax(parsed.data as never);
}

const engine = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 300_000_000,
    balancePaymentDate: "2024-06-01",
    isRegulatedArea: true,
    houseCountAfter: 2,
    isMetropolitanRegion: true,
    areaSqm: 59,
    ...x,
  } as AcquisitionTaxInput);

describe("AR-01 ⑤=④=⑧ 술어 — 생애최초 카드는 주택·개인일 때만", () => {
  it("술어: 주택·개인만 true", () => {
    expect(isFirstHomeReductionVisible(form({ acquiredBy: "individual" }))).toBe(true);
    for (const a of ["corporation", "nonprofit", "government"] as const)
      expect(isFirstHomeReductionVisible(form({ acquiredBy: a }))).toBe(false);
    expect(isFirstHomeReductionVisible(form({ propertyType: "land" }))).toBe(false);
  });

  it("④ 법인·비영리·국가로 바꾼 뒤 숨은 생애최초 값은 body에 싣지 않는다", () => {
    for (const a of ["corporation", "nonprofit", "government"] as const) {
      const body = buildAcquisitionTaxBody(form({ acquiredBy: a, isSmallHouseFirstHome: true, firstHomeIncomeWithin70M: true }));
      expect(body.isFirstHome).toBeUndefined();
      expect(body.isSmallHouseFirstHome).toBeUndefined();
      expect(body.firstHomeIncomeWithin70M).toBeUndefined();
    }
    // 대조군 — 개인은 그대로 싣는다
    expect(buildAcquisitionTaxBody(form({ acquiredBy: "individual" })).isFirstHome).toBe(true);
  });

  it("④→엔진 법인 3억: 숨은 값이 있어도 법인 중과 12% · 감면 없음 (숨은 값 없는 폼과 같은 세액)", () => {
    const stale = runForm(form({ acquiredBy: "corporation" }));
    const clean = runForm(form({ acquiredBy: "corporation", isFirstHome: false }));
    expect(stale.appliedRate).toBe(0.12);
    expect(stale.acquisitionTax).toBe(36_000_000);
    expect(stale.reductionAmount ?? 0).toBe(0);
    expect(stale.totalTaxAfterReduction).toBe(clean.totalTaxAfterReduction);
  });

  it("⑧ 법인 + 숨은 소형주택 토글 · 전용면적 없음 → 5단계를 막지 않는다 (개인은 막는다)", () => {
    const corp = form({ acquiredBy: "corporation", isSmallHouseFirstHome: true, areaSqm: "", balancePaymentDate: "2025-06-01" });
    expect(validateStep(5, corp)).toBeNull();
    const ind = form({ acquiredBy: "individual", isSmallHouseFirstHome: true, areaSqm: "", balancePaymentDate: "2025-06-01" });
    expect(validateStep(5, ind)).toMatch(/소형주택/);
  });

  it("⑫ 법인 + 생애최초·소형주택 · 전용면적 없음 → 400이 아니다 (⑧과 같은 술어 · 엔진이 불성립으로 계산)", () => {
    const p = acquisitionTaxInputSchema.safeParse({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "corporation",
      reportedPrice: 300_000_000, balancePaymentDate: "2025-06-01", houseCountAfter: 1,
      isFirstHome: true, isSmallHouseFirstHome: true,
    });
    expect(p.success).toBe(true);
    const ind = acquisitionTaxInputSchema.safeParse({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
      reportedPrice: 300_000_000, balancePaymentDate: "2025-06-01", houseCountAfter: 1,
      isFirstHome: true, isSmallHouseFirstHome: true,
    });
    expect(ind.success).toBe(false);
  });
});

describe("AR-01 엔진 가드 — API 직접 호출로 법인·비영리에 isFirstHome이 와도 감면·중과 해제 없음", () => {
  it.each(["corporation", "nonprofit"] as const)("%s 3억 조정 2주택: 12% 유지 · 생애최초 불성립 · 고지", (acquiredBy) => {
    const r = engine({ acquiredBy, isFirstHome: true });
    const clean = engine({ acquiredBy, isFirstHome: false });
    expect(r.appliedRate).toBe(0.12);
    expect(r.reductionType).not.toBe("first_home");
    expect(r.reductionAmount ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(clean.totalTaxAfterReduction);
    expect(r.warnings.join(" ")).toContain("개인");
  });

  it("대조군 — 개인 3억 조정 2주택: 중과 대신 1% · 2,000,000 감면", () => {
    const r = engine({ isFirstHome: true });
    expect(r.appliedRate).toBe(0.01);
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(2_000_000);
  });
});
