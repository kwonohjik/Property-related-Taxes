/**
 * anchor — 증여세 같은 날 사전증여 행 (2026-12-30)
 *
 * 화면의 ⑤·⑦은 「그 회차 신고서·결정 내역」 값(앞 증여를 합산했으면 누적액)이라 행별이 아니라 증여일(회차)의 값이다.
 * 엔진은 그 날 첫 행의 ⑤·⑦만 읽어, 행마다 나눠 넣으면 입력 순서로 결정세액이 갈렸다. 규약:
 *   - 계산에 값을 읽는 증여일은 그 날 행의 ⑤·⑦이 모두 같아야 한다(⑧·⑫). 읽지 않는 날은 묻지 않는다.
 *   - 자동 채움·이력 값(행 단독)이 그 날 가액 합의 추정과 다르면 ⑧이 막는다.
 *   - ⑫ 추가 할증세액은 행마다 합산하므로 그 날 합계를 한 행에만 넣는다.
 *   - §47② 1천만원 판정은 앞선 날 증여만 합친다 — 같은 날 증여는 같은 과세가액이다(§47①).
 * 같은 날 증여를 따로 납부한 세액의 §58 공제를 직접 다룬 해석은 찾지 못했다(확인 필요) — 현행대로 ⑦을 공제한다.
 *
 * 공통: 이번 증여 2025-06-01 현금 1억 · 증여자 부 · 「10년 내 기사용 공제」 0. 기대값은 손계산(주석)과 실측이 일치한 값이다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildPriorBaseTaxPrefillPatch } from "@/lib/calc/gift-prior-prefill-gate";
import { resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const MAN = 10_000;
const NOW = "2025-06-01";

const SAME_VALUE = "⑤·산출세액 ⑦이 서로 다릅니다";
const PER_ROW = "같은 날 가액을 합쳐 추정한 값과 다릅니다";
const SURCHARGE = "추가 할증세액 ⑫가 두 행 이상";
const UNSUPPORTED = "사망한 증여자의 같은 날 증여";

const cash = (v: number): EstateItem => ({ id: "cash", category: "cash", name: "현금", marketValue: v }) as EstateItem;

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

/** 금액·증여자를 친 뒤 손대지 않은 행 — ⑤·⑦ 자동 채움 */
const autoRow = (donor: GiftDonorRelation, giftDate: string, giftAmount: number, extra: Partial<PriorGift> = {}): PriorGift => {
  const base: PriorGift = { isHeir: false, giftDate, giftAmount, giftTaxPaid: 0, donor, roundMarriageBirthDeduction: 0, ...extra };
  return { ...base, ...buildPriorBaseTaxPrefillPatch(base) };
};

const form = (priorGifts: PriorGift[], donor: GiftDonorRelation = "father", extra: Partial<FormState> = {}): FormState =>
  ({
    ...INITIAL_FORM,
    giftDate: NOW,
    donor,
    donorRelation: donor === "other" ? "none" : "lineal_ascendant_adult",
    giftItems: [cash(1 * EOK)],
    priorUsedDeduction: "0",
    priorGifts,
    ...extra,
  }) as FormState;

function layers(f: FormState) {
  const v8 = [0, 1, 2, 3].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  const z = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  return { v8, z, result: calcGiftTax(input) };
}

/** 두 순서 모두 같은 결과인지 확인하고 하나를 돌려준다 */
function bothOrders(rows: PriorGift[], donor: GiftDonorRelation = "father", extra: Partial<FormState> = {}) {
  const a = layers(form(rows, donor, extra));
  const b = layers(form([...rows].reverse(), donor, extra));
  expect([b.result.finalTax, Boolean(b.v8), b.z.length > 0]).toEqual([a.result.finalTax, Boolean(a.v8), a.z.length > 0]);
  return a;
}

function expectPass(x: ReturnType<typeof layers>, finalTax: number) {
  expect(x.v8).toBeNull();
  expect(x.z).toEqual([]);
  expect(x.result.finalTax).toBe(finalTax);
}

describe("⑤·⑦ — 계산에 읽는 증여일의 행은 값이 같아야 한다", () => {
  const D = "2024-03-01";
  const other = { sameDonorAsCurrent: true };

  it("타인 990만 + 3억 행별 값 → ⑧·⑫ 차단(두 순서 모두)", () => {
    const rows = [row("other", D, 990 * MAN, 990 * MAN, 99 * MAN, other), row("other", D, 3 * EOK, 3 * EOK, 50 * EOK / 100, other)];
    for (const list of [rows, [...rows].reverse()]) {
      const { v8, z } = layers(form(list, "other"));
      expect(v8).toContain(SAME_VALUE);
      expect(z.join()).toContain(SAME_VALUE);
    }
  });

  it("타인 두 행에 그 날 합계(⑤ 309,900,000 ⑦ 51,980,000) → 19,400,000", () => {
    // 990만 + 3억 + 1억 = 4.099억 → 20% 71,980,000 − 51,980,000 = 20,000,000 × 97%
    const rows = [
      row("other", D, 990 * MAN, 309_900_000, 51_980_000, other),
      row("other", D, 3 * EOK, 309_900_000, 51_980_000, other),
    ];
    expectPass(bothOrders(rows, "other"), 19_400_000);
  });

  it("부 1억 + 부 2억 자동 채움 → ⑧·⑫ 차단", () => {
    const rows = [autoRow("father", D, 1 * EOK), autoRow("father", D, 2 * EOK)];
    const { v8, z } = layers(form(rows));
    expect(v8).toContain(SAME_VALUE);
    expect(z.join()).toContain(SAME_VALUE);
  });

  it("부 1억 + 모 1억 자동 채움(값이 같음) → ⑧ 차단 · ⑫ 통과(표지는 ④가 뗀다)", () => {
    const rows = [autoRow("father", D, 1 * EOK), autoRow("mother", D, 1 * EOK)];
    const { v8, z } = layers(form(rows));
    expect(v8).toContain(PER_ROW);
    expect(z).toEqual([]);
  });

  it("부 1억 + 부 2억 두 행에 그 날 합계 → 19,400,000", () => {
    // 4억 − 5천만 = 3.5억 → 60,000,000 − 40,000,000 = 20,000,000 × 97%
    const rows = [row("father", D, 1 * EOK, 2.5 * EOK, 40 * EOK / 100), row("father", D, 2 * EOK, 2.5 * EOK, 40 * EOK / 100)];
    expectPass(bothOrders(rows), 19_400_000);
  });

  it("D2 — 가장 최근 회차가 합산한 앞 날의 다른 값은 읽지 않으므로 통과", () => {
    // 2022 ⑦ 60,000,000. 1억+2억+1억+1억 = 5억 − 5천만 = 4.5억 → 80,000,000 − 60,000,000 = 20,000,000 × 97%
    const rows = [
      row("father", "2019-03-01", 1 * EOK, 5000 * MAN, 500 * MAN),
      row("mother", "2019-03-01", 2 * EOK, 2.5 * EOK, 40 * EOK / 100),
      row("father", "2022-05-01", 1 * EOK, 3.5 * EOK, 60 * EOK / 100),
    ];
    expectPass(layers(form(rows)), 19_400_000);
    expectPass(layers(form([rows[1], rows[0], rows[2]])), 19_400_000);
    expectPass(layers(form([autoRow("father", "2019-03-01", 1 * EOK), autoRow("mother", "2019-03-01", 2 * EOK), rows[2]])), 19_400_000);
  });

  it("D3(a) — 합산하지 않는 조부 같은 날 두 행(자동 채움)은 보지 않는다", () => {
    const rows = [autoRow("grandparent", D, 1 * EOK), autoRow("grandparent", D, 2 * EOK)];
    const x = layers(form(rows, "father", { priorUsedDeduction: "50000000" }));
    // 1억 − 0 → 10,000,000 × 97%
    expectPass(x, 9_700_000);
  });

  it("D3(b) — 합계로도 0인 자동 채움(부 1,000만 + 모 2,000만)은 통과", () => {
    // 3천만 + 1억 − 5천만 = 8천만 → 8,000,000 × 97%
    const rows = [autoRow("father", "2022-03-01", 1000 * MAN), autoRow("mother", "2022-03-01", 2000 * MAN)];
    expectPass(bothOrders(rows), 7_760_000);
  });

  it("D5 — 서로 다른 이력에서 불러온 행(값 같음) → ⑧ 차단 · 그 날 합계를 넣으면 19,400,000", () => {
    const per = (donor: GiftDonorRelation, id: string) => row(donor, D, 1 * EOK, 5000 * MAN, 500 * MAN, { sourceCalculationId: id });
    const blocked = layers(form([per("father", "A"), per("mother", "B")]));
    expect(blocked.v8).toContain(PER_ROW);
    expect(blocked.z).toEqual([]);
    // 직접 고치면 이력 링크가 풀린다(PriorGiftInput handleUpdate) — 2억 − 5천만 = 1.5억 → 20,000,000
    const total = (donor: GiftDonorRelation) => row(donor, D, 1 * EOK, 1.5 * EOK, 20 * EOK / 100);
    expectPass(bothOrders([total("father"), total("mother")]), 19_400_000);
  });

  it("같은 이력에서 온 두 행(값 같음)은 막지 않는다", () => {
    const one = (donor: GiftDonorRelation) =>
      row(donor, D, 1 * EOK, 1.5 * EOK, 20 * EOK / 100, { sourceCalculationId: "A" });
    expectPass(layers(form([one("father"), one("mother")])), 19_400_000);
  });

  it("뒤 회차가 합산하지 않은 앞 날은 읽으므로 그 날 행이 다르면 차단한다", () => {
    const o = { sameDonorAsCurrent: true };
    const rows = (second: number) => [
      row("other", "2018-01-01", 400 * MAN, 400 * MAN, 40 * MAN, { ...o, roundPriorTaxCredit: 0 }),
      row("other", "2018-01-01", 500 * MAN, second, second / 10, { ...o, roundPriorTaxCredit: 0 }),
      row("other", "2020-01-01", 3 * EOK, 3 * EOK, 50 * EOK / 100, { ...o, roundGiftTaxableValue: 3 * EOK }),
    ];
    expect(layers(form(rows(500 * MAN), "other")).v8).toContain(SAME_VALUE);
    expect(layers(form(rows(400 * MAN), "other")).v8).toBeNull();
  });
});

describe("⑫ 추가 할증세액 — 그 날 합계를 한 행에만", () => {
  const D = "2024-03-01";
  const gp = (amount: number, base: number, tax: number, surcharge: number, extra: Partial<PriorGift> = {}) =>
    row("grandparent", D, amount, base, tax, {
      wasGenerationSkip: true,
      additionalGenerationSkipSurcharge: surcharge,
      ...extra,
    });
  const pair = (a: number, b: number) => [
    gp(1 * EOK, 2.5 * EOK, 40 * EOK / 100, a, { sameDonorAsCurrent: true }),
    gp(2 * EOK, 2.5 * EOK, 40 * EOK / 100, b, { sameDonorAsCurrent: true }),
  ];

  it("두 행 모두 1,200만 → ⑧·⑫ 차단", () => {
    const { v8, z } = layers(form(pair(1200 * MAN, 1200 * MAN), "grandparent"));
    expect(v8).toContain(SURCHARGE);
    expect(z.join()).toContain(SURCHARGE);
  });

  it("1,200만 + 0 → 25,220,000", () => {
    // 4억 − 5천만 = 3.5억 → 60,000,000 · 할증 18,000,000 − 12,000,000 = 6,000,000 · (66,000,000 − 40,000,000) × 97%
    expectPass(bothOrders(pair(1200 * MAN, 0), "grandparent"), 25_220_000);
  });

  it("D1 — 300만 + 300만은 차단하고 600만 + 0은 25,220,000", () => {
    const rows = (a: number, b: number) => [
      gp(1 * EOK, 1.5 * EOK, 20 * EOK / 100, a, { sameDonorAsCurrent: true }),
      gp(1 * EOK, 1.5 * EOK, 20 * EOK / 100, b, { sameDonorAsCurrent: true }),
    ];
    expect(layers(form(rows(300 * MAN, 300 * MAN), "grandparent")).v8).toContain(SURCHARGE);
    // 3억 − 5천만 = 2.5억 → 40,000,000 · 할증 12,000,000 − 6,000,000 · (46,000,000 − 20,000,000) × 97%
    expectPass(bothOrders(rows(600 * MAN, 0), "grandparent"), 25_220_000);
  });

  it("토글을 꺼 숨은 ⑫ 값도 합산되므로 차단한다", () => {
    const rows = pair(300 * MAN, 300 * MAN).map((g) => ({ ...g, wasGenerationSkip: false }));
    expect(layers(form(rows, "grandparent")).v8).toContain(SURCHARGE);
  });

  it("할증을 계산하지 않는 신고(증여자 부 · 대습 증여)는 ⑫를 읽지 않으므로 막지 않는다", () => {
    const fatherRows = pair(1200 * MAN, 1200 * MAN).map((g) => ({ ...g, donor: "father" as const }));
    expectPass(layers(form(fatherRows)), 19_400_000);
    // 대습: 60,000,000 − 40,000,000 = 20,000,000 × 97%
    expectPass(layers(form(pair(1200 * MAN, 1200 * MAN), "grandparent", { isSubstituteGift: true })), 19_400_000);
  });
});

describe("§47② 1천만원 — 앞선 날 증여만 합친다", () => {
  const now2 = { giftItems: [cash(2 * EOK)] };

  it("2억 + 같은 날 모 500만 → 과세표준 155,000,000 · 20,370,000", () => {
    // 2.05억 − 5천만 = 1.55억 → 21,000,000 × 97%
    const x = layers(form([row("mother", NOW, 500 * MAN, 0, 0)], "father", now2));
    expectPass(x, 20_370_000);
    expect(x.result.taxBase).toBe(155_000_000);
  });

  it("2024-06-01 모 500만(앞선 날 1천만 미만)은 합산하지 않는다 → 19,400,000", () => {
    expectPass(layers(form([row("mother", "2024-06-01", 500 * MAN, 0, 0)], "father", now2)), 19_400_000);
  });

  it("2020-01-01 부 500만 + 같은 날 모 500만 → 앞선 날은 빼고 같은 날은 합친다 → 20,370,000", () => {
    const rows = [row("father", "2020-01-01", 500 * MAN, 0, 0), row("mother", NOW, 500 * MAN, 0, 0)];
    expectPass(bothOrders(rows, "father", now2), 20_370_000);
  });
});

describe("같은 날 행의 공제는 자동 계산 — 「10년 내 기사용 공제」에 남은 값은 막지 않고 알린다", () => {
  const NOTICE = "같은 날 사전증여 행의 증여재산공제는 이번 계산에 함께 들어 있습니다";
  const run = (used: string, rows: PriorGift[] = [row("mother", NOW, 500 * MAN, 0, 0)]) =>
    layers(form(rows, "father", { giftItems: [cash(2 * EOK)], priorUsedDeduction: used }));

  it("500만 입력 — 차단 없이 21,340,000(과세표준 1.6억) · 주의 사항에 안내", () => {
    // 2.05억 − (5천만 − 500만) = 1.6억 → 22,000,000 × 97%
    const x = run("5000000");
    expectPass(x, 21_340_000);
    expect(x.result.warnings.join()).toContain(NOTICE);
  });

  it("0이면 안내 없음 · 같은 날 행이 없으면 안내 없음", () => {
    expect(run("0").result.warnings.join()).not.toContain(NOTICE);
    expect(run("5000000", [row("mother", "2024-06-01", 500 * MAN, 0, 0)]).result.warnings.join()).not.toContain(NOTICE);
  });
});

describe("사망한 증여자의 같은 날 증여 (서일46014-11750)", () => {
  const D = "2022-03-01";
  const deceased = { donorDeceasedDate: "2023-01-01" };
  const pair = () => [
    row("father", D, 1 * EOK, 2.5 * EOK, 40 * EOK / 100, deceased),
    row("mother", D, 2 * EOK, 2.5 * EOK, 40 * EOK / 100),
  ];

  it("그 날 ⑦을 생존분 가액 비율로 안분 — 공제 26,666,666 · 12,933,334", () => {
    // 모 2억+1억 = 3억 − 5천만 → 40,000,000 · 40,000,000 × 2억/3억 = 26,666,666 · 13,333,334 × 97% = 12,933,334
    const x = bothOrders(pair(), "mother");
    expectPass(x, 12_933_334);
    expect(x.result.creditDetail.giftTaxCredit).toBe(26_666_666);
  });

  it("사망한 증여자 행의 ⑤·⑦이 생존 행과 다르면 ⑧·⑫ 차단(행별 값)", () => {
    // 생존 모 1억 행 몫(5,000만 / 500만) · 사망 부 2억 행 몫(1.5억 / 2,000만) — 생존 행 ⑦만 읽혀 안분이 한 번 더 걸린다
    const rows = [
      row("mother", D, 1 * EOK, 5000 * MAN, 500 * MAN),
      row("father", D, 2 * EOK, 1.5 * EOK, 20 * EOK / 100, deceased),
    ];
    for (const list of [rows, [...rows].reverse()]) {
      const { v8, z } = layers(form(list, "mother"));
      expect(v8).toContain(SAME_VALUE);
      expect(z.join()).toContain(SAME_VALUE);
    }
  });

  it("앞 날 사망분이 있을 때 안분 분자는 그 날 생존 행 전부다(행 순서 무관) — 14,550,000", () => {
    // 모 1억+2억+1억 − 5천만 = 3.5억 → 60,000,000 · 공제 ⑦ 60,000,000 × 3억/4억 = 45,000,000 · 15,000,000 × 97%
    const older = row("father", "2019-03-01", 1 * EOK, 5000 * MAN, 500 * MAN, deceased);
    const mom = (amount: number) => row("mother", D, amount, 3.5 * EOK, 60 * EOK / 100);
    expectPass(layers(form([older, mom(1 * EOK), mom(2 * EOK)], "mother")), 14_550_000);
    expectPass(layers(form([older, mom(2 * EOK), mom(1 * EOK)], "mother")), 14_550_000);
  });

  it("만료 회차 대신 쓰는 앞 회차에 사망한 증여자의 같은 날 증여가 있으면 차단한다", () => {
    const rows = [
      row("father", "2019-03-01", 1 * EOK, 2.5 * EOK, 40 * EOK / 100, deceased),
      row("mother", "2019-03-01", 2 * EOK, 2.5 * EOK, 40 * EOK / 100),
      row("mother", D, 1 * EOK, 3.5 * EOK, 60 * EOK / 100, { giftTaxTimeBarred: true }),
    ];
    const { v8, z } = layers(form(rows, "mother"));
    expect(v8).toContain("사망한 증여자의 증여가 함께 들어 있어");
    expect(z.join()).toContain("사망한 증여자의 증여가 함께 들어 있어");
  });

  it("생존자 행이 자동 채움(그 행 단독)이면 ⑧ 차단", () => {
    const rows = [autoRow("father", D, 1 * EOK, deceased), autoRow("mother", D, 1 * EOK)];
    expect(layers(form(rows, "mother")).v8).toContain(PER_ROW);
  });

  it("D4 — 같은 날 사망분 + 합산기간이 지난 앞 회차 → 계산 미지원 차단", () => {
    const rows = [
      row("mother", "2014-05-01", 3 * EOK, 2.5 * EOK, 40 * EOK / 100),
      row("father", D, 3000 * MAN, 4.8 * EOK, 86 * EOK / 100, deceased),
      row("mother", D, 2 * EOK, 4.8 * EOK, 86 * EOK / 100),
    ];
    for (const amount of [1 * EOK, 10 * EOK]) {
      const { v8, z } = layers(form(rows, "mother", { giftItems: [cash(amount)] }));
      expect(v8).toContain(UNSUPPORTED);
      expect(z.join()).toContain(UNSUPPORTED);
    }
  });
});

describe("조특법 §71 — 과세부분 ㉯ 0 행이 같은 날 행일 때", () => {
  const D = "2021-05-10";
  const at = (priorGifts: PriorGift[]) => form(priorGifts, "father", { giftDate: "2023-05-10", priorUsedDeduction: "0" });
  const fullFarm = (extra: Partial<PriorGift> = {}) =>
    row("father", D, 4 * EOK, 3.5 * EOK, 60 * EOK / 100, {
      farmlandReductionApplied: true,
      farmlandReductionAmount: 60 * EOK / 100,
      farmlandTaxablePortion: 0,
      ...extra,
    });

  it("합산에서 빠지는 ㉯ 0 행은 ⑤·⑦이 달라도 막지 않고, 남는 한 행은 행 단독 검사도 하지 않는다 — 14,550,000", () => {
    // 모 1억 + 1억 − 5천만 = 1.5억 → 20,000,000 − 5,000,000 = 15,000,000 × 97%
    const cashRow = row("mother", D, 1 * EOK, 5000 * MAN, 500 * MAN, { sourceCalculationId: "B" });
    const rows = [fullFarm({ sourceCalculationId: "A" }), cashRow];
    expectPass(layers(at(rows)), 14_550_000);
    expectPass(layers(at([...rows].reverse())), 14_550_000);
  });

  const older = () => row("father", "2012-03-01", 1 * EOK, 5000 * MAN, 500 * MAN);

  it("지난 회차가 있을 때 ㉯ 0 + 현금 같은 날 — 감면분이 남은 ⑤는 막고, 뺀 ⑤·⑦은 통과한다", () => {
    // 감면분 포함: 1억 + 4억 + 1억 − 5천만 = 5.5억 → 105,000,000 · 제외: 2억 − 5천만 = 1.5억 → 20,000,000
    const cashWith = row("father", D, 1 * EOK, 5.5 * EOK, 105 * EOK / 100);
    expect(layers(at([older(), fullFarm({ giftTaxBase: 5.5 * EOK, computedTax: 105 * EOK / 100 }), cashWith])).v8).toContain(
      "감면분을 뺀 ⑤와 산출세액 ⑦",
    );
    const cashOnly = row("father", D, 1 * EOK, 1.5 * EOK, 20 * EOK / 100);
    const x = layers(at([older(), fullFarm(), cashOnly]));
    expect(x.v8).toBeNull();
    expect(x.z).toEqual([]);
  });

  it("같은 날 일부 감면 두 행 = 한 행으로 합친 것과 같다(감면분을 뺀 ⑤·⑦ · 감면분이 남은 ⑤는 차단)", () => {
    const partial = (amount: number, giftTaxBase: number, computedTax: number) =>
      row("father", D, amount, giftTaxBase, computedTax, {
        farmlandReductionApplied: true,
        farmlandReductionAmount: 1000 * MAN,
        farmlandTaxablePortion: amount / 2,
      });
    // 지난 회차 1억 + 그 날 ㉯ 2.5억 − 5천만 = 3억 → 50,000,000 · 공제는 지난 회차가 다 받음 → 가산 과세표준 3억 × 2.5/3.5 · §58② 한도 35,714,285 → 14,285,715 × 97%
    for (const amounts of [[5 * EOK], [2 * EOK, 3 * EOK], [3 * EOK, 2 * EOK]]) {
      const full = amounts.map((a) => partial(a, 5.5 * EOK, 105 * EOK / 100));
      expect(layers(at([older(), ...full])).v8).toContain("감면분을 뺀 ⑤와 산출세액 ⑦");
      expectPass(layers(at([older(), ...amounts.map((a) => partial(a, 3 * EOK, 50 * EOK / 100))])), 13_857_144);
    }
  });
});

describe("상속 이력 불러오기 — 같은 날 행이 든 증여 이력", () => {
  const resolve = (priorGifts: PriorGift[], donor: GiftDonorRelation = "father") => {
    const f = form(priorGifts, donor, { giftItems: [cash(2 * EOK)] });
    const result = calcGiftTax(buildGiftTaxInput(f));
    return resolveRoundComputedTax(
      JSON.parse(JSON.stringify(f)),
      JSON.parse(JSON.stringify(result)),
      "inheritance",
      true,
      2 * EOK,
    );
  };

  it("다른 부모 같은 날 — 산출세액·공제를 가액으로 안분(상증령 §46①2호)", () => {
    // 4.5억 → 80,000,000 × 2/5 = 32,000,000 · 2억 − 5천만 × 2/5 = 180,000,000
    const want = { kind: "ok", roundComputedTax: 32_000_000, roundTaxBase: 180_000_000 };
    expect(resolve([row("mother", NOW, 3 * EOK, 2.5 * EOK, 40 * EOK / 100)])).toMatchObject(want);
    expect(resolve([row("mother", NOW, 3 * EOK, 2.7 * EOK, 44 * EOK / 100)])).toMatchObject(want);
  });

  it("모 500만 같은 날 — 151,219,513 · 20,487,804", () => {
    // 1.55억 → 21,000,000 × 200/205 = 20,487,804 · 2억 − floor(5천만 × 200/205 = 48,780,487.8) = 151,219,513
    expect(resolve([row("mother", NOW, 500 * MAN, 0, 0)])).toMatchObject({
      kind: "ok",
      roundComputedTax: 20_487_804,
      roundTaxBase: 151_219_513,
    });
  });

  it("D6 — 같은 증여자·조부모·형제의 같은 날 행은 종전 값 그대로", () => {
    expect(resolve([row("father", NOW, 3 * EOK, 2.5 * EOK, 40 * EOK / 100)])).toMatchObject({
      kind: "ok",
      roundComputedTax: 40_000_000,
      roundTaxBase: 200_000_000,
    });
    for (const donor of ["grandparent", "sibling"] as const) {
      const prior = row(donor, NOW, 1 * EOK, 5000 * MAN, 500 * MAN, { sameDonorAsCurrent: true });
      expect(resolve([prior], donor).kind).toBe("ok");
    }
  });

  it("같은 날 행의 ⑤·⑦이 서로 다른 옛 이력은 후보에서 뺀다", () => {
    const rows = [row("mother", "2024-03-01", 1 * EOK, 5000 * MAN, 500 * MAN), row("mother", "2024-03-01", 2 * EOK, 1.5 * EOK, 20 * EOK / 100)];
    expect(resolve(rows)).toMatchObject({ kind: "excluded", reason: "round_tax_base_unresolved" });
  });

  it("앞 증여를 가산하지 않은 이력은 같은 날 행 값이 달라도 그 사유로 빼지 않는다", () => {
    const rows = [row("mother", "2024-03-01", 1 * EOK, 5000 * MAN, 500 * MAN), row("mother", "2024-03-01", 2 * EOK, 1.5 * EOK, 20 * EOK / 100)];
    const input = JSON.parse(JSON.stringify(form(rows)));
    const result = { computedTax: 0, taxBase: 0, priorGiftsNotAggregated: true, creditDetail: { giftTaxCredit: 0 } };
    const out = resolveRoundComputedTax(input, result, "inheritance", true, 2 * EOK);
    expect(out.kind === "excluded" ? out.message : "").not.toContain("같은 날");
  });

  it("같은 날 다른 부모 행이 둘이면 직접 입력", () => {
    const m = row("mother", NOW, 1 * EOK, 5000 * MAN, 500 * MAN);
    expect(resolve([m, m]).kind).toBe("excluded");
  });

  it("증여재산공제 외의 공제로 나눌 수 없는 이력은 직접 입력만 안내하고, 옛 저장분만 다시 저장을 안내한다", () => {
    const mom = row("mother", NOW, 3 * EOK, 2.5 * EOK, 40 * EOK / 100);
    const f = form([mom], "father", { giftItems: [cash(2 * EOK)] });
    const input = JSON.parse(JSON.stringify(f));
    const messageOf = (result: unknown) => {
      const out = resolveRoundComputedTax(input, JSON.parse(JSON.stringify(result)), "inheritance", true, 2 * EOK);
      return out.kind === "excluded" ? out.message : "ok";
    };
    // 혼인 공제 1억 — 5억 − 5천만 − 1억 = 3.5억. 현재 버전 결과라 다시 저장해도 같다
    const married = calcGiftTax(buildGiftTaxInput({ ...f, marriageExemption: "100000000" }));
    expect([married.aggregatedGiftValue, married.taxBase]).toEqual([5 * EOK, 3.5 * EOK]);
    expect(messageOf(married)).toContain("직접 입력하세요");
    expect(messageOf(married)).not.toContain("다시 계산해 저장");
    // 같은 날 행을 합산하지 않고 저장한 옛 결과 — 합산 가액이 두 가액 합이 아니다
    const stale = { ...calcGiftTax(buildGiftTaxInput(f)), aggregatedGiftValue: 2 * EOK, taxBase: 1.5 * EOK };
    expect(messageOf(stale)).toContain("다시 계산해 저장");
  });
});
