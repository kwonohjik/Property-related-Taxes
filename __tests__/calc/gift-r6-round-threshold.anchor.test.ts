/**
 * anchor — R-6 판정에 그 회차의 §47② 1천만 임계를 적용(2026-12-22 별건 검토 ⑤, 사용자 결정 「전부」).
 *
 * 상증법 §47②: 「…10년 이내에 동일인…으로부터 받은 증여재산가액을 합친 금액이 1천만원 이상인 경우에는 그 가액을 증여세 과세가액에
 * 가산한다」. 엔진은 금번 회차에서 앞선 증여만 합쳐 임계를 본다(교재 anchor와 같은 해석). 그런데 R-6 탈락 회차·사망 안분·겹친 합산
 * 판정은 직전(또는 탈락) 회차가 그 임계를 넘었는지 보지 않아, 합산되지 않은 소액 회차를 「그 회차 ⑦에 든 몫」으로 다뤘다.
 *
 * Pre-Do(수정 전 1d8035a95 — 검토 workflow probe 실측·반박 재실측):
 *   [T1] 조부 증여로 §53 한도 소진된 2013 부 500만(⑤500만·⑦50만) → 탈락 회차로 잡혀 ⑭ 4,500,000 · 결정세액 15,035,000
 *        (2013 행 뺀 값 14,550,000 — 485,000 과다) · ⑧은 「그 회차 증여세 과세가액」 요구 뒤 통과.
 *   [T2] 2006 500만 · 2014 1억 · 2020 1억 → 2014가 2006을 합산하지 않았는데 겹친 합산(재산세과-602)으로 보고 납부세액공제 요구.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";

const M = 1_000_000;
type Row = { d: string; g: number; tb: number; tax: number; donor?: PriorGift["donor"]; died?: string };

function formOf(cur: string, rows: Row[]): FormState {
  const priorGifts = rows.map(
    (r) =>
      ({
        giftDate: r.d,
        giftAmount: r.g,
        donor: r.donor ?? "father",
        giftTaxBase: r.tb,
        computedTax: r.tax,
        giftTaxPaid: r.tax,
        isHeir: true,
        ...(r.died ? { donorDeceasedDate: r.died } : {}),
      }) as PriorGift,
  );
  const item = { id: "c", category: "cash", name: "c", marketValue: 100 * M } as EstateItem;
  return { ...INITIAL_FORM, giftDate: cur, donor: "father", giftItems: [item], priorGifts } as FormState;
}

function run(form: FormState): GiftTaxResult {
  for (let s = 0; s <= 5; s++) expect(validateStep(s, form)).toBeNull();
  const input = buildGiftTaxInput(form);
  expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success).toBe(true);
  return calcGiftTax(input);
}

const agg = (form: FormState) => {
  const input = buildGiftTaxInput(form);
  return aggregatePriorGiftsForGift(input.priorGiftsWithin10Years, input.giftDate, input.donor);
};

describe("R-6 — 직전 회차가 §47② 1천만 미달로 합산하지 않은 소액 회차는 탈락 회차가 아니다", () => {
  // 조부 2008 3천만이 2013 당시 성년 공제 3천만을 다 써서 2013 부 500만은 ⑤500만·⑦50만. 2019 부 1억은 앞 부 500만 < 1천만이라
  // 합산하지 않았고(조부 2008은 10년 밖) 공제 5천만 → ⑤5천만·⑦500만.
  const T1: Row[] = [
    { d: "2013-06-01", g: 5 * M, tb: 5 * M, tax: 500_000 },
    { d: "2019-01-01", g: 100 * M, tb: 50 * M, tax: 5 * M },
  ];

  it("[T1] 탈락 회차 없음 · 「그 회차 과세가액」 요구 없음 · 결정세액 = 소액 행 뺀 값 14,550,000", () => {
    const f = formOf("2025-06-01", T1);
    const a = agg(f);
    expect(a.droppedSubPrior).toBeUndefined();
    expect(a.marginalPriorComputedTax).toBe(5 * M);
    expect(run(f).finalTax).toBe(14_550_000);
    expect(run(formOf("2025-06-01", T1.slice(1))).finalTax).toBe(14_550_000);
  });

  it("[T1 대조] 직전 회차가 1천만 이상 합산했으면(2013 1천만) 종전대로 탈락 회차 뺄셈", () => {
    const rows: Row[] = [{ d: "2013-06-01", g: 10 * M, tb: 10 * M, tax: M }, T1[1]];
    expect(agg(formOf("2025-06-01", rows)).droppedSubPrior?.giftDate).toBe("2013-06-01");
  });

  it("[T2] 탈락 회차가 소액 더 이른 증여를 합산하지 않았으면 겹친 합산(602)이 아니다 — 납부세액공제 요구 없이 뺄셈", () => {
    const rows: Row[] = [
      { d: "2006-01-01", g: 5 * M, tb: 0, tax: 0 },
      { d: "2014-01-01", g: 100 * M, tb: 55 * M, tax: 5_500_000 },
      { d: "2020-01-01", g: 100 * M, tb: 150 * M, tax: 20 * M },
    ];
    const f = formOf("2025-06-01", rows);
    const a = agg(f);
    expect(a.droppedSubPrior?.giftDate).toBe("2014-01-01");
    expect(a.dropoutNeedsDirectInput).toBeUndefined();
    expect(a.marginalPriorComputedTax).toBe(14_500_000);
    expect(run(f).finalTax).toBe(6_466_667);
  });

  it("[T3] 사망 안분 — 직전 회차가 사망한 모의 소액 증여를 합산하지 않았으면 안분하지 않는다", () => {
    const rows: Row[] = [
      { d: "2016-01-01", g: 5 * M, tb: 0, tax: 0, donor: "mother", died: "2020-01-01" },
      { d: "2019-01-01", g: 100 * M, tb: 55 * M, tax: 5_500_000 },
    ];
    const a = agg(formOf("2025-06-01", rows));
    expect(a.priorRoundHadDeceasedExclusion).toBe(false);
    expect(a.marginalPriorComputedTax).toBe(5_500_000);
  });
});
