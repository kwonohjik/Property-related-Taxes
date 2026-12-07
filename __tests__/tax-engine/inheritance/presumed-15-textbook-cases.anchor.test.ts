import { describe, it, expect } from "vitest";
import {
  evaluatePresumedItem,
  evaluatePresumedInheritance,
} from "@/lib/tax-engine/presumed-inheritance";
import type {
  PresumedCategory,
  PresumedInheritanceItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { PRESUMED_CATEGORY_LABEL } from "@/components/calc/results/source-summary/source-summary-constants";

/**
 * 교재 계산사례 「상속개시일 전 처분재산 등에 대한 상속추정금액」 1~4 (상증법 §15·상증령 §11).
 * 단위: 백만원. 사례 1은 2003.1.1. 이후 열만 대상(2002.12.31. 이전 열은 엔진 범위 밖).
 */
const M = 1_000_000;
const item = (
  category: PresumedCategory,
  y1: number,
  y2: number,
  verified: number,
): PresumedInheritanceItem => ({
  id: `${category}-${y1}-${y2}`,
  category,
  amountWithin1Y: y1 * M,
  amountWithin2Y: y2 * M,
  verifiedUseAmount: verified * M,
});

describe("§15 상속추정 교재 계산사례", () => {
  it("[TB-1] 처분 900(기준 180)·2,400(기준 200) — 미소명이 기준 미달이면 0, 이상이면 기준 차감", () => {
    expect(evaluatePresumedItem(item("real_estate", 900, 0, 740)).addedAmount).toBe(0); // 미소명 160
    expect(evaluatePresumedItem(item("real_estate", 900, 0, 700)).addedAmount).toBe(20 * M); // 미소명 200
    expect(evaluatePresumedItem(item("real_estate", 2400, 0, 2230)).addedAmount).toBe(0); // 미소명 170
    expect(evaluatePresumedItem(item("real_estate", 2400, 0, 2080)).addedAmount).toBe(120 * M); // 미소명 320
  });

  it("[TB-2] 채무 = 농협 대출 400 + 임대보증금 450(2년 이내분) — 금융기관 채무만이 아니라 부담한 채무 전체", () => {
    const r = evaluatePresumedItem(item("financial_debt", 0, 850, 480));
    expect(r.scrutinyAmount).toBe(850 * M);
    expect(r.baseDeduction).toBe(170 * M);
    expect(r.addedAmount).toBe(200 * M);
    // 임대보증금을 빼고 농협 400만 넣으면 2년 5억 미달로 발동하지 않는다 — 라벨이 금융기관으로 좁으면 안 되는 이유
    expect(evaluatePresumedItem(item("financial_debt", 0, 400, 480)).thresholdTriggered).toBe(false);
  });

  it("[TB-3] 통장 순인출 = 출금 3,240 − (입금 2,370 − 별도 조성 입금 570) = 1,440 → 1,240", () => {
    const r = evaluatePresumedItem(item("deposit", 1440, 0, 0));
    expect(r.baseDeduction).toBe(200 * M);
    expect(r.addedAmount).toBe(1240 * M);
  });

  it("[TB-4] 부동산 970(확인 300)→476 · 예금+주식 190 미발동 · 영업권 350(확인 300) 기준 70 미달 → 합계 476", () => {
    const r = evaluatePresumedInheritance([
      item("real_estate", 180, 790, 300), // 갑토지 180 / APT 430·단독주택 200·상가 잔금 160
      item("deposit", 190, 0, 0), // 주식 120 + 예금 70
      item("other_asset", 350, 0, 300), // 영업권
    ]);
    expect(r.items.map((i) => i.baseDeduction / M)).toEqual([194, 0, 70]);
    expect(r.items.map((i) => i.addedAmount / M)).toEqual([476, 0, 0]);
    expect(r.total).toBe(476 * M);
  });

  it("[TB-LABEL] 결과표 라벨 — 채무는 금융기관에 한정하지 않고, 예금 종류는 유가증권을 포함", () => {
    expect(PRESUMED_CATEGORY_LABEL.financial_debt).not.toContain("금융기관");
    expect(PRESUMED_CATEGORY_LABEL.deposit).toContain("유가증권");
  });
});
