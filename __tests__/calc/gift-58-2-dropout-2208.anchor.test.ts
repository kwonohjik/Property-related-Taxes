/**
 * 증여세 §58② drop-out — 「가산한 증여재산의 과세표준」 (서일46014-10913 · 법규과-2208 을설, 사용자 결정 2026-12-31)
 *
 * 상증법 §58②: 납부세액공제 한도 = 증여세산출세액 × 가산한 증여재산의 과세표준 / 해당 증여재산과 가산한 증여재산을 합친 과세표준.
 * 법규과-2208 회신(원문 KoreanLaw MCP nts 200000000000022895): 「…일부(3차 + 4차)만 합산과세 대상이 되는 경우 …
 * “가산한 증여재산의 과세표준”은 가산한 증여재산가액(3차 및 4차 증여재산가액의 합계액)에 적용된 증여재산공제액을 뺀 금액(을설)」.
 * 「적용된 증여재산공제액」은 직전 회차 신고 공제를 상증령 §46①1호(「최초의 증여세과세가액에서부터 순차로 공제」 — 회신 관련 법령)대로
 * 가장 이른 행(탈락 행 먼저)부터 배분한 몫. 직전 회차 공제가 탈락 회차 당시보다 늘었으면 그 몫도 가산 행에 적용된 공제다. 산식:
 *   적용 — min(이번 ⑤, 가산 가액 − 적용된 공제)
 *   미적용 — 가산 가액 − min(직전 회차 공제(366 한도), 이번 공제 × 가산 가액/(가산 가액 + 이번 가액)) (10913 후단 · 교재)
 *   직전 회차 공제 = 직전 회차 합산기간 입력 가액 합(탈락 행 + 가산 행) − 직전 ⑤ (음수면 ⑧·⑫ 차단)
 *
 * 사실관계는 국세청 회신 표(2208·재산세과-449·상속증여세과-773~776)와 서일46014-10913 계열(재산세과-421·상속증여세과-366)·
 * 교재 사례4·자체 사례(P·DS)를 운영 경로(폼 → buildGiftTaxInput(④) → validateStep(⑧) → Zod(⑫) → calcGiftTax)로 넣는다.
 * 탈락 회차는 직접 입력(모달 안내). 수치는 k12 probe(R2a) 재실측.
 *
 * 2208·449(합계)·776과 421·366·교재 사례4(PDF 92,264천원)가 모두 해석례·교재 값과 일치한다(2026-12-11 값 번복).
 *
 * Pre-Do(수정 전 b683a6686 실측): 776 58,200,000 · 2208 3차 1,604,999 · 775 87,300,000 · 421 45,360,000 · 366 29,209,246 ·
 * 774 2,263,334 · DS 705,455 · P 29,100,000 · 교재4 92,264,119 · 가산 과세표준 449 721,894,430 · 773 1,016,129,032 · 2208 5차 111,480,138.
 * 2208 5차 ⑭는 겹쳐 쌓이지 않는 합산 — 재산세과-602 계산(2026-12-22, 아래 [D2208-1]).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { resolveEffectivePriorAggregation } from "@/lib/tax-engine/gift-prior-aggregation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";

const M = 1_000_000;
const K = 1_000;

/** tv = 그 회차 증여세 과세가액(신고서) — 탈락 회차 역산 공제가 한도보다 작을 때 ⑧·⑫가 요구(gift-dropped-round-taxable-value.ts) */
type Row = { d: string; g: number; tb: number; tax: number; minor?: boolean; tv?: number };
type Case = { donor: "father" | "spouse"; cur: { d: string; v: number }; rows: Row[] };

const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;

function formOf(c: Case, rows: Row[] = c.rows): FormState {
  const priorGifts = rows.map(
    (r) =>
      ({
        giftDate: r.d,
        giftAmount: r.g,
        donor: c.donor,
        giftTaxBase: r.tb,
        computedTax: r.tax,
        giftTaxPaid: r.tax,
        isHeir: true,
        ...(r.minor ? { doneeWasMinorAtGift: true } : {}),
        ...(r.tv !== undefined ? { roundGiftTaxableValue: r.tv } : {}),
      }) as PriorGift,
  );
  return { ...INITIAL_FORM, giftDate: c.cur.d, donor: c.donor, giftItems: [cash("c", c.cur.v)], priorGifts } as FormState;
}

/** 운영 경로 — ⑧ 0~5단계 · ⑫ 통과를 함께 단언 */
function run(form: FormState): GiftTaxResult {
  for (let s = 0; s <= 5; s++) expect(validateStep(s, form)).toBeNull();
  const input = buildGiftTaxInput(form);
  expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success).toBe(true);
  return calcGiftTax(input);
}

/** ⑭ = 0이라 detail이 없는 사례 — 엔진과 같은 함수로 가산 과세표준을 읽는다 */
function effectiveAddedBase(form: FormState, r: GiftTaxResult): number {
  const input = buildGiftTaxInput(form);
  const agg = aggregatePriorGiftsForGift(input.priorGiftsWithin10Years, input.giftDate, input.donor);
  return resolveEffectivePriorAggregation(agg, r.taxBase, r.netCurrentGiftValue ?? 0).priorAddedTaxBase;
}

const C776: Case = {
  donor: "spouse", cur: { d: "2023-09-15", v: 600 * M },
  rows: [
    { d: "2010-10-15", g: 597_600_000, tb: 0, tax: 0 },
    { d: "2018-05-15", g: 600 * M, tb: 597_600_000, tax: 119_280_000 },
  ],
};
/** 1차 2003-12-26 — 5차 합산기간 밖이지만 2차(2011) ⑤·⑦에 들어 있다(겹쳐 쌓이지 않는 합산 판정에 쓴다) */
const ROW_2003: Row = { d: "2003-12-26", g: 112_094 * K, tb: 82_094 * K, tax: 8_209_400 };
const C2208_5: Case = {
  donor: "father", cur: { d: "2025-12-11", v: 1_210_000 * K },
  rows: [
    // 1차 2003-12-26(ROW_2003)은 4차(직전 회차) 합산기간 밖 — 탈락 행이 아니다. 2차 ⑤·⑦에 들어 있어 겹친 합산 판정에만 쓴다
    { d: "2011-06-30", g: 15_230 * K, tb: 97_324 * K, tax: 9_732_400 },
    { d: "2016-12-23", g: 57_340 * K, tb: 22_570 * K, tax: 2_257_000 },
    { d: "2018-11-02", g: 58_509 * K, tb: 81_079 * K, tax: 8_107_900 },
  ],
};
const C2208_3: Case = {
  donor: "father", cur: { d: "2016-12-23", v: 57_340 * K },
  rows: [
    { d: "2003-12-26", g: 112_094 * K, tb: 82_094 * K, tax: 8_209_400 },
    { d: "2011-06-30", g: 15_230 * K, tb: 97_324 * K, tax: 9_732_400 },
  ],
};
const C449: Case = {
  donor: "spouse", cur: { d: "2012-12-20", v: 3_000_000 * K },
  rows: [
    { d: "2000-01-19", g: 20_000 * K, tb: 0, tax: 0 },
    { d: "2000-01-27", g: 30_000 * K, tb: 0, tax: 0 },
    { d: "2002-05-27", g: 78_100 * K, tb: 0, tax: 0 },
    { d: "2003-05-12", g: 25_000 * K, tb: 0, tax: 0 },
    { d: "2003-11-13", g: 529_964 * K, tb: 383_064 * K, tax: 66_612_800 },
    { d: "2008-03-04", g: 300_000 * K, tb: 383_064 * K, tax: 66_612_800 },
  ],
};
const C773: Case = {
  donor: "father", cur: { d: "2023-09-15", v: 500 * M },
  rows: [
    { d: "2012-09-15", g: 100 * M, tb: 70 * M, tax: 7 * M },
    { d: "2014-09-15", g: 150 * M, tb: 220 * M, tax: 34 * M },
    { d: "2016-09-15", g: 200 * M, tb: 400 * M, tax: 70 * M },
    { d: "2018-09-15", g: 300 * M, tb: 700 * M, tax: 150 * M },
    { d: "2019-09-15", g: 400 * M, tb: 1_100 * M, tax: 280 * M },
  ],
};
const C774: Case = {
  donor: "father", cur: { d: "2022-09-15", v: 15 * M },
  rows: [
    { d: "2012-02-15", g: 15 * M, tb: 0, tax: 0, minor: true },
    // 미성년 한도 1,500만 — 역산 공제 1,500만 < 성년 한도 3천만이라 과세가액 1.15억(2012-02-15 1,500만 + 1억)을 입력
    { d: "2012-08-15", g: 100 * M, tb: 100 * M, tax: 10 * M, minor: true, tv: 115 * M },
    { d: "2015-02-15", g: 5 * M, tb: 100 * M, tax: 10 * M, minor: true },
    { d: "2021-06-15", g: 430 * M, tb: 500 * M, tax: 90 * M },
  ],
};
const C775: Case = {
  donor: "father", cur: { d: "2023-06-15", v: 400 * M },
  rows: [
    { d: "2013-04-15", g: 300 * M, tb: 270 * M, tax: 44 * M },
    { d: "2020-11-15", g: 100 * M, tb: 350 * M, tax: 60 * M },
    { d: "2021-11-15", g: 500 * M, tb: 850 * M, tax: 195 * M },
  ],
};
const C421: Case = {
  donor: "father", cur: { d: "2012-08-01", v: 300 * M },
  rows: [
    { d: "2000-06-01", g: 100 * M, tb: 70 * M, tax: 7 * M },
    { d: "2005-06-01", g: 200 * M, tb: 270 * M, tax: 44 * M },
  ],
};
const C366: Case = {
  donor: "father", cur: { d: "2014-09-05", v: 110_000 * K },
  rows: [
    // 역산 공제 12,972,973 < 2004 성년 한도 3천만 — 그 회차 과세가액 96,000천(앞 회차 가산 없음)을 입력
    { d: "2004-05-12", g: 96_000 * K, tb: 83_027_027, tax: 8_302_702, minor: true, tv: 96_000 * K },
    { d: "2011-03-16", g: 1_604_986 * K, tb: 1_688_013_027, tax: 515_205_210, minor: true },
  ],
};
const CBOOK4: Case = {
  donor: "father", cur: { d: "2023-05-02", v: 420 * M },
  rows: [
    { d: "2012-05-02", g: 820 * M, tb: 770 * M, tax: 171 * M },
    { d: "2021-05-02", g: 600 * M, tb: 1_370 * M, tax: 388 * M },
  ],
};
const CP: Case = {
  donor: "father", cur: { d: "2025-03-01", v: 200 * M },
  rows: [
    { d: "2015-01-01", g: 300 * M, tb: 250 * M, tax: 40 * M },
    { d: "2016-01-01", g: 200 * M, tb: 450 * M, tax: 80 * M },
  ],
};
const CDS: Case = {
  donor: "father", cur: { d: "2025-03-01", v: 10 * M },
  rows: [
    { d: "2014-06-01", g: 30 * M, tb: 0, tax: 0 },
    { d: "2016-01-01", g: 100 * M, tb: 80 * M, tax: 8 * M },
  ],
};

describe("[D2208-1] 해석례와 일치 — 2208·449·776·773", () => {
  it("776: 가산 과세표준 597,600,000(776 갑설 표 ㉡ — 449 「적용된 공제 차감」과 같은 값) · 한도 119,520,000 · 공제 119,280,000 · 결정세액 698,400 (수정 전 300,000,000 · 58,200,000)", () => {
    const r = run(formOf(C776));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(597_600_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(119_520_000);
    expect(r.creditDetail.giftTaxCredit).toBe(119_280_000);
    expect(r.finalTax).toBe(698_400);
  });

  it("2208 5차: 2003 행이 없으면 2011 ⑤ 97,324천 > 그 회차 행 가액 15,230천 → ⑧·⑫가 더 이른 증여 입력 요구", () => {
    expectBlocked(formOf(C2208_5), "그 ⑤에 포함된 더 이른 증여");
  });

  it("2208 5차: 2003 행 입력 + 「그 회차 납부세액공제」 공란 → ⑧·⑫ 차단(겹쳐 쌓이지 않는 합산 — 2011 ⑦에 4차 합산기간 밖 2003분 · 재산세과-602)", () => {
    expectBlocked(formOf(C2208_5, [ROW_2003, ...C2208_5.rows]), "합산 회차(2016-12-23 · 2018-11-02)");
  });

  /**
   * 사용자 결정 2026-12-22 「응 구현해」 — ⑭ = Σ(합산 회차 ⑦ − 그 회차 납부세액공제)(재산세과-602). 회신 표에는 납부세액공제 칸이 없어
   * 3차·4차 공제는 같은 사실관계를 운영 경로로 계산한 값을 옮긴다(3차 = 위 C2208_3 · 4차 = 2003·2011·2016 행으로 2018 계산).
   * Pre-Do(수정 전 9fe792696): ⑭ 0 · 결정세액 339,829,412.
   */
  it("2208 5차: 2003 행 + 3차 473,668 · 4차 2,257,000 → ⑭ 1,783,332 + 5,850,900 = 7,634,232 · 한도 22,263,750 · 결정세액 332,424,207 · 가산 과세표준 81,079,000 불변", () => {
    const credit3 = run(formOf(C2208_3)).creditDetail.giftTaxCredit;
    const c4: Case = {
      donor: "father", cur: { d: "2018-11-02", v: 58_509 * K },
      rows: [
        { d: "2003-12-26", g: 112_094 * K, tb: 82_094 * K, tax: 8_209_400 },
        { d: "2011-06-30", g: 15_230 * K, tb: 97_324 * K, tax: 9_732_400 },
        { d: "2016-12-23", g: 57_340 * K, tb: 22_570 * K, tax: 2_257_000 },
      ],
    };
    const r4 = run(formOf(c4));
    expect(r4.taxBase).toBe(81_079_000); // 회신 표 4차 과세표준
    expect([credit3, r4.creditDetail.giftTaxCredit]).toEqual([473_668, 2_257_000]);
    const credits: Record<string, number> = { "2016-12-23": credit3, "2018-11-02": r4.creditDetail.giftTaxCredit };
    const form = formOf(C2208_5, [ROW_2003, ...C2208_5.rows]);
    form.priorGifts = form.priorGifts.map((p) => (credits[p.giftDate] !== undefined ? { ...p, roundPriorTaxCredit: credits[p.giftDate] } : p));
    const r = run(form);
    expect(r.taxBase).toBe(1_275_849_000);
    expect(r.priorGiftCreditDetail?.roundNetTaxes).toEqual([
      { giftDate: "2016-12-23", computedTax: 2_257_000, priorTaxCredit: 473_668 },
      { giftDate: "2018-11-02", computedTax: 8_107_900, priorTaxCredit: 2_257_000 },
    ]);
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(7_634_232);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(81_079_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(22_263_750);
    expect(r.creditDetail.giftTaxCredit).toBe(7_634_232);
    expect(r.finalTax).toBe(332_424_207);
    expect(effectiveAddedBase(form, r)).toBe(81_079_000);
  });

  it("2208 3차(2016): 탈락 1차가 공제 3천만원을 다 받음 → 이번 공제 5천만 안분 → 4,736,683 · 결정세액 1,604,999", () => {
    const r = run(formOf(C2208_3));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(4_736_683);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(473_668);
    expect(r.finalTax).toBe(1_604_999);
  });

  it("449: 가산 과세표준 383,064,000(4차 0 + 5차 383,064천 + 6차 0의 합계) · 결정세액 990,782,280 불변 (수정 전 721,894,430)", () => {
    const r = run(formOf(C449));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(383_064_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(137_396_396);
    expect(r.finalTax).toBe(990_782_280);
  });

  it("773: 가산 과세표준 1,030,000,000(늘어난 공제 2천만 차감) · 결정세액 161,990,000 불변(⑭ 273,000,000에 걸림)", () => {
    const r = run(formOf(C773));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(1_030_000_000);
    expect(r.finalTax).toBe(161_990_000);
  });
});

describe("[D2208-2] 10913 계열·교재와 일치 (사용자 결정 2026-12-31)", () => {
  it("775: 580,000,000(6억 − 2020 회차에 늘어난 공제 2천만) · 한도 137,368,421 · 결정세액 85,002,632 (회신에 금액 없음 — 확인 필요)", () => {
    const r = run(formOf(C775));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(580_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(137_368_421);
    expect(r.finalTax).toBe(85_002_632);
  });

  it("421: 188,000,000 · 결정세액 45,360,000 (421 갑설 안분과 같음)", () => {
    const r = run(formOf(C421));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(188_000_000);
    expect(r.finalTax).toBe(45_360_000);
  });

  it("366: 1,592,013,027(안분액을 2차 당시 공제 12,972,973으로 한도) · 결정세액 19,959,042", () => {
    const r = run(formOf(C366));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(1_592_013_027);
    expect(r.finalTax).toBe(19_959_042);
  });

  it("교재 사례4: 570,588,235 · 결정세액 92,264,119 (교재 PDF 92,264천원과 같음)", () => {
    const r = run(formOf(CBOOK4));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(570_588_235);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(135_882_352);
    expect(r.finalTax).toBe(92_264_119);
  });

  it("P: 175,000,000 · 결정세액 29,100,000", () => {
    const r = run(formOf(CP));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(175_000_000);
    expect(r.finalTax).toBe(29_100_000);
  });
});

describe("[D2208-3] 공제받은 회차까지 안분하던 결함 해소 · 상한", () => {
  it("DS: 직전 ⑤ 80,000,000 그대로 · 결정세액 0 (수정 전 72,727,272 · 705,455)", () => {
    const r = run(formOf(CDS));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(80_000_000);
    expect(r.creditDetail.giftTaxCredit).toBe(8_000_000);
    expect(r.finalTax).toBe(0);
  });

  it("774: 직전 ⑤ − 0 = 435,000,000이 이번 ⑤ 400,000,000을 넘어 상한 400,000,000 · 한도 70,000,000 · 결정세액 0 (수정 전 2,263,334)", () => {
    const r = run(formOf(C774));
    expect(r.taxBase).toBe(400_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(400_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(70_000_000);
    expect(r.finalTax).toBe(0);
  });
});

describe("[D2208-4] 탈락 행 일부만 입력", () => {
  it("449: 탈락 3건 중 2000-01-27 1건만 입력해도 383,064,000 (산식이 탈락 행 가액을 공제 부호 판정에만 쓴다)", () => {
    const rows = C449.rows.filter((r) => r.d !== "2000-01-19" && r.d !== "2002-05-27");
    const r = run(formOf(C449, rows));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(383_064_000);
    expect(r.finalTax).toBe(990_782_280);
  });

  /**
   * 2026-12-22 사용자 결정 「1번으로 구현해」 — 탈락 회차 역산 공제가 그 회차 한도보다 작으면 「그 회차 증여세 과세가액」으로 빠진
   * 증여를 찾는다. 2012-02-15가 빠지면 2012-08-15 과세가액 1.15억 > 입력 가액 1억 → 그 행 입력 요구(빠진 증여가 직전 회차 합산기간
   * 안·밖 어느 쪽인지는 행이 있어야 가린다). 수정 전(c88a307b5): 통과 · 400,000,000 · 결정세액 0.
   */
  it("774: 탈락 2건 중 2012-02-15만 빼면 과세가액 1.15억 > 입력 가액 1억 → ⑧·⑫가 빠진 증여 행 입력 요구 · 과세가액 공란이면 그 입력 요구", () => {
    const rows = C774.rows.filter((r) => r.d !== "2012-02-15");
    expectBlocked(formOf(C774, rows), "그 과세가액에 포함된 더 이른 증여");
    const blank = rows.map((r) => (r.d === "2012-08-15" ? { ...r, tv: undefined } : r));
    expectBlocked(formOf(C774, blank), "「그 회차 증여세 과세가액」");
  });
});

/** ⑧(2·3단계)·⑫가 같은 문구로 막는지 */
function expectBlocked(form: FormState, needle: string): void {
  expect(validateStep(2, form)).toContain(needle);
  expect(validateStep(3, form)).toContain(needle);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form))));
  expect(parsed.success).toBe(false);
  expect(parsed.error?.issues.some((i) => i.message.includes(needle))).toBe(true);
}

describe("[D2208-5] 직전 회차 공제를 입력만으로 구할 수 없으면 ⑧·⑫ 차단 (자동 안분 fallback 금지)", () => {
  it("774: 직전 ⑤에 든 탈락 행 2012-08-15(1억)를 빼면 직전 회차 공제 = 450,000,000 − 500,000,000 < 0 → 차단", () => {
    const rows = C774.rows.filter((r) => r.d !== "2012-08-15");
    expectBlocked(formOf(C774, rows), "그 회차 합산기간 안 사전증여 가액 합계보다 큽니다");
  });

  it("직전 회차 ⑤를 합산 가액보다 크게 잘못 옮김(DS 2016 ⑤ 140,000,000 > 130,000,000) → 차단", () => {
    const rows = CDS.rows.map((r) => (r.d === "2016-01-01" ? { ...r, tb: 140 * M } : r));
    expectBlocked(formOf(CDS, rows), "그 회차 합산기간 안 사전증여 가액 합계보다 큽니다");
  });

  it("경계: 직전 회차 공제 = 0(DS 2016 ⑤ 130,000,000)은 통과 — 가산 과세표준 = min(130,000,000, 가산 가액 100,000,000)", () => {
    const rows = CDS.rows.map((r) => (r.d === "2016-01-01" ? { ...r, tb: 130 * M } : r));
    const r = run(formOf(CDS, rows));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(Math.min(r.taxBase, 100 * M));
  });

  it("직전 회차가 §71 감면 농지 ㉯ 회차 → 차단 · 같은 ㉯ 행이 직전 회차가 아니면 통과", () => {
    const farm = { farmlandReductionApplied: true, farmlandTaxablePortion: 60 * M, farmlandReductionAmount: 1 * M };
    const latestFarm = formOf(CDS);
    latestFarm.priorGifts = latestFarm.priorGifts.map((p) => (p.giftDate === "2016-01-01" ? { ...p, ...farm } : p));
    expectBlocked(latestFarm, "조특법 §71 감면 농지 회차");
    // 감면분(1억 − ㉯ 6천만)을 뺀 ⑤ 40,000,000 — 전액 기준일 수 없어 ㉮를 다시 더하지 않는다 → 가산 과세표준 40,000,000
    const fixed = { ...latestFarm, priorGifts: latestFarm.priorGifts.map((p) => (p.giftDate === "2016-01-01" ? { ...p, giftTaxBase: 40 * M, computedTax: 4 * M } : p)) };
    expect(run(fixed).priorGiftCreditDetail?.priorAddedTaxBase).toBe(40 * M);

    // 773: 2014 행(직전 회차 아님)이 ㉯ 회차여도 직전 회차(2019) 합산에도 ㉯로 들어갔으므로 공제 역산이 맞는다
    const earlierFarm = formOf(C773);
    earlierFarm.priorGifts = earlierFarm.priorGifts.map((p) =>
      p.giftDate === "2014-09-15" ? { ...p, farmlandReductionApplied: true, farmlandTaxablePortion: 100 * M, farmlandReductionAmount: 1 * M } : p,
    );
    expect(validateStep(2, earlierFarm)).toBeNull();
  });

  /**
   * 2026-12-30 반전 — 종전(2026-12-11)에는 직전 §71 농지 회차의 공제가 탈락 행에서 다 쓰이면 ⑤·⑦(농지 전액 기준)을 그대로 통과시켰다.
   * ⑤_prior(§58② 분자)는 ㉯가 되지만 ⑭(직전 ⑦ − 탈락 ⑦)에는 감면분 세액이 남아 §58①로 다시 공제됐다(P1: ⑭ 33,000,000 ·
   * 뺀 값 9,000,000). 탈락 회차가 있어도 감면분을 뺀 ⑤·⑦을 요구한다(감면 농지 불러오기 검토 2026-12-30).
   */
  it("직전 회차 §71 농지 회차 · 탈락 회차 있음(P1) — 감면분이 남은 ⑤는 차단 · 뺀 ⑤·⑦은 통과(가산 과세표준 = ㉯ 80,000,000 − 늘어난 공제 20,000,000)", () => {
    const farm = { farmlandReductionApplied: true, farmlandTaxablePortion: 80 * M, farmlandReductionAmount: 1 * M };
    const p1: Case = {
      donor: "father", cur: { d: "2024-06-01", v: 100 * M },
      rows: [
        { d: "2012-01-01", g: 100 * M, tb: 70 * M, tax: 7 * M },
        { d: "2016-01-01", g: 200 * M, tb: 250 * M, tax: 40 * M },
      ],
    };
    const withFarm = (tb: number, tax = 40 * M): FormState => {
      const f = formOf(p1, p1.rows.map((r) => (r.d === "2016-01-01" ? { ...r, tb, tax } : r)));
      f.priorGifts = f.priorGifts.map((p) => (p.giftDate === "2016-01-01" ? { ...p, ...farm } : p));
      return f;
    };
    expectBlocked(withFarm(250 * M), "감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요");
    // ⑤ 250,000,000 − (2억 − ㉯ 8천만) = 130,000,000 · ⑦ 16,000,000 → 과세표준 130,000,000 · 산출 16,000,000
    //   ⑭ = 16,000,000 − 7,000,000 = 9,000,000 → §58② 한도 16,000,000 × 6천만/1.3억 = 7,384,615 → 8,615,385 × 97%
    const r = run(withFarm(130 * M, 16 * M));
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(60 * M);
    expect(r.finalTax).toBe(8_356_924);
    // 경계: 직전 ⑤ = 탈락 1억 + ㉯ 8천만이면 통과 · 1원 넘으면 차단
    expect(run(withFarm(180 * M)).priorGiftCreditDetail?.priorAddedTaxBase).toBe(80 * M);
    expectBlocked(withFarm(180 * M + 1), "감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요");
  });

  /**
   * 리뷰 반영(2026-12-11) — 동시증여 추가 건(simultaneousGiftForms)도 ⑫(`refineGiftTaxInput` → `refineGiftRequiredInputs`)가
   * 같은 술어로 막는다. ⑧ 추가 건 루프에 없으면 UI 통과 ↔ API 400. Pre-Do(수정 전 6ce4b2906): validateStep 0~5 모두 null · ⑫ 거부.
   */
  it("동시증여 추가 건: 774에서 2012-08-15를 뺀 행 → ⑧(3단계)·⑫ 모두 추가 건 경로로 차단", () => {
    const needle = "그 회차 합산기간 안 사전증여 가액 합계보다 큽니다";
    const sub = { ...formOf(C774, C774.rows.filter((r) => r.d !== "2012-08-15")), simultaneousGiftForms: undefined } as GiftSubFormState;
    const form = {
      ...INITIAL_FORM, giftDate: C774.cur.d, donor: "spouse", giftItems: [cash("m", 100 * M)], simultaneousGiftForms: [sub],
    } as FormState;
    expect(validateStep(3, form)).toBe(`동시증여 건 1: ${validateStep(2, formOf(C774, C774.rows.filter((r) => r.d !== "2012-08-15")))}`);
    expect(validateStep(3, form)).toContain(needle);
    const [base, ...rest] = buildSimultaneousGiftInputs(form);
    const parsed = giftSimultaneousRequestSchema.safeParse(JSON.parse(JSON.stringify({ ...base, simultaneousGiftForms: rest })));
    expect(parsed.success).toBe(false);
    expect(
      parsed.error?.issues.some(
        (i) => i.path.join(".") === "simultaneousGiftForms.0.priorGiftsWithin10Years" && i.message.includes(needle),
      ),
    ).toBe(true);
  });

  it("비해당: 사망 합산제외 분기는 종전 비율 그대로 — 차단·echo 없음", () => {
    // 775 사실관계에서 2020-11-15 회차를 모(2022-01-01 사망)의 증여로 바꿈 — 2013 회차는 그대로 탈락
    const form = formOf(C775);
    form.priorGifts = form.priorGifts.map((p) =>
      p.giftDate === "2020-11-15" ? { ...p, donor: "mother" as const, donorDeceasedDate: "2022-01-01" } : p,
    );
    const input = buildGiftTaxInput(form);
    const agg = aggregatePriorGiftsForGift(input.priorGiftsWithin10Years, input.giftDate, input.donor);
    expect(agg.priorRoundHadDeceasedExclusion).toBe(true);
    expect(agg.dropoutPriorAddedTaxBase).toBeUndefined();
    expect(agg.dropoutPriorRoundDeduction).toBeUndefined();
  });
});

describe("[D2208-6] 미적용 안분은 증여재산공제만 나눈다 (서일46014-10913 문언)", () => {
  it("이번 감정평가수수료 500만은 안분하지 않는다 — 교재 사례4 가산 과세표준 570,588,235 불변", () => {
    const base = buildGiftTaxInput(formOf(CBOOK4));
    const agg = aggregatePriorGiftsForGift(base.priorGiftsWithin10Years, base.giftDate, base.donor);
    const fee = 5 * M;
    expect(resolveEffectivePriorAggregation(agg, 970 * M - fee, 420 * M, 0, fee).priorAddedTaxBase).toBe(570_588_235);
    // 수수료를 넘기지 않으면 수수료까지 나눠 뺀 값이 된다
    expect(resolveEffectivePriorAggregation(agg, 970 * M - fee, 420 * M).priorAddedTaxBase).toBe(567_647_058);
  });
});
