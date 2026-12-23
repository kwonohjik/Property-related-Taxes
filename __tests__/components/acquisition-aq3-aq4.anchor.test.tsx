/**
 * anchor: 취득세 형제 리뷰 2026-12-07 — AQ-3 · AQ-4
 *
 * AQ-3 지분 취득 주택 + 선형보간 — 엔진은 전체 주택 가액(지분 가액을 지분율로 나눈 값, 지방세법 §11①8호 후단)으로
 *      세율 1.67%를 정하는데, 결과 화면 그래프·시나리오표는 지분 가액(3.5억)으로 그렸다. 결과에 세율 판정 가액을 싣는다.
 * AQ-4 생애최초 — (a) ⑧·⑫가 엔진이 보지 않는 경우(2025 전 취득 · 유상거래 아님)에도 소형주택 요건으로 계산을 막았다.
 *      (b) 증여·부담부증여(§36의3① 「유상거래(부담부증여는 제외한다)」)·고급주택(지특법 §177 3호)은 토글을 고지 없이 버렸다.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { INITIAL_FORM } from "@/components/calc/acquisition/shared";
import { validateStep } from "@/components/calc/acquisition/shared";
import type { FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";

const calc = (x: Record<string, unknown>) =>
  calcAcquisitionTax({ propertyType: "housing", acquiredBy: "individual", houseCountAfter: 1, acquisitionCause: "purchase", ...x } as AcquisitionTaxInput);

describe("AQ-3 지분 취득 — 그래프·시나리오표는 세율 판정 가액(전체 주택 가액)으로", () => {
  const share = calc({ reportedPrice: 350_000_000, acquisitionOwnershipShare: 0.5, balancePaymentDate: "2024-03-01", areaSqm: 100 });

  it("엔진 echo — 지분 3.5억(50%) → housingShareRateBasis 7억 · 세율 1.67%", () => {
    expect(share.acquisitionValue).toBe(350_000_000);
    expect(share.housingShareRateBasis).toBe(700_000_000);
    expect(share.appliedRate).toBe(0.0167);
  });

  it("결과 화면 — 「전체 주택 가액 7억 원 적용 세율」 · 지분 가액 기준 문구 없음", () => {
    const t = render(<AcquisitionTaxResultView result={share} isRegulatedArea={false} />).container.textContent ?? "";
    expect(t).toContain("전체 주택 가액 7억 원 적용 세율");
    expect(t).not.toContain("취득가액 3.5억 원 적용 세율");
    expect(t).toContain("전체 주택 가액(지분 취득 — 지방세법 §11①8호 후단) 기준");
    expect(t).toContain("1.67% (선형보간)");
  });

  it("짝 — 지분 아닌 7억 취득은 echo 없음 · 종전 「취득가액」 문구", () => {
    const whole = calc({ reportedPrice: 700_000_000, balancePaymentDate: "2024-03-01", areaSqm: 100 });
    expect("housingShareRateBasis" in whole).toBe(false);
    const t = render(<AcquisitionTaxResultView result={whole} isRegulatedArea={false} />).container.textContent ?? "";
    expect(t).toContain("취득가액 7억 원 적용 세율");
    expect(t).toContain("현재 취득가액 기준");
  });
});

const smallForm = (x: Partial<FormState>): FormState =>
  ({
    ...INITIAL_FORM,
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: "250000000",
    isFirstHome: true,
    isSmallHouseFirstHome: true,
    areaSqm: "70",
    natHousingKind: "collective",
    ...x,
  }) as FormState;

const zodMessages = (f: FormState) => {
  const z = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
  return z.success ? [] : z.error.issues.map((i) => i.message);
};

describe("AQ-4 (a) ⑧·⑫ 소형주택 요건 대조 — 엔진이 그 요건을 보는 경우만", () => {
  it("2024 매매 · 소형 토글 · 70㎡ — ⑧·⑫ 통과 · 엔진 200만원 한도 + 고지", () => {
    const f = smallForm({ balancePaymentDate: "2024-03-01" });
    expect(validateStep(5, f)).toBeNull();
    expect(zodMessages(f).filter((m) => m.includes("60"))).toEqual([]);
    const r = calc({ reportedPrice: 250_000_000, balancePaymentDate: "2024-03-01", isFirstHome: true, isSmallHouseFirstHome: true, areaSqm: 70 });
    expect(r.reductionAmount).toBe(2_000_000);
    expect(r.warnings.some((w) => w.includes("2025.1.1. 이후 취득분부터"))).toBe(true);
  });

  it("짝 — 2025 매매 · 소형 토글 · 70㎡는 ⑧·⑫ 모두 막는다", () => {
    const f = smallForm({ balancePaymentDate: "2025-03-01" });
    expect(validateStep(5, f)).not.toBeNull();
    expect(zodMessages(f).length).toBeGreaterThan(0);
  });

  it("2025 증여 · 소형 토글 · 면적 미입력 — ⑧·⑫ 통과(엔진은 감면 제외 고지)", () => {
    const f = smallForm({
      acquisitionCause: "gift",
      reportedPrice: "",
      standardValue: "200000000",
      contractDate: "2025-03-01",
      areaSqm: "",
    } as Partial<FormState>);
    expect(validateStep(5, f)).toBeNull();
    expect(zodMessages(f).filter((m) => m.includes("전용면적") || m.includes("60"))).toEqual([]);
  });
});

describe("AQ-4 (b) 생애최초 토글을 버릴 때 고지", () => {
  const firstHomeWarnings = (r: ReturnType<typeof calc>) => r.warnings.filter((w) => w.includes("생애최초"));

  it("증여 — §36의3① 유상거래(부담부증여는 제외한다)", () => {
    const r = calc({ acquisitionCause: "gift", reportedPrice: 0, standardValue: 200_000_000, marketValue: 200_000_000, balancePaymentDate: "2024-03-01", contractDate: "2024-03-01", isFirstHome: true, areaSqm: 59 });
    expect(r.reductionAmount).toBe(0);
    expect(firstHomeWarnings(r)).toEqual([
      "생애최초 감면 미적용 — 지방세특례제한법 §36의3①은 주택을 유상거래(부담부증여는 제외한다)로 취득하는 경우에만 감면합니다.",
    ]);
  });

  it("부담부증여 — 같은 고지", () => {
    const r = calc({ acquisitionCause: "burdened_gift", marketValue: 300_000_000, standardValue: 300_000_000, encumbrance: 200_000_000, contractDate: "2024-03-01", giftorRelation: "other", isFirstHome: true, areaSqm: 59 });
    expect(r.reductionAmount).toBe(0);
    expect(firstHomeWarnings(r).some((w) => w.includes("유상거래(부담부증여는 제외한다)"))).toBe(true);
  });

  it("고급주택(사치성 중과) — 지특법 §177", () => {
    const r = calc({ reportedPrice: 1_100_000_000, balancePaymentDate: "2025-03-01", isLuxuryProperty: true, luxuryType: "luxury_housing", isFirstHome: true, areaSqm: 250 });
    expect(r.reductionAmount).toBe(0);
    expect(firstHomeWarnings(r)).toEqual([
      "생애최초 감면 미적용 — 사치성 재산(지방세법 §13⑤)인 고급주택은 지방세특례제한법 §177에 따라 감면대상에서 제외됩니다.",
    ]);
  });

  it("짝 — 생애최초 토글 OFF면 고지 없음", () => {
    const r = calc({ acquisitionCause: "gift", reportedPrice: 0, standardValue: 200_000_000, marketValue: 200_000_000, balancePaymentDate: "2024-03-01", contractDate: "2024-03-01", areaSqm: 59 });
    expect(firstHomeWarnings(r)).toEqual([]);
  });
});
