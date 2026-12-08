/**
 * anchor: RO2612 view-acq-prop-comp-07 — 재산세 분납 안내는 주택(§115①3호)과 비주택(§118 분할납부)이 다르다.
 *
 * 결함: 카드가 유형과 무관하게 「20만원을 초과하여 7월과 9월에 나누어 납부」·「1차 (7월)/2차 (9월)」을 썼다.
 * 지방세법 §118(2026.7.1. 시행본): 납부세액 250만원 초과 → 「납부기한이 지난 날부터 3개월 이내에 분할납부」.
 * 시행령 §116①(2026.12.3. 시행본): 500만원 이하는 250만원을 초과하는 금액, 500만원 초과는 100분의 50 이하.
 * RO2612 X-prop-inst: 엔진이 §116①대로 분할납부세액을 산정(splitAmountRule echo)하므로 금액을 다시 싣는다.
 * echo가 없는 비주택 이력(C3~X-prop-inst 사이 저장분 — 종전 1/2 균등 금액)은 금액 없이 기준 문구만 보인다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import { TONE } from "@/components/calc/shared/tones";

type Input = Parameters<typeof calculatePropertyTax>[0];
afterEach(cleanup);

const installmentCard = (input: Record<string, unknown>) => {
  const result = calculatePropertyTax(input as unknown as Input);
  const { container } = render(<PropertyTaxResultView result={result} />);
  return { result, text: container.querySelector('[data-print-id="installment"]')?.textContent ?? null };
};

describe("view-07 — 재산세 분납 안내 카드", () => {
  it("건축물(일반) 공시 20억 — §118 분할납부 · 7월/9월 회차·20만원 문구 없음", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 2_000_000_000 });
    expect(result.determinedTax).toBe(3_500_000);
    expect(result.installment.eligible).toBe(true);
    expect(text).not.toBeNull();
    expect(text).toContain("지방세법 §118");
    expect(text).toContain("250만원을 초과");
    expect(text).toContain("납부기한이 지난 날부터 3개월 이내");
    expect(text).toContain("지방세법 시행령 §116①");
    expect(text).not.toContain("20만원을 초과");
    expect(text).not.toContain("1차 (7월)");
    expect(text).not.toContain("2차 (9월)");
    // 시행령 §116①1호: 3,500,000 중 250만원 초과분 1,000,000만 분할
    expect(text).toContain("납부기한까지 납부");
    // 금액은 본세 기준 — 부가 세목 제외 안내 (RO2612 X-prop-inst 리뷰)
    expect(text).toContain("재산세(본세) 납부기한까지 납부");
    expect(text).toContain("재산세 본세 기준");
    expect(text).toContain("2,500,000");
    expect(text).toContain("분할납부세액");
    expect(text).toContain("1,000,000");
    expect(text).not.toContain("1,750,000");
  });

  it("건축물(일반) 공시 50억 — §116①2호 100분의 50 이하 → 최대 금액임을 밝힌다", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 5_000_000_000 });
    expect(result.determinedTax).toBe(8_750_000);
    expect(text).toContain("4,375,000");
    expect(text).toContain("최대");
  });

  it("splitAmountRule echo 없는 비주택 이력(종전 1/2 균등) — 금액 없이 기준 문구만", () => {
    const result = calculatePropertyTax({ objectType: "building", publishedPrice: 2_000_000_000 } as unknown as Input);
    const legacy = {
      ...result,
      installment: { eligible: true, firstPayment: 1_750_000, secondPayment: 1_750_000, basis: "non_housing" as const },
    };
    const { container } = render(<PropertyTaxResultView result={legacy} />);
    const text = container.querySelector('[data-print-id="installment"]')?.textContent ?? "";
    expect(text).toContain("지방세법 §118");
    expect(text).toContain("지방세법 시행령 §116①");
    expect(text).not.toContain("1,750,000");
    expect(text).not.toContain("납부기한까지 납부");
  });

  it("주택 공시 10억 — 종전 §115 7월·9월 1/2 안내 유지 (회귀)", () => {
    const { result, text } = installmentCard({ objectType: "housing", publishedPrice: 1_000_000_000 });
    expect(result.installment.eligible).toBe(true);
    expect(text).toContain("20만원을 초과하여 7월과 9월에 나누어 납부");
    expect(text).toContain("1차 (7월)");
    expect(text).toContain("2차 (9월)");
  });

  it("주택·비주택 두 분기 모두 ToneCard(sky) 톤 — 인라인 blue 톤 하드코딩 없음 (RO2612 C3 리뷰)", () => {
    for (const objectType of ["building", "housing"]) {
      const result = calculatePropertyTax({ objectType, publishedPrice: 2_000_000_000 } as unknown as Input);
      const { container } = render(<PropertyTaxResultView result={result} />);
      const card = container.querySelector('[data-print-id="installment"]')!.firstElementChild as HTMLElement;
      expect(card.className).toContain(TONE.sky.card);
      expect(card.innerHTML).not.toMatch(/(bg|text|border)-blue-/);
      cleanup();
    }
  });
});
