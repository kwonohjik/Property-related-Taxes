/**
 * RO2612 view-gift-01 — §71 농지 감면 카드는 ㉡·㉠·차감세액을 **엔진이 쓴 값**으로 그린다.
 *
 * 종전 카드는 ㉡을 결과의 ⑦(할증 전)로 받고 ㉠ = ⑦ − ㉣, 차감세액 = ⑦ − §58 − ㉤로 역산했다.
 * 엔진은 그렇게 계산하지 않는다:
 *  - 손자 영농자녀(세대생략)면 ㉡ = ⑬(⑦ + 할증), ㉠ = 직전 ⑬ (gift-tax.ts STEP 7.5 · 재산세과-2292 제3안)
 *  - 농지 + 비농지 혼합이면 ㉣ = (㉡ − ㉠) × 농지가액 / 금번 증여재산가액 (gift-farmland-reduction.ts R-2)
 * 그래서 손자는 ㉠ −24,000,000·차감세액 −20,000,000, 혼합은 없는 직전 회차 세액 180,000,000이 찍혔다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { FarmlandReductionCard } from "@/components/calc/results/FarmlandReductionCard";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const base = {
  giftDate: "2024-05-01",
  donorRelation: "lineal_ascendant_adult",
  priorGiftsWithin10Years: [],
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: false },
} as const;

const grandchild = {
  ...base,
  donor: "grandparent",
  isGenerationSkip: true,
  giftItems: [{ id: "farm", category: "real_estate_land", name: "농지", marketValue: 500_000_000, isFarmlandGiftReduction: true }],
} as unknown as GiftTaxInput;

const mixed = {
  ...base,
  donor: "father",
  isGenerationSkip: false,
  giftItems: [
    { id: "farm", category: "real_estate_land", name: "농지", marketValue: 200_000_000, isFarmlandGiftReduction: true },
    { id: "etc", category: "cash", name: "현금", marketValue: 800_000_000 },
  ],
} as unknown as GiftTaxInput;

const rows = (text: string) => text.replace(/\s+/g, " ");

function renderCard(input: GiftTaxInput) {
  // 결과는 JSON 경유로 화면에 온다(이력 복원·sessionStorage) — 왕복 후 렌더
  const r = JSON.parse(JSON.stringify(calcGiftTax(input))) as ReturnType<typeof calcGiftTax>;
  const { container } = render(
    <FarmlandReductionCard detail={r.farmlandReductionDetail!} priorTaxCredit={r.creditDetail.giftTaxCredit} />,
  );
  return { r, text: rows(container.textContent ?? "") };
}

describe("엔진 echo — 농지 감면 ㉡·㉠·금번 증여재산가액", () => {
  it("손자: ㉡ = ⑬ 104,000,000 · ㉠ 0", () => {
    const d = calcGiftTax(grandchild).farmlandReductionDetail!;
    expect(d.aggregatedComputedTax).toBe(104_000_000);
    expect(d.priorComputedTax).toBe(0);
    expect(d.currentTotalGiftValue).toBe(500_000_000);
  });
  it("혼합: ㉡ 225,000,000 · ㉠ 0 · 금번 증여재산가액 10억", () => {
    const d = calcGiftTax(mixed).farmlandReductionDetail!;
    expect(d.aggregatedComputedTax).toBe(225_000_000);
    expect(d.priorComputedTax).toBe(0);
    expect(d.currentTotalGiftValue).toBe(1_000_000_000);
  });
});

describe("카드 — 역산 금지", () => {
  it("손자: ㉡ 104,000,000 − ㉠ 0, 차감세액 4,000,000 (음수 없음)", () => {
    const { text } = renderCard(grandchild);
    expect(text).toMatch(/합산 산출세액 ㉡\s*104,000,000/);
    expect(text).toMatch(/가산 증여재산 산출세액 ㉠\s*0농지분/);
    expect(text).toMatch(/농지 감면세액\)\s*4,000,000/);
    expect(text).not.toMatch(/-\s?24,000,000|-\s?20,000,000/);
  });

  it("혼합: ㉠ 0 · ㉣ = (㉡ − ㉠) × 농지가액 / 금번 증여세 과세가액 산식 · 차감세액 180,000,000", () => {
    const { text } = renderCard(mixed);
    expect(text).toMatch(/가산 증여재산 산출세액 ㉠\s*0농지분/);
    expect(text).toContain("금번 증여세 과세가액 1,000,000,000");
    expect(text).toMatch(/농지 감면세액\)\s*180,000,000/);
  });

  it("echo가 없는 이전 저장 결과는 ㉡·㉠·차감세액을 역산해 그리지 않는다", () => {
    const r = calcGiftTax(mixed);
    const { aggregatedComputedTax: _a, priorComputedTax: _p, currentTotalGiftValue: _c, ...legacy } = r.farmlandReductionDetail!;
    const { container } = render(
      <FarmlandReductionCard detail={legacy} priorTaxCredit={r.creditDetail.giftTaxCredit} />,
    );
    const text = rows(container.textContent ?? "");
    expect(text).not.toContain("직전 회차 산출세액");
    expect(text).not.toContain("차감세액");
    expect(text).toMatch(/농지분 산출세액 ㉣\s*45,000,000/);
  });
});
