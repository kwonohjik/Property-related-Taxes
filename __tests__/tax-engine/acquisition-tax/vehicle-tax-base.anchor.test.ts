/**
 * 차량·기계장비 과세표준(「지방세법」 §10의5①② · 영 §18의3)과 주택의 부속토지만 취득한 저가 거래의 차액 환산(영 §11의3·§18의2)
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { priceGap } from "@/lib/tax-engine/acquisition-low-price";
import { ACQUISITION, ACQUISITION_NON_REALTY as L } from "@/lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const car = (p: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "vehicle", nonRealtyKind: "car_passenger", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 20_000_000, standardValue: 30_000_000, balancePaymentDate: "2026-07-01",
    ...p,
  } as AcquisitionTaxInput);
const M = 1_000_000;

describe("유상 — 신고가액이 시가표준액보다 적으면 시가표준액 (§10의5①2호)", () => {
  it("신고 2천만 · 시가표준액 3천만 → 3천만 × 7% = 210만원", () => {
    const r = car();
    expect([r.taxBase, r.acquisitionTax]).toEqual([30 * M, 2_100_000]);
    expect(r.legalBasis).toContain(L.VEHICLE_TAX_BASE);
    expect(r.warnings.join()).not.toContain("경정할 수 있습니다");
  });
  it.each([[30_000_000, 30 * M], [30_000_001, 30_000_001], [29_999_999, 30 * M]])("경계 — 신고 %i → %i", (reportedPrice, base) => {
    expect(car({ reportedPrice }).taxBase).toBe(base);
  });
  it("기계장비도 같고, 특수관계인 부당행위계산(부동산만)은 적용하지 않는다", () => {
    expect(car({ propertyType: "machinery", nonRealtyKind: "machinery_registered" }).taxBase).toBe(30 * M);
    expect(car({ isRelatedParty: true, marketValue: 50 * M }).taxBase).toBe(30 * M);
  });
  it("시가표준액이 없으면 신고가액으로 계산하고 확인 필요를 알린다", () => {
    const r = car({ standardValue: undefined });
    expect(r.taxBase).toBe(20 * M);
    expect(r.warnings.join()).toMatch(/시가표준액이 입력되지 않아.*확인 필요/);
    expect(r.warnings.join()).not.toContain("주택공시가격");
  });
  it("선박은 이 특례의 대상이 아니다", () => {
    expect(car({ propertyType: "vessel", nonRealtyKind: "vessel_small" }).taxBase).toBe(20 * M);
  });
});

describe("예외 — 사실상취득가격 (영 §18의3)", () => {
  it.each(["disaster", "government", "import", "judgment", "corporate_ledger_new"] as const)("%s", (vehiclePriceException) => {
    const r = car({ vehiclePriceException });
    expect(r.taxBase).toBe(20 * M);
    expect(r.legalBasis).toContain(L.VEHICLE_PRICE_EXCEPTION);
  });
  it("경매·공매는 취득 원인만으로 적용한다", () => {
    expect(car({ acquisitionCause: "auction" }).taxBase).toBe(20 * M);
  });
  it("2023.1.1. 취득분부터 같은 예외(부칙 제2조) — 그 전의 재해는 법인장부로 증명되는 경우만", () => {
    expect(car({ vehiclePriceException: "disaster", balancePaymentDate: "2023-01-01" }).taxBase).toBe(20 * M);
    expect(car({ vehiclePriceException: "disaster", balancePaymentDate: "2022-12-31" }).taxBase).toBe(30 * M);
    expect(car({ vehiclePriceException: "disaster", balancePaymentDate: "2022-12-31", acquiredBy: "corporation" }).taxBase).toBe(20 * M);
    expect(car({ vehiclePriceException: "government", balancePaymentDate: "2022-12-31" }).taxBase).toBe(20 * M);
  });
  it("2022년까지는 근거를 §10으로 적는다", () => {
    const r = car({ balancePaymentDate: "2022-12-31" });
    expect(r.taxBase).toBe(30 * M);
    expect(r.legalBasis).toContain(ACQUISITION.TAX_BASE);
    expect(r.legalBasis).not.toContain(L.VEHICLE_TAX_BASE);
  });
});

describe("무상 — 시가표준액 (§10의5①1호)", () => {
  it.each(["gift", "donation"] as const)("%s — 시가인정액이 커도 시가표준액", (acquisitionCause) => {
    expect(car({ acquisitionCause, marketValue: 40 * M, reportedPrice: 0, contractDate: "2026-07-01" }).taxBase).toBe(30 * M);
  });
  it("부담부증여 — 시가표준액에서 채무를 뺀 나머지가 무상분", () => {
    const r = car({ acquisitionCause: "burdened_gift", encumbrance: 10 * M, marketValue: 40 * M, reportedPrice: 0, giftorRelation: "other", contractDate: "2026-07-01" });
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTaxBase: 10 * M, gratuitousTaxBase: 20 * M });
  });
});

describe("배우자·직계존비속에게서 산 차량 (§7⑪)", () => {
  const fam = (p: Partial<AcquisitionTaxInput>) => car({ saleSellerRelation: "spouse", ...p });
  it("증명 금액이 없으면 증여 — 시가인정액이 아니라 시가표준액", () => {
    const r = fam({ marketValue: 40 * M });
    expect([r.familySaleOutcome, r.taxBase]).toEqual(["gift", 30 * M]);
  });
  it("2026년 — 저가면 증여(시가표준액), 아니면 유상(신고가액과 시가표준액 중 큰 금액)", () => {
    // 시가 4천만 · 대가 2천만 = 차액 50%
    expect(fam({ marketValue: 40 * M, saleProvenPayment: 20 * M })).toMatchObject({ familySaleOutcome: "gift", taxBase: 30 * M });
    // 시가 2,500만 · 대가 2천만 = 차액 20%
    expect(fam({ marketValue: 25 * M, saleProvenPayment: 20 * M })).toMatchObject({ familySaleOutcome: "onerous", taxBase: 30 * M });
  });
  it("2025년 — 전액 증명은 전체 유상, 일부 증명은 전체 과세표준에서 나눈다", () => {
    const d = { balancePaymentDate: "2025-12-31" };
    expect(fam({ ...d, saleProvenPayment: 20 * M })).toMatchObject({ familySaleOutcome: "onerous", taxBase: 30 * M });
    const r = fam({ ...d, saleProvenPayment: 5 * M });
    expect(r.familySaleOutcome).toBe("split");
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTaxBase: 5 * M, gratuitousTaxBase: 25 * M });
  });
});

describe("주택의 부속토지만 취득 — 전체 주택으로 환산한 차액 (영 §11의3·§18의2)", () => {
  // 시가 40억 · 대가 38.5억: 차액 1.5억(3.75%) — 전체 주택 ÷ 부속토지 = 2 → 환산 3억
  const land = (p: Partial<AcquisitionTaxInput> = {}) =>
    calcAcquisitionTax({
      propertyType: "land", acquisitionCause: "purchase", acquiredBy: "individual", isRelatedParty: true,
      reportedPrice: 3_850 * M, marketValue: 4_000 * M, standardValue: 2_000 * M, wholeHouseStandardValue: 4_000 * M,
      balancePaymentDate: "2026-06-01", isHouseLandOnly: true, ...p,
    } as AcquisitionTaxInput);
  it("특수관계인 — 환산 차액이 3억원이면 시가인정액으로 과세", () => {
    const r = land();
    expect(r.taxBase).toBe(4_000 * M);
    expect(r.warnings.join()).toMatch(/전체 주택으로 환산한 차액 300,000,000원/);
    expect(r.warnings.join()).toMatch(/환산 방법은 정해져 있지 않아.*확인 필요/);
  });
  it.each([
    ["선택하지 않음", { isHouseLandOnly: undefined }],
    ["2026.5.31. 취득", { balancePaymentDate: "2026-05-31" }],
    ["환산해도 3억원 미만", { wholeHouseStandardValue: 3_999 * M }],
    ["주택·토지가 아닌 물건", { propertyType: "building" }],
  ] as const)("%s → 신고가액", (_n, p) => {
    expect(land(p as Partial<AcquisitionTaxInput>).taxBase).toBe(3_850 * M);
  });
  it("배우자·직계존비속 매매 — 30%에 못 미쳐도 환산 차액이 3억원이면 전체 증여", () => {
    const f = (isHouseLandOnly?: boolean) =>
      land({ isRelatedParty: undefined, saleSellerRelation: "lineal_ascendant", saleProvenPayment: 3_850 * M, isHouseLandOnly });
    expect(f(true).familySaleOutcome).toBe("gift");
    expect(f().familySaleOutcome).toBe("onerous");
  });
  it("부속토지의 지분이면 두 시가표준액의 비율만 쓴다(지분율을 겹쳐 곱하지 않는다)", () => {
    const g = priceGap(200, 100, 0.5, "2026-06-01", { whole: 3, part: 1 });
    expect([g.comparedGap, g.shareConverted, g.houseLandConverted]).toEqual([300, false, true]);
  });
});
