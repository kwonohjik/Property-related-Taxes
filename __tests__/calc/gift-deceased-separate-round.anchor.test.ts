/**
 * anchor — 증여자 사망 안분(서일46014-11750) × 1천만원 미달로 합산하지 않은 앞 회차(재산세과-602) (2026-12-31)
 *
 * 사망 안분은 가장 최근 회차 ⑦만 나눈다. 그 회차가 앞 증여를 §47②로 합산하지 않았으면 앞 회차 세액은 그 ⑦에 없어 따로 더한다.
 * 만료 회차(§58① 단서)는 그 몫을 빼되, 나머지는 안분한 값이어야 한다. 두 계산이 겹친 사안을 직접 다룬 해석은 확인하지 못했다.
 *
 * 공통: 이번 2024-06-01 모 현금 1억 · 10년 내 기사용 공제 5천만
 *       앞 회차 2022-05-01 모·부 각 1억(그 회차 ⑤ 2억·⑦ 3,000만 · 부 2023-01-01 사망)
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const row = (
  donor: GiftDonorRelation,
  giftDate: string,
  giftAmount: number,
  giftTaxBase: number,
  computedTax: number,
  extra: Partial<PriorGift> = {},
): PriorGift => ({
  isHeir: false,
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  giftTaxBase,
  computedTax,
  donor,
  roundMarriageBirthDeduction: 0,
  ...extra,
});

const small = (giftDate: string, amount: number, extra: Partial<PriorGift> = {}) =>
  row("mother", giftDate, amount, amount, amount / 10, { roundPriorTaxCredit: 0, ...extra });

const latest = (donor: GiftDonorRelation, extra: Partial<PriorGift> = {}) =>
  row(donor, "2022-05-01", 100_000_000, 200_000_000, 30_000_000, { roundGiftTaxableValue: 200_000_000, ...extra });

const mom = latest("mother");
const deadDad = latest("father", { donorDeceasedDate: "2023-01-01" });

const form = (priorGifts: PriorGift[]): FormState =>
  ({
    ...INITIAL_FORM,
    giftDate: "2024-06-01",
    donor: "mother",
    donorRelation: "lineal_ascendant_adult",
    giftItems: [{ id: "cash", category: "cash", name: "현금", marketValue: 100_000_000 }],
    priorUsedDeduction: "50000000",
    priorGifts,
  }) as unknown as FormState;

/** ⑧·⑫를 통과하고 행 순서를 뒤집어도 같은 결과 */
function run(priorGifts: PriorGift[]) {
  const [a, b] = [priorGifts, [...priorGifts].reverse()].map((rows) => {
    const f = form(rows);
    expect([0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null).toBeNull();
    const input = buildGiftTaxInput(f);
    expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success).toBe(true);
    return { f, result: calcGiftTax(input) };
  });
  expect(b.result.finalTax).toBe(a.result.finalTax);
  return a;
}

const summary = (rows: PriorGift[]) => {
  const { result } = run(rows);
  const d = result.priorGiftCreditDetail!;
  return { prior: d.priorComputedTax, paid: d.priorPaidCredit, final: result.finalTax, base: d.deceasedMarginalBaseTax };
};

describe("증여자 사망 안분 × 합산하지 않은 앞 회차", () => {
  it("앞 회차 ⑦ 99만을 안분액 1,500만에 더한다", () => {
    expect(summary([small("2018-03-01", 9_900_000), mom, deadDad])).toEqual({
      prior: 15_990_000,
      paid: 15_990_000,
      final: 15_510_300,
      base: 30_000_000,
    });
    expect(run([small("2018-03-01", 9_900_000), mom, deadDad]).result.priorGiftCreditDetail?.deceasedSeparate).toEqual({
      proratedTax: 15_000_000,
      rounds: [{ giftDate: "2018-03-01", computedTax: 990_000, priorTaxCredit: 0 }],
    });
  });

  it("앞 회차가 부과제척기간 만료면 안분액만 공제한다", () => {
    expect(summary([small("2018-03-01", 9_900_000, { giftTaxTimeBarred: true }), mom, deadDad])).toEqual({
      prior: 15_000_000,
      paid: 15_000_000,
      final: 16_470_600,
      base: 30_000_000,
    });
  });

  it("앞 회차 둘 중 하나만 만료 — 만료 안 된 회차만 더한다", () => {
    expect(summary([small("2017-03-01", 4_000_000, { giftTaxTimeBarred: true }), small("2018-03-01", 5_000_000), mom, deadDad])).toEqual({
      prior: 15_500_000,
      paid: 15_500_000,
      final: 15_811_000,
      base: 30_000_000,
    });
  });

  it("앞 회차가 없는 사망 안분 · 사망 없는 합산하지 않은 회차는 그대로", () => {
    expect(summary([mom, deadDad])).toEqual({ prior: 15_000_000, paid: 15_000_000, final: 14_550_000, base: 30_000_000 });
    expect(summary([small("2018-03-01", 9_900_000), mom, latest("father")]).final).toBe(20_360_300);
  });

  it("이력 불러오기 — 새로 저장한 결과는 받고, 앞 회차 세액을 뺀 옛 저장분은 거부한다", () => {
    const { f, result } = run([small("2018-03-01", 9_900_000), mom, deadDad]);
    const input = f as unknown as Record<string, unknown>;
    const stored = JSON.parse(JSON.stringify(result)) as Record<string, unknown>;
    expect(resolveRoundComputedTax(input, stored, "gift", true, 100_000_000)).toMatchObject({
      kind: "ok",
      roundPriorTaxCredit: 15_990_000,
    });
    const old = { ...stored, priorGiftCreditDetail: { ...(stored.priorGiftCreditDetail as object), priorComputedTax: 15_000_000 } };
    expect(resolveRoundComputedTax(input, old, "gift", true, 100_000_000)).toMatchObject({ kind: "excluded", reason: "result_missing" });
  });
});
