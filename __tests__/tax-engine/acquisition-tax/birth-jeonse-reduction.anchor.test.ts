/**
 * 지특법 §36의5 출산·양육 · §36의4 전세사기피해자 감면 anchor
 * (계획: docs/00-pm/acquisition-birth-jeonse-reduction.plan.md — A1~A12)
 *
 * 손계산 기준(5억 · 개인 1주택 · 전용 100㎡ · 비조정):
 *  취득세 5억 × 1% = 5,000,000 · 지방교육세 500,000 · 6호 농특세 (5억 × 2%) × 10% = 1,000,000 → 감면 전 합계 6,500,000
 *  출산 감면(산출세액 500만원 이하 → 면제): 취득세 −5,000,000 · 지방교육세 −500,000(감면율 100%)
 *   · 6호 과세표준 R = 5억 × 2% = 10,000,000 > 5,000,000 → (R − 5,000,000) × 10% = 500,000 → 6호 감면 500,000
 *   · 감면분 농특세 = 5,000,000 × 20% = 1,000,000 (100㎡라 비과세 아님)
 *  → 6,500,000 − 5,000,000 − 500,000 − 500,000 + 1,000,000 = 1,500,000
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import {
  calcBirthChildcareReduction,
  resolveBirthChildcareRegime,
  shiftIsoYears,
} from "../../../lib/tax-engine/acquisition-fixed-deduction-reductions";

const buy = (price: number, d: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: price,
    balancePaymentDate: d,
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 100,
    ...x,
  } as AcquisitionTaxInput);

const birth = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({
  isBirthChildcare: true,
  childBirthDate: "2026-01-10",
  birthOneHomeHousehold: true,
  ...x,
});
const notes = (r: ReturnType<typeof buy>) => r.warnings.join(" ");

describe("출산·양육 — 금액 (신본문 · 2026-03-01 취득 · 2026-01-10 출산)", () => {
  it("A1 5억 → 산출세액 500만 ≤ 한도 → 면제 · 교육세·6호·감면분 농특세 손계산 1,500,000", () => {
    const r = buy(500_000_000, "2026-03-01", birth());
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.reductionType).toBe("birth_childcare");
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.localEducationTaxReduction).toBe(500_000);
    expect(r.ruralSpecialTaxReduction).toBe(500_000);
    expect(r.ruralSpecialTaxOnReduction).toBe(1_000_000);
    expect(r.totalTaxAfterReduction).toBe(1_500_000);
  });

  it("A2 7억(6~9억 보간) → 산출세액 > 500만 → 500만원 공제 · 지방교육세 감면 없음", () => {
    const r = buy(700_000_000, "2026-03-01", birth());
    expect(r.acquisitionTax).toBeGreaterThan(5_000_000);
    expect(r.reductionType).toBe("birth_childcare");
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.localEducationTaxReduction ?? 0).toBe(0);
    expect(r.steps.some((s) => s.formula.includes("500만") || s.formula.includes("5,000,000원 공제"))).toBe(true);
  });

  it("A3 취득당시가액 12억 → 감면 · 12억+1원 → 불성립", () => {
    expect(buy(1_200_000_000, "2026-03-01", birth()).reductionType).toBe("birth_childcare");
    const over = buy(1_200_000_001, "2026-03-01", birth());
    expect(over.reductionAmount).toBe(0);
    expect(notes(over)).toContain("12억원을 넘습니다");
  });

  it("A10 전용 85㎡ 이하 → 감면분 농특세 비과세 (서민주택) · 100㎡ → 20%", () => {
    const small = buy(500_000_000, "2026-03-01", birth({ areaSqm: 84 }));
    expect(small.reductionType).toBe("birth_childcare");
    expect(small.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(buy(500_000_000, "2026-03-01", birth()).ruralSpecialTaxOnReduction).toBe(1_000_000);
  });
});

describe("출산·양육 — 연혁 게이트 (취득일 기준)", () => {
  it("A4 취득일 2025-12-31(구본문) vs 2026-01-01(신본문 — 법률 제21309호 시행일) — 고지 문구가 다르다", () => {
    const oldR = buy(500_000_000, "2025-12-31", birth({ childBirthDate: "2025-06-01" }));
    const newR = buy(500_000_000, "2026-01-01", birth({ childBirthDate: "2025-06-01" }));
    expect(oldR.reductionType).toBe("birth_childcare");
    expect(newR.reductionType).toBe("birth_childcare");
    expect(notes(oldR)).toContain("상시 거주");
    expect(notes(newR)).toContain("먼저 감면을 신청하는 1개의 주택");
    expect(notes(oldR)).not.toContain("먼저 감면을 신청하는 1개의 주택");
  });

  it("A5 구본문(취득 2025-12-31)은 출산 2025-12-31까지 · 2026-01-01 출산이면 불성립", () => {
    expect(buy(500_000_000, "2025-12-31", birth({ childBirthDate: "2025-12-31" })).reductionType).toBe("birth_childcare");
    const r = buy(500_000_000, "2025-12-31", birth({ childBirthDate: "2026-01-01" }));
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("법률 제21309호 부칙 제6조");
  });

  it("신본문 출산 기한 2028-12-31 · 2029-01-01 출산은 불성립", () => {
    expect(buy(500_000_000, "2029-06-01", birth({ childBirthDate: "2028-12-31" })).reductionType).toBe("birth_childcare");
    expect(buy(500_000_000, "2029-06-01", birth({ childBirthDate: "2029-01-01" })).reductionAmount).toBe(0);
  });

  it("2024.1.1. 전 취득 · 2024.1.1. 전 출산 → 불성립", () => {
    expect(buy(500_000_000, "2023-12-31", birth({ childBirthDate: "2024-02-01" })).reductionAmount).toBe(0);
    const r = buy(500_000_000, "2024-06-01", birth({ childBirthDate: "2023-12-31" }));
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("2024.1.1. 이후 출산");
  });

  it("A6 출산일 전 1년·후 5년 경계 — 안은 감면(경계일은 확인 필요 고지) · 밖은 불성립", () => {
    const b = { childBirthDate: "2027-03-10" };
    const first = buy(500_000_000, "2026-03-10", birth(b));
    expect(first.reductionType).toBe("birth_childcare");
    expect(notes(first)).toContain("기간 경계 해석");
    expect(buy(500_000_000, "2026-03-09", birth(b)).reductionAmount).toBe(0);
    const last = buy(500_000_000, "2032-03-10", birth(b));
    expect(last.reductionType).toBe("birth_childcare");
    expect(buy(500_000_000, "2032-03-11", birth(b)).reductionAmount).toBe(0);
  });

  it("구본문 취득(2025-12-31)은 출산 2026년생(출산일 전 취득)을 감면하지 않는다 — 신본문은 2026.1.1. 이후 취득부터 (AR-04)", () => {
    const r = buy(500_000_000, "2025-12-31", birth({ childBirthDate: "2026-06-15" }));
    expect(r.reductionAmount).toBe(0);
    expect(buy(500_000_000, "2026-01-01", birth({ childBirthDate: "2026-06-15" })).reductionType).toBe("birth_childcare");
  });
});

describe("출산·양육 — 게이트", () => {
  it("1가구 1주택 미체크 → 불성립 + 확인 필요", () => {
    const r = buy(500_000_000, "2026-03-01", birth({ birthOneHomeHousehold: false }));
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("확인 필요");
  });

  it("A12 증여 취득 — 신본문(2026.1.1.~)은 적용 + 확인 필요(리뷰 Q-1) · 종전 본문은 미적용(확인 필요) · 비주택 · 법인은 후보 없음", () => {
    // 증여는 시가표준액이 있어야 세액이 0이 아니다(시료 기본값이 가드를 가리지 않게)
    const gift = buy(500_000_000, "2026-03-01", birth({ acquisitionCause: "gift", standardValue: 500_000_000 }));
    expect(gift.acquisitionTax).toBe(17_500_000); // §11①2호 3.5%
    expect(gift.reductionType).toBe("birth_childcare");
    expect(gift.reductionAmount).toBe(5_000_000);
    expect(notes(gift)).toContain("유상거래가 아닌 취득에도");
    expect(notes(gift)).toContain("확인이 필요합니다");
    const oldGift = buy(500_000_000, "2025-06-01", birth({ acquisitionCause: "gift", standardValue: 500_000_000, childBirthDate: "2025-01-10" }));
    expect(oldGift.acquisitionTax).toBe(17_500_000);
    expect(oldGift.reductionAmount).toBe(0);
    expect(notes(oldGift)).toContain("출산·양육 감면 미적용(확인 필요)");
    // 형제 — 매매는 고지 없음
    expect(notes(buy(500_000_000, "2026-03-01", birth()))).not.toContain("유상거래가 아닌 취득에도");
    expect(buy(500_000_000, "2026-03-01", birth({ propertyType: "land_other" as never })).reductionAmount).toBe(0);
    expect(buy(500_000_000, "2026-03-01", birth({ acquiredBy: "corporation" })).reductionType).not.toBe("birth_childcare");
  });

  it("사치성 재산(고급주택)은 §177로 제외", () => {
    const r = buy(500_000_000, "2026-03-01", birth({ isLuxuryProperty: true, luxuryType: "luxury_housing" }));
    expect(r.reductionType).not.toBe("birth_childcare");
    expect(notes(r)).toContain("지방세특례제한법 §177");
  });

  it("출산일 없음 → 불성립 + 확인 필요", () => {
    const r = buy(500_000_000, "2026-03-01", birth({ childBirthDate: undefined }));
    expect(r.reductionAmount).toBe(0);
    expect(notes(r)).toContain("출산일");
  });

  it("토글 OFF → 변화 없음 (회귀)", () => {
    const base = buy(500_000_000, "2026-03-01");
    expect(base.reductionAmount).toBe(0);
    expect(base.totalTaxAfterReduction).toBe(6_500_000);
  });
});

describe("§36의5 날짜 헬퍼", () => {
  it("shiftIsoYears — 윤일은 말일로", () => {
    expect(shiftIsoYears("2028-02-29", 1)).toBe("2029-02-28");
    expect(shiftIsoYears("2026-06-15", -1)).toBe("2025-06-15");
    expect(shiftIsoYears("2026-06-15", 5)).toBe("2031-06-15");
  });
  it("resolveBirthChildcareRegime 경계", () => {
    expect(resolveBirthChildcareRegime("2023-12-31")).toBe("before_2024");
    expect(resolveBirthChildcareRegime("2024-01-01")).toBe("old_2024");
    expect(resolveBirthChildcareRegime("2025-12-31")).toBe("old_2024");
    expect(resolveBirthChildcareRegime("2026-01-01")).toBe("new_2025_12_31");
  });
  it("칸 단위 — 본세가 산출세액보다 작아도 감면은 본세를 넘지 않는다", () => {
    const r = calcBirthChildcareReduction({
      isBirthChildcare: true, propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
      acquisitionDate: "2026-03-01", childBirthDate: "2026-01-10", acquisitionValue: 500_000_000,
      baseRateTax: 5_000_000, acquisitionTax: 3_000_000, birthOneHomeHousehold: true,
    });
    expect(r.amount).toBe(3_000_000);
  });
});

describe("전세사기피해자 §36의4", () => {
  const victim = (x: Partial<AcquisitionTaxInput> = {}): Partial<AcquisitionTaxInput> => ({ isJeonseFraudVictim: true, ...x });

  it("A9 산출세액 200만 → 면제 · 200만+1원 → 200만 공제", () => {
    // 2억 × 1% = 2,000,000 (≤ 한도) / 2억+100원 → 2,000,001
    const exact = buy(200_000_000, "2026-06-01", victim());
    expect(exact.acquisitionTax).toBe(2_000_000);
    expect(exact.reductionType).toBe("jeonse_fraud");
    expect(exact.reductionAmount).toBe(2_000_000);
    const over = buy(200_000_100, "2026-06-01", victim());
    expect(over.acquisitionTax).toBe(2_000_001);
    expect(over.reductionAmount).toBe(2_000_000);
    expect(over.localEducationTaxReduction ?? 0).toBe(0);
  });

  it("A8 취득일 2026-12-31 → 감면 · 2027-01-01 → 일몰 불성립", () => {
    expect(buy(300_000_000, "2026-12-31", victim()).reductionType).toBe("jeonse_fraud");
    const late = buy(300_000_000, "2027-01-01", victim());
    expect(late.reductionAmount).toBe(0);
    expect(notes(late)).toContain("일몰");
  });

  it("주택 수·취득원인 제한 없음 — 경매 취득도 감면", () => {
    expect(buy(300_000_000, "2026-06-01", victim({ acquisitionCause: "auction" })).reductionType).toBe("jeonse_fraud");
  });

  it("6호 농특세 — 3억(R=600만 > 200만) → (R−200만)×10% = 400,000 · 감면 전 600,000 → 감면 200,000", () => {
    const r = buy(300_000_000, "2026-06-01", victim());
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
  });
});

describe("A7 §180 중복배제 — 감면액 큰 1건", () => {
  it("생애최초(200만) vs 출산·양육(5억 → 500만) → 출산·양육", () => {
    const r = buy(500_000_000, "2026-03-01", birth({ isFirstHome: true }));
    expect(r.reductionType).toBe("birth_childcare");
    expect(r.reductionAmount).toBe(5_000_000);
  });
  it("전세사기(200만 공제) vs 출산(500만) → 출산·양육 · 동액이면 뒤 후보가 이긴다는 기존 규약 확인용 아님", () => {
    const r = buy(700_000_000, "2026-03-01", birth({ isJeonseFraudVictim: true }));
    expect(r.reductionType).toBe("birth_childcare");
  });
});
