/**
 * PR-3 anchor — §11①8호 연혁 (계획: docs/00-pm/acquisition-pre-17473-era.plan.md · Q-1 (나))
 *
 * - 2013.8.28.~2019.12.31. 취득: 6억원 초과 9억원 이하 주택 2% (종전 §11①8호 · 법률 제16855호 부칙 제3조
 *   — 나목 산식은 2020.1.1. 이후 납세의무 성립분부터). 2019.1.1. 시행본 MST 206562 실독.
 * - 법률 제16855호 부칙 제14조: 2019.12.31. 이전 매매계약 · 7.5억 초과 9억 이하 · 2020.3.31.(공동주택
 *   분양계약 2022.12.31.)까지 취득 → 종전 2%. 만료일: 지방세기본법 §23 → 민법 §157 단서·§160.
 * - 2013.8.28. 전 취득: 3단 체계 전(법률 제12118호 부칙 제2조①) — 계산을 바꾸지 않고 고지.
 * - §11①8호 후단(지분 → 전체가액 기준)은 2015.7.24. 이후 취득분(법률 제13427호 부칙 제2조).
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const buy = (price: number, d: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: d,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 84,
    ...x,
  } as AcquisitionTaxInput);

const notes = (r: ReturnType<typeof buy>) => r.warnings.join(" ");

describe("2020.1.1. 전 취득 — 6억 초과 9억 이하 2%", () => {
  it("8억 2019-06-01 → 2% 본세 16,000,000 (현행 산식이면 18,640,000)", () => {
    const r = buy(800_000_000, "2019-06-01");
    expect(r.appliedRate).toBe(0.02);
    expect(r.rateType).toBe("basic");
    expect(r.acquisitionTax).toBe(16_000_000);
    expect(r.housingRateEra).toBe("pre_16855");
    expect(r.legalBasis).toContain("지방세법 법률 제16855호 부칙 제3조");
    expect(notes(r)).toContain("2020.1.1. 전");
  });

  it.each([
    ["2019-12-31", 0.02, 16_000_000],
    ["2013-08-28", 0.02, 16_000_000],
  ] as const)("8억 %s → %s", (d, rate, tax) => {
    const r = buy(800_000_000, d);
    expect(r.appliedRate).toBe(rate);
    expect(r.acquisitionTax).toBe(tax);
  });

  it("8억 2020-01-01 → 현행 산식 18,640,000 (경계)", () => {
    const r = buy(800_000_000, "2020-01-01");
    expect(r.rateType).toBe("linear_interpolation");
    expect(r.acquisitionTax).toBe(18_640_000);
    expect(r.housingRateEra).toBeUndefined();
  });

  it("6.5억 2019 → 2% 13,000,000 (산식 1.33%보다 높다 — 종전 문언대로)", () => {
    expect(buy(650_000_000, "2019-06-01").acquisitionTax).toBe(13_000_000);
  });

  it("9억 정확히 2019 → 「9억원 이하」 2% 18,000,000 · 6억 정확히 → 1% 6,000,000", () => {
    expect(buy(900_000_000, "2019-06-01").acquisitionTax).toBe(18_000_000);
    expect(buy(600_000_000, "2019-06-01").acquisitionTax).toBe(6_000_000);
  });

  it("교환 8억 2019 → 2%", () => {
    expect(buy(800_000_000, "2019-06-01", { acquisitionCause: "exchange" }).appliedRate).toBe(0.02);
  });

  it("부담부증여 유상분 2019 (전체 8억 · 채무 2억) → 유상 2%", () => {
    const r = buy(0, "", {
      acquisitionCause: "burdened_gift",
      marketValue: 800_000_000,
      standardValue: 800_000_000,
      encumbrance: 200_000_000,
      giftorRelation: "other",
      contractDate: "2019-06-01",
      balancePaymentDate: undefined,
    });
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.02);
    expect(r.burdenedGiftBreakdown?.onerousTax).toBe(4_000_000);
    // 최상위 echo·근거도 분리 계산과 같은 연혁(리뷰 F-2 회귀) — 「선형보간」·§11①8호 나목이 아니다
    expect(r.housingRateEra).toBe("pre_16855");
    expect(r.rateType).not.toBe("linear_interpolation");
    expect(r.legalBasis).toContain("지방세법 법률 제16855호 부칙 제3조");
    expect(r.legalBasis).not.toContain("지방세법 §11①8호 나목");
  });

  it("8억 2019 부가세 — 지방교육세 §151①1 본문 괄호(2% × 50% × 20%) 1,600,000 · 85㎡ 이하 농특세 0 · 합계 17,600,000", () => {
    const r = buy(800_000_000, "2019-06-01");
    expect(r.localEducationTax).toBe(1_600_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(17_600_000);
  });

  it("대도시 법인 8억 2019 → 종전 §13② 괄호 2% + 4% = 6% 48,000,000", () => {
    const r = buy(800_000_000, "2019-06-01", {
      acquiredBy: "corporation",
      isMetropolitanCongestion: true,
      isWithin5YearsOfEstablishment: true,
    });
    expect(r.appliedRate).toBe(0.06);
    expect(r.acquisitionTax).toBe(48_000_000);
  });

  it("2013-08-27 → 계산 체계는 바꾸지 않고 「2013.8.28. 전」 고지", () => {
    const r = buy(800_000_000, "2013-08-27");
    expect(r.rateType).toBe("linear_interpolation");
    expect(notes(r)).toContain("2013.8.28. 전");
    expect(r.housingRateEra).toBeUndefined();
  });
});

describe("법률 제16855호 부칙 제14조 — 2019.12.31. 이전 매매계약 경과조치", () => {
  const contract = { saleContractDate: "2019-12-01" };

  it("8억 · 계약 2019-12-01 · 취득 2020-03-31 → 2% 16,000,000", () => {
    const r = buy(800_000_000, "2020-03-31", contract);
    expect(r.appliedRate).toBe(0.02);
    expect(r.housingRateEra).toBe("addenda_14");
    expect(r.legalBasis).toContain("지방세법 법률 제16855호 부칙 제14조");
  });

  it("취득 2020-04-01(3개월 다음날) → 산식 18,640,000 + 분양계약 확인 고지", () => {
    const r = buy(800_000_000, "2020-04-01", contract);
    expect(r.acquisitionTax).toBe(18_640_000);
    expect(notes(r)).toContain("공동주택 분양계약");
  });

  it("공동주택 분양계약 ON · 취득 2022-12-31 → 2% · 2023-01-01 → 산식", () => {
    expect(buy(800_000_000, "2022-12-31", { ...contract, isApartmentPresaleContract: true }).appliedRate).toBe(0.02);
    expect(buy(800_000_000, "2023-01-01", { ...contract, isApartmentPresaleContract: true }).rateType).toBe(
      "linear_interpolation"
    );
  });

  it("7억(7.5억 이하) · 계약 2019 · 취득 2020-02-01 → 산식 그대로(1.67%)", () => {
    const r = buy(700_000_000, "2020-02-01", contract);
    expect(r.rateType).toBe("linear_interpolation");
    expect(r.housingRateEra).toBeUndefined();
  });

  it("지분 50% 4억(전체 8억 — 취득당시가액은 전체 기준) · 계약 2019-12-01 · 취득 2020-02-01 → 2%", () => {
    const r = buy(400_000_000, "2020-02-01", { ...contract, acquisitionOwnershipShare: 0.5 });
    expect(r.housingRateEra).toBe("addenda_14");
    expect(r.appliedRate).toBe(0.02);
  });

  it("계약일이 2020-01-01이면 경과조치 없음", () => {
    expect(buy(800_000_000, "2020-02-01", { saleContractDate: "2020-01-01" }).rateType).toBe("linear_interpolation");
  });
});

describe("§11①8호 후단(지분 → 전체가액) — 2015.7.24. 이후 취득분", () => {
  it("지분 50% 4억(전체 8억) 2015-07-23 → 지분 가액 4억으로 판정 1%", () => {
    const r = buy(400_000_000, "2015-07-23", { acquisitionOwnershipShare: 0.5 });
    expect(r.appliedRate).toBe(0.01);
    expect(notes(r)).toContain("2015.7.24. 전");
  });

  it("같은 지분 2015-07-24 → 전체 8억 기준 2%(2020 전 종전 세율)", () => {
    expect(buy(400_000_000, "2015-07-24", { acquisitionOwnershipShare: 0.5 }).appliedRate).toBe(0.02);
  });
});
