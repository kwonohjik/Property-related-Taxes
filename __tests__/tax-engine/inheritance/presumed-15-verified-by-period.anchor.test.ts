import { describe, it, expect } from "vitest";
import {
  evaluatePresumedItem,
  needsVerifiedSplit,
  presumedItemIssue,
  presumedReasonLines,
} from "@/lib/tax-engine/presumed-inheritance";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { computeInheritanceSummary, sumPresumedItems } from "@/lib/stores/inheritance-summary";
import type { InheritanceTaxInput, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * §15 1년 2억만 발동 — 소명대상이 1년 이내분이므로 사용처 확인액도 1년 이내분만 뺀다(단위 백만원).
 * 계획서: docs/00-pm/inheritance-presumed-item-rows.plan.md §3-3 · §4 (Q-1 사용자 결정 a — 비어 있으면 차단).
 */
const M = 1_000_000;
const DEATH = "2023-10-15";
const item = (y1: number, y2: number, verified: number, within1Y?: number): PresumedInheritanceItem => ({
  id: "presumed_1798_1",
  category: "real_estate",
  amountWithin1Y: y1 * M,
  amountWithin2Y: y2 * M,
  verifiedUseAmount: verified * M,
  ...(within1Y === undefined ? {} : { verifiedUseAmountWithin1Y: within1Y * M }),
});
const nums = (it: PresumedInheritanceItem) => {
  const r = evaluatePresumedItem(it, DEATH);
  return [r.scrutinyAmount, r.verifiedApplied, r.unverifiedAmount, r.baseDeduction, r.addedAmount].map((n) => n / M);
};

describe("§15 1년 2억만 발동 — 1년 이내분 확인액만 차감", () => {
  it("[C3·C4] 300/100/확인 100 — 1년분 확인 0이면 240, 100이면 140", () => {
    expect(nums(item(300, 100, 100, 0))).toEqual([300, 0, 300, 60, 240]);
    expect(nums(item(300, 100, 100, 100))).toEqual([300, 100, 200, 60, 140]);
  });

  it("[C5] 1년분 확인액이 비면 산입액을 만들지 않고 입력 필요로 표시한다", () => {
    const r = evaluatePresumedItem(item(300, 100, 100), DEATH);
    expect([r.outcome, r.addedAmount]).toEqual(["needs_split", 0]);
    expect(presumedReasonLines(r)[0]).toContain("1년 이내분의 사용처 확인 금액");
  });

  it("[C5b·C7·C14] 2년 5억이 함께 발동하면 전액 차감 — 남아 있는 1년분 값은 무시", () => {
    expect(nums(item(300, 250, 100, 100))).toEqual([550, 100, 450, 110, 340]);
    expect(nums(item(300, 250, 100, 0))).toEqual([550, 100, 450, 110, 340]);
    expect(nums(item(300, 250, 100))).toEqual([550, 100, 450, 110, 340]);
    expect(nums(item(300, 250, 250))).toEqual([550, 250, 300, 110, 190]);
  });

  it("물을 필요가 없는 경우 — 1~2년분 0, 확인액 0, 미발동, 2년 발동", () => {
    expect(needsVerifiedSplit(item(300, 100, 100), DEATH)).toBe(true);
    expect(needsVerifiedSplit(item(200, 299, 1), DEATH)).toBe(true); // 1년 2억 이상 · 2년 5억 미만 경계
    expect(needsVerifiedSplit(item(200, 300, 1), DEATH)).toBe(false);
    expect(needsVerifiedSplit(item(300, 0, 100), DEATH)).toBe(false);
    expect(needsVerifiedSplit(item(300, 100, 0), DEATH)).toBe(false);
    expect(needsVerifiedSplit(item(199, 100, 100), DEATH)).toBe(false);
    expect(nums(item(300, 0, 100, 0))).toEqual([300, 100, 200, 60, 140]); // 남은 0은 무시
  });
});

describe("[C13] 새 필드가 없는 옛 이력 — 다시 계산해도 값이 그대로다", () => {
  it.each([
    [item(300, 0, 100), 140],
    [item(180, 790, 300), 476],
    [item(300, 250, 100), 340],
    [item(300, 100, 0), 240],
    [item(190, 0, 0), 0],
  ])("%#", (p, added) => {
    expect(evaluatePresumedItem(p, DEATH).addedAmount).toBe(added * M);
    expect(presumedItemIssue(p, DEATH)).toBeNull();
  });
});

describe("§15 제외 이유 문구", () => {
  const lines = (it: PresumedInheritanceItem, death = DEATH) => presumedReasonLines(evaluatePresumedItem(it, death)).join("\n");

  it("미발동 — 교재 사례 4 예금·주식 190", () => {
    const it4 = item(190, 0, 0);
    expect(evaluatePresumedItem(it4, DEATH).outcome).toBe("below_threshold");
    expect(lines(it4)).toContain("1년 이내 190,000,000원이 2억원에 못 미치고, 2년 이내 합계 190,000,000원이 5억원에 못 미쳐");
  });

  it("[C8b] 기준금액 — 미달(사례 4 영업권)과 같은 금액 모두 산입 0", () => {
    expect(evaluatePresumedItem(item(350, 0, 300), DEATH).outcome).toBe("below_base");
    expect(lines(item(350, 0, 300))).toContain("미소명 50,000,000원이 기준금액 70,000,000원 이하라");
    expect(nums(item(300, 0, 240))).toEqual([300, 240, 60, 60, 0]);
    expect(evaluatePresumedItem(item(300, 0, 240), DEATH).outcome).toBe("below_base");
  });

  it("2002.12.31. 이전 — 같은 금액이면 전액 산입, 미달이면 추정 안 함", () => {
    expect(evaluatePresumedItem(item(300, 0, 240), "2002-12-31").outcome).toBe("added");
    expect(evaluatePresumedItem(item(300, 0, 241), "2002-12-31").outcome).toBe("below_base");
    expect(lines(item(300, 0, 241), "2002-12-31")).toContain("기준금액 60,000,000원에 못 미쳐");
  });

  it("전액 확인 · 산입 · 1년만 발동했을 때 빠진 1~2년분", () => {
    expect(evaluatePresumedItem(item(300, 0, 300), DEATH).outcome).toBe("fully_verified");
    expect(lines(item(300, 0, 0))).toBe("");
    const text = lines(item(300, 100, 100, 0));
    expect(text).toContain("1년 초과~2년 이내 금액 100,000,000원은 소명대상이 아닙니다");
    expect(text).toContain("1년 초과~2년 이내분의 사용처 확인 금액 100,000,000원은 빼지 않습니다");
  });
});

describe("⑧ · ⑫ · 단계 진행이 같은 술어", () => {
  const heir = { id: "h1", relation: "child", name: "자녀", birthDate: "1970-01-01" };
  const estateItems = [{ id: "e", category: "cash", name: "현금", marketValue: 100 * M }];
  const input = (p: PresumedInheritanceItem) =>
    ({
      decedentType: "resident",
      deathDate: DEATH,
      estateItems,
      presumedItems: [p],
      heirs: [heir],
      preGiftsWithin10Years: [],
      funeralExpense: 0,
      debts: 0,
      deductionInput: { heirs: [heir] },
      creditInput: { isFiledOnTime: true },
    }) as unknown as InheritanceTaxInput;
  const parse = (p: PresumedInheritanceItem) => inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(p))));
  const form = (p: PresumedInheritanceItem) =>
    ({ ...INITIAL_FORM, deathDate: DEATH, estateItems, presumedItems: [p] }) as unknown as typeof INITIAL_FORM;

  it.each([
    ["1년분 비움", item(300, 100, 100)],
    ["1년분 > 전체 확인액", item(300, 100, 50, 60)],
    ["나머지 확인액 > 1~2년분", item(300, 100, 200, 50)],
    ["1년분 > 1년 이내 금액", item(200, 290, 480, 210)],
    ["확인액 > 합계", item(350, 0, 400)],
  ])("[C5·C5a] %s → 세 곳 모두 같은 문구로 차단, 내부 id 없음", (_n, p) => {
    const msg = presumedItemIssue(p, DEATH);
    expect(msg).toContain("부동산 및 부동산 권리 처분");
    expect(msg).not.toContain("presumed_");
    expect(validateInheritanceTaxInput(input(p))).toBe(msg);
    const r = parse(p);
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toEqual([msg]);
    expect(collectStepErrors(1, form(p))).toContain(msg);
  });

  it("구별력 — 0도 입력값이고, 묻지 않는 조건에서는 남은 값이 틀려도 막지 않는다", () => {
    for (const p of [item(300, 100, 100, 0), item(300, 100, 100, 100), item(300, 250, 100, 999), item(300, 0, 100, 0)]) {
      expect(presumedItemIssue(p, DEATH)).toBeNull();
      expect(validateInheritanceTaxInput(input(p))).toBeNull();
      expect(collectStepErrors(1, form(p))).toEqual([]);
      const r = parse(p);
      expect(r.success).toBe(true);
      // ⑫가 새 필드를 지우지 않는다
      expect(r.success && r.data.presumedItems?.[0].verifiedUseAmountWithin1Y).toBe(p.verifiedUseAmountWithin1Y);
    }
  });

  it("사이드바 — 입력 필요 항목은 합계에서 빠지고 표시가 켜진다", () => {
    expect(sumPresumedItems([item(300, 100, 100)], DEATH)).toBe(0);
    expect(computeInheritanceSummary(form(item(300, 100, 100)) as never, null).presumedNeedsInput).toBe(true);
    const ok = computeInheritanceSummary(form(item(300, 100, 100, 0)) as never, null);
    expect([ok.presumedNeedsInput, ok.presumedAdded]).toEqual([false, 240 * M]);
  });
});
