/**
 * 배우자·직계존비속 매매(「지방세법」 §7⑪) 화면 입력 — 노출 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑧↔⑫ 격자 · 엔진 일치
 */
import { describe, expect, it } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { effectiveResultCause, isGiftSurcharge } from "@/components/calc/results/acquisition/acquisition-result-labels";
import { formKnownEngineTaxBase } from "@/lib/calc/acquisition-form-price";
import { formFamilySale, priceGapShareVisible, saleSellerRelationVisible } from "@/lib/calc/acquisition-family-sale-fields";
import { natHousingFieldFlags } from "@/lib/calc/acquisition-nat-housing-fields";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const house = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", houseCountAfter: "1",
  reportedPrice: "1,000,000,000", marketValue: "1,000,000,000", standardValue: "700,000,000",
  balancePaymentDate: "2024-03-01", areaSqm: "84", natHousingKind: "collective",
  saleSellerRelation: "lineal_ascendant", saleProvenPayment: "400,000,000",
  ...p,
});
const run = (f: FormState) => calcAcquisitionTax(acquisitionTaxInputSchema.parse(buildAcquisitionTaxBody(f)) as AcquisitionTaxInput);

describe("①③ 초기값·복원", () => {
  it("초기값은 해당 없음이고 저장값은 그대로 복원된다", () => {
    expect([INITIAL_FORM.saleSellerRelation, INITIAL_FORM.saleProvenPayment]).toEqual(["", ""]);
    const n = normalizeAcquisitionForm({ saleSellerRelation: "spouse", saleProvenPayment: "1,000" } as never);
    expect([n.saleSellerRelation, n.saleProvenPayment]).toEqual(["spouse", "1,000"]);
    expect(normalizeAcquisitionForm({} as never).saleSellerRelation).toBe("");
  });
});

describe("⑤ 노출 · ④ 변환", () => {
  it("개인 매매에서만 묻고, 다른 원인·취득자로 바꾼 뒤 남은 값은 보내지 않는다", () => {
    expect(saleSellerRelationVisible(house())).toBe(true);
    for (const p of [{ acquisitionCause: "exchange" }, { acquiredBy: "corporation" }]) {
      const f = house(p);
      expect(saleSellerRelationVisible(f)).toBe(false);
      const b = buildAcquisitionTaxBody(f);
      expect([b.saleSellerRelation, b.saleProvenPayment]).toEqual([undefined, undefined]);
    }
  });
  it("관계·증명 금액을 보내고 특수관계인 토글·숨은 값은 보내지 않는다", () => {
    const b = buildAcquisitionTaxBody(house({ isRelatedParty: true, giftorIs1HHHolder: true }));
    expect(b).toMatchObject({ saleSellerRelation: "lineal_ascendant", saleProvenPayment: 400_000_000, giftorIs1HHHolder: true });
    expect(b.isRelatedParty).toBeUndefined();
    const none = buildAcquisitionTaxBody(house({ saleSellerRelation: "", isRelatedParty: true, giftorIs1HHHolder: true }));
    expect(none.isRelatedParty).toBe(true);
    expect([none.saleSellerRelation, none.saleProvenPayment, none.giftorIs1HHHolder]).toEqual([undefined, undefined, undefined]);
    expect(buildAcquisitionTaxBody(house({ saleProvenPayment: "" })).saleProvenPayment).toBeUndefined();
  });
  it("주택 외 지분율은 저가 거래를 판정하는 경우에만 묻고 보낸다", () => {
    const land = { propertyType: "land", acquisitionOwnershipShare: "0.5" };
    expect(priceGapShareVisible(house(land))).toBe(true);
    expect(buildAcquisitionTaxBody(house(land)).acquisitionOwnershipShare).toBe(0.5);
    const plain = house({ ...land, saleSellerRelation: "" });
    expect(buildAcquisitionTaxBody(plain).acquisitionOwnershipShare).toBeUndefined();
    expect(buildAcquisitionTaxBody({ ...plain, isRelatedParty: true }).acquisitionOwnershipShare).toBe(0.5);
    expect(priceGapShareVisible(house())).toBe(false);
  });
});

describe("⑧ 검증", () => {
  it("증명 금액이 거래금액보다 크거나 시가 기준이 없으면 막는다", () => {
    expect(validateStep(1, house())).toBeNull();
    expect(validateStep(1, house({ saleProvenPayment: "" }))).toBeNull();
    expect(validateStep(1, house({ saleProvenPayment: "1,000,000,001" }))).toMatch(/보다 큽니다/);
    expect(validateStep(1, house({ marketValue: "", standardValue: "" }))).toMatch(/시가인정액 또는 시가표준액/);
    expect(validateStep(1, house({ marketValue: "", standardValue: "", saleSellerRelation: "" }))).toBeNull();
  });
  it("세율특례와 겹치면 그 칸이 있는 4단계에서만 막는다", () => {
    const f = house({ specialRateType: "divorce_division" });
    expect(validateStep(1, f)).toBeNull();
    expect(validateStep(4, f)).toMatch(/함께 계산하지 않습니다/);
  });
  it("⑧↔⑫ — 1·4단계가 통과시키면 API도 통과하고, 막으면 API도 막는다", () => {
    for (const saleSellerRelation of ["", "spouse", "lineal_descendant"])
      for (const saleProvenPayment of ["", "400,000,000", "1,000,000,001"])
        for (const marketValue of ["", "1,000,000,000"])
          for (const standardValue of ["", "700,000,000"])
            for (const specialRateType of ["", "divorce_division"]) {
              const f = house({ saleSellerRelation, saleProvenPayment, marketValue, standardValue, specialRateType });
              const ui = (validateStep(1, f) ?? validateStep(4, f)) === null;
              const api = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f)).success;
              expect([JSON.stringify({ saleSellerRelation, saleProvenPayment, marketValue, standardValue, specialRateType }), api]).toEqual([expect.any(String), ui]);
            }
  });
});

describe("화면 판정 = 엔진 결과", () => {
  it.each([
    ["2024 일부 증명 → 분리", {}, "split", 1_000_000_000],
    ["2024 증명 없음 → 증여", { saleProvenPayment: "" }, "gift", 1_000_000_000],
    ["2026 전액 증명 → 유상", { balancePaymentDate: "2026-07-01", saleProvenPayment: "1,000,000,000" }, "onerous", undefined],
    ["2026 저가 → 증여", { balancePaymentDate: "2026-07-01", saleProvenPayment: "700,000,000" }, "gift", 1_000_000_000],
  ] as const)("%s", (_n, p, outcome, known) => {
    const f = house(p);
    const r = run(f);
    expect([formFamilySale(f)?.outcome, r.familySaleOutcome]).toEqual([outcome, outcome]);
    expect(formKnownEngineTaxBase(f)).toBe(known);
    if (known !== undefined) expect(r.taxBase).toBe(known);
  });
  it("결과 화면의 증여 중과 판정은 증여로 본 매매에도 적용된다", () => {
    const r = run(house({ balancePaymentDate: "2026-07-01", saleProvenPayment: "", isRegulatedArea: true }));
    expect([r.appliedRate, effectiveResultCause(r), isGiftSurcharge(r)]).toEqual([0.12, "gift", true]);
    expect(effectiveResultCause(run(house()))).toBe("burdened_gift");
  });
});

describe("농특세 서민주택이 아닌 부분 — 분리 매매는 두 칸", () => {
  const over = { natHousingKind: "single_family", natHousingLandRatio: "over" } as const;
  it("분리면 유상분·무상분 칸, 전체 증여면 한 칸", () => {
    expect(natHousingFieldFlags(house(over)).burdenedTwo).toBe(true);
    expect(natHousingFieldFlags(house({ ...over, saleProvenPayment: "" })).burdenedTwo).toBe(false);
  });
  it("부분별 상한은 증명 금액·나머지 — 남은 채무액 칸은 읽지 않는다", () => {
    const f = house({ ...over, encumbrance: "1", natHousingNonScaleBase: "400,000,000", natHousingNonScaleBaseGratuitous: "600,000,000" });
    expect(validateStep(5, f)).toBeNull();
    expect(run(f).ruralSpecialTax).toBe(2_000_000);
    expect(validateStep(5, { ...f, natHousingNonScaleBase: "400,000,001" })).toMatch(/유상분/);
    expect(validateStep(5, { ...f, natHousingNonScaleBaseGratuitous: "600,000,001" })).toMatch(/무상분|전체 과세표준/);
  });
});
