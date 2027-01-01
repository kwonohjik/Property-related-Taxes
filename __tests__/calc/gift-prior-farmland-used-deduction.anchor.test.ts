/**
 * anchor — 증여세 사전증여 합산: 감면 농지 회차의 「이미 쓴 공제」·같은 날 공제 안분·만료 회차 대신 쓰는 감면 농지 회차 (2027-01-01 리뷰 2라운드)
 *
 *   - 행으로 구한 쓴 공제가 「10년 내 기사용 공제」를 다 채우지 못하면 묻는다. 물을 근거가 없으면 결과에 알린다.
 *   - 조부모 행 · 「그 회차 전에 이미 쓴 증여재산공제」 칸 · 양도 부담부증여 요청이 같은 세액이다(상증법 §53).
 *   - 같은 날 증여의 공제는 입력 순서가 아니라 가액 비율로 나눈다(상증령 §46①2호).
 *   - 가장 최근 회차가 만료라 감면 농지 회차의 산출세액을 대신 쓸 때도 감면분을 뺀다(조특법 §71⑦ · 상증법 §58①).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const MAN = 10_000;
const TODAY = "2025-06-01";

const row = (
  donor: GiftDonorRelation, giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number, extra: Partial<PriorGift> = {},
): PriorGift => ({
  isHeir: false, giftDate, giftAmount, giftTaxPaid: 0, giftTaxBase, computedTax, donor, roundMarriageBirthDeduction: 0, ...extra,
});
const farm = (taxable: number): Partial<PriorGift> => ({ farmlandReductionApplied: true, farmlandReductionAmount: 1, farmlandTaxablePortion: taxable });

/** 이번 증여 = 아파트(채무 0이면 일반 증여) — 증여세와 양도 요청이 같은 폼을 쓴다 */
const form = (amount: number, priorGifts: PriorGift[], used: number, debt = 0): FormState => {
  const item = debt
    ? {
        id: "apt", category: "real_estate_apartment", name: "아파트", standardPrice: EOK, marketValue: amount + debt, leaseDeposit: 0,
        mortgageAmount: debt, assumedDebtForGift: debt, monthlyRent: 0,
        burdenedGiftTransferTax: {
          acquisitionDate: new Date("2021-01-01"), standardPriceAtAcquisition: EOK, acquisitionMethod: "converted", isOneHousehold: false,
          householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
        },
      }
    : { id: "cash", category: "cash", name: "현금", marketValue: amount };
  return {
    ...INITIAL_FORM, giftDate: TODAY, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [item as unknown as EstateItem],
    priorUsedDeduction: String(used), priorUsedMarriageBirthDeduction: "100000000", priorGifts,
  } as FormState;
};

function layers(f: FormState) {
  const v8 = [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  const z = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  const result = calcGiftTax(parsed.success ? (parsed.data as unknown as typeof input) : input);
  return { v8, z, result, warnings: result.warnings.join("\n") };
}
function anyOrder(amount: number, rows: PriorGift[], used = 0) {
  const a = layers(form(amount, rows, used));
  const b = layers(form(amount, [...rows].reverse(), used));
  expect([b.result.finalTax, b.v8, b.z]).toEqual([a.result.finalTax, a.v8, a.z]);
  return a;
}
function expectPass(x: ReturnType<typeof layers>, finalTax: number) {
  expect([x.v8, x.z, x.result.finalTax]).toEqual([null, [], finalTax]);
}
const ASK = "그 금액을 입력하세요(없었으면 0";
function expectAsked(x: ReturnType<typeof layers>) {
  expect(x.v8).toContain(ASK);
  expect(x.z).toEqual([x.v8]);
}
const NOTE = "감면분이 든 값으로 보고";

describe("행으로 구한 쓴 공제가 「10년 내 기사용 공제」를 다 채우지 못하면 묻는다", () => {
  // 모 2천만 + 조부 3천만(행 없음)이 공제를 다 썼다 — ⑤ 2.7억은 감면분 3천만을 이미 뺀 값
  const mom = row("mother", "2019-03-01", 2000 * MAN, 0, 0, { donorDeceasedDate: "2020-01-01" });
  const dad = (extra: Partial<PriorGift> = {}) => row("father", "2022-03-01", 3 * EOK, 2.7 * EOK, 4400 * MAN, { ...farm(2.7 * EOK), ...extra });

  it("모 2천만 행 + 조부 3천만 미입력 → 차단, 새 칸 5천만이면 조부 행과 같은 19,400,000", () => {
    expectAsked(anyOrder(EOK, [mom, dad()], 5000 * MAN));
    expectPass(anyOrder(EOK, [mom, dad({ roundOtherUsedDeduction: 5000 * MAN })], 5000 * MAN), 19_400_000);
    expectPass(anyOrder(EOK, [mom, row("grandparent", "2020-06-01", 3000 * MAN, 0, 0), dad()], 5000 * MAN), 19_400_000);
  });

  it("합산되지 않은 부 900만 행 + 조부 4,100만 미입력 → 차단, 답하면 19,400,000", () => {
    const small = row("father", "2018-03-01", 900 * MAN, 0, 0);
    const f = (extra: Partial<PriorGift> = {}) => row("father", "2022-03-01", 3 * EOK, 2.59 * EOK, 4180 * MAN, { ...farm(2.59 * EOK), ...extra });
    expectAsked(anyOrder(EOK, [small, f()], 4100 * MAN));
    expectPass(anyOrder(EOK, [small, f({ roundOtherUsedDeduction: 5000 * MAN })], 4100 * MAN), 19_400_000);
    expectPass(anyOrder(EOK, [small, row("grandparent", "2020-06-01", 4100 * MAN, 0, 0), f()], 4100 * MAN), 19_400_000);
  });

  it("뒤 회차가 합산하지 않은 감면 농지 회차도 묻는다", () => {
    const sep = (extra: Partial<PriorGift> = {}) =>
      row("father", "2022-03-01", 5900 * MAN, 900 * MAN, 90 * MAN, { ...farm(900 * MAN), roundPriorTaxCredit: 0, ...extra });
    const latest = row("father", "2023-03-01", 2 * EOK, 2 * EOK, 3000 * MAN, { roundGiftTaxableValue: 2 * EOK });
    expectAsked(anyOrder(EOK, [sep(), latest], 5000 * MAN));
    // 과세표준 3.09억 → 51,800,000 − 30,900,000
    expectPass(anyOrder(EOK, [sep({ roundOtherUsedDeduction: 5000 * MAN }), latest], 5000 * MAN), 20_273_000);
  });
});

describe("물을 근거가 없는 감면 농지 회차 — 결과에 알린다", () => {
  // 조부 2014-03-01 5천만은 이번 증여일 전 10년 밖이라 「10년 내 기사용 공제」가 0이 맞다
  const dad = (extra: Partial<PriorGift> = {}) => row("father", "2022-03-01", 3 * EOK, 2.5 * EOK, 4000 * MAN, { ...farm(2.5 * EOK), ...extra });
  it("기사용 공제 0 — 계산은 19,400,000 그대로 + 안내, 새 칸이나 조부 행을 넣으면 9,700,000 · 안내 없음", () => {
    const x = anyOrder(EOK, [dad()]);
    expectPass(x, 19_400_000);
    expect(x.warnings).toContain(NOTE);
    expect(x.warnings).toContain("그 회차 전에 이미 쓴 증여재산공제");
    for (const rows of [[dad({ roundOtherUsedDeduction: 5000 * MAN })], [row("grandparent", "2014-03-01", 5000 * MAN, 0, 0), dad()]]) {
      const y = anyOrder(EOK, rows);
      expectPass(y, 9_700_000);
      expect(y.warnings).not.toContain(NOTE);
    }
  });
  // 앞 증여가 없었다면 ⑤는 2.5억(감면분이 든 값)이나 2.2억(뺀 값)이어야 한다 — 2.7억은 다른 증여가 공제를 쓴 회차다
  it("⑤가 앞선 사용이 없는 회차의 값과 맞지 않으면 기사용 공제가 0이어도 묻는다", () => {
    const f = (extra: Partial<PriorGift> = {}) => row("father", "2022-03-01", 3 * EOK, 2.7 * EOK, 4400 * MAN, { ...farm(2.7 * EOK), ...extra });
    expectAsked(anyOrder(EOK, [f()]));
    expect(anyOrder(EOK, [f({ roundOtherUsedDeduction: 5000 * MAN })]).v8).toBeNull();
    expect(anyOrder(EOK, [f({ roundOtherUsedDeduction: 0 })]).v8).toBeNull();
  });
  // 기사용 공제 5천만 중 조부 행으로 아는 것은 2천만 — 나머지 3천만이 모두 그 회차 전에 쓰였다면 ⑤ 3.7억은 어느 쪽으로도 맞지 않는다
  it("사양 시료(조부 2천만 · 감면분 2천만 · ⑤ 3.7억)는 52,380,000 그대로 + 안내", () => {
    const rows = [row("grandparent", "2020-03-01", 2000 * MAN, 0, 0), row("father", "2022-03-01", 4 * EOK, 3.7 * EOK, 6400 * MAN, farm(3.8 * EOK))];
    const x = anyOrder(2 * EOK, rows, 5000 * MAN);
    expectPass(x, 52_380_000);
    expect(x.warnings).toContain(NOTE);
  });
  it("감면분이 공제 한도보다 커서 헷갈릴 수 없으면 알리지 않는다", () => {
    const x = anyOrder(EOK, [row("father", "2022-03-01", 3 * EOK, 2.5 * EOK, 4000 * MAN, farm(2 * EOK))]);
    expect(x.v8).toBeNull();
    expect(x.warnings).not.toContain(NOTE);
  });
});

describe("같은 날 증여의 공제는 가액 비율로 나눈다 — 행 순서와 무관", () => {
  const dead = { donorDeceasedDate: "2022-06-01" };
  const D = "2021-03-01";
  const farmPair = [row("father", D, 5.5 * EOK, 3 * EOK, 5000 * MAN, farm(2.5 * EOK)), row("mother", D, EOK, 3 * EOK, 5000 * MAN, dead)];
  const plainPair = [row("father", D, 2.5 * EOK, 3 * EOK, 5000 * MAN), row("mother", D, EOK, 3 * EOK, 5000 * MAN, dead)];
  // 부가 받은 공제 = 5천만 × 2.5억/3.5억 = 35,714,286 → 미공제분 214,285,714 = 과세표준(이번 1천만 · 3천만은 남은 한도 안)
  // 감면 농지는 과세가액에 든 전액으로 나눈다: 5천만 × 5.5억/6.5억 = 42,307,692 → 미공제분 207,692,308 < 2.6억 − 5천만
  it("이번 1천만 · 3천만 — 과세표준 210,000,000(농지) · 214,285,714(현금) / 230,000,000", () => {
    for (const [pair, taxBase] of [[farmPair, 210_000_000], [plainPair, 214_285_714]] as const) {
      const a = anyOrder(1000 * MAN, pair);
      const b = anyOrder(3000 * MAN, pair);
      expect([a.v8, b.v8]).toEqual([null, null]);
      expect([a.result.taxBase, b.result.taxBase]).toEqual([taxBase, 230_000_000]);
    }
  });
  it("조부와 부가 같은 날 증여한 경우도 순서와 무관하다", () => {
    const pair = [row("father", D, 2.5 * EOK, 214_285_714, 32_857_142), row("grandparent", D, EOK, 85_714_286, 8_571_428)];
    expect(anyOrder(1000 * MAN, pair, 14_285_714).result.taxBase).toBe(224_285_714);
  });
});

describe("쓴 공제 — 조부 행 · 새 칸 · 양도 요청이 같다", () => {
  const grandpa = row("grandparent", "2014-03-01", 5000 * MAN, 0, 0);
  const dad = (extra: Partial<PriorGift> = {}) => row("father", "2022-03-01", 3900 * MAN, 4000 * MAN, 400 * MAN, { ...farm(3000 * MAN), ...extra });
  const mom = row("mother", "2019-03-01", 1000 * MAN, 1000 * MAN, 100 * MAN, { donorDeceasedDate: "2024-01-01" });
  const typed = { roundOtherUsedDeduction: 5000 * MAN };

  function transferSide(amount: number, rows: PriorGift[], used = 0) {
    const debt = EOK;
    const f = form(amount, rows, used, debt);
    const body = buildGiftBurdenedTransferBody(f.giftItems[0], f) as { burdenedGiftInfo: unknown };
    const info = burdenedGiftInfoSchema.parse(JSON.parse(JSON.stringify(body.burdenedGiftInfo)));
    return buildBurdenedGiftGiftTax({
      info: info as never, giftDate: new Date(TODAY), giftValuationMax: amount + debt, assumedDebtAmount: debt, gratuitousPortion: amount,
    })!;
  }
  const threeWays = (amount: number, before: PriorGift[], after: PriorGift[] = []) => {
    const withRow = [grandpa, ...before, dad(), ...after];
    const withField = [...before, dad(typed), ...after];
    return [anyOrder(amount, withRow), anyOrder(amount, withField)]
      .map((x) => { expect([x.v8, x.z]).toEqual([null, []]); return { taxBase: x.result.taxBase, finalTax: x.result.finalTax }; })
      .concat([withRow, withField].map((rows) => { const t = transferSide(amount, rows); return { taxBase: t.taxBase, finalTax: t.finalTax }; }));
  };

  it("모 1천만(사망) → 부 농지 회차: 이번 3천만 1,455,000 · 1천만 727,500", () => {
    expect(threeWays(3000 * MAN, [mom])).toEqual(Array(4).fill({ taxBase: 3000 * MAN, finalTax: 1_455_000 }));
    expect(threeWays(1000 * MAN, [mom])).toEqual(Array(4).fill({ taxBase: 3000 * MAN, finalTax: 727_500 }));
  });
  it("감면 농지 회차 뒤에 일반 회차가 있어도 같다", () => {
    const later = row("father", "2023-03-01", 2000 * MAN, 6000 * MAN, 600 * MAN);
    expect(threeWays(1000 * MAN, [{ ...mom, donorDeceasedDate: undefined }], [later])).toEqual(Array(4).fill({ taxBase: 6000 * MAN, finalTax: 0 }));
  });
});

describe("가장 최근 회차가 만료이고 대신 쓰는 회차가 감면 농지", () => {
  const barred = row("father", "2023-03-01", EOK, 3 * EOK, 5000 * MAN, { giftTaxTimeBarred: true });
  const dad = (base: number, tax: number, extra: Partial<PriorGift> = {}) => row("father", "2021-03-01", 3 * EOK, base, tax, { ...farm(2.5 * EOK), ...extra });
  it("감면분이 든 ⑤·⑦이나 뺀 ⑤·⑦이나 38,800,000", () => {
    expectPass(anyOrder(EOK, [dad(2 * EOK, 3000 * MAN), barred]), 38_800_000);
    const x = anyOrder(EOK, [dad(2.5 * EOK, 4000 * MAN), barred]);
    expectPass(x, 38_800_000);
    expect(x.warnings).toMatch(/2021-03-01 감면 농지 회차.*확인 필요/);
  });
  it("쓴 공제를 알 수 없으면 대신 쓰는 회차도 묻는다", () => {
    expectAsked(anyOrder(EOK, [dad(2.5 * EOK, 4000 * MAN), barred], 5000 * MAN));
  });
});
