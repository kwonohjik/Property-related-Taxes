/**
 * anchor — 앞 회차의 같은 날 부·모 증여 가운데 한 분이 사망한 경우 (2026-12-31)
 *
 *   ① §47② 1천만원 미달로 따로 과세된 앞 회차: 그 회차 ⑦·⑤에는 사망자분이 들어 있다. 생존 증여자분 가액 비율만 반영한다
 *      (서일46014-11750의 비율. 따로 과세된 회차에 적용한 해석은 확인하지 못했다).
 *   ② 같은 증여일 행은 한 신고라 「부과제척기간 만료」 표시가 같아야 한다 — 사망해 합산에서 빠지는 행도 마찬가지다.
 *
 * 공통: 이번 2024-06-01 모 현금 1억 · 10년 내 기사용 공제 5천만 · 부 2023-01-01 사망
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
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

const dead = { donorDeceasedDate: "2023-01-01" };
/** 2018-03-01 모·부 각 400만 — 그 회차 ⑤·⑦은 두 행의 합계 값 */
const early = (taxBase = 8_000_000, momExtra: Partial<PriorGift> = {}, dadExtra: Partial<PriorGift> = {}) => [
  row("mother", "2018-03-01", 4_000_000, taxBase, taxBase / 10, { roundPriorTaxCredit: 0, ...momExtra }),
  row("father", "2018-03-01", 4_000_000, taxBase, taxBase / 10, { roundPriorTaxCredit: 0, ...dead, ...dadExtra }),
];
const momEarly = row("mother", "2018-03-01", 4_000_000, 4_000_000, 400_000, { roundPriorTaxCredit: 0 });
const latest = (donor: GiftDonorRelation, extra: Partial<PriorGift> = {}) =>
  row(donor, "2022-05-01", 100_000_000, 200_000_000, 30_000_000, { roundGiftTaxableValue: 200_000_000, ...extra });
const momOnly = row("mother", "2022-05-01", 100_000_000, 100_000_000, 10_000_000, { roundGiftTaxableValue: 100_000_000 });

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

const check = (priorGifts: PriorGift[]) => {
  const f = form(priorGifts);
  const issue = [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const server = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success;
  return { issue, server, input };
};

/** ⑧·⑫를 통과하고 행 순서를 뒤집어도 같은 결과 */
const run = (priorGifts: PriorGift[]) => {
  const [a, b] = [priorGifts, [...priorGifts].reverse()].map((rows) => {
    const { issue, server, input } = check(rows);
    expect(issue).toBeNull();
    expect(server).toBe(true);
    return calcGiftTax(input);
  });
  expect(b.finalTax).toBe(a.finalTax);
  const d = a.priorGiftCreditDetail!;
  return { prior: d.priorComputedTax, base: d.priorAddedTaxBase, final: a.finalTax, detail: d, warnings: a.warnings.join("\n") };
};

describe("① 따로 과세된 앞 회차에 사망 증여자의 같은 날 증여", () => {
  it("가장 최근 회차에도 사망분이 있는 경우 — 앞 회차 ⑦ 80만 가운데 40만을 더한다", () => {
    const r = run([...early(), latest("mother"), latest("father", dead)]);
    expect([r.prior, r.final]).toEqual([15_400_000, 14_938_000]);
    expect(r.detail.deceasedSeparate?.rounds).toEqual([
      { giftDate: "2018-03-01", computedTax: 800_000, priorTaxCredit: 0, share: { living: 4_000_000, total: 8_000_000, netTax: 400_000 } },
    ]);
  });

  it("가장 최근 회차는 모 단독인 경우 — 모만 400만을 넣은 것과 같다", () => {
    const r = run([...early(), momOnly]);
    const baseline = run([momEarly, momOnly]);
    expect([r.prior, r.base, r.final]).toEqual([10_400_000, 104_000_000, 19_788_000]);
    expect([baseline.prior, baseline.base, baseline.final]).toEqual([10_400_000, 104_000_000, 19_788_000]);
    expect(r.warnings).toContain("가액 비율로 나눠 생존 증여자분만");
    expect(baseline.warnings).not.toContain("가액 비율로 나눠 생존 증여자분만");
  });

  it("앞 회차에 공제가 적용된 경우 — 과세표준도 같은 비율로 나눈다(⑤ 600만 → 300만)", () => {
    const r = run([...early(6_000_000), momOnly]);
    expect([r.prior, r.base]).toEqual([10_300_000, 103_000_000]);
  });

  it("합산기간이 지난 더 이른 회차(뺄셈 경로) — 생존분만 뺀다", () => {
    const older = { roundPriorTaxCredit: 0 };
    const rows = (first: PriorGift[]) => [
      ...first,
      row("mother", "2013-03-01", 100_000_000, 100_000_000, 10_000_000, { roundGiftTaxableValue: 100_000_000 }),
      row("mother", "2018-03-01", 100_000_000, 200_000_000, 30_000_000, { roundGiftTaxableValue: 200_000_000 }),
    ];
    const both = [
      row("mother", "2012-03-01", 4_000_000, 8_000_000, 800_000, older),
      row("father", "2012-03-01", 4_000_000, 8_000_000, 800_000, { ...older, donorDeceasedDate: "2015-01-01" }),
    ];
    const momAlone = [row("mother", "2012-03-01", 4_000_000, 4_000_000, 400_000, older)];
    // ⑭ = 3,000만 − 2013 회차 ⑦ 1,000만 − 2012 회차 생존분 40만
    expect([run(rows(both)).prior, run(rows(momAlone)).prior]).toEqual([19_600_000, 19_600_000]);
  });

  it("같은 날 두 행의 ⑤·⑦이 다르면 계산하지 않는다", () => {
    const [mom] = early();
    const dad = row("father", "2018-03-01", 4_000_000, 4_000_000, 400_000, dead);
    const { issue, server } = check([mom, dad, momOnly]);
    expect(issue).toContain("산출세액 ⑦이 서로 다릅니다");
    expect(server).toBe(false);
  });
});

describe("② 같은 증여일 행의 만료 표시가 다르면 — 사망해 빠지는 행도 포함", () => {
  const barred = { giftTaxTimeBarred: true };
  it.each([
    ["사망 행만 만료(가장 최근)", [latest("mother"), latest("father", { ...dead, ...barred })]],
    ["생존 행만 만료(가장 최근)", [latest("mother", barred), latest("father", dead)]],
    ["사망 행만 만료(앞 회차)", [...early(8_000_000, {}, barred), momOnly]],
  ])("%s → 차단", (_name, rows) => {
    const { issue, server } = check(rows);
    expect(issue).toContain("「증여세 부과제척기간 만료」 표시가 다릅니다");
    expect(server).toBe(false);
  });

  it("두 행 모두 만료면 통과한다", () => {
    const { issue, server } = check([latest("mother", barred), latest("father", { ...dead, ...barred })]);
    expect(issue).toBeNull();
    expect(server).toBe(true);
  });
});

describe("① 사망 증여자 행이 §71 일부 감면 농지인 따로 과세 회차", () => {
  const farmland = { farmlandReductionApplied: true, farmlandTaxablePortion: 2_000_000, farmlandReductionAmount: 200_000 };

  it("나눌 금액을 정할 수 없어 계산하지 않는다 — 생존분까지 조용히 빼지 않는다", () => {
    const { issue, server } = check([...early(8_000_000, {}, farmland), momOnly]);
    expect(issue).toContain("감면받은 농지");
    expect(issue).toContain("계산을 지원하지 않습니다");
    expect(server).toBe(false);
  });

  it("그 회차를 합산한 뒤 회차면 따로 과세 회차가 아니라 막지 않는다", () => {
    const merged = row("mother", "2022-05-01", 100_000_000, 104_000_000, 10_800_000, { roundGiftTaxableValue: 104_000_000 });
    expect(check([...early(8_000_000, {}, farmland), merged]).issue ?? "").not.toContain("감면받은 농지");
  });
});
