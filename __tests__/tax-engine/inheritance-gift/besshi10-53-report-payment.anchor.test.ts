/**
 * anchor: 별지 제10호서식 (53) 「신고납부」 — 가산세 포함 (RO2612 서식 대조)
 *
 * ## 서식 원문 (상증법 시행규칙 별지 제10호서식, 개정 2026. 3. 20.)
 *
 * · ㊿ 「자진납부할 세액(합계액)(㊳ + ㊴ - ㊵ - ㊶ - ㊻ + ㊼ + ㊽ + ㊾)」 — ㊼ 신고불성실·㊽ 납부지연·
 *   ㊾ 공익법인 가산세를 모두 더한다.
 * · 납부방법 (51) 연부연납 · (52) 분납 · (53) 신고납부는 ㊿(합계액)을 나눈 칸이다.
 *   작성방법 17 「(53)신고납부란: 제68조에 따라 증여세과세표준신고를 할 때 납부할 세액」.
 * · 국세기본법 §46①·③·§47③ — 가산세는 납부할 세액에 가산해 함께 납부한다.
 *
 * ⇒ (51) + (52) + (53) = ㊿ 이 항등식이다. 종전에는 (53)을 결정세액(finalTax)에서 뺐으므로
 *    가산세가 있으면 (53)이 ㊼ + ㊽만큼 적게 인쇄됐다(인쇄된 산식 「㊿−(51)−(52)」가 금액을 재현 못 함).
 *
 * ## 범위 밖
 *
 * · 합산배제·특례(2스트림) 병존 시 ㊿·(52) 축 불일치 — 설계 재검토 중(별도 레인).
 * · (52) 분납 기준은 **현행대로 가산세 제외**(§70① 「산출세액에서 … 뺀 금액」 · §70② 「제1항에 따라
 *   납부할 금액」) 전제다. 이를 명시한 해석례는 확인 필요.
 * · 기한후신고자(국기법 §45의3)의 §70② 분납 허용 여부는 확인 필요 — 그래서 분납 병행 케이스는
 *   정기신고 + 납부지연 조합만 넣는다.
 *
 * 입력: `gift-filing-penalty-g07b1.anchor.test.ts`와 같은 2025-01-01 모→자 아파트 10억.
 */

import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { InheritanceGiftPenaltyInput } from "@/lib/tax-engine/inheritance-gift-penalty";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

function gi(pen?: InheritanceGiftPenaltyInput, onTime = true, split = false): GiftTaxInput {
  return {
    giftDate: "2025-01-01",
    donorRelation: "lineal_descendant",
    donor: "mother",
    giftItems: [
      { id: "g1", category: "real_estate_apartment", name: "재산", marketValue: 1_000_000_000 },
    ],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: { isFiledOnTime: onTime },
    ...(pen ? { filingPenalty: pen } : {}),
    ...(split ? { applyInstallmentSplit: true } : {}),
  } as GiftTaxInput;
}

function row(r: GiftTaxResult, n: string): number {
  const found = r.besshi10Rows.find((x) => x.number === n);
  if (!found) throw new Error(`별지10호 ${n} 행 없음`);
  return found.amount;
}

/** (51) + (52) + (53) = ㊿ — 모든 케이스 공통 불변식 */
function expectPaymentMethodsSumToTotal(r: GiftTaxResult) {
  expect(row(r, "(51)") + row(r, "(52)") + row(r, "(53)")).toBe(row(r, "㊿"));
}

const LATE_PAYMENT = (unpaidTax: number): InheritanceGiftPenaltyInput => ({
  filingStatus: "on_time",
  unpaidTax,
  paymentDeadline: "2025-04-30",
  actualPaymentDate: "2025-05-20",
});

describe("B10-53-0 대조군 — 가산세 없음", () => {
  it("분납 없음: (53) = ㊿ = 결정세액 218,250,000", () => {
    const r = calcGiftTax(gi());
    expect(r.finalTax).toBe(218_250_000);
    expect(row(r, "㊿")).toBe(218_250_000);
    expect(row(r, "(53)")).toBe(218_250_000);
    expectPaymentMethodsSumToTotal(r);
  });

  it("분납만: (52) 109,125,000 · (53) 109,125,000", () => {
    const r = calcGiftTax(gi(undefined, true, true));
    expect(row(r, "(52)")).toBe(109_125_000);
    expect(row(r, "(53)")).toBe(109_125_000);
    expectPaymentMethodsSumToTotal(r);
  });
});

describe("B10-53-1 기한후신고 2025-05-20 — ㊼ 신고불성실가산세", () => {
  const r = calcGiftTax(
    gi(
      { filingStatus: "late", statutoryDeadline: "2025-04-30", actualFilingDate: "2025-05-20" },
      false,
    ),
  );

  it("🔴 ㊿ 247,500,000 = (53) 247,500,000 (종전 (53) 225,000,000 — ㊼ 누락)", () => {
    expect(r.finalTax).toBe(225_000_000);
    expect(row(r, "㊼")).toBe(22_500_000);
    expect(row(r, "㊿")).toBe(247_500_000);
    expect(row(r, "(53)")).toBe(247_500_000);
    expectPaymentMethodsSumToTotal(r);
  });
});

describe("B10-53-2 정기신고 + 납부지연만 — ㊽ 납부지연가산세", () => {
  it("🔴 ㊽ 912,285 · (53) = ㊿ 219,162,285 (종전 (53) 218,250,000 — ㊽ 누락)", () => {
    const r = calcGiftTax(gi(LATE_PAYMENT(218_250_000)));
    expect(row(r, "㊼")).toBe(0);
    expect(row(r, "㊽")).toBe(912_285);
    expect(row(r, "㊿")).toBe(219_162_285);
    expect(row(r, "(53)")).toBe(219_162_285);
    expectPaymentMethodsSumToTotal(r);
  });

  /**
   * 분납 병행 — (52) 분납 기준은 **현행대로 가산세를 뺀 결정세액**(§70①② 문언 · 해석례 확인 필요)이다.
   * 가산세는 (53) 신고납부 쪽에 실린다.
   */
  it("🔴 분납 병행: (52) 109,125,000(결정세액 50%) · (53) = ㊿ − (52)", () => {
    const r = calcGiftTax(gi(LATE_PAYMENT(109_125_000), true, true));
    // ㊽ = 미납 109,125,000 × 19일 × 0.022% = 456,142.5 → 원 미만 절사
    expect(row(r, "㊽")).toBe(456_142);
    expect(row(r, "㊿")).toBe(218_706_142);
    expect(row(r, "(52)")).toBe(109_125_000);
    expect(row(r, "(53)")).toBe(109_581_142);
    expectPaymentMethodsSumToTotal(r);
  });
});
