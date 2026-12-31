/**
 * anchor — 가장 최근 회차 전에 사망한 부의 몫이 앞 회차 ⑦에 남아 있는 경우 (2026-12-31)
 *
 * 가장 최근 회차는 사망한 부의 증여를 합산하지 않으므로(재산-58) 그 앞 회차 ⑦의 부 몫은
 *   (가) 합산기간이 지난 회차를 빼는 뺄셈(대법원 97누13146)에서 빼지 않고,
 *   (나) 재산세과-602 회차 합계에 더하지 않는다.
 * 몫은 그 회차에 든 가액 비율(서일46014-11750)로 나눈다 — 이 두 계산에 적용한 해석은 확인하지 못했다.
 *
 * 공통: 이번 2024-06-01 모 현금 1억 · 10년 내 기사용 공제 5천만
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { buildNomineeAggregationDetail } from "@/lib/tax-engine/gift-nominee-trust-era";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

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

const form = (priorGifts: PriorGift[]): FormState =>
  ({
    ...INITIAL_FORM,
    giftDate: "2024-06-01",
    donor: "mother",
    donorRelation: "lineal_ascendant_adult",
    giftItems: [{ id: "cash", category: "cash", name: "현금", marketValue: EOK }],
    priorUsedDeduction: "50000000",
    priorGifts,
  }) as unknown as FormState;

const check = (priorGifts: PriorGift[]) => {
  const f = form(priorGifts);
  const issue = [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const server = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success;
  return { f, issue, server, input };
};

/** ⑧·⑫를 통과하고 행 순서를 뒤집어도 같은 결과 */
const run = (priorGifts: PriorGift[]) => {
  const [a, b] = [priorGifts, [...priorGifts].reverse()].map((rows) => {
    const { f, issue, server, input } = check(rows);
    expect(issue).toBeNull();
    expect(server).toBe(true);
    return { f, result: calcGiftTax(input) };
  });
  expect(b.result.finalTax).toBe(a.result.finalTax);
  return { ...a, prior: a.result.priorGiftCreditDetail?.priorComputedTax, warnings: a.result.warnings.join("\n") };
};

const dad = (giftDate: string, giftTaxBase: number, computedTax: number, extra: Partial<PriorGift> = {}) =>
  row("father", giftDate, giftTaxBase, computedTax, { donorDeceasedDate: "2015-01-01", ...extra });
const later = row("mother", "2018-03-01", 150_000_000, 20_000_000, { roundGiftTaxableValue: EOK });

describe("(가) 합산기간이 지난 앞 회차를 빼는 뺄셈", () => {
  const sameDay = [row("mother", "2013-03-01", 150_000_000, 20_000_000), dad("2013-03-01", 150_000_000, 20_000_000), later];

  it("같은 날 부·모 — 그 회차 ⑦의 모 몫 1,000만만 뺀다", () => {
    const r = run(sameDay);
    expect(r.prior).toBe(10_000_000);
    expect(r.warnings).toContain("20,000,000원을 가액 비율(100,000,000원 / 200,000,000원)");
  });

  it("부만 증여한 날은 빼지 않는다 — 그 전의 모 회차를 뺀다", () => {
    const mom = row("mother", "2013-03-01", 50_000_000, 5_000_000);
    const dadOnly = dad("2014-03-01", 150_000_000, 20_000_000);
    expect([run([mom, dadOnly, later]).prior, run([mom, later]).prior]).toEqual([15_000_000, 15_000_000]);
  });

  it("빼는 회차가 앞선 부 증여를 합산한 경우 — 그 회차에 든 가액 전체로 나눈다", () => {
    const rows = [dad("2012-03-01", 50_000_000, 5_000_000), row("mother", "2013-03-01", 150_000_000, 20_000_000), later];
    expect(run(rows).prior).toBe(10_000_000);
  });

  it("그 회차에 든 부 증여가 감면 농지면 계산하지 않는다", () => {
    const farmland = { farmlandReductionApplied: true, farmlandTaxablePortion: 40_000_000, farmlandReductionAmount: 5_000_000 };
    const rows = [dad("2012-03-01", 0, 0, farmland), row("mother", "2013-03-01", 90_000_000, 9_000_000), later];
    const { issue, server } = check(rows);
    expect(issue).toContain("계산을 지원하지 않습니다");
    expect(server).toBe(false);
  });

  it("명의신탁 근거의 탈락 회차 산출세액도 나눈 값이다", () => {
    const agg = aggregatePriorGiftsForGift(sameDay, "2024-06-01", "mother");
    expect(buildNomineeAggregationDetail(agg, 0).droppedComputedTax).toBe(10_000_000);
  });

  it("이력 불러오기 — 나누기 전 저장분은 거부하고, 상속세에서는 직접 입력하게 한다", () => {
    const { f, result } = run(sameDay);
    const input = f as unknown as Record<string, unknown>;
    const stored = JSON.parse(JSON.stringify(result)) as Record<string, unknown>;
    expect(resolveRoundComputedTax(input, stored, "gift", true, EOK)).toMatchObject({ kind: "ok" });
    // 나누기 전 저장분은 ⑭ 0이라 §58 내역 자체가 없다
    const old = { ...stored, priorGiftCreditDetail: null };
    expect(resolveRoundComputedTax(input, old, "gift", true, EOK)).toMatchObject({ kind: "excluded", reason: "result_missing" });
    expect(resolveRoundComputedTax(input, stored, "inheritance", true, EOK)).toMatchObject({ kind: "excluded" });
  });
});

describe("(가) 비율·차단을 적용하지 않는 경우", () => {
  const mom2013 = row("mother", "2013-03-01", 50_000_000, 5_000_000);

  it("탈락 회차가 합산하지 않은 소액 부 증여는 비율에 넣지 않는다(입력 합 1천만원 미만)", () => {
    const small = dad("2012-03-01", 0, 0, { giftAmount: 9_000_000 });
    const r = run([small, mom2013, later]);
    expect(r.prior).toBe(15_000_000);
    expect(r.warnings).not.toContain("가액 비율");
  });

  it("부만 증여한 날 — 나누기 전 저장분은 거부하고, 상속세 이력 불러오기는 그대로 옮긴다", () => {
    const only = [dad("2014-03-01", 150_000_000, 20_000_000), row("mother", "2016-03-01", 50_000_000, 5_000_000), later];
    const { f, result } = run(only);
    const stored = JSON.parse(JSON.stringify(result)) as Record<string, unknown>;
    const load = (r: Record<string, unknown>, mode: "gift" | "inheritance") =>
      resolveRoundComputedTax(f as unknown as Record<string, unknown>, r, mode, true, EOK);
    expect(result.priorGiftCreditDetail?.priorComputedTax).toBe(20_000_000);
    expect(load(stored, "gift")).toMatchObject({ kind: "ok" });
    expect(load({ ...stored, priorGiftCreditDetail: null }, "inheritance")).toMatchObject({ reason: "result_missing" });
    const withDadRow = run([mom2013, dad("2014-03-01", 150_000_000, 20_000_000), later]);
    const saved = JSON.parse(JSON.stringify(withDadRow.result)) as Record<string, unknown>;
    expect(resolveRoundComputedTax(withDadRow.f as unknown as Record<string, unknown>, saved, "inheritance", true, EOK)).toMatchObject(
      { kind: "ok" },
    );
  });

  it("가장 최근 회차가 만료면 농지가 있어도 막지 않고 안내하지 않는다", () => {
    const farmland = { farmlandReductionApplied: true, farmlandTaxablePortion: 40_000_000, farmlandReductionAmount: 5_000_000 };
    const barred = row("mother", "2018-03-01", 150_000_000, 20_000_000, { roundGiftTaxableValue: EOK, giftTaxTimeBarred: true });
    const r = run([dad("2012-03-01", 0, 0, farmland), row("mother", "2013-03-01", 90_000_000, 9_000_000), barred]);
    expect(r.warnings).not.toContain("가액 비율");
  });
});

describe("(나) 재산세과-602 회차 합계", () => {
  const rows = (father: boolean, extra: Partial<PriorGift> = {}) => [
    row("mother", "2005-03-01", 70_000_000, 7_000_000, { roundPriorTaxCredit: 0 }),
    row("mother", "2013-03-01", 170_000_000, 24_000_000, { roundPriorTaxCredit: 7_000_000 }),
    row("mother", "2018-03-01", 270_000_000, 44_000_000, { roundPriorTaxCredit: 14_000_000 }),
    ...(father
      ? [row("father", "2018-03-01", 270_000_000, 44_000_000, { roundPriorTaxCredit: 14_000_000, donorDeceasedDate: "2020-01-01", ...extra })]
      : []),
    row("mother", "2022-05-01", 170_000_000, 24_000_000, { roundPriorTaxCredit: 14_000_000 }),
  ];

  it("부가 함께 증여한 회차의 (⑦ − 납부세액공제) 3,000만 중 모 몫 1,500만만 더한다", () => {
    const r = run(rows(true));
    expect(r.prior).toBe(25_000_000);
    expect(r.result.priorGiftCreditDetail?.roundNetTaxes).toEqual([
      {
        giftDate: "2018-03-01",
        computedTax: 44_000_000,
        priorTaxCredit: 14_000_000,
        share: { living: EOK, total: 2 * EOK, netTax: 15_000_000 },
      },
      { giftDate: "2022-05-01", computedTax: 24_000_000, priorTaxCredit: 14_000_000 },
    ]);
    expect(r.warnings).toContain("가액 비율로 나눠 생존 증여자분만");
  });

  it("부의 증여가 없으면 전액 그대로", () => {
    const r = run(rows(false));
    expect(r.prior).toBe(40_000_000);
    expect(r.warnings).not.toContain("가액 비율로 나눠 생존 증여자분만");
  });

  it("부의 행이 감면 농지면 계산하지 않는다", () => {
    const farmland = { farmlandReductionApplied: true, farmlandTaxablePortion: 40_000_000, farmlandReductionAmount: 5_000_000 };
    const { issue, server } = check(rows(true, farmland));
    expect(issue).toContain("계산을 지원하지 않습니다");
    expect(server).toBe(false);
  });
});
