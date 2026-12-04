/**
 * 조특법 §71 농지 감면 5년 1억 한도의 인용 — §71②(추징 조항) 오인용 정정, 증여일 시행본별 §133 항
 *
 * KoreanLaw 시행본 대조(2026-12-04):
 *   ~2023.12.31. §133② (MST 251949, 시행 2023.12.21.)
 *   2024.1.1.~ §133③ (MST 257993 — 토지분할 의제 ② 신설)
 *   2025.3.14.~ §133④ (MST 269877 — 비자발적 양도 감면 한도 ② 신설)
 *   §71②는 전 기간 「정당한 사유 없이 5년 이내 양도 … 감면세액에 상당하는 금액을 징수」(추징).
 *
 * 교재 재재산-1454 사례(2021.4.19. 증여) → §133②.
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import {
  calcFarmlandGiftReduction,
  farmlandReductionLimitLawRef,
} from "@/lib/tax-engine/gift-farmland-reduction";
import { FarmlandReductionCard } from "@/components/calc/results/FarmlandReductionCard";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const textbook: GiftTaxInput = {
  giftDate: "2021-04-19",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [
    { id: "B", category: "real_estate_land", name: "농지B", marketValue: 813_066_000, isFarmlandGiftReduction: true },
  ],
  priorGiftsWithin10Years: [
    { giftDate: "2015-01-19", giftAmount: 50_000_000, donor: "father", giftTaxPaid: 0, giftTaxBase: 0, computedTax: 0, isHeir: false },
    {
      giftDate: "2019-05-03",
      giftAmount: 153_754_000,
      donor: "father",
      giftTaxPaid: 0,
      giftTaxBase: 153_754_000,
      computedTax: 20_750_800,
      isHeir: false,
      farmlandReductionApplied: true,
      farmlandReductionAmount: 20_750_800,
    },
  ],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
};

describe("증여일 시행본별 §133 항", () => {
  it.each([
    ["2021-04-19", "조특법 §133 ②"],
    ["2023-12-31", "조특법 §133 ②"],
    ["2024-01-01", "조특법 §133 ③"],
    ["2025-03-13", "조특법 §133 ③"],
    ["2025-03-14", "조특법 §133 ④"],
    ["2026-12-04", "조특법 §133 ④"],
  ])("%s → %s", (giftDate, expected) => {
    expect(farmlandReductionLimitLawRef(giftDate)).toBe(expected);
  });

  it("교재(2021.4.19.) 결과 echo·산출근거 lawRef가 §133②이고 §71②를 쓰지 않는다", () => {
    const r = calcGiftTax(textbook);
    expect(r.farmlandReductionDetail?.limitLawRef).toBe("조특법 §133 ②");
    expect(r.farmlandReductionDetail?.reductionAmount).toBe(79_249_200); // 산식 불변
    expect(JSON.stringify(r)).not.toContain("§71 ②");
    expect(JSON.stringify(r)).not.toContain("§71②");
  });

  it("한도 소진 경고도 증여일 시행본 항을 쓴다", () => {
    const r = calcFarmlandGiftReduction({
      farmlandValue: 100_000_000,
      aggregatedComputedTax: 10_000_000,
      priorComputedTax: 0,
      priorReductionWithin5Years: 100_000_000,
      currentTotalGiftValue: 100_000_000,
      limitLawRef: farmlandReductionLimitLawRef("2024-06-01"),
    });
    expect(r.warnings.some((w) => w.startsWith("조특법 §133 ③ 5년 감면한도"))).toBe(true);
  });
});

describe("결과 카드 — 한도 인용", () => {
  it("교재 결과 카드는 §133②만 표시하고 §71②를 표시하지 않는다", () => {
    const r = calcGiftTax(textbook);
    const { container } = render(
      <FarmlandReductionCard
        detail={r.farmlandReductionDetail!}
        computedTax={r.computedTax}
        priorTaxCredit={r.creditDetail.giftTaxCredit}
      />,
    );
    const text = container.textContent ?? "";
    expect(text).not.toContain("§71②");
    expect(text.match(/조특법 §133 ②/g)?.length).toBe(3);
    expect(text).toContain("130,046,000");
  });

  it("limitLawRef 없는 이전 저장 결과는 항 없이 「조특법 §133」", () => {
    const r = calcGiftTax(textbook);
    const { limitLawRef: _omit, ...legacy } = r.farmlandReductionDetail!;
    const { container } = render(
      <FarmlandReductionCard detail={legacy} computedTax={r.computedTax} priorTaxCredit={r.creditDetail.giftTaxCredit} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("조특법 §133");
    expect(text).not.toContain("§133 ②");
    expect(text).not.toContain("§71②");
  });
});
