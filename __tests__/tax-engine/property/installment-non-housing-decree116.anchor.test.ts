/**
 * anchor: RO2612 X-prop-inst — 비주택 재산세 분할납부세액은 지방세법 시행령 §116①대로.
 *
 * 지방세법 §118(2026.7.1. 시행본): 납부세액 250만원 초과 → 납부할 세액의 일부를 납부기한이 지난 날부터 3개월 이내 분할납부.
 * 지방세법 시행령 §116①(2026.12.3. 시행본):
 *   1호 납부할 세액 500만원 이하 → 250만원을 초과하는 금액
 *   2호 납부할 세액 500만원 초과 → 그 세액의 100분의 50 이하의 금액(최대 금액을 싣는다)
 * 결함: 엔진이 비주택도 1/2 균등(3,500,000 → 1,750,000/1,750,000)으로 나눠 1호 구간에서 분할납부세액이 법정액보다 컸다.
 * 주택은 §115①3호 납기(7월·9월 1/2)가 그대로다 — §118 분할납부는 안내 플래그만(installment-118-urban-eras.anchor 참고). 회귀 대조.
 * 도시지역분 포함 기준·과세연도 연혁은 installment-118-urban-eras.anchor.test.ts — 이 파일은 도시지역분 0(비도시)·2026 과세연도 경계.
 */
import { describe, it, expect } from "vitest";
import { calcInstallment } from "@/lib/tax-engine/property-tax-surtax";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";

const ctx = (totalSurtax = 0) => ({ totalSurtax, urbanAreaTax: 0, taxYear: 2026 });

type Input = Parameters<typeof calculatePropertyTax>[0];

describe("비주택 분할납부세액 — 시행령 §116① 경계", () => {
  it.each([
    // [납부할 세액, 납기 내 납부, 분할납부세액]
    [2_500_001, 2_500_000, 1], // 1호: 250만원 초과분 1원
    [3_500_000, 2_500_000, 1_000_000], // 1호
    [4_999_999, 2_500_000, 2_499_999], // 1호
    [5_000_000, 2_500_000, 2_500_000], // 1호 상한 경계(500만원 이하)
    [5_000_001, 2_500_001, 2_500_000], // 2호: 100분의 50 이하 → 원 미만 버림
    [10_250_000, 5_125_000, 5_125_000], // 2호
  ])("건축물 세액 %i → 납기 내 %i · 분할 %i", (tax, first, second) => {
    const r = calcInstallment(tax, "building", ctx());
    expect(r.eligible).toBe(true);
    expect(r.firstPayment).toBe(first);
    expect(r.secondPayment).toBe(second);
    expect(r.firstPayment + r.secondPayment).toBe(tax);
    expect(r.basis).toBe("non_housing");
    expect(r.splitAmountRule).toBe("decree_116_1_incl_urban");
  });

  it("토지도 같은 기준 — 세액 3,000,000 → 2,500,000 / 500,000", () => {
    const r = calcInstallment(3_000_000, "land", ctx());
    expect(r.firstPayment).toBe(2_500_000);
    expect(r.secondPayment).toBe(500_000);
  });

  it("250만원 이하(경계 포함)는 분할납부 대상 아님 — 마커 없음", () => {
    const r = calcInstallment(2_500_000, "building", ctx());
    expect(r.eligible).toBe(false);
    expect(r.firstPayment).toBe(2_500_000);
    expect(r.secondPayment).toBe(0);
    expect(r.splitAmountRule).toBeUndefined();
  });

  it("주택(§115①3호)은 종전 1/2 — 마커 없음(회귀)", () => {
    const r = calcInstallment(3_500_000, "housing", ctx(700_000));
    expect(r.firstPayment).toBe(2_100_000);
    expect(r.secondPayment).toBe(2_100_000);
    expect(r.basis).toBe("housing");
    expect(r.splitAmountRule).toBeUndefined();
  });

  it("엔진 전 경로: 건축물(일반) 공시 20억 → 세액 3,500,000 · 2,500,000 / 1,000,000", () => {
    const r = calculatePropertyTax({ objectType: "building", publishedPrice: 2_000_000_000 } as unknown as Input);
    expect(r.determinedTax).toBe(3_500_000);
    expect(r.installment.firstPayment).toBe(2_500_000);
    expect(r.installment.secondPayment).toBe(1_000_000);
  });
});
