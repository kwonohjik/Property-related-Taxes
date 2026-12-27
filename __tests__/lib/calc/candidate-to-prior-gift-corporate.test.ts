/**
 * ANCHOR-H2-1~4 — candidateToPriorGift options.asCorporate 옵션 검증.
 *
 * 계획서: docs/00-pm/inheritance-corporate-prior-gift-phase2-history-autodetect.plan.md
 */

import { describe, it, expect } from "vitest";
import { candidateToPriorGift } from "@/lib/calc/prior-gift-lookup";
import { validatePriorGift } from "@/lib/calc/inheritance-validate";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";

const baseCandidate: PriorGiftCandidate = {
  calculationId: "calc_xyz",
  giftDate: "2022-05-21",
  donor: "father",
  donorRelation: "lineal_descendant",
  grossGiftValue: 500_000_000,
  aggregationValue: 500_000_000, // 채무·비과세 없는 이력 — 순액 = 총액
  taxBase: 450_000_000,
  computedTax: 80_000_000,
  roundComputedTax: 80_000_000,
  finalTax: 75_000_000,
  additionalGenerationSkipSurcharge: 0,
  wasGenerationSkip: false,
  hasInnerPriorGifts: false,
  createdAt: "2022-05-21T00:00:00Z",
  clientId: "client_1",
  title: "calc_xyz title",
  propertyCategory: "cash",
  propertyName: "현금증여",
};

describe("candidateToPriorGift — 영리법인 옵션 (Phase 2)", () => {
  it("ANCHOR-H2-1: asCorporate=true — beneficiaryType·isHeir·giftTaxPaid·corporateGiftComputedTax 매핑", () => {
    const result = candidateToPriorGift(baseCandidate, { asCorporate: true });
    expect(result.beneficiaryType).toBe("corporate");
    expect(result.isHeir).toBe(false); // §13①2호 5년 cutoff 강제
    expect(result.giftTaxPaid).toBe(0); // §4의2③ 비과세
    // 별건 R(사용자 결정 R-1): 이력 산출세액(80,000,000)이 아니라 가액 5억 기준 영리법인 자동식(§53 공제 없이 §56 세율 — 5억 × 20% − 1천만 = 90,000,000)
    expect(result.corporateGiftComputedTax).toBe(90_000_000);
    expect(result.corporateGiftComputedTax).toBe(autoComputePriorGiftTax(500_000_000, undefined, "2022-05-21"));
    expect(result.giftAmount).toBe(500_000_000);
    expect(result.giftTaxBase).toBe(450_000_000);
    expect(result.sourceCalculationId).toBe("calc_xyz");
    // 자연인 enum 필드는 corporate 모드에서 미설정
    expect(result.donor).toBeUndefined();
    expect(result.doneeRelation).toBeUndefined();
  });

  it("ANCHOR-H2-2 (회귀): 옵션 없음 — 기존 자연인 동작 보존", () => {
    const result = candidateToPriorGift(baseCandidate);
    expect(result.beneficiaryType).toBeUndefined();
    expect(result.isHeir).toBe(true);
    // c.roundComputedTax(그 회차 증여세산출세액, 상증법 §28①·§58① 괄호) — 종전 c.finalTax 75,000,000(신고세액공제 차감 뒤)
    // (RO2612 별건 1, 2026-12-10)
    expect(result.giftTaxPaid).toBe(80_000_000);
    expect(result.corporateGiftComputedTax).toBeUndefined();
    expect(result.doneeRelation).toBe("lineal_descendant");
    expect(result.donor).toBe("father");
    expect(result.computedTax).toBe(80_000_000); // 자연인 모드는 computedTax 직접 보존
  });

  it("ANCHOR-H2-3: asCorporate import 후 validate — doneeId 미설정으로 차단", () => {
    const result = candidateToPriorGift(baseCandidate, { asCorporate: true });
    const err = validatePriorGift(result);
    // doneeId 필수 — 모달 import 후 사용자가 Heir 매핑 필요 (Phase 2 후속 UI 분리)
    expect(err).toContain("수증자를 선택하세요");
  });

  it("ANCHOR-H2-4 (별건 R): asCorporate — 이력 산출세액 0이어도 ⑩a는 가액 기준 자동값이라 validate 통과(이력 ⑦을 쓰지 않는다)", () => {
    const result = candidateToPriorGift(
      { ...baseCandidate, computedTax: 0, roundComputedTax: 0 },
      { asCorporate: true },
    );
    expect(result.corporateGiftComputedTax).toBe(90_000_000);
    expect(validatePriorGift({ ...result, doneeId: "donee1" })).toBeNull();
  });

  it("ANCHOR-H2-5 (별건 R): 이력 유형과 무관하게 같은 ⑩a — 자연인 공제 이력(⑤ 4.5억·⑦ 8천만)·앞 회차 합산 이력(⑦ 1억)도 가액 5억 기준 90,000,000", () => {
    for (const c of [
      baseCandidate, // 자연인 §53 공제 5천만 반영(taxBase 4.5억 < 가액 5억) — 이력 ⑦ 80,000,000
      { ...baseCandidate, taxBase: 550_000_000, computedTax: 100_000_000, roundComputedTax: 90_000_000, hasInnerPriorGifts: true }, // 앞 회차 합산 — 이력 ⑦ 100,000,000
    ]) {
      expect(candidateToPriorGift(c, { asCorporate: true }).corporateGiftComputedTax).toBe(90_000_000);
    }
  });

  it("ANCHOR-H2-6 (별건 R): 총액(grossGiftValue)이 0이면 ⑩a도 0 — validate가 ⑩a 필수로 막는다", () => {
    const result = candidateToPriorGift({ ...baseCandidate, grossGiftValue: 0, aggregationValue: 0 }, { asCorporate: true });
    expect(result.corporateGiftComputedTax).toBe(0);
    expect(validatePriorGift({ ...result, doneeId: "donee1" })).toContain("「⑩a 상속인외 증여세 산출세액」을 입력하세요");
  });

  it("ANCHOR-H2-7 (별건 S, 사용자 결정 S-1): 인수채무가 있는 이력 — 가액은 순액(총액 10억 − 채무 4억 = 6억)이고 ⑩a도 순액 기준 120,000,000", () => {
    // 종전(별건 R까지): 가액 총액 10억·⑩a 240,000,000 · 이력 ⑦ 105,000,000. 일반 행은 결정 K2-1로 이미 순액(aggregationValue)을 옮긴다.
    const c = { ...baseCandidate, grossGiftValue: 1_000_000_000, aggregationValue: 600_000_000, taxBase: 550_000_000, computedTax: 105_000_000, roundComputedTax: 105_000_000 };
    const result = candidateToPriorGift(c, { asCorporate: true });
    expect(result.giftAmount).toBe(600_000_000);
    expect(result.corporateGiftComputedTax).toBe(120_000_000);
    // ⑩a는 항상 이 행의 가액 기준 — 두 값이 어긋나지 않는다
    expect(result.corporateGiftComputedTax).toBe(autoComputePriorGiftTax(result.giftAmount, undefined, result.giftDate));
    // 일반 행과 같은 가액
    expect(candidateToPriorGift(c).giftAmount).toBe(result.giftAmount);
  });

  it("ANCHOR-H2-8 (별건 S): 순액이 0(총액 전부 인수 채무·비과세)이면 가액·⑩a도 0 — validate가 막는다", () => {
    const result = candidateToPriorGift({ ...baseCandidate, grossGiftValue: 400_000_000, aggregationValue: 0 }, { asCorporate: true });
    expect(result.giftAmount).toBe(0);
    expect(result.corporateGiftComputedTax).toBe(0);
    expect(validatePriorGift({ ...result, doneeId: "donee1" })).toContain("「⑩a 상속인외 증여세 산출세액」을 입력하세요");
  });
});
