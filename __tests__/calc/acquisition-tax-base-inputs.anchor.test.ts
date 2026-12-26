/**
 * 차량·기계장비 과세표준과 부속토지만 취득의 화면 입력 — 노출 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑧↔⑫ 일치
 */
import { describe, expect, it } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { formKnownEngineTaxBase } from "@/lib/calc/acquisition-form-price";
import { houseLandOnlyVisible, relatedPartyVisible, usesMarketValueInput, vehiclePriceExceptionVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const car = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "20,000,000", standardValue: "30,000,000", balancePaymentDate: "2026-07-01", ...p,
});
const land = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM, propertyType: "land", acquisitionCause: "purchase", acquiredBy: "individual", isRelatedParty: true,
  reportedPrice: "3,850,000,000", marketValue: "4,000,000,000", standardValue: "2,000,000,000", wholeHouseStandardValue: "4,000,000,000",
  balancePaymentDate: "2026-06-01", isHouseLandOnly: true, ...p,
});
const parse = (f: FormState) => acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
const run = (f: FormState) => calcAcquisitionTax(acquisitionTaxInputSchema.parse(buildAcquisitionTaxBody(f)) as AcquisitionTaxInput);

it("①③ 초기값·복원", () => {
  expect([INITIAL_FORM.vehiclePriceException, INITIAL_FORM.isHouseLandOnly]).toEqual(["", false]);
  const n = normalizeAcquisitionForm({ vehiclePriceException: "import", isHouseLandOnly: true } as never);
  expect([n.vehiclePriceException, n.isHouseLandOnly]).toEqual(["import", true]);
  const o = normalizeAcquisitionForm({} as never);
  expect([o.vehiclePriceException, o.isHouseLandOnly]).toEqual(["", false]);
});

describe("차량·기계장비", () => {
  it("예외 사유는 유상·신고가액 < 시가표준액일 때만 묻고 보낸다", () => {
    expect(vehiclePriceExceptionVisible(car())).toBe(true);
    expect(run(car()).taxBase).toBe(30_000_000);
    expect(run(car({ vehiclePriceException: "import" })).taxBase).toBe(20_000_000);
    for (const p of [
      { reportedPrice: "30,000,000" }, { standardValue: "" }, { acquisitionCause: "gift" }, { acquisitionCause: "auction" },
      { isInstallmentAcquisition: true }, { propertyType: "vessel" },
    ]) {
      const f = car({ vehiclePriceException: "import", ...p });
      expect(vehiclePriceExceptionVisible(f), JSON.stringify(p)).toBe(false);
      expect(buildAcquisitionTaxBody(f).vehiclePriceException).toBeUndefined();
    }
  });
  it("특수관계인·시가인정액 칸은 보이지 않고, 남은 값도 보내지 않는다", () => {
    const f = car({ isRelatedParty: true, marketValue: "50,000,000" });
    expect([relatedPartyVisible(f), usesMarketValueInput(f)]).toEqual([false, false]);
    const b = buildAcquisitionTaxBody(f);
    expect([b.isRelatedParty, b.marketValue]).toEqual([undefined, undefined]);
    expect(buildAcquisitionTaxBody(car({ saleSellerRelation: "spouse", marketValue: "50,000,000" })).marketValue).toBe(50_000_000);
    expect(buildAcquisitionTaxBody(land()).isRelatedParty).toBe(true);
  });
  it.each(["gift", "donation", "burdened_gift"])("⑧↔⑫ %s — 시가표준액이 없으면 막는다", (acquisitionCause) => {
    const f = car({ acquisitionCause, standardValue: "", marketValue: "40,000,000", encumbrance: "10,000,000", giftorRelation: "other", contractDate: "2026-07-01" });
    expect(validateStep(1, f)).toMatch(/시가표준액을 입력하세요/);
    expect(parse(f).success).toBe(false);
    const ok = { ...f, standardValue: "30,000,000" };
    expect(validateStep(1, ok)).toBeNull();
    expect(parse(ok).success).toBe(true);
  });
  it("⑧↔⑫ 배우자에게서 산 차량은 시가인정액만으로는 부족하다", () => {
    const f = car({ saleSellerRelation: "spouse", standardValue: "", marketValue: "40,000,000" });
    expect(validateStep(1, f)).toMatch(/시가표준액을 입력하세요/);
    expect(parse(f).success).toBe(false);
  });
});

describe("주택의 부속토지만 취득", () => {
  it("저가 거래를 판정하는 주택·토지의 2026.6.1. 이후 유상취득에서만 묻고 보낸다", () => {
    expect(houseLandOnlyVisible(land())).toBe(true);
    expect(houseLandOnlyVisible(land({ isRelatedParty: false, saleSellerRelation: "spouse" }))).toBe(true);
    expect(run(land()).taxBase).toBe(4_000_000_000);
    for (const p of [
      { isRelatedParty: false }, { balancePaymentDate: "2026-05-31" }, { balancePaymentDate: "2026-07-01", registrationDate: "2026-05-31" },
      { propertyType: "building" }, { acquisitionCause: "gift" }, { isInstallmentAcquisition: true },
    ]) {
      const f = land(p);
      expect(houseLandOnlyVisible(f), JSON.stringify(p)).toBe(false);
      expect(buildAcquisitionTaxBody(f).isHouseLandOnly).toBeUndefined();
    }
  });
  it.each([
    [{ wholeHouseStandardValue: "" }, /모두 입력하세요/], [{ standardValue: "" }, /모두 입력하세요/],
    [{ wholeHouseStandardValue: "1,999,999,999" }, /보다 작습니다/],
  ] as const)("⑧↔⑫ %o", (p, msg) => {
    const f = land(p);
    expect(validateStep(1, f)).toMatch(msg);
    expect(validateStep(3, f)).toMatch(msg);
    expect(parse(f).success).toBe(false);
    expect(validateStep(1, { ...f, isHouseLandOnly: false })).toBeNull();
  });
});

describe("부동산이 아닌 물건 — 특수관계인 칸 없음(영 §18의2는 부동산만)", () => {
  const vessel = (p: Partial<FormState> = {}): FormState => ({
    ...INITIAL_FORM, propertyType: "vessel", nonRealtyKind: "vessel_registered", acquisitionCause: "purchase", acquiredBy: "individual",
    isRelatedParty: true, reportedPrice: "600,000,000", marketValue: "1,000,000,000", balancePaymentDate: "2026-07-01", ...p,
  });
  it.each(["vessel", "aircraft", "membership", "mining_right", "fishing_right", "standing_tree"])("%s — 칸을 숨기고 남은 선택은 보내지 않는다", (propertyType) => {
    const f = vessel({ propertyType });
    expect(relatedPartyVisible(f)).toBe(false);
    expect(buildAcquisitionTaxBody(f)).not.toHaveProperty("isRelatedParty");
    expect(formKnownEngineTaxBase(f)).toBe(600_000_000);
  });
  it.each(["housing", "land", "land_farmland", "building"])("%s — 부동산은 묻는다", (propertyType) => {
    const f = vessel({ propertyType });
    expect(relatedPartyVisible(f)).toBe(true);
    expect(formKnownEngineTaxBase(f)).toBeUndefined();
  });
});
