/**
 * 출산·양육(§36의5) · 전세사기피해자(§36의4) — 폼→API→Zod→엔진 5단 파이프라인 anchor
 * (계획: docs/00-pm/acquisition-birth-jeonse-reduction.plan.md §3.2)
 * ⑤ Step5 칸 · ④ API body · ⑧ validate · ⑫ Zod(침묵 strip 없음) · 엔진 도달
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Step5 } from "@/components/calc/acquisition/Step5";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { validateAcquisitionCrossFields } from "@/lib/calc/acquisition-tax-validate";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";

afterEach(cleanup);

const form = (over: Partial<FormState>): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing",
  acquisitionCause: "purchase",
  acquiredBy: "individual",
  reportedPrice: "500,000,000",
  balancePaymentDate: "2026-03-01",
  isRegulatedArea: false,
  houseCountAfter: "1",
  areaSqm: "100",
  ...over,
});

const step5 = (f: FormState, isHousing = true, isIndividual = true) =>
  render(<Step5 form={f} set={() => {}} isHousing={isHousing} isIndividual={isIndividual} isFarmland={false} isGiftLike={false} />).container;

describe("⑤ Step5 칸", () => {
  it("주택·개인 → 출산·양육 · 전세사기피해자 토글 카드", () => {
    const c = step5(form({}));
    expect(c.textContent).toContain("출산·양육 주택 취득 감면 신청");
    expect(c.textContent).toContain("전세사기피해자 주택 취득 감면 신청");
  });

  it("출산·양육 ON → 출산일 · 1가구 1주택 칸 · 추징 고지", () => {
    const c = step5(form({ isBirthChildcare: true }));
    expect(c.textContent).toContain("자녀 출산일");
    expect(c.textContent).toContain("1가구 1주택");
    expect(c.textContent).toContain("§36의5②");
  });

  it("추징 안내가 취득일 연혁을 따른다 — 2025-12-30 구본문(상시 거주) · 2026-03-01 신본문(3년)", () => {
    expect(step5(form({ isBirthChildcare: true, balancePaymentDate: "2025-12-30" })).textContent).toContain("상시 거주를 시작하지 않거나");
    cleanup();
    const c = step5(form({ isBirthChildcare: true, balancePaymentDate: "2026-03-01" }));
    expect(c.textContent).toContain("3년 이내 매각·증여");
    expect(c.textContent).not.toContain("상시 거주를 시작하지 않거나");
  });

  it("비주택 · 법인 → 칸 없음", () => {
    expect(step5(form({}), false, true).textContent).not.toContain("출산·양육 주택 취득 감면 신청");
    const corp = step5(form({ acquiredBy: "corporation" }), true, false);
    expect(corp.textContent).not.toContain("출산·양육 주택 취득 감면 신청");
    expect(corp.textContent).toContain("출산·양육·전세사기피해자 주택 감면 대상이 아닙니다");
  });
});

describe("④ API body", () => {
  it("출산 ON → 3필드 · OFF → 없음 · 비주택 → 없음", () => {
    const on = buildAcquisitionTaxBody(form({ isBirthChildcare: true, childBirthDate: "2026-01-10", birthOneHomeHousehold: true }));
    expect(on.isBirthChildcare).toBe(true);
    expect(on.childBirthDate).toBe("2026-01-10");
    expect(on.birthOneHomeHousehold).toBe(true);
    const off = buildAcquisitionTaxBody(form({ childBirthDate: "2026-01-10", birthOneHomeHousehold: true }));
    expect(off.isBirthChildcare).toBeUndefined();
    expect(off.childBirthDate).toBeUndefined();
    expect(off.birthOneHomeHousehold).toBeUndefined();
    const land = buildAcquisitionTaxBody(form({ propertyType: "land", isBirthChildcare: true, isJeonseFraudVictim: true }));
    expect(land.isBirthChildcare).toBeUndefined();
    expect(land.isJeonseFraudVictim).toBeUndefined();
  });

  it("전세사기 ON → isJeonseFraudVictim", () => {
    expect(buildAcquisitionTaxBody(form({ isJeonseFraudVictim: true })).isJeonseFraudVictim).toBe(true);
    expect(buildAcquisitionTaxBody(form({})).isJeonseFraudVictim).toBeUndefined();
  });
});

describe("M-1 숨은 stale 토글 — 칸이 안 보이면 ④가 안 싣고 ⑧이 안 막는다", () => {
  const stale = { isBirthChildcare: true, birthOneHomeHousehold: true, isJeonseFraudVictim: true } as const;

  it("법인으로 전환 → body에 4필드 없음 · ⑧ 통과 · ⑫ 통과", () => {
    const f = form({ ...stale, acquiredBy: "corporation" });
    const body = buildAcquisitionTaxBody(f);
    expect(body.isBirthChildcare).toBeUndefined();
    expect(body.isJeonseFraudVictim).toBeUndefined();
    expect(validateAcquisitionCrossFields(5, f)).toBeNull();
    expect(acquisitionTaxInputSchema.safeParse(body).success).toBe(true);
  });

  it("간주취득으로 전환 → body에 4필드 없음 · ⑫ 통과", () => {
    const f = form({ ...stale, acquisitionCause: "deemed_land_category" });
    const body = buildAcquisitionTaxBody(f);
    expect(body.isBirthChildcare).toBeUndefined();
    expect(body.isJeonseFraudVictim).toBeUndefined();
    expect(acquisitionTaxInputSchema.safeParse(body).success).toBe(true);
  });
});

describe("⑧ validate ↔ ⑫ Zod 정합 (출산일)", () => {
  it("출산 ON · 출산일 없음 → 둘 다 차단 · 출산일 있으면 둘 다 통과", () => {
    const noDate = form({ isBirthChildcare: true, birthOneHomeHousehold: true });
    expect(validateAcquisitionCrossFields(5, noDate)).toContain("출산일");
    const z1 = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(noDate));
    expect(z1.success).toBe(false);
    if (!z1.success) expect(JSON.stringify(z1.error.issues)).toContain("childBirthDate");

    const ok = form({ isBirthChildcare: true, birthOneHomeHousehold: true, childBirthDate: "2026-01-10" });
    expect(validateAcquisitionCrossFields(5, ok)).toBeNull();
    expect(acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(ok)).success).toBe(true);
  });
});

describe("폼 → ④ → ⑫ → 엔진 (침묵 strip 없음)", () => {
  it("출산 감면이 엔진까지 도달 — 5억 면제 · 감면 후 1,500,000", () => {
    const f = form({ isBirthChildcare: true, childBirthDate: "2026-01-10", birthOneHomeHousehold: true });
    const z = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
    expect(z.success).toBe(true);
    if (!z.success) return;
    const r = calcAcquisitionTax(z.data);
    expect(r.reductionType).toBe("birth_childcare");
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.totalTaxAfterReduction).toBe(1_500_000);
  });

  it("전세사기 감면이 엔진까지 도달 — 5억 산출세액 500만 → 200만 공제", () => {
    const z = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(form({ isJeonseFraudVictim: true })));
    expect(z.success).toBe(true);
    if (!z.success) return;
    const r = calcAcquisitionTax(z.data);
    expect(r.reductionType).toBe("jeonse_fraud");
    expect(r.reductionAmount).toBe(2_000_000);
  });
});
