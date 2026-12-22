/**
 * anchor — R-6 판정에 그 회차의 §47② 1천만 임계를 적용(2026-12-22 별건 검토 ⑤, 사용자 결정 「전부」).
 *
 * 상증법 §47②: 「…10년 이내에 동일인…으로부터 받은 증여재산가액을 합친 금액이 1천만원 이상인 경우에는 그 가액을 증여세 과세가액에
 * 가산한다」. 엔진은 금번 회차에서 앞선 증여만 합쳐 임계를 본다(교재 anchor와 같은 해석). 그런데 R-6 탈락 회차·사망 안분·겹친 합산
 * 판정은 직전(또는 탈락) 회차가 그 임계를 넘었는지 보지 않아, 합산되지 않은 소액 회차를 「그 회차 ⑦에 든 몫」으로 다뤘다.
 *
 * 판정 규칙: 그 회차 합산기간 안 입력된 앞 행 가액 합 ≥ 1천만이면 합산했다. 미만이면 빠진 행·같은 날 다른 행 때문에 실제로는 합산했을
 * 수 있으므로(반박 검토 2건 — 입력 행만 보면 실제 탈락 회차를 조용히 지워 ⑭ 600,000 과대) 그 회차 「그 회차 증여세 과세가액」을 근거로
 * 한다: 과세가액 > 그 회차 행 가액 합이면 합산했다. 값이 없으면 ⑧·⑫가 요구한다(가장 최근 회차만 — 탈락 회차 쪽은 값이 있을 때만 쓴다).
 *
 * Pre-Do(수정 전 1d8035a95 — 검토 workflow probe 실측·반박 재실측):
 *   [T1] 조부 증여로 §53 한도 소진된 2013 부 500만(⑤500만·⑦50만) → 탈락 회차로 잡혀 ⑭ 4,500,000 · 결정세액 15,035,000
 *        (2013 행 뺀 값 14,550,000 — 485,000 과다) · ⑧은 「그 회차 증여세 과세가액」 요구 뒤 통과.
 *   [R1] 반박 검토 — 2014 부 500만 미입력 · 2015 600만(⑤600만·⑦60만) · 2017 1억(⑤6,100만·⑦610만) → 수정 전 ⑭ 5,500,000(맞음).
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
import { r6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import { giftDropoutPriorDeductionIssue } from "@/lib/calc/gift-required-inputs";
import { bgR6PriorGiftFieldIssue } from "@/lib/calc/transfer-bg-r6-gate";

const M = 1_000_000;
type Row = { d: string; g: number; tb: number; tax: number; donor?: PriorGift["donor"]; died?: string; tv?: number };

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
        ...(r.tv !== undefined ? { roundGiftTaxableValue: r.tv } : {}),
      }) as PriorGift,
  );
  const item = { id: "c", category: "cash", name: "c", marketValue: 100 * M } as EstateItem;
  return { ...INITIAL_FORM, giftDate: cur, donor: "father", giftItems: [item], priorGifts } as FormState;
}

const blockers = (form: FormState) => [0, 1, 2, 3, 4, 5].map((s) => validateStep(s, form)).filter((m): m is string => !!m);

function run(form: FormState): GiftTaxResult {
  expect(blockers(form)).toEqual([]);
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
  // 합산하지 않았고(조부 2008은 10년 밖) 공제 5천만 → ⑤5천만·⑦500만 · 그 회차 과세가액 1억(자기 증여만)
  const T1: Row[] = [
    { d: "2013-06-01", g: 5 * M, tb: 5 * M, tax: 500_000 },
    { d: "2019-01-01", g: 100 * M, tb: 50 * M, tax: 5 * M },
  ];

  it("[T1] 입력 행만으로는 정할 수 없어 가장 최근 회차(2019) 「그 회차 증여세 과세가액」을 요구하고 그 칸을 연다", () => {
    const f = formOf("2025-06-01", T1);
    expect(agg(f).roundThresholdValueDate).toBe("2019-01-01");
    expect(blockers(f).some((m) => m.includes("가장 최근 회차(2019-01-01)") && m.includes("그 회차 증여세 과세가액"))).toBe(true);
    expect(r6PriorInputDates("2025-06-01", "father", buildGiftTaxInput(f).priorGiftsWithin10Years).taxableValueDates[0]).toBe("2019-01-01");
  });

  it("[T1] 과세가액 1억(= 그 회차 자기 증여) → 합산 안 함 · 탈락 회차 없음 · 결정세액 = 소액 행 뺀 값 14,550,000", () => {
    const f = formOf("2025-06-01", [T1[0], { ...T1[1], tv: 100 * M }]);
    const a = agg(f);
    expect(a.droppedSubPrior).toBeUndefined();
    expect(a.marginalPriorComputedTax).toBe(5 * M);
    expect(run(f).finalTax).toBe(14_550_000);
    expect(run(formOf("2025-06-01", T1.slice(1))).finalTax).toBe(14_550_000);
  });

  it("[T1 대조] 직전 회차가 1천만 이상 합산했으면(입력 행 2013 1천만) 값 없이 종전대로 탈락 회차 뺄셈", () => {
    const rows: Row[] = [{ d: "2013-06-01", g: 10 * M, tb: 10 * M, tax: M }, T1[1]];
    const a = agg(formOf("2025-06-01", rows));
    expect(a.roundThresholdValueDate).toBeUndefined();
    expect(a.droppedSubPrior?.giftDate).toBe("2013-06-01");
  });

  // 반박 검토 R1 — 2014 부 500만은 입력하지 않음(이번 합산기간 밖 · 요구하는 곳 없음). 2017은 2014·2015를 합쳐 1,100만으로 합산했다
  const R1: Row[] = [
    { d: "2015-03-01", g: 6 * M, tb: 6 * M, tax: 600_000 },
    { d: "2017-03-01", g: 100 * M, tb: 61 * M, tax: 6_100_000 },
  ];
  it("[R1] 빠진 더 이른 증여 — 과세가액 1억1,100만(> 자기 증여 1억)이면 합산했다 → 2015 탈락 뺄셈 ⑭ 5,500,000(수정 전과 같음)", () => {
    expect(agg(formOf("2026-06-01", R1)).roundThresholdValueDate).toBe("2017-03-01");
    const f = formOf("2026-06-01", [R1[0], { ...R1[1], tv: 111 * M }]);
    const a = agg(f);
    expect(a.droppedSubPrior?.giftDate).toBe("2015-03-01");
    expect(a.marginalPriorComputedTax).toBe(5_500_000);
  });

  it("[R2] 같은 날 다른 행(모 500만) — 과세가액 1억1,100만 > 같은 날 행 합 1억500만 → 합산했다", () => {
    const rows: Row[] = [R1[0], { ...R1[1], tv: 111 * M }, { d: "2017-03-01", g: 5 * M, tb: 61 * M, tax: 6_100_000, donor: "mother", tv: 111 * M }];
    const a = agg(formOf("2026-06-01", rows));
    expect(a.droppedSubPrior?.giftDate).toBe("2015-03-01");
    expect(a.marginalPriorComputedTax).toBe(5_500_000);
  });

  it("[T2] 탈락 회차의 과세가액이 자기 증여뿐이면 겹친 합산(602)이 아니다 — 납부세액공제 요구 없이 뺄셈", () => {
    const rows: Row[] = [
      { d: "2006-01-01", g: 5 * M, tb: 0, tax: 0 },
      { d: "2014-01-01", g: 100 * M, tb: 55 * M, tax: 5_500_000, tv: 100 * M },
      { d: "2020-01-01", g: 100 * M, tb: 150 * M, tax: 20 * M },
    ];
    const a = agg(formOf("2025-06-01", rows));
    expect(a.droppedSubPrior?.giftDate).toBe("2014-01-01");
    expect(a.nestedChainRoundDates).toBeUndefined();
    expect(a.marginalPriorComputedTax).toBe(14_500_000);
    // 과세가액이 없으면 종전대로(겹친 합산 — 그 회차 납부세액공제를 입력하면 통과)
    expect(agg(formOf("2025-06-01", rows.map((r) => ({ ...r, tv: undefined })))).nestedChainRoundDates).toEqual(["2020-01-01"]);
  });

  it("[R3] 같은 날 특례 행·다른 증여자 행은 값을 요구하지 않는다(칸도 없음 — 2차 반박 검토 막다른 길)", () => {
    const special = { giftDate: "2019-01-01", giftAmount: 300 * M, giftTaxPaid: 0, donor: "father", specialTreatmentType: "startup", isHeir: true } as PriorGift;
    const grand = { giftDate: "2019-01-01", giftAmount: 50 * M, giftTaxPaid: 0, donor: "grandparent", giftTaxBase: 0, computedTax: 0, roundGiftTaxableValue: 50 * M, isHeir: true } as PriorGift;
    const base = formOf("2025-06-01", [T1[0], { ...T1[1], tv: 100 * M }]);
    for (const extra of [special, grand]) {
      const f = { ...base, priorGifts: [...base.priorGifts, extra] } as FormState;
      expect(giftDropoutPriorDeductionIssue("2025-06-01", "father", buildGiftTaxInput(f).priorGiftsWithin10Years)).toBeUndefined();
    }
  });

  it("[R4] BG ⑧ 칸 이동 — 임계 요구 문구면 납부세액공제 칸이 아니라 그 회차 과세가액 칸으로", () => {
    const row = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number) => ({
      giftDate, giftAmount: String(giftAmount), giftTaxPaid: "0", giftTaxBase: String(giftTaxBase), computedTax: String(computedTax),
    });
    const asset = {
      bgDonorRelation: "lineal_ascendant_adult" as const,
      bgIsGenerationSkip: false,
      bgPriorGifts: [row("2005-01-01", 20 * M, 0, 0), row("2010-01-01", 5 * M, 25 * M, 2_500_000), row("2019-01-01", 100 * M, 55 * M, 5_500_000)],
    };
    const issue = bgR6PriorGiftFieldIssue("2025-06-01", asset);
    expect(issue?.message).toContain("가장 최근 회차(2019-01-01)");
    expect(issue?.field).toBe("bgPriorGifts.2.roundGiftTaxableValue");
  });

  it("[T3] 사망 안분 — 직전 회차가 사망한 모의 소액 증여를 합산하지 않았으면(과세가액 = 자기 증여) 안분하지 않는다", () => {
    const rows: Row[] = [
      { d: "2016-01-01", g: 5 * M, tb: 0, tax: 0, donor: "mother", died: "2020-01-01" },
      { d: "2019-01-01", g: 100 * M, tb: 55 * M, tax: 5_500_000 },
    ];
    expect(agg(formOf("2025-06-01", rows)).roundThresholdValueDate).toBe("2019-01-01");
    const a = agg(formOf("2025-06-01", [rows[0], { ...rows[1], tv: 100 * M }]));
    expect(a.priorRoundHadDeceasedExclusion).toBe(false);
    expect(a.marginalPriorComputedTax).toBe(5_500_000);
  });
});
