/**
 * 국가유공자 등 대부금 취득 면제(지특법 §29①) anchor — 계획 acquisition-veteran-calamity-29-92.plan.md §8 V-1~V-11
 * Pre-Do anchor(V-2·V-9·V-6)는 구현 전에 먼저 작성해 실패를 확인했다. 기대값은 계획서 probe·손계산 — 개인·비조정·1주택·취득 2026-06-01.
 */
import { describe, it, expect } from "vitest";
import { buy, vet, base4, after3, type Res } from "../_helpers/veteran-calamity";
import { replBuy } from "../_helpers/replacement";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const reasons = (r: Res) => (r.veteranLoanDetail?.ineligibleReasons ?? []).join(" / ");
const V = (price: number, loan: number | undefined, area: number, x: Partial<AcquisitionTaxInput> = {}, type = "housing") =>
  buy(type, price, { ...vet, veteranLoanAmount: loan, areaSqm: area, ...x });

describe("V-1 주택 59㎡ 3억 · 대부 1억 (1호 — 대부금 초과분 포함 전액)", () => {
  const r = V(300_000_000, 100_000_000, 59);
  it("baseline 3,000,000 / 0 / 300,000 = 3,300,000", () => expect(base4(r)).toEqual([3_000_000, 0, 300_000, 3_300_000]));
  it("0 / 0 / 0 — 감면분 농특세 비과세", () => {
    expect(r.reductionType).toBe("veteran_loan");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.localEducationTaxReduction).toBe(300_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(0);
    expect(r.veteranLoanDetail?.clause).toBe("ho1");
    expect(r.legalBasis.join()).toContain("지방세특례제한법 §29①");
    expect(r.legalBasis.join()).toContain("농어촌특별세법 시행령 §4⑦5호");
    expect(r.veteranLoanDetail?.formula).toContain("최소납부 적용 제외");
  });
});

describe("V-2 주택 100㎡ 5억 · 대부 2억 (2호 — 초과분 3억 과세) [Pre-Do]", () => {
  const r = V(500_000_000, 200_000_000, 100);
  it("baseline 5,000,000 / 1,000,000 / 500,000 = 6,500,000", () => expect(base4(r)).toEqual([5_000_000, 1_000_000, 500_000, 6_500_000]));
  it("감면 후 3,000,000 / 600,000 / 300,000 = 3,900,000 · 감면분 농특세 0", () => {
    expect(r.reductionType).toBe("veteran_loan");
    expect(r.veteranLoanDetail).toMatchObject({ clause: "ho2", excess: 300_000_000, excessTax: 3_000_000 });
    expect(after3(r)).toEqual([3_000_000, 600_000, 300_000]);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(3_900_000);
    expect(r.veteranLoanDetail?.formula).toContain("대부금 초과분 300,000,000원 = 과세표준 500,000,000원 − 대부금 200,000,000원");
    expect(r.warnings.join()).toContain("직접 해석례를 찾지 못했습니다(확인 필요)");
  });
});

describe("V-3 건물 2억 · 대부 1.5억 / V-4 토지 1억 · 대부 2억", () => {
  it("V-3 8,000,000 / 400,000 / 800,000 → 2,000,000 / 100,000 / 200,000 = 2,300,000", () => {
    const r = V(200_000_000, 150_000_000, 0, {}, "building");
    expect(base4(r)).toEqual([8_000_000, 400_000, 800_000, 9_200_000]);
    expect(after3(r)).toEqual([2_000_000, 100_000, 200_000]);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
  });
  it("V-4 대부금 ≥ 과세표준 → 전액 면제", () => {
    const r = V(100_000_000, 200_000_000, 0, {}, "land");
    expect(base4(r)).toEqual([4_000_000, 200_000, 400_000, 4_600_000]);
    expect(r.veteranLoanDetail?.excess).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("V-5 85㎡ 경계 (주택 3억 · 대부 1억)", () => {
  it("85㎡ 1호 전액 면제 → 0", () => {
    const r = V(300_000_000, 100_000_000, 85);
    expect(base4(r)).toEqual([3_000_000, 0, 300_000, 3_300_000]);
    expect(r.veteranLoanDetail?.clause).toBe("ho1");
    expect(r.totalTaxAfterReduction).toBe(0);
  });
  it("85.01㎡ 2호 — 초과분 2억: 2,000,000 / 400,000 / 200,000 = 2,600,000", () => {
    const r = V(300_000_000, 100_000_000, 85.01);
    expect(base4(r)).toEqual([3_000_000, 600_000, 300_000, 3_900_000]);
    expect(r.veteranLoanDetail?.clause).toBe("ho2");
    expect(after3(r)).toEqual([2_000_000, 400_000, 200_000]);
    expect(r.totalTaxAfterReduction).toBe(2_600_000);
  });
  it("85.004㎡는 round2 → 85㎡ → 1호", () => expect(V(300_000_000, 100_000_000, 85.004).veteranLoanDetail?.clause).toBe("ho1"));
});

describe("V-6 수령일 경계 (V-1 · 취득 2026-06-01 + 60일 = 2026-07-31) [Pre-Do]", () => {
  it("2026-07-31 면제 / 2026-08-01 불성립 3,300,000", () => {
    expect(V(300_000_000, 100_000_000, 59, { veteranLoanReceiptDate: "2026-07-31" }).totalTaxAfterReduction).toBe(0);
    const r = V(300_000_000, 100_000_000, 59, { veteranLoanReceiptDate: "2026-08-01" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(3_300_000);
    expect(reasons(r)).toContain("60일(2026-07-31) 이내가 아닙니다");
  });
});

describe("V-7 2018 취득 — 괄호 신설 전 (수령일 ≤ 취득일)", () => {
  const x = { balancePaymentDate: "2018-06-01" };
  it("수령 취득 10일 뒤 불성립 3,300,000 / 취득 전 면제 0", () => {
    const late = V(300_000_000, 100_000_000, 59, { ...x, veteranLoanReceiptDate: "2018-06-11" });
    expect(late.acquisitionTax + late.localEducationTax).toBe(3_300_000);
    expect(late.totalTaxAfterReduction).toBe(3_300_000);
    expect(reasons(late)).toContain("2018.12.31. 이전 취득은 취득일까지");
    expect(V(300_000_000, 100_000_000, 59, { ...x, veteranLoanReceiptDate: "2018-05-20" }).totalTaxAfterReduction).toBe(0);
    expect(V(300_000_000, 100_000_000, 59, { ...x, veteranLoanReceiptDate: "2018-06-01" }).totalTaxAfterReduction).toBe(0);
  });
  it("2018-12-31 취득은 취득일까지 / 2019-01-01 취득은 +60일", () => {
    expect(V(300_000_000, 100_000_000, 59, { balancePaymentDate: "2018-12-31", veteranLoanReceiptDate: "2019-01-02" }).reductionAmount).toBe(0);
    expect(V(300_000_000, 100_000_000, 59, { balancePaymentDate: "2019-01-01", veteranLoanReceiptDate: "2019-01-02" }).reductionAmount).toBeGreaterThan(0);
  });
});

describe("V-8 일몰 (2026-12-31)", () => {
  it("취득 2026-12-31 면제 / 2027-01-01 불성립 3,300,000", () => {
    expect(V(300_000_000, 100_000_000, 59, { balancePaymentDate: "2026-12-31" }).totalTaxAfterReduction).toBe(0);
    const r = V(300_000_000, 100_000_000, 59, { balancePaymentDate: "2027-01-01" });
    expect(r.totalTaxAfterReduction).toBe(r.totalTax);
    expect(reasons(r)).toContain("감면 기한 경과");
  });
  it("2010-12-31 취득 범위 밖", () => expect(reasons(V(300_000_000, 100_000_000, 59, { balancePaymentDate: "2010-12-31", veteranLoanReceiptDate: "2010-12-01" }))).toContain("2011.1.1. 전"));
});

describe("V-9 N-5 주택 100㎡ 7억(선형보간 1.67%) · 대부 2억 — 초과분 5억에도 전체 가액 세율 [Pre-Do]", () => {
  const r = V(700_000_000, 200_000_000, 100);
  it("baseline 11,690,000 / 1,400,000 / 1,169,000 = 14,259,000", () => expect(base4(r)).toEqual([11_690_000, 1_400_000, 1_169_000, 14_259_000]));
  it("감면 후 8,350,000 / 1,000,000 / 835,000 = 10,185,000 · 감면액 3,340,000", () => {
    expect(r.reductionAmount).toBe(3_340_000);
    expect(after3(r)).toEqual([8_350_000, 1_000_000, 835_000]);
    expect(r.totalTaxAfterReduction).toBe(10_185_000);
  });
});

describe("V-10 생애최초와 동시 성립 — §180 본문 큰 1건", () => {
  it("1호 3,000,000 > 생애최초 2,000,000 → 대부금", () => {
    const r = V(300_000_000, 100_000_000, 59, { isFirstHome: true });
    expect(r.reductionType).toBe("veteran_loan");
    expect(r.reductionAmount).toBe(3_000_000);
  });
  it("2호 감면 1,000,000 < 생애최초 2,000,000 → 생애최초", () => {
    const r = V(500_000_000, 100_000_000, 100, { isFirstHome: true });
    // 리뷰 AR-08 — 진 감면 상세 금액은 0 · 판정액은 사유에 남긴다
    expect(r.veteranLoanDetail?.amount).toBe(0);
    expect(r.veteranLoanDetail?.ineligibleReasons.join(" ")).toContain("이 감면 판정액 1,000,000원은 차감하지 않음");
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(2_000_000);
  });
});

describe("V-11 대상 밖 — 증여·법인·부담부증여·상속·사치성·간주취득", () => {
  const ok = V(300_000_000, 100_000_000, 59);
  it("개인 매매는 면제(대조)", () => expect(ok.reductionAmount).toBe(3_000_000));
  it("증여 불성립", () => {
    const r = V(300_000_000, 100_000_000, 59, { acquisitionCause: "gift" });
    expect(r.reductionType).not.toBe("veteran_loan");
    expect(reasons(r)).toContain("취득 원인이");
  });
  it("법인 불성립", () => expect(reasons(V(300_000_000, 100_000_000, 59, { acquiredBy: "corporation" }))).toContain("개인"));
  it("부담부증여 불성립", () => {
    const r = V(300_000_000, 100_000_000, 59, { acquisitionCause: "burdened_gift", encumbrance: 100_000_000 });
    expect(r.veteranLoanDetail?.isEligible).toBe(false);
  });
  it("상속 불성립(Q-3)", () => expect(V(300_000_000, 100_000_000, 59, { acquisitionCause: "inheritance", reportedPrice: 0, standardValue: 300_000_000 }).veteranLoanDetail?.isEligible).toBe(false));
  it("공매·경매·교환은 대상", () => {
    for (const c of ["auction", "exchange"] as const) expect(V(300_000_000, 100_000_000, 59, { acquisitionCause: c }).reductionType).toBe("veteran_loan");
  });
});

describe("미입력은 불성립 + 입력 필요 사유 (자동 안분·0 치환 금지)", () => {
  it("수령일 없음", () => expect(reasons(V(300_000_000, 100_000_000, 59, { veteranLoanReceiptDate: undefined }))).toContain("수령일을 입력"));
  it("2호 대부금 없음·0", () => {
    expect(reasons(V(500_000_000, undefined, 100))).toContain("대부금(원)을 입력");
    expect(reasons(V(500_000_000, 0, 100))).toContain("대부금(원)을 입력");
  });
  it("주택 면적 없음", () => {
    const r = buy("housing", 300_000_000, { ...vet, veteranLoanAmount: 100_000_000 });
    expect(reasons(r)).toContain("전용면적을 입력");
    expect(r.reductionAmount).toBe(0);
  });
  it("달력 밖 수령일", () => expect(reasons(V(300_000_000, 100_000_000, 59, { veteranLoanReceiptDate: "2026-02-30" }))).toContain("달력에 없는"));
  it("토글 OFF면 detail 없음 · 세액 baseline", () => {
    const r = buy("housing", 300_000_000, { areaSqm: 59 });
    expect(r.veteranLoanDetail).toBeUndefined();
    expect(r.totalTaxAfterReduction).toBe(3_300_000);
  });
});

describe("§73 대체취득 뒤 남은 세액에 §29① (순차 적용 — 큰 1건이 아닌 §180 단서)", () => {
  it("§73 면제 후 남은 초과액 세액에 대부금 감면 적용 · 합계 0 이하로 내려가지 않는다", () => {
    const r = replBuy(500_000_000, 300_000_000, "2025-06-10", { ...vet, veteranLoanReceiptDate: "2025-05-20", veteranLoanAmount: 400_000_000 });
    expect(r.reductionType).toBe("replacement");
    expect(r.stackedReduction?.type).toBe("veteran_loan");
    expect(r.totalTaxAfterReduction).toBeGreaterThanOrEqual(0);
    expect(r.reductionAmount).toBeLessThanOrEqual(r.acquisitionTax);
  });
});
