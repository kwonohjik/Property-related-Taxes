/**
 * anchor — 합산기간이 지난 회차의 ⑤에는 가장 최근 회차가 합산하지 않은 증여가 들어 있을 수 있다 (2026-12-31)
 *
 *   ① 가장 최근 회차 전에 사망한 증여자의 증여(재산-58)
 *   ② 가장 최근 회차 합산기간 밖의 더 이른 증여(겹쳐 쌓이지 않는 합산 — 재산세과-602 구성)
 * 가장 최근 ⑤에는 그 몫이 없으므로 「⑤ − 지난 회차 ⑤」를 읽는 곳은 그 몫을 뺀 지난 회차 ⑤를 써야 한다.
 *   - 명의신탁(2004~2018 의제분) ⑧·⑫ 판정 `priorTaxBaseBlock`
 *   - 상속세 이력 불러오기의 그 회차 과세표준(②만 — ①은 직접 입력)
 *
 * 공통: 이번 2018-06-01, 모
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { GiftDonorRelation, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const row = (
  donor: GiftDonorRelation,
  giftDate: string,
  giftTaxBase: number,
  computedTax: number,
  extra: Partial<PriorGift> = {},
): PriorGift => ({
  isHeir: false,
  giftDate,
  giftAmount: EOK,
  giftTaxPaid: 0,
  giftTaxBase,
  computedTax,
  donor,
  roundMarriageBirthDeduction: 0,
  ...extra,
});
const dead = { donorDeceasedDate: "2010-01-01" };
const nominee = [
  { id: "nt", category: "other", name: "명의신탁 주식", marketValue: EOK, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" },
];
const cash = [{ id: "c", category: "cash", name: "현금", marketValue: EOK }];

const run = (priorGifts: PriorGift[], giftItems: unknown[] = nominee) => {
  const [a, b] = [priorGifts, [...priorGifts].reverse()].map((rows) => {
    const f = {
      ...INITIAL_FORM,
      giftDate: "2018-06-01",
      donor: "mother",
      donorRelation: "lineal_ascendant_adult",
      filingStatus: "none",
      giftItems,
      priorGifts: rows,
    } as unknown as FormState;
    const issue = [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
    const input = buildGiftTaxInput(f);
    const server = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success;
    return { f, issue, server, result: calcGiftTax(input) };
  });
  expect([b.issue, b.server, b.result.finalTax]).toEqual([a.issue, a.server, a.result.finalTax]);
  return { ...a, prior: a.result.priorGiftCreditDetail?.priorComputedTax };
};
const passes = (r: ReturnType<typeof run>) => expect([r.issue, r.server]).toEqual([null, true]);
const blocked = (r: ReturnType<typeof run>, words: string) => {
  expect(r.issue).toContain(words);
  expect(r.server).toBe(false);
};

const value = (v: number) => ({ roundGiftTaxableValue: v });

describe("① 지난 회차에 사망한 증여자의 몫", () => {
  it("공제 없는 회차 — 부·모 같은 날 ⑤ 2억 중 모 1억만 뺀다", () => {
    const r = run([
      row("mother", "2007-03-01", 2 * EOK, 30_000_000, value(2 * EOK)),
      row("father", "2007-03-01", 2 * EOK, 30_000_000, { ...dead, ...value(2 * EOK) }),
      row("mother", "2013-03-01", 2 * EOK, 30_000_000),
    ]);
    passes(r);
    expect(r.prior).toBe(15_000_000);
  });

  // 지난 회차: 모 1억 + 부 2,000만 − 공제 3,000만 = ⑤ 9,000만. 최근 회차 ⑤ = 모 2억 − 3,000만 = 1억 7,000만
  const small = (latestBase: number, latestTax: number) =>
    run([
      row("mother", "2007-03-01", 90_000_000, 9_000_000, value(120_000_000)),
      row("father", "2007-03-01", 90_000_000, 9_000_000, { giftAmount: 20_000_000, ...dead, ...value(120_000_000) }),
      row("mother", "2013-03-01", latestBase, latestTax),
    ]);

  it("공제 있는 회차 — 올바른 ⑤는 통과하고 부의 몫이 섞인 ⑤는 막는다", () => {
    passes(small(170_000_000, 24_000_000));
    blocked(small(190_000_000, 28_000_000), "보다 큽니다");
  });
});

describe("뺄 몫이 지난 회차 ⑤보다 크면 — 공제가 합산 대상에까지 걸린 것이라 어떤 ⑤도 받지 않는다", () => {
  // 지난 회차: 모 2,000만 + 부 1억 − 공제 3,000만 = ⑤ 9,000만. 부의 1억이 ⑤보다 크다 → 최근 회차 ⑤의 맞는 값은 9,000만(< 1억)
  const over = (latestBase: number) =>
    run([
      row("mother", "2007-03-01", 90_000_000, 9_000_000, { giftAmount: 20_000_000, ...value(120_000_000) }),
      row("father", "2007-03-01", 90_000_000, 9_000_000, { ...dead, ...value(120_000_000) }),
      row("mother", "2013-03-01", latestBase, 10_000_000),
    ]);

  it("맞는 ⑤도, 합계와 같게 잘못 적은 ⑤도 막는다", () => {
    blocked(over(90_000_000), "합산 대상 증여에도 적용");
    blocked(over(EOK), "합산 대상 증여에도 적용");
  });
});

describe("② 지난 회차에 최근 회차 합산기간 밖의 증여", () => {
  // 2003 모 2,000만 → 2008 모 1억(2003 합산, 공제 3,000만 → ⑤ 9,000만) → 2013-12 모 1억(2008만 합산, ⑤ 1억 7,000만)
  const nested = (latestBase: number, latestTax: number, giftItems: unknown[] = nominee) =>
    run(
      [
        row("mother", "2003-03-01", 0, 0, { giftAmount: 20_000_000, roundPriorTaxCredit: 0 }),
        row("mother", "2008-03-01", 90_000_000, 9_000_000, { roundPriorTaxCredit: 0, ...value(120_000_000) }),
        row("mother", "2013-12-01", latestBase, latestTax, { roundPriorTaxCredit: 9_000_000, ...value(2 * EOK) }),
      ],
      giftItems,
    );

  it("올바른 ⑤는 통과하고 2003 증여가 섞인 ⑤는 막는다", () => {
    const r = nested(170_000_000, 24_000_000);
    passes(r);
    expect(r.prior).toBe(15_000_000);
    blocked(nested(190_000_000, 28_000_000), "보다 큽니다");
  });

  it("상속세 이력 불러오기 — 그 회차 과세표준은 이번 증여분 5,000만이다", () => {
    const r = nested(170_000_000, 24_000_000, cash);
    const out = resolveRoundComputedTax(
      r.f as unknown as Record<string, unknown>,
      JSON.parse(JSON.stringify(r.result)),
      "inheritance",
      true,
      EOK,
    );
    expect(out).toMatchObject({ kind: "ok", roundTaxBase: 50_000_000 });
  });
});

describe("① 상속세 이력 불러오기 — 최근 회차가 부과제척기간 만료여도 직접 입력", () => {
  const load = (withDad: boolean) => {
    const r = run(
      [
        withDad
          ? row("mother", "2007-03-01", 170_000_000, 24_000_000, value(2 * EOK))
          : row("mother", "2007-03-01", 70_000_000, 7_000_000, value(EOK)),
        ...(withDad ? [row("father", "2007-03-01", 170_000_000, 24_000_000, { ...dead, ...value(2 * EOK) })] : []),
        row("mother", "2013-03-01", 170_000_000, 24_000_000, { giftTaxTimeBarred: true }),
      ],
      cash,
    );
    passes(r);
    return resolveRoundComputedTax(
      r.f as unknown as Record<string, unknown>,
      JSON.parse(JSON.stringify(r.result)),
      "inheritance",
      true,
      EOK,
    );
  };

  it("지난 회차 ⑤가 0이면 뺄 몫이 없어 그대로 옮긴다", () => {
    const r = run(
      [
        row("mother", "2007-03-01", 0, 0, { giftAmount: 10_000_000, ...value(20_000_000) }),
        row("father", "2007-03-01", 0, 0, { giftAmount: 10_000_000, ...dead, ...value(20_000_000) }),
        row("mother", "2013-03-01", 80_000_000, 8_000_000, value(110_000_000)),
      ],
      cash,
    );
    passes(r);
    const out = resolveRoundComputedTax(
      r.f as unknown as Record<string, unknown>,
      JSON.parse(JSON.stringify(r.result)),
      "inheritance",
      true,
      EOK,
    );
    expect(out).toMatchObject({ kind: "ok", roundTaxBase: 70_000_000 });
  });

  it("부의 몫이 든 회차는 옮기지 않는다", () => {
    expect(load(true)).toMatchObject({ kind: "excluded", reason: "round_tax_base_unresolved" });
    expect(load(false)).toMatchObject({ kind: "ok", roundTaxBase: 50_000_000 });
  });
});
