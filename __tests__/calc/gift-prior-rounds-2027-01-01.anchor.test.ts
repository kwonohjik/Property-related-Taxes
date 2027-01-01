/**
 * anchor — 증여세 사전증여 합산: 사용자 결정 2027-01-01 (할증 안분 · 같은 날 안내 · 감면 농지 회차)
 *
 *   - 세대생략 할증의 기납부 공제도 사망 증여자분을 뺀다 = 그 회차까지의 할증 합계 × 생존분 가액 ÷ 그 회차 합산 가액
 *     (산출세액 안분 — 서일46014-11750 — 과 같은 비율. 할증을 직접 다룬 해석은 찾지 못함 — 확인 필요).
 *   - 같은 날 나눠 적은 과세표준은 막지 않고 알린다.
 *   - 감면 농지 회차의 감면분 이중 차감은 「한도 − 그 회차에 합산되지 않은 직계존속 증여가 이미 쓴 공제」로 가린다(상증법 §53).
 *   - 가장 최근 회차가 감면 농지여도 사망 증여자 합산을 계산한다.
 *   - 뒤 회차가 합산하지 않은 감면 농지 회차의 세액도 공제에 더한다(상증법 §58①).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { burdenedGiftPriorGifts } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const MAN = 10_000;
const cash = (v: number): EstateItem => ({ id: "cash", category: "cash", name: "현금", marketValue: v }) as EstateItem;

const row = (
  donor: GiftDonorRelation,
  giftDate: string,
  giftAmount: number,
  giftTaxBase: number | undefined,
  computedTax: number | undefined,
  extra: Partial<PriorGift> = {},
): PriorGift => ({
  isHeir: false, giftDate, giftAmount, giftTaxPaid: 0, giftTaxBase, computedTax, donor, roundMarriageBirthDeduction: 0, ...extra,
});
/** 감면 농지가 든 행 — ㉯ = 과세부분 */
const farm = (taxable: number, reduction = 1): Partial<PriorGift> => ({
  farmlandReductionApplied: true, farmlandReductionAmount: reduction, farmlandTaxablePortion: taxable,
});

const form = (giftDate: string, donor: GiftDonorRelation, amount: number, priorGifts: PriorGift[], extra: Partial<FormState> = {}): FormState =>
  ({
    ...INITIAL_FORM, giftDate, donor, donorRelation: "lineal_ascendant_adult", giftItems: [cash(amount)],
    priorUsedDeduction: "0", priorUsedMarriageBirthDeduction: "100000000", priorGifts, ...extra,
  }) as FormState;

function layers(f: FormState) {
  const v8 = [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  const z = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  // 서버는 Zod를 거친 입력으로 계산한다 — 새 칸이 지워지면 여기서 갈린다
  const result = calcGiftTax(parsed.success ? (parsed.data as unknown as typeof input) : input);
  return { v8, z, result };
}
/** 모든 행 순서에서 결과가 같은지 보고 하나를 돌려준다 */
function anyOrder(f: FormState) {
  const a = layers(f);
  const b = layers({ ...f, priorGifts: [...f.priorGifts].reverse() });
  expect([b.result.finalTax, Boolean(b.v8), b.z.length > 0]).toEqual([a.result.finalTax, Boolean(a.v8), a.z.length > 0]);
  return a;
}
function expectPass(x: ReturnType<typeof layers>, finalTax: number) {
  expect([x.v8, x.z]).toEqual([null, []]);
  expect(x.result.finalTax).toBe(finalTax);
}

describe("세대생략 할증 — 종전 할증세액에서 사망 증여자분을 뺀다", () => {
  const gp = (date: string, amount: number, base: number, tax: number, surcharge: number, extra: Partial<PriorGift> = {}) =>
    row("grandparent", date, amount, base, tax, { wasGenerationSkip: true, additionalGenerationSkipSurcharge: surcharge, sameDonorAsCurrent: true, ...extra });
  const dead = { donorDeceasedDate: "2024-01-01" };
  const run = (rows: PriorGift[], date = "2025-06-01", extra: Partial<FormState> = {}) => anyOrder(form(date, "grandparent", EOK, rows, extra));
  const D = "2023-03-01";
  const sameDay = (a: number, b: number) => [
    gp(D, EOK, 2.5 * EOK, 40_000_000, a, dead),
    gp(D, 2 * EOK, 2.5 * EOK, 40_000_000, b),
  ];

  // 3억 − 5천만 → 4,000만 − 26,666,666 · 할증 1,200만 − 1,200만 × 2/3 → 17,333,334 × 97%
  it("같은 날 사망 1억 + 생존 2억 — 할증 합계를 어느 행에 적어도 16,813,334", () => {
    for (const rows of [sameDay(1200 * MAN, 0), sameDay(0, 1200 * MAN)]) {
      const x = run(rows);
      expectPass(x, 16_813_334);
      expect(x.result.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(8_000_000);
      expect(x.result.generationSkipSurchargeDetail?.priorSurchargeShare).toEqual({ total: 12_000_000, living: 2 * EOK, denominator: 3 * EOK });
      expect(x.result.warnings.join()).toMatch(/할증.*확인 필요/);
    }
  });

  it("같은 날 두 행 이상에 할증이 있으면 사망 행이 있어도 차단한다", () => {
    for (const rows of [sameDay(1200 * MAN, 1200 * MAN), sameDay(400 * MAN, 800 * MAN)]) {
      const x = run(rows);
      expect(x.v8).toContain("추가 할증세액 ⑫가 두 행 이상");
      expect(x.v8).not.toContain("사망해 합산에서 빠지는 증여자의 행이 아닌 곳에");
      expect(x.z).toEqual([x.v8]);
    }
  });

  it("사망분이 하루 먼저(할증 150만) + 생존분 다음 날(1,050만) → 16,813,334", () => {
    expectPass(
      run([gp("2023-03-01", EOK, 5000 * MAN, 500 * MAN, 150 * MAN, dead), gp("2023-03-02", 2 * EOK, 2.5 * EOK, 40_000_000, 1050 * MAN)]),
      16_813_334,
    );
  });

  // (600만 + 1,200만) × 3억/4억 = 1,350만 · 할증 1,800만 − 1,350만 · 6,000만 − 4,500만
  it("2021 생존 2억(600만) + 2023 같은 날 사망 1억 · 생존 1억(1,200만) → 18,915,000", () => {
    const older = gp("2021-03-01", 2 * EOK, 1.5 * EOK, 20_000_000, 600 * MAN);
    for (const [a, b] of [[1200 * MAN, 0], [0, 1200 * MAN]]) {
      const x = run([older, gp(D, EOK, 3.5 * EOK, 60_000_000, a, dead), gp(D, EOK, 3.5 * EOK, 60_000_000, b)]);
      expectPass(x, 18_915_000);
      expect(x.result.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(13_500_000);
    }
  });

  it("[대조군] 사망자가 없으면 종전대로 합계 전액", () => {
    const x = run([gp(D, EOK, 2.5 * EOK, 40_000_000, 1200 * MAN), gp(D, 2 * EOK, 2.5 * EOK, 40_000_000, 0)]);
    expectPass(x, 25_220_000);
    expect(x.result.generationSkipSurchargeDetail?.priorSurchargeShare).toBeUndefined();
  });

  it("[대조군] 2016.2.5. 전 증여는 안분한 금액과 한도 중 작은 금액", () => {
    const old = (a: number, b: number) =>
      [gp("2013-03-01", EOK, 2.5 * EOK, 40_000_000, a, { donorDeceasedDate: "2014-01-01" }), gp("2013-03-01", 2 * EOK, 2.5 * EOK, 40_000_000, b)];
    const finals = [old(1200 * MAN, 0), old(0, 1200 * MAN)].map((rows) => run(rows, "2016-01-10").result.generationSkipSurchargeDetail!.priorSurchargeCredit);
    expect(finals[0]).toBe(finals[1]);
  });

  /** 회차마다 앱이 계산한 ⑤·⑦·⑫를 이어 쓰면, 사망자가 없는 다음 증여의 종전 할증은 그 회차 할증 ⑧과 같아야 한다 */
  it("앞 회차가 이미 안분한 뒤의 회차 — 종전 할증 = 직전 회차 할증 ⑧", () => {
    const d2022 = { donorDeceasedDate: "2022-01-01" };
    const r1 = gp("2019-03-01", EOK, 5000 * MAN, 500 * MAN, 150 * MAN, d2022);
    const r2 = gp("2021-03-01", 2 * EOK, 2.5 * EOK, 40_000_000, 1050 * MAN);
    const third = layers(form("2023-03-01", "grandparent", EOK, [r1, r2])).result;
    const r3 = gp("2023-03-01", EOK, third.taxBase, third.computedTax, third.additionalGenerationSkipSurcharge!);
    const x = run([r1, r2, r3]);
    expect(x.v8).toBeNull();
    expect(x.result.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(third.generationSkipSurchargeDetail!.surchargeBase);
  });

  // 만료 회차의 ⑦은 공제하지 않고 만료 안 된 가장 최근 회차의 ⑦을 쓴다(§58① 단서) — 할증도 그 회차 기준이다. 둘 다 50,440,000
  it("가장 최근 회차가 만료 — 할증도 산출세액과 같은 회차만 공제한다", () => {
    const barred = { giftTaxTimeBarred: true };
    const barredNote = (x: ReturnType<typeof layers>) => x.result.breakdown.find((s) => s.label.startsWith("⑨ 누적 기할증"))?.note;
    const a = run([gp("2021-03-01", EOK, 5000 * MAN, 500 * MAN, 150 * MAN, dead), gp(D, 2 * EOK, 2.5 * EOK, 40_000_000, 1050 * MAN, barred)]);
    expectPass(a, 50_440_000);
    expect(a.result.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(0);
    expect(barredNote(a)).toContain("⑫ 10,500,000원");
    const older = gp("2021-03-01", 2 * EOK, 1.5 * EOK, 20_000_000, 600 * MAN);
    for (const [p, q] of [[1200 * MAN, 0], [0, 1200 * MAN]]) {
      const b = run([older, gp(D, EOK, 3.5 * EOK, 60_000_000, p, { ...dead, ...barred }), gp(D, EOK, 3.5 * EOK, 60_000_000, q, barred)]);
      expectPass(b, 50_440_000);
      expect(b.result.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(6_000_000);
      expect(b.result.generationSkipSurchargeDetail?.priorSurchargeShare).toBeUndefined();
      expect(barredNote(b)).toContain("⑫ 12,000,000원");
    }
  });

  // 2016 회차 4,050만 × 생존 4억/7억 = 23,142,857 + 2023 회차 500만 — 2021 회차는 만료
  it("앞 회차가 만료라 그 전 회차로 이어진 할증도 사망분을 뺀 금액이다", () => {
    const x = run([
      gp("2016-03-01", 3 * EOK, 6.5 * EOK, 135_000_000, 4050 * MAN, { donorDeceasedDate: "2020-01-01" }),
      gp("2016-03-01", 4 * EOK, 6.5 * EOK, 135_000_000, 0),
      gp("2021-03-01", EOK, 5 * EOK, 90_000_000, 400 * MAN, { giftTaxTimeBarred: true }),
      gp(D, EOK, 6 * EOK, 120_000_000, 500 * MAN),
    ]);
    expect([x.v8, x.z]).toEqual([null, []]);
    expect(x.result.generationSkipSurchargeDetail?.priorSurchargeCredit).toBe(28_142_857);
  });
});

describe("같은 날 나눠 적은 것으로 보이는 과세표준 — 막지 않고 알린다", () => {
  const D = "2024-03-01";
  const NOTICE = "그 날 합계를 적었는지";
  const run = (base: number, tax: number, extra: Partial<PriorGift> = {}) =>
    anyOrder(form("2025-06-01", "father", EOK, [row("father", D, 2 * EOK, base, tax, extra), row("father", D, 2 * EOK, base, tax)]));

  it("합계(3.5억) → 안내 없음 · 19,400,000", () => {
    const x = run(3.5 * EOK, 60_000_000);
    expectPass(x, 19_400_000);
    expect(x.result.warnings.join()).not.toContain(NOTICE);
  });

  it("반씩(1.75억) → 계산은 그대로 53,350,000 · 안내", () => {
    const x = run(1.75 * EOK, 25_000_000);
    expectPass(x, 53_350_000);
    expect(x.result.warnings.join()).toContain(NOTICE);
  });

  it("혼인·출산 공제는 그 회차 입력값만 뺀다 — 1억 + 1억을 7,500만씩 적으면 안내", () => {
    const rows = (mb: number) => [
      row("father", D, EOK, 7500 * MAN, 750 * MAN, { roundMarriageBirthDeduction: mb }),
      row("father", D, EOK, 7500 * MAN, 750 * MAN),
    ];
    const at = (mb: number) => layers(form("2025-06-01", "father", EOK, rows(mb))).result.warnings.join();
    expect(at(0)).toContain(NOTICE);
    expect(at(EOK)).not.toContain(NOTICE);
  });

  it("감면 농지는 감면분을 뺀 가액으로 본다 — ㉯ 0 + 현금 2억에 ⑤ 1.5억이면 안내 없음", () => {
    const rows = [row("father", D, 3 * EOK, 1.5 * EOK, 20_000_000, farm(0)), row("father", D, 2 * EOK, 1.5 * EOK, 20_000_000)];
    expect(anyOrder(form("2025-06-01", "father", EOK, rows)).result.warnings.join()).not.toContain(NOTICE);
  });
});

describe("감면 농지 회차 — 앞선 직계존속 증여가 쓴 공제를 빼고 비교한다", () => {
  const grandpa = (amount: number, base: number | undefined, extra: Partial<PriorGift> = {}) =>
    row("grandparent", "2020-03-01", amount, base, base === undefined ? undefined : 0, extra);
  const run = (rows: PriorGift[], amount = EOK, date = "2025-06-01", extra: Partial<FormState> = {}) =>
    anyOrder(form(date, "father", amount, rows, { priorUsedDeduction: "50000000", ...extra }));

  // 이번 3.5억(공제 0) 6,000만 − ⑦(2.5억) 4,000만 = 2,000만 × 97%
  it("조부 5천만 → 농지 5천만 + 현금 2.5억 → 이번 1억: ⑤ 2.5억·3억 모두 19,400,000", () => {
    for (const [base, tax] of [[2.5 * EOK, 40_000_000], [3 * EOK, 50_000_000]]) {
      expectPass(run([grandpa(5000 * MAN, 0), row("father", "2022-03-01", 3 * EOK, base, tax, farm(2.5 * EOK))]), 19_400_000);
      const two = { giftTaxBase: base, computedTax: tax };
      expectPass(
        run([grandpa(5000 * MAN, 0), row("father", "2022-03-01", 5000 * MAN, base, tax, farm(0)), { ...row("father", "2022-03-01", 2.5 * EOK, base, tax), ...two }]),
        19_400_000,
      );
    }
  });

  it("혼인 회차 — 감면분 3천만·5천만, 뺀 값·안 뺀 값 모두 19,400,000", () => {
    for (const red of [3000 * MAN, 5000 * MAN]) {
      const gross = 3 * EOK;
      for (const base of [gross - EOK - red, gross - EOK]) {
        const tax = base <= EOK ? base / 10 : base * 0.2 - 10_000_000;
        const r = row("father", "2024-03-01", gross, base, tax, { ...farm(gross - red), roundMarriageBirthDeduction: EOK });
        expectPass(run([grandpa(5000 * MAN, 0), r]), 19_400_000);
      }
    }
  });

  it("조부 2천만 · 농지 2천만 + 현금 3.8억 · 이번 2억: 두 입력 모두 52,380,000", () => {
    for (const [base, tax] of [[3.5 * EOK, 60_000_000], [3.7 * EOK, 64_000_000]]) {
      const rows = [grandpa(2000 * MAN, 0), row("father", "2022-03-01", 4 * EOK, base, tax, farm(3.8 * EOK))];
      expectPass(run(rows, 2 * EOK), 52_380_000);
      // 「10년 내 기사용 공제」가 조부 2천만뿐이면 5.8억 − 3천만 → 105,000,000 − 60,000,000
      expectPass(run(rows, 2 * EOK, "2025-06-01", { priorUsedDeduction: "20000000" }), 43_650_000);
    }
  });

  const ASK = "이미 쓴 증여재산공제";
  const f3 = (extra: Partial<PriorGift> = {}) => row("father", "2022-03-01", 3 * EOK, 2.5 * EOK, 40_000_000, { ...farm(2.5 * EOK), ...extra });

  it("조부 행의 과세표준이 비어 쓴 공제를 알 수 없으면 묻고, 입력하면 풀린다", () => {
    const blocked = run([grandpa(5000 * MAN, undefined), f3()]);
    expect(blocked.v8).toContain(ASK);
    expect(blocked.z).toEqual([blocked.v8]);
    expectPass(run([grandpa(5000 * MAN, undefined), f3({ roundOtherUsedDeduction: 5000 * MAN })]), 19_400_000);
  });

  it("조부 행 없이 「10년 내 기사용 공제」만 있으면 묻는다 — 그 칸 값을 대신 쓰지 않는다", () => {
    const blocked = run([f3()]);
    expect(blocked.v8).toContain(ASK);
    expect(blocked.z).toEqual([blocked.v8]);
    expectPass(run([f3({ roundOtherUsedDeduction: 5000 * MAN })]), 19_400_000);
    // 0이면 ⑤ 2.5억은 감면분을 아직 안 뺀 값 — ⑤ 2억 · 3,000만
    expectPass(run([f3({ roundOtherUsedDeduction: 0 })]), 29_100_000);
  });

  it("[대조군] 앞선 사용이 없으면 종전대로 — 안 뺀 값만 한 번 뺀다", () => {
    const x = run([f3()], EOK, "2025-06-01", { priorUsedDeduction: "0" });
    expectPass(x, 19_400_000);
  });

  it("㉯를 비운 단독 농지 회차도 남은 공제로 판정한다", () => {
    // 농지 10억 · 공제 0 → ⑤ 10억 ⑦ 2.4억 감면 1억 → 감면받은 가액 416,666,666 · ㉯ 583,333,334
    const blank = { farmlandReductionApplied: true, farmlandReductionAmount: EOK };
    const a = run([grandpa(5000 * MAN, 0), row("father", "2022-03-01", 10 * EOK, 10 * EOK, 2.4 * EOK, blank)]);
    const b = run([grandpa(5000 * MAN, 0), row("father", "2022-03-01", 10 * EOK, 10 * EOK, 2.4 * EOK, { ...blank, farmlandTaxablePortion: 583_333_334 })]);
    expect([a.v8, b.v8]).toEqual([null, null]);
    expect(a.result.finalTax).toBe(b.result.finalTax);
  });

  /** 농지 5천만 + 현금 2.5억을 두 행으로 */
  const split = (base: number, tax: number, extra: Partial<PriorGift> = {}) => [
    row("father", "2022-03-01", 5000 * MAN, base, tax, { ...farm(0), ...extra }),
    row("father", "2022-03-01", 2.5 * EOK, base, tax),
  ];

  it("조부 행 없이 「10년 내 기사용 공제」만 있으면 두 행으로 나눠 넣어도 · 공제를 쓰지 않은 사망한 모의 뒤 증여가 있어도 묻는다", () => {
    const used = { roundOtherUsedDeduction: 5000 * MAN };
    // 모 2023(그 뒤 사망) — 부의 회차를 합산한 누적 ⑤ 3.5억이라 쓴 공제가 없다
    const momLater = row("mother", "2023-03-01", EOK, 3.5 * EOK, 60_000_000, { donorDeceasedDate: "2024-01-01" });
    for (const [blank, answered] of [
      [split(2.5 * EOK, 40_000_000), split(2.5 * EOK, 40_000_000, used)],
      [[f3(), momLater], [f3(used), momLater]],
    ]) {
      const blocked = run(blank);
      expect(blocked.v8).toContain(ASK);
      expect(blocked.z).toEqual([blocked.v8]);
      expectPass(run(answered), 19_400_000);
    }
  });

  it("[대조군] 뒤 조부 증여가 기사용 공제를 다 설명하면 묻지 않는다", () => {
    const later = row("grandparent", "2023-03-01", 5000 * MAN, 0, 0);
    expectPass(run([f3(), later]), 29_100_000);
    expect(run([f3(), { ...later, giftAmount: 2000 * MAN }]).v8).toContain(ASK);
  });

  // 부 2017 496만은 1천만원 미만이라 2024 회차에 합산되지 않았다 — 그 증여가 쓴 공제만 뺀다
  it("합산되지 않은 앞 행이 있는 혼인 회차 — 쓴 공제를 비우거나 맞게 적으면 통과", () => {
    const small = row("father", "2017-03-01", 496 * MAN, 0, 0);
    const f = (extra: Partial<PriorGift> = {}) =>
      row("father", "2024-03-01", 35_150 * MAN, 15_646 * MAN, 21_292_000, { ...farm(30_150 * MAN), roundMarriageBirthDeduction: EOK, ...extra });
    expectPass(run([small, f()], EOK, "2025-06-01", { priorUsedDeduction: "0" }), 19_400_000);
    expectPass(run([small, f({ roundOtherUsedDeduction: 496 * MAN })], EOK, "2025-06-01", { priorUsedDeduction: "0" }), 19_400_000);
    const wrong = run([small, f({ roundOtherUsedDeduction: 1000 * MAN })], EOK, "2025-06-01", { priorUsedDeduction: "0" });
    expect(wrong.v8).toContain("그 회차 전에 이미 쓴 증여재산공제");
  });

  // 3억 − 5천만 + 이번 1천만 · 3천만 — 그 회차 미공제분은 감면분을 뺀 ⑤ 기준
  it("이번 증여가 작아도 한 행·두 행, 감면분을 뺀 ⑤·안 뺀 ⑤가 같다", () => {
    for (const [amount, tax] of [[1000 * MAN, 1_940_000], [3000 * MAN, 5_820_000]]) {
      for (const [base, t] of [[2.5 * EOK, 40_000_000], [2 * EOK, 30_000_000]]) {
        const none = { priorUsedDeduction: "0" };
        expectPass(run(split(base, t), amount, "2025-06-01", none), tax);
        expectPass(run([f3({ giftTaxBase: base, computedTax: t })], amount, "2025-06-01", none), tax);
      }
    }
  });
});

describe("가장 최근 회차가 감면 농지 — 사망 증여자 합산", () => {
  const mom = row("mother", "2019-03-01", 5 * EOK, 4.5 * EOK, 80_000_000, { donorDeceasedDate: "2024-01-01" });
  const run = (r: PriorGift, amount: number) => anyOrder(form("2025-06-01", "father", amount, [mom, r], { priorUsedDeduction: "50000000" }));
  const RAW = "감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요";

  it("부 농지 10억 → 이번 1억: 감면분을 뺀 값 21,878,103 · 신고서 값은 차단", () => {
    const f = (base: number, tax: number) => row("father", "2021-03-01", 10 * EOK, base, tax, farm(705_882_353, EOK));
    const x = run(f(1_155_882_353, 302_352_941), EOK);
    expectPass(x, 21_878_103);
    expect(x.result.warnings.join()).toMatch(/감면.*사망.*확인 필요/);
    expect(run(f(1_450_000_000, 420_000_000), EOK).v8).toContain(RAW);
  });

  it("부 농지 4천만 + 현금 10억 → 이번 10억: 345,672,728 · 신고서 값(감면분 ≤ 공제)도 차단", () => {
    const f = (base: number, tax: number) => row("father", "2021-03-01", 1_040_000_000, base, tax, farm(10 * EOK));
    expectPass(run(f(1_450_000_000, 420_000_000), 10 * EOK), 345_672_728);
    const raw = run(f(1_490_000_000, 436_000_000), 10 * EOK);
    expect(raw.v8).toContain(RAW);
    expect(raw.z).toEqual([raw.v8]);
  });

  // 가액 비율은 농지가액 전액 기준 — 전액 감면 행(㉯ 0)으로 나눠 넣어도 분자·분모에 든다
  it("농지와 현금을 두 행으로 나눠 넣어도 345,672,728", () => {
    const at = (base: number, tax: number) => [
      row("father", "2021-03-01", 4000 * MAN, base, tax, farm(0)),
      row("father", "2021-03-01", 10 * EOK, base, tax),
    ];
    const two = (base: number, tax: number) => anyOrder(form("2025-06-01", "father", 10 * EOK, [mom, ...at(base, tax)], { priorUsedDeduction: "50000000" }));
    expectPass(two(1_450_000_000, 420_000_000), 345_672_728);
    expect(two(1_490_000_000, 436_000_000).v8).toContain(RAW);
  });

  it("감정평가수수료 500만원을 뺀 신고서 값도 차단한다 — 감면분을 뺀 14.45억은 346,982,858", () => {
    const f = (base: number, tax: number, extra: Partial<PriorGift> = {}) => row("father", "2021-03-01", 1_040_000_000, base, tax, { ...farm(10 * EOK), ...extra });
    const raw = run(f(1_485_000_000, 434_000_000), 10 * EOK);
    expect(raw.v8).toContain(RAW);
    expect(raw.z).toEqual([raw.v8]);
    // 산출세액이 세율과 꼭 맞지 않아도 과세표준으로 가린다
    expect(run(f(1_485_000_000, 433_999_990), 10 * EOK).v8).toContain(RAW);
    expectPass(run(f(1_445_000_000, 418_000_000), 10 * EOK), 346_982_858);
  });

  it("[대조군] 가장 최근 회차가 감면세액 0원 농지(5년 한도 소진)면 종전대로 22,675,326", () => {
    const rows = [
      mom,
      row("father", "2021-03-01", 10 * EOK, 14.5 * EOK, 4.2 * EOK, farm(705_882_353, EOK)),
      row("father", "2022-03-01", EOK, 1_255_882_353, 342_352_941),
    ];
    expectPass(anyOrder(form("2025-06-01", "father", EOK, rows, { priorUsedDeduction: "50000000" })), 22_675_326);
  });

  it("같은 날 사망한 모의 현금과 생존한 부의 감면 농지 — 감면분을 뺀 값이면 계산하고, 사망한 쪽이 감면 농지면 막는다", () => {
    const D = "2022-03-01";
    const pair = (fatherFarm: boolean): PriorGift[] => [
      // 모 1억 + 부 3억(㉯ 2억) − 5천만 − 감면분 1억 = 2.5억 → 40,000,000
      row("mother", D, EOK, 2.5 * EOK, 40_000_000, { donorDeceasedDate: "2024-01-01", ...(fatherFarm ? {} : farm(0)) }),
      row("father", D, 3 * EOK, 2.5 * EOK, 40_000_000, fatherFarm ? farm(2 * EOK) : {}),
    ];
    const run2 = (list: PriorGift[]) => anyOrder(form("2025-06-01", "father", EOK, list, { priorUsedDeduction: "0" }));
    // 2억 + 1억 − 5천만 = 2.5억 → 40,000,000 · 안분 40,000,000 × 3억/4억 = 30,000,000이나 §58② 한도 40,000,000 × 2억/3억 = 26,666,666
    expectPass(run2(pair(true)), 12_933_334);
    expect(run2(pair(false)).v8).toContain("그 증여자가 준 감면받은 농지가 들어 있어");
  });

  it("[대조군] 사망한 증여자의 행이 감면 농지면 계속 막는다", () => {
    const deadFarm = { ...mom, ...farm(3 * EOK) };
    const f = row("father", "2021-03-01", 10.4 * EOK, 12.5 * EOK, 3.4 * EOK, farm(10 * EOK));
    expect(layers(form("2025-06-01", "father", EOK, [deadFarm, f], { priorUsedDeduction: "50000000" })).v8).toContain("지원하지 않습니다");
  });
});

describe("뒤 회차가 합산하지 않은 감면 농지 회차의 세액", () => {
  const grandpa = row("grandparent", "2020-03-01", 5000 * MAN, 0, 0);
  const latest = (extra: Partial<PriorGift> = {}) =>
    row("father", "2023-03-01", 2 * EOK, 2 * EOK, 30_000_000, { roundGiftTaxableValue: 2 * EOK, ...extra });
  const one = (base: number, tax: number, extra: Partial<PriorGift> = {}) =>
    row("father", "2022-03-01", 3 * EOK, base, tax, { ...farm(900 * MAN), roundPriorTaxCredit: 0, ...extra });
  const run = (rows: PriorGift[], extra: Partial<FormState> = {}) =>
    anyOrder(form("2025-06-01", "father", EOK, rows, { priorUsedDeduction: "50000000", ...extra }));

  // 과세표준 3.09억 → 51,800,000 − (3,000만 + 90만) = 20,900,000 × 97%
  it("조부 5천만 → 농지 2.91억 + 현금 900만 → 2억 → 이번 1억: 20,273,000", () => {
    expectPass(run([grandpa, one(3 * EOK, 50_000_000), latest()]), 20_273_000);
    expectPass(run([grandpa, one(900 * MAN, 90 * MAN), latest()]), 20_273_000);
    const split = [
      row("father", "2022-03-01", 2.91 * EOK, 3 * EOK, 50_000_000, { ...farm(0), roundPriorTaxCredit: 0 }),
      row("father", "2022-03-01", 900 * MAN, 3 * EOK, 50_000_000, { roundPriorTaxCredit: 0 }),
    ];
    const x = run([grandpa, ...split, latest()]);
    expectPass(x, 20_273_000);
    expect(x.result.creditDetail.giftTaxCredit).toBe(30_900_000);
    expect(x.result.warnings.join()).toMatch(/감면 농지 회차.*확인 필요/);
  });

  it("과세가액·그 회차 납부세액공제가 비면 일반 증여처럼 묻는다", () => {
    expect(run([grandpa, one(3 * EOK, 50_000_000), latest({ roundGiftTaxableValue: undefined })]).v8).toContain("그 회차 증여세 과세가액");
    expect(run([grandpa, one(3 * EOK, 50_000_000, { roundPriorTaxCredit: undefined }), latest()]).v8).toContain("그 회차 납부세액공제");
  });

  it("그 회차 세액이 0원이면 아무것도 묻지 않는다(공제를 그 농지 회차가 쓴 경우) — 21,146,000", () => {
    const x = run(
      [one(2.5 * EOK, 40_000_000, { roundPriorTaxCredit: undefined }), latest({ roundGiftTaxableValue: undefined })],
    );
    expectPass(x, 21_146_000);
  });

  it("감면분을 뺄 수 없는 ⑤면 ⑤·⑦을 입력하게 한다", () => {
    const x = run([grandpa, one(2.95 * EOK, 49_000_000), latest()]);
    expect(x.v8).toContain("감면분을 뺀");
    expect(x.z).toEqual([x.v8]);
  });
});

describe("같은 날 행의 「그 회차 증여세 과세가액」이 다르면 읽지 않는다", () => {
  // 2018-05-01 부(그 뒤 사망)·모 — 합산 여부에 따라 사망 안분 비율에 2016 회차가 들어가고 빠진다
  const rows = (fatherValue: number, motherValue: number) => [
    row("father", "2016-08-01", 990 * MAN, 990 * MAN, 99 * MAN, { giftTaxTimeBarred: true }),
    row("father", "2018-05-01", 5000 * MAN, 5000 * MAN, 500 * MAN, { roundGiftTaxableValue: fatherValue, donorDeceasedDate: "2024-01-01" }),
    row("mother", "2018-05-01", 5000 * MAN, 5000 * MAN, 500 * MAN, { roundGiftTaxableValue: motherValue }),
  ];
  it("2016 회차 만료로 칸이 숨어도 행 순서·어느 행의 값인지로 세액이 갈리지 않는다", () => {
    for (const list of [rows(EOK, 20 * EOK), rows(20 * EOK, EOK)]) {
      const x = anyOrder(form("2025-06-01", "mother", 1000 * MAN, list, { priorUsedDeduction: "50000000" }));
      expectPass(x, 4_355_300);
    }
  });
});

describe("값이 이어지는 경로 — 이력 불러오기 · 양도 부담부증여", () => {
  const farmItem = { id: "f", category: "real_estate_land", name: "농지", marketValue: 10 * EOK, isFarmlandGiftReduction: true } as unknown as EstateItem;
  const history = (priorUsedDeduction: string) => {
    const f = { ...form("2022-03-01", "father", EOK, []), giftItems: [farmItem], priorUsedDeduction } as FormState;
    const record = {
      id: "H", taxType: "gift", clientId: null, title: "H", createdAt: "2026-01-01T00:00:00Z",
      inputData: JSON.parse(JSON.stringify(f)), resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(f)))),
    } as unknown as CalculationRecord;
    return filterPriorGiftCandidates([record], "2025-06-01", null, [], "father").candidates.flatMap((c) => candidateToPriorGifts(c));
  };

  it("감면 농지 이력은 그 회차의 「10년 내 기사용 공제」를 옮겨 감면분을 한 번만 뺀다", () => {
    const [loaded] = history("50000000");
    expect([loaded.giftTaxBase, loaded.roundOtherUsedDeduction]).toEqual([10 * EOK, 5000 * MAN]);
    expect(history("")[0].roundOtherUsedDeduction).toBe(0);
    // ⑤ 10억 − 감면분 416,666,666 = ㉯ 583,333,334 전부 → 이번 1억은 30% 구간 30,000,000 × 97%
    const x = layers(form("2025-06-01", "father", EOK, [loaded], { priorUsedDeduction: "50000000" }));
    expectPass(x, 29_100_000);
  });

  it("양도 부담부증여 요청에는 조부 행이 없으므로 그 행에서 구한 공제를 값으로 싣는다", () => {
    const rows = [row("grandparent", "2020-03-01", 5000 * MAN, 0, 0), row("father", "2022-03-01", 3 * EOK, 2.5 * EOK, 40_000_000, farm(2.5 * EOK))];
    const { info } = burdened(rows, "50000000");
    expect(info.priorGiftsWithin10Years).toHaveLength(1);
    const agg = aggregatePriorGiftsForGift(burdenedGiftPriorGifts(info as never), "2025-06-01", "father");
    // 주 건과 같이 ⑤ 2.5억은 감면분을 이미 뺀 값 — 다시 빼지 않는다
    expect([agg.farmlandRoundBasis, agg.priorAddedTaxBase, agg.totalComputedTax]).toEqual([undefined, 2.5 * EOK, 40_000_000]);
  });

  // 496만은 합산되지 않아(1천만원 미만) 그 공제만 2022 회차 한도에서 빠진다
  it("합산되지 않은 앞 행이 있으면 증여세와 양도 쪽 증여세가 같다 — 63,676,620", () => {
    const rows = [
      row("father", "2017-03-01", 496 * MAN, 0, 0),
      row("father", "2022-03-01", 35_150 * MAN, 30_646 * MAN, 51_292_000, farm(30_150 * MAN)),
    ];
    const { f, info } = burdened(rows, "0");
    expectPass(layers(f), 63_676_620);
    expect(info.priorGiftsWithin10Years!.map((p) => p.roundOtherUsedDeduction)).toEqual([undefined, 496 * MAN]);
    const side = buildBurdenedGiftGiftTax({
      info: info as never, giftDate: new Date("2025-06-01"), giftValuationMax: 5 * EOK, assumedDebtAmount: 2 * EOK, gratuitousPortion: 3 * EOK,
    });
    expect([side!.priorGiftCredit, side!.finalTax]).toEqual([41_292_000, 63_676_620]);
  });

  function burdened(rows: PriorGift[], priorUsedDeduction: string) {
    const apt = {
      id: "apt-1", category: "real_estate_apartment", name: "아파트", standardPrice: 4 * EOK, marketValue: 5 * EOK, leaseDeposit: 0,
      mortgageAmount: 2 * EOK, assumedDebtForGift: 2 * EOK, monthlyRent: 0,
      burdenedGiftTransferTax: {
        acquisitionDate: new Date("2021-01-01"), standardPriceAtAcquisition: EOK, acquisitionMethod: "converted", isOneHousehold: false,
        householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
      },
    } as unknown as EstateItem;
    const f = { ...form("2025-06-01", "father", EOK, rows), giftItems: [apt], priorUsedDeduction } as FormState;
    const body = buildGiftBurdenedTransferBody(apt, f) as { burdenedGiftInfo: unknown };
    return { f, info: burdenedGiftInfoSchema.parse(JSON.parse(JSON.stringify(body.burdenedGiftInfo))) };
  }
});
