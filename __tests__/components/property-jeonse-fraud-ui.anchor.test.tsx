/**
 * 재산세 — 전세사기피해주택 경감(§36의4②) 폼→API→Zod→엔진 5단 파이프라인 anchor
 * (계획: docs/00-pm/property-jeonse-fraud-36-4-2.plan.md §3.3)
 * ⑤ Step0 칸 · ④ body · ⑧ validate · ⑫ Zod(침묵 strip 없음) · 엔진 도달 · 숨은 stale 토글
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, fireEvent } from "@testing-library/react";
import { Step0JeonseFraud } from "@/components/calc/property/Step0JeonseFraud";
import { buildPropertyTaxRequestBody, validateStep, INITIAL_FORM, type FormState } from "@/components/calc/property/shared";
import { isJeonseFraudInputVisible } from "@/components/calc/property/request-body";
import { propertyTaxInputSchema } from "@/lib/validators/property-input";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import type { PropertyTaxInput } from "@/lib/tax-engine/types/property.types";

afterEach(cleanup);

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  objectType: "housing",
  publishedPrice: "300,000,000",
  isUrbanArea: true,
  ...over,
});

const ON = {
  isJeonseFraudVictimHouse: true,
  jeonseFraudExclusiveArea: "59.99",
  jeonseFraudFirstLiabilityYear: "2026",
} as const;

describe("⑤ Step0JeonseFraud 칸", () => {
  it("토글 카드 + 켜면 전용면적·최초 성립 연도 칸", () => {
    const off = render(<Step0JeonseFraud form={form({})} onChange={() => {}} />).container;
    expect(off.textContent).toContain("전세사기피해주택 재산세 경감 신청");
    cleanup();
    const on = render(<Step0JeonseFraud form={form({ ...ON })} onChange={() => {}} />).container;
    expect(on.querySelector('[data-testid="pt-jeonse-fraud-area"]')).not.toBeNull();
    expect(on.querySelector('[data-testid="pt-jeonse-fraud-year"]')).not.toBeNull();
  });

  it("연도 칸은 숫자 4자리만 올린다", () => {
    const patches: Partial<FormState>[] = [];
    const c = render(
      <Step0JeonseFraud form={form({ ...ON, jeonseFraudFirstLiabilityYear: "" })} onChange={(d) => patches.push(d)} />,
    ).container;
    const input = c.querySelector('[data-testid="pt-jeonse-fraud-year"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "20a26789" } });
    expect(patches.at(-1)).toEqual({ jeonseFraudFirstLiabilityYear: "2026" });
  });

  it("노출 술어 — 주택만", () => {
    expect(isJeonseFraudInputVisible(form({}))).toBe(true);
    expect(isJeonseFraudInputVisible(form({ objectType: "building" }))).toBe(false);
    expect(isJeonseFraudInputVisible(form({ objectType: "land" }))).toBe(false);
  });
});

describe("④ body — 칸이 보일 때만 싣는다", () => {
  it("주택 ∧ 토글 ON → 3필드(숫자 변환)", () => {
    const b = buildPropertyTaxRequestBody(form({ ...ON }));
    expect(b.isJeonseFraudVictimHouse).toBe(true);
    expect(b.jeonseFraudExclusiveArea).toBe(59.99);
    expect(b.jeonseFraudFirstLiabilityYear).toBe(2026);
  });

  it("토글 OFF → 3필드 없음(남은 면적·연도 값도 안 보낸다)", () => {
    const b = buildPropertyTaxRequestBody(form({ ...ON, isJeonseFraudVictimHouse: false }));
    expect(b.isJeonseFraudVictimHouse).toBeUndefined();
    expect(b.jeonseFraudExclusiveArea).toBeUndefined();
    expect(b.jeonseFraudFirstLiabilityYear).toBeUndefined();
  });

  it("M-1 stale: 주택에서 켠 뒤 건축물로 바꿈 → body에 없음 · ⑧ 통과 · ⑫ 통과", () => {
    const f = form({ ...ON, objectType: "building", jeonseFraudExclusiveArea: "" });
    const b = buildPropertyTaxRequestBody(f);
    expect(b.isJeonseFraudVictimHouse).toBeUndefined();
    expect(validateStep(0, f)).toBeNull();
    expect(propertyTaxInputSchema.safeParse(b).success).toBe(true);
  });
});

describe("⑧ validate ↔ ⑫ Zod 정합", () => {
  it("토글 ON · 면적 미입력 → 둘 다 차단", () => {
    const f = form({ ...ON, jeonseFraudExclusiveArea: "" });
    expect(validateStep(0, f)).toContain("전용면적");
    expect(propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(f)).success).toBe(false);
  });

  it("토글 ON · 연도 미입력/3자리 → 둘 다 차단", () => {
    for (const y of ["", "202"]) {
      const f = form({ ...ON, jeonseFraudFirstLiabilityYear: y });
      expect(validateStep(0, f)).toContain("연도");
      expect(propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(f)).success).toBe(false);
    }
  });

  it("토글 ON · 면적·연도 입력 → 둘 다 통과", () => {
    const f = form({ ...ON });
    expect(validateStep(0, f)).toBeNull();
    expect(propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(f)).success).toBe(true);
  });

  it("F-1 범위 — 연도 1999·2101 · 면적 100,001㎡는 ⑧·⑫ 둘 다 차단(같은 상수)", () => {
    for (const over of [
      { jeonseFraudFirstLiabilityYear: "1999" },
      { jeonseFraudFirstLiabilityYear: "2101" },
      { jeonseFraudExclusiveArea: "100001" },
    ]) {
      const f = form({ ...ON, ...over });
      expect(validateStep(0, f), JSON.stringify(over)).not.toBeNull();
      expect(propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(f)).success, JSON.stringify(over)).toBe(false);
    }
    // 경계 — 2000 · 2100 · 100,000㎡는 둘 다 통과
    for (const over of [
      { jeonseFraudFirstLiabilityYear: "2000" },
      { jeonseFraudFirstLiabilityYear: "2100" },
      { jeonseFraudExclusiveArea: "100000" },
    ]) {
      const f = form({ ...ON, ...over });
      expect(validateStep(0, f), JSON.stringify(over)).toBeNull();
      expect(propertyTaxInputSchema.safeParse(buildPropertyTaxRequestBody(f)).success, JSON.stringify(over)).toBe(true);
    }
  });

  it("직접 API: 비주택 + 토글 → ⑫ 거부", () => {
    const r = propertyTaxInputSchema.safeParse({
      objectType: "building",
      publishedPrice: 300_000_000,
      buildingType: "general",
      isJeonseFraudVictimHouse: true,
      jeonseFraudExclusiveArea: 50,
      jeonseFraudFirstLiabilityYear: 2026,
    });
    expect(r.success).toBe(false);
  });
});

describe("엔진 도달 — body → Zod → 엔진 (침묵 strip 없음)", () => {
  it("59.99㎡ 최초 2026 · 2026년분 → 본세 135,000 · 교육세 27,000 · 도시 126,000", () => {
    const body = { ...buildPropertyTaxRequestBody(form({ ...ON })), targetDate: "2026-06-01" };
    const parsed = propertyTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const r = calculatePropertyTax(parsed.data as PropertyTaxInput);
    expect(r.determinedTax).toBe(135_000);
    expect(r.surtax.localEducationTax).toBe(27_000);
    expect(r.surtax.urbanAreaTax).toBe(126_000);
  });
});
