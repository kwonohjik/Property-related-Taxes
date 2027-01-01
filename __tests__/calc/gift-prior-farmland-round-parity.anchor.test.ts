/**
 * anchor — 증여세 사전증여 합산: 회차마다 받은 공제를 한 기준으로 구한다 (2027-01-01 리뷰)
 *
 *   - 감면 농지 회차가 쓴 공제는 조부모 행 · 「그 회차 전에 이미 쓴 증여재산공제」 칸 · 양도 부담부증여 요청이 같은 세액이다(상증법 §53).
 *   - 그 회차에 합산된 앞 증여가 실제로 받은 공제(⑤가 드러낸다)를 먼저 빼고 남은 몫을 감면 농지 회차에 준다.
 *   - 같은 날 부·조부 증여의 안분(상증령 §46①2호)은 한 번만 한다.
 *   - 뒤 감면 농지 회차의 감면분은 「10년 내 기사용 공제」로 설명된 금액이 아니다.
 *   - 합산기간이 지난 앞 회차가 섞여도 감면분이 든 과세표준은 한 행·두 행 모두 막는다(조특법 §71⑦ · 상증법 §58②).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { r6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import { bgR6PriorGiftIssue } from "@/lib/calc/transfer-bg-r6-gate";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const MAN = 10_000;
const TODAY = "2025-06-01";
const DEBT = 10_000 * MAN;

/** 금액은 만원 단위 */
const row = (donor: GiftDonorRelation, giftDate: string, amount: number, base: number, tax: number, extra: Partial<PriorGift> = {}): PriorGift => ({
  isHeir: false, giftDate, giftAmount: amount * MAN, giftTaxPaid: 0, giftTaxBase: Math.round(base * MAN), computedTax: Math.round(tax * MAN), donor, roundMarriageBirthDeduction: 0,
  ...extra,
});
const farm = (taxable: number, used?: number): Partial<PriorGift> => ({
  farmlandReductionApplied: true, farmlandReductionAmount: 1, farmlandTaxablePortion: taxable * MAN,
  ...(used === undefined ? {} : { roundOtherUsedDeduction: used * MAN }),
});

/** 이번 증여 = 채무를 낀 아파트 — 증여세 계산기와 양도 부담부증여 요청이 같은 폼을 쓴다 */
function both(amount: number, rows: PriorGift[], used: number) {
  const item = {
    id: "apt", category: "real_estate_apartment", name: "아파트", standardPrice: 100_000_000, marketValue: amount * MAN + DEBT, leaseDeposit: 0,
    mortgageAmount: DEBT, assumedDebtForGift: DEBT, monthlyRent: 0,
    burdenedGiftTransferTax: {
      acquisitionDate: new Date("2021-01-01"), standardPriceAtAcquisition: 100_000_000, acquisitionMethod: "converted", isOneHousehold: false,
      householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
    },
  } as unknown as EstateItem;
  const form = {
    ...INITIAL_FORM, giftDate: TODAY, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [item],
    priorUsedDeduction: String(Math.round(used * MAN)), priorUsedMarriageBirthDeduction: "100000000", priorGifts: rows,
  } as FormState;
  const v8 = [0, 1, 2, 3].map((s) => validateStep(s, form)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(form);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  const z = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  const gift = calcGiftTax(parsed.success ? (parsed.data as unknown as typeof input) : input);
  const body = buildGiftBurdenedTransferBody(item, form) as { burdenedGiftInfo: unknown };
  const info = burdenedGiftInfoSchema.parse(JSON.parse(JSON.stringify(body.burdenedGiftInfo)));
  const transfer = buildBurdenedGiftGiftTax({
    info: info as never, giftDate: new Date(TODAY), giftValuationMax: amount * MAN + DEBT, assumedDebtAmount: DEBT, gratuitousPortion: amount * MAN,
  })!;
  return { v8, z, gift, transfer, gate: bgR6PriorGiftIssue(TODAY, info as never) ?? null };
}
/** 행 순서를 뒤집어도 같은지 보고, 증여세 계산기와 양도 요청의 [과세표준, 결정세액]이 모두 같은지 본다 */
function expectBoth(amount: number, rows: PriorGift[], used: number, taxBase: number, finalTax: number) {
  for (const list of [rows, [...rows].reverse()]) {
    const x = both(amount, list, used);
    expect([x.v8, x.z, x.gate]).toEqual([null, [], null]);
    expect([x.gift.taxBase, x.gift.finalTax]).toEqual([taxBase, finalTax]);
    expect([x.transfer.taxBase, x.transfer.finalTax]).toEqual([taxBase, finalTax]);
  }
}
function expectBlocked(amount: number, rows: PriorGift[], used: number, text: string) {
  for (const list of [rows, [...rows].reverse()]) {
    const x = both(amount, list, used);
    expect(x.v8).toContain(text);
    expect(x.z).toEqual([x.v8]);
  }
}

describe("감면 농지 회차에 합산된 앞 증여는 그때 실제로 받은 공제까지만 센다", () => {
  // 부 2022 공제 = 5천만 − 조부 2천만 − 부 2013 1천만 = 2천만 → 2.5억 − 2천만
  it("조부 2013 2천만 → 부 2013 5천만(공제 1천만) → 부 2022 농지 회차: 조부 행 · 새 칸 · 양도 요청 모두 0", () => {
    const grandpa = row("grandparent", "2013-06-01", 2000, 0, 0);
    const dad2013 = row("father", "2013-12-01", 5000, 4000, 400, { roundGiftTaxableValue: 5000 * MAN, roundPriorTaxCredit: 0 });
    const dad = (used?: number) =>
      row("father", "2022-03-01", 30_000, 27_000, 4400, { ...farm(25_000, used), roundGiftTaxableValue: 35_000 * MAN, roundPriorTaxCredit: 400 * MAN });
    for (const amount of [1000, 2000, 3000]) {
      expectBoth(amount, [grandpa, dad2013, dad()], 0, 230_000_000, 0);
      expectBoth(amount, [dad2013, dad(2000)], 0, 230_000_000, 0);
    }
  });
  it("부·조부 2012 같은 날 5천만씩 → 부 2021 농지 회차: 세 경로 모두 0", () => {
    const grandpa = row("grandparent", "2012-03-01", 5000, 3500, 350);
    const dad2012 = row("father", "2012-03-01", 5000, 3500, 350, { roundGiftTaxableValue: 5000 * MAN, roundPriorTaxCredit: 0 });
    const dad = (used?: number) =>
      row("father", "2021-03-01", 28_000, 28_600, 4720, { ...farm(27_100, used), roundGiftTaxableValue: 33_000 * MAN, roundPriorTaxCredit: 350 * MAN });
    expectBoth(1000, [grandpa, dad2012, dad()], 0, 251_000_000, 0);
    expectBoth(1000, [dad2012, dad(1500)], 0, 251_000_000, 0);
  });
});

describe("감면 농지 회차 뒤 부·조부의 같은 날 증여 — 가액 비율은 한 번만 곱한다", () => {
  // 부가 2024년에 받은 공제는 ⑤가 드러내는 500만원
  it("2024 부·조부 10억씩 · 1억씩 — 증여세와 양도 모두 0", () => {
    const grandpa2013 = row("grandparent", "2013-02-01", 1000, 0, 0);
    const dad2022 = (used?: number) => row("father", "2022-03-01", 4000, 0, 0, farm(500, used));
    for (const [amount, base, tax, taxBase] of [[100_000, 99_500, 23_850, 995_000_000], [10_000, 9500, 950, 95_000_000]]) {
      const dad = row("father", "2024-03-01", amount, base, tax, { roundGiftTaxableValue: amount * MAN });
      const grandpa = row("grandparent", "2024-03-01", amount, base, tax);
      expectBoth(1000, [dad2022(1000), dad, grandpa], 500, taxBase, 0);
      expectBoth(1000, [dad2022(1000), dad], 500, taxBase, 0);
      expectBoth(1000, [grandpa2013, dad2022(), dad, grandpa], 500, taxBase, 0);
    }
  });
});

describe("뒤 감면 농지 회차의 감면분은 쓴 공제가 아니다", () => {
  const ASK = "그 금액을 입력하세요(없었으면 0";
  const dad2020 = (used?: number) => row("father", "2020-03-01", 30_000, 25_000, 4000, farm(25_000, used));
  const grandpa = row("grandparent", "2019-03-01", 50_000, 45_000, 8000);
  it("조부 5억 미입력 · 2024 전액 감면 농지 — 쓴 공제를 묻고, 답하거나 조부 행을 넣으면 19,400,000 / 1,940,000", () => {
    const later = row("father", "2024-03-01", 5000, 25_000, 4000, farm(0));
    for (const [amount, taxBase, tax] of [[10_000, 350_000_000, 19_400_000], [1000, 260_000_000, 1_940_000]]) {
      expectBlocked(amount, [dad2020(), later], 5000, ASK);
      expectBoth(amount, [dad2020(5000), later], 5000, taxBase, tax);
      expectBoth(amount, [grandpa, dad2020(), later], 5000, taxBase, tax);
    }
  });
  it("[대조군] 2024 행이 없거나 그 ⑤가 신고서 값 3억이어도 묻는다", () => {
    expectBlocked(10_000, [dad2020()], 5000, ASK);
    expectBlocked(10_000, [dad2020(), row("father", "2024-03-01", 5000, 30_000, 5000, farm(0))], 5000, ASK);
  });
});

describe("합산기간이 지난 앞 회차가 섞인 감면 농지 회차 — 한 행과 두 행이 같다", () => {
  const RAW = "감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요";
  const one = (base: number, tax: number) => [row("father", "2021-03-01", 30_000, base, tax, farm(25_000))];
  const two = (base: number, tax: number) => [row("father", "2021-03-01", 5000, base, tax, farm(0)), row("father", "2021-03-01", 25_000, base, tax)];
  it("감면분이 든 신고서 값은 막고, 감면분을 뺀 값은 계산한다", () => {
    const old2000 = row("father", "2015-03-01", 2000, 0, 0, { roundGiftTaxableValue: 2000 * MAN });
    const old10000 = row("father", "2015-03-01", 10_000, 5000, 500, { roundGiftTaxableValue: 10_000 * MAN });
    for (const make of [one, two]) {
      expectBlocked(10_000, [old2000, ...make(27_000, 4400)], 0, RAW);
      expectBlocked(10_000, [old10000, ...make(35_000, 6000)], 0, RAW);
      expect(both(10_000, [old10000, ...make(35_000, 6000)], 0).gate).toContain(RAW);
      expectBoth(10_000, [old2000, ...make(22_000, 3400)], 0, 300_000_000, 15_520_000);
      expectBoth(10_000, [old10000, ...make(30_000, 5000)], 0, 300_000_000, 13_857_144);
    }
  });
  // 감정평가수수료 500만원이 더 빠진 신고서 값 — 가액 합 − ⑤가 공제와 꼭 같지 않아 막지 못한다
  it("감면분을 뺀 값인지 확인되지 않으면 결과에 알린다 · 확인되면 알리지 않는다", () => {
    const old = row("father", "2015-03-01", 10_000, 5000, 500, { roundGiftTaxableValue: 10_000 * MAN });
    const NOTE = "감면분을 뺀 값인지 확인되지 않았습니다";
    for (const make of [one, two]) {
      const fee = both(10_000, [old, ...make(34_500, 5900)], 0);
      expect(fee.v8).toBe(both(10_000, [old, ...one(34_500, 5900)], 0).v8);
      expect(fee.gift.warnings.join()).toContain(NOTE);
      expect(both(10_000, [old, ...make(30_000, 5000)], 0).gift.warnings.join()).not.toContain(NOTE);
    }
  });
});

describe("가장 최근 회차가 만료 — 앞 감면 농지를 한 행으로 넣든 두 행으로 넣든 같다", () => {
  // 부 2023 5천만의 ⑤ 3,900만이 그때 공제받지 못한 금액
  it("농지 회차 3,900만(㉯ 900만) → 2023 5천만 → 이번 1천만 3,783,000 · 1억 11,446,000", () => {
    const latest = row("father", "2023-03-01", 5000, 3900, 390, { giftTaxTimeBarred: true });
    const one = [row("father", "2018-03-01", 3900, 0, 0, farm(900))];
    const two = [row("father", "2018-03-01", 3000, 0, 0, farm(0)), row("father", "2018-03-01", 900, 0, 0)];
    for (const rows of [one, two]) {
      expectBoth(1000, [...rows, latest], 0, 39_000_000, 3_783_000);
      expectBoth(10_000, [...rows, latest], 0, 109_000_000, 11_446_000);
    }
  });
});

describe("감정평가수수료가 빠진 과세표준", () => {
  const NOTE = "감면분을 뺀 값인지 확인되지 않았습니다";
  const dad2016 = row("father", "2016-03-01", 50_000, 45_000, 8000);
  const one = (base: number, tax: number, extra: Partial<PriorGift> = {}) => [row("father", "2019-03-01", 8000, base, tax, { ...farm(3200), ...extra })];
  const two = (base: number, tax: number, extra: Partial<PriorGift> = {}) => [
    row("father", "2019-03-01", 4800, base, tax, { ...farm(0), ...extra }),
    row("father", "2019-03-01", 3200, base, tax, extra),
  ];
  it("만료된 감면 농지 회차의 ⑤는 과세표준에 쓰지 않는다 — 신고서 값이든 감면분을 뺀 값이든 8,148,000 / 13,192,000", () => {
    for (const make of [one, two]) {
      for (const [base, tax] of [[52_500, 9750], [47_700, 8540]]) {
        const rows = [dad2016, ...make(base, tax, { giftTaxTimeBarred: true })];
        expectBoth(1000, rows, 0, 492_000_000, 8_148_000);
        expectBoth(3000, rows, 0, 512_000_000, 13_192_000);
      }
    }
  });
  it("어느 쪽과도 맞지 않는 신고서 값은 결과에 알린다 · 감면분을 뺀 값이면 알리지 않는다", () => {
    for (const make of [one, two]) {
      expect(both(10_000, [dad2016, ...make(52_500, 9750)], 0).gift.warnings.join()).toContain(NOTE);
      expect(both(10_000, [dad2016, ...make(47_700, 8540)], 0).gift.warnings.join()).not.toContain(NOTE);
    }
  });
  // 조부 2014 1억이 5천만을 다 썼다 · 부 2015 2천만 → 부 2020 농지 1억(㉯ 7천만, 수수료 500만)
  it("감면분을 뺀 ⑤와 쓴 공제를 모두 넣으면 막지 않는다 — 7,275,000", () => {
    const dad2015 = row("father", "2015-03-01", 2000, 2000, 200, { roundGiftTaxableValue: 2000 * MAN });
    const value = { roundGiftTaxableValue: 12_000 * MAN };
    expectBoth(10_000, [dad2015, row("father", "2020-03-01", 10_000, 8500, 850, { ...farm(7000, 5000), ...value })], 0, 120_000_000, 7_275_000);
    expectBoth(
      10_000,
      [dad2015, row("father", "2020-03-01", 3000, 8500, 850, { ...farm(0, 5000), ...value }), row("father", "2020-03-01", 7000, 8500, 850, value)],
      0, 120_000_000, 7_275_000,
    );
  });
});

describe("쓴 공제 상한은 다른 회차의 공제를 늘리지 않는다", () => {
  it("조부 2015 1.5억 → 부 2015 · 2016 농지 · 2021: 조부 행 · 빈칸 · 새 칸 모두 과세표준 6,600만", () => {
    const grandpa = row("grandparent", "2015-02-01", 15_000, 10_000, 1000);
    const rows = (used?: number) => [
      row("father", "2015-03-01", 5000, 5000, 500),
      row("father", "2016-03-01", 4000, 6600, 660, farm(1600, used)),
      row("father", "2021-03-01", 5000, 11_100, 1220),
    ];
    for (const list of [[grandpa, ...rows()], rows(), rows(5000)]) {
      const x = both(1000, list, 0);
      expect([x.gift.taxBase, x.gift.finalTax, x.transfer.taxBase, x.transfer.finalTax]).toEqual([66_000_000, 485_000, 66_000_000, 485_000]);
    }
  });
});

describe("감면 농지와 같은 날 조부모 증여", () => {
  // 2016 공제 5천만을 부 3억 : 조부 3천만으로 나눔 — 부 45,454,545 · 조부 4,545,455
  it("같은 날 조부 증여가 쓴 공제를 칸에 적으면 감면분이 든 신고서 값도 19,400,000", () => {
    const dad = { ...row("father", "2016-03-01", 30_000, 0, 0, farm(27_000)), giftTaxBase: 254_545_455, computedTax: 40_909_091 };
    const list = [{ ...dad, roundOtherUsedDeduction: 4_545_455 }];
    expect(both(10_000, [dad], 454.5455).v8).toContain("같은 날 조부모 증여 포함");
    const x = both(10_000, list, 454.5455);
    expect([x.v8, x.gift.finalTax]).toEqual([null, 19_400_000]);
  });
  // 농지 3억 : 조부 3억 — 공제는 농지가액 전액으로 나눠 2,500만씩(조부 ⑤ 2.75억과 맞음) · ㉯ 2,500만 미공제 + 이번 1천만
  it("같은 날 공제는 감면 농지 전액으로 나눈다 — 증여세와 양도 모두 970,000", () => {
    const dad = (used?: number) => row("father", "2022-03-01", 30_000, 2500, 250, farm(5000, used));
    const grandpa = row("grandparent", "2022-03-01", 30_000, 27_500, 4500);
    expectBoth(1000, [dad(), grandpa], 2500, 35_000_000, 970_000);
    expect(both(1000, [dad(), grandpa], 2500).gift.warnings.join()).not.toContain("감면분을 뺀 값인지 확인되지 않았습니다");
  });
});

describe("감면분을 뺀 것이 분명한 ⑤는 그때 공제받지 못한 금액을 드러낸다", () => {
  const barred = { giftTaxTimeBarred: true };
  it("조부 5천만 → 부 2018 2억 → 2022 만료 회차(농지 1억 · 현금 1억): 한 행 · 두 행, 조부 행 · 빈칸 · 새 칸 모두 19,400,000", () => {
    const grandpa = row("grandparent", "2015-03-01", 5000, 0, 0);
    const dad2018 = row("father", "2018-03-01", 20_000, 20_000, 3000);
    const two = (used?: number) => [
      row("father", "2022-10-01", 10_000, 30_000, 5000, { ...farm(0, used), ...barred }),
      row("father", "2022-10-01", 10_000, 30_000, 5000, barred),
    ];
    const one = (used?: number) => [row("father", "2022-10-01", 20_000, 30_000, 5000, { ...farm(10_000, used), ...barred })];
    for (const make of [one, two]) {
      expectBoth(1000, [grandpa, dad2018, ...make()], 0, 300_000_000, 19_400_000);
      expectBoth(1000, [dad2018, ...make()], 0, 300_000_000, 19_400_000);
      expectBoth(1000, [dad2018, ...make(5000)], 0, 300_000_000, 19_400_000);
    }
  });
});

describe("감정평가수수료가 빠진 신고서 ⑤를 감면분을 뺀 값으로 보지 않는다", () => {
  const NOTE = "감면분을 뺀 값인지 확인되지 않았습니다";
  const barred = { giftTaxTimeBarred: true };
  it("부 2023 농지 3억(감면분 3천만, 수수료 500만 · 100만) 만료 — 신고서 값이든 감면분을 뺀 값이든 34,920,000", () => {
    for (const [base, tax] of [[24_500, 3900], [24_900, 3980], [21_500, 3300]]) {
      expectBoth(1000, [row("father", "2023-04-01", 30_000, base, tax, { ...farm(27_000), ...barred })], 0, 230_000_000, 34_920_000);
    }
  });
  it("만료가 아니면 결과에 알린다", () => {
    expect(both(3000, [row("father", "2023-04-01", 30_000, 24_500, 3900, farm(27_000))], 0).gift.warnings.join()).toContain(NOTE);
  });
  it("앞 회차 ⑤에 수수료 500만원이 빠졌어도 만료 회차의 ⑤로 미공제분을 안다 — 20,370,000", () => {
    const rows = [
      row("father", "2018-03-01", 20_000, 19_500, 2900),
      row("father", "2022-10-01", 20_000, 30_000, 5000, { ...farm(10_000), ...barred }),
    ];
    const x = both(1000, rows, 0);
    expect([x.v8, x.gift.taxBase, x.gift.finalTax, x.transfer.taxBase, x.transfer.finalTax]).toEqual([null, 300_000_000, 20_370_000, 300_000_000, 20_370_000]);
  });
  it("만료 회차의 감면분이 공제 한도 이하라 어느 쪽인지 모르면 알린다", () => {
    const rows = [
      row("father", "2018-03-01", 20_000, 20_000, 3000),
      row("father", "2022-10-01", 20_000, 35_000, 6000, { ...farm(15_000), ...barred }),
    ];
    expect(both(1000, rows, 0).gift.warnings.join()).toContain(NOTE);
  });
});

describe("사망한 증여자의 감면 농지가 든 만료 회차", () => {
  // 가산 500만 + 10억 + (1억 − 5천만) = 10.55억 → 2.62억 − 2.4억, 만료 회차는 공제할 세액이 없다
  it("뒤 회차가 합산하지 않았어도 막지 않는다 — 21,340,000 · 만료가 아니면 계속 막는다", () => {
    const rows = (extra: Partial<PriorGift>) => [
      row("father", "2017-05-01", 1000, 2600, 260, { ...farm(500, 5000), ...extra }),
      row("mother", "2017-05-01", 3000, 2600, 260, { ...farm(2100, 5000), ...extra, donorDeceasedDate: "2021-06-15" }),
      row("father", "2023-09-01", 100_000, 100_000, 24_000, { roundGiftTaxableValue: 100_000 * MAN }),
    ];
    expectBoth(10_000, rows({ giftTaxTimeBarred: true }), 0, 1_055_000_000, 21_340_000);
    expect(both(10_000, rows({ roundPriorTaxCredit: 0 }), 0).v8).not.toBeNull();
  });
});

describe("앞선 증여를 합산했는지 확인되지 않는 감면 농지 회차", () => {
  // 부 2015 900만은 1천만원 미만이라 2024 회차에 합산되지 않았을 수 있다
  it("「그 회차 증여세 과세가액」을 묻고 칸을 연다 — 1.5억을 넣으면 한 행 · 두 행 모두 194,000 / 17,654,000", () => {
    const before = [row("father", "2015-02-20", 900, 0, 0), row("grandparent", "2019-06-01", 15_000, 10_900, 1180)];
    const one = (extra: Partial<PriorGift> = {}) => [row("father", "2024-09-01", 15_000, 13_500, 1700, { ...farm(13_500), ...extra })];
    const two = (extra: Partial<PriorGift> = {}) => [
      row("father", "2024-09-01", 1500, 13_500, 1700, { ...farm(0), ...extra }),
      row("father", "2024-09-01", 13_500, 13_500, 1700, extra),
    ];
    const value = { roundGiftTaxableValue: 15_000 * MAN };
    for (const make of [one, two]) {
      for (const [amount, finalTax] of [[1000, 194_000], [10_000, 17_654_000]]) {
        expectBlocked(amount, [...before, ...make()], 4100, "「그 회차 증여세 과세가액」을 신고서·결정 내역에서 옮겨 입력하세요");
        const x = both(amount, [...before, ...make(value)], 4100);
        expect([x.v8, x.gift.finalTax]).toEqual([null, finalTax]);
      }
      for (const rows of [make(), make(value)]) {
        expect(r6PriorInputDates(TODAY, "father", [...before, ...rows]).taxableValueDates).toContain("2024-09-01");
      }
    }
  });
});
