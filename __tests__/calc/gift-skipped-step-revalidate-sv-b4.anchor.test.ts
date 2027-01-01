/**
 * SV-B4 — 증여 마법사 단계 표시줄(onStepClick)로 앞 단계를 건너뛰면 그 단계 ⑧ 검사를 거치지 않는다.
 *
 * 결함: 마지막 단계 「계산하기」는 `validateStep(3)`만 부른다. 「증여재산」(1단계)을 건너뛰면
 * 주식 부담부 C-S1~7·채무인수액 초과 등이 검사되지 않아, 계산은 ⑫ 400(배너에 서버 문구) 또는
 * 검사 없이 진행됐다. 상속은 제출 전 전체 검증(`validateInheritanceTaxInput`)이 있는데 증여에는 없다.
 * 고침: 계산 직전 앞 단계를 순서대로 다시 검사해, 걸린 단계로 옮기고 단계 이름과 함께 안내한다.
 */
import { describe, it, expect } from "vitest";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM, STEPS } from "@/components/calc/gift-tax-form-shared";
import { validateStep, earlierStepError } from "@/components/calc/gift-tax-form-validate";

const LAST = STEPS.length - 1;

function stockItem(over: Record<string, unknown> = {}): EstateItem {
  return {
    id: "u1",
    name: "비상장",
    category: "unlisted_stock",
    marketValue: 5_000_000_000,
    assumedDebtForGift: 1_000_000_000,
    unlistedStockData: { totalShares: 100_000, ownedShares: 10_000 },
    burdenedGiftStockTransferTax: {
      marketType: "unlisted",
      combinedShareRatioPercent: 0, combinedMarketCap: 0,
      acquisitionDate: "2015-03-02",
      acquisitionMode: "estimated",
      transferYearNetIncomePerShare: 500_000,
      transferYearNetAssetPerShare: 400_000,
      acquisitionYearNetIncomePerShare: 400_000,
      acquisitionYearNetAssetPerShare: 200_000,
      ...over,
    },
  } as unknown as EstateItem;
}
const formOf = (it: EstateItem, patch: Partial<FormState> = {}) =>
  ({ ...INITIAL_FORM, giftDate: "2025-06-02", donor: "father", stockItems: [it], ...patch }) as unknown as FormState;

describe("SV-B4 — 건너뛴 앞 단계를 계산 직전에 다시 검사", () => {
  it("B4-0 (결함 재현): C-S4 증여자 취득일 공란 — 1단계는 막고, 마지막 단계 단독 검사는 통과한다", () => {
    const form = formOf(stockItem({ acquisitionDate: undefined }));
    expect(validateStep(1, form)).toContain("증여자 취득일");
    expect(validateStep(LAST, form)).toBeNull();
  });

  it("B4-1: 같은 입력 → earlierStepError가 1단계(「증여재산」)와 그 문구를 돌려준다", () => {
    const r = earlierStepError(formOf(stockItem({ acquisitionDate: undefined })), LAST);
    expect(r).not.toBeNull();
    expect(r!.step).toBe(1);
    expect(r!.message).toContain(`「${STEPS[1]}」`);
    expect(r!.message).toContain("증여자 취득일");
  });

  it("B4-2: 앞 단계가 여럿 걸리면 가장 앞 단계부터 — 0단계(증여자 미선택)가 1단계보다 먼저", () => {
    const r = earlierStepError(formOf(stockItem({ acquisitionDate: undefined }), { donor: "" } as Partial<FormState>), LAST);
    expect(r!.step).toBe(0);
    expect(r!.message).toContain(`「${STEPS[0]}」`);
  });

  it("B4-3: 채무인수액 초과(1단계 차단)도 같은 길로 잡힌다", () => {
    const r = earlierStepError(formOf(stockItem({}), {}), LAST);
    expect(r).toBeNull(); // 정상 입력은 통과 (긍정 짝)
    const over = formOf({ ...stockItem(), assumedDebtForGift: 6_000_000_000 } as unknown as EstateItem);
    expect(validateStep(1, over)).not.toBeNull();
    expect(earlierStepError(over, LAST)?.step).toBe(1);
  });

  it("B4-4: 중간 단계에서 부르면 그 단계 앞만 본다 — 현재 단계 자신은 검사하지 않는다", () => {
    const form = formOf(stockItem({ acquisitionDate: undefined }));
    expect(earlierStepError(form, 1)).toBeNull();
    expect(earlierStepError(form, 0)).toBeNull();
  });
});
