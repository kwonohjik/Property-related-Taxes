/**
 * 상속세 사전증여 특례 행 기납부 증여세 자동값 → 결정세액 (RO2612 확인 필요 2 · 사용자 결정 2-2 ②)
 *
 * 조특법 §30의5⑩(§30의6⑤ 준용): 「…같은 조 제2항에도 불구하고 상속세 산출세액에서 창업자금에 대한 증여세액을 공제한다」
 * — 자동값이 일반 산식(§53 공제 + §56 누진세율)이면 특례 증여세보다 3~5배 커서 결정세액이 그만큼 작게 나왔다.
 * 상증법 §28① — 공제하는 세액은 「증여 당시의 그 증여재산에 대한 증여세산출세액」(2026-12-09 KoreanLaw MCP 원문).
 *
 * 입력: 상속인 배우자·장남, 현금 100억(배우자 50억·장남 50억 협의분할), 사전증여 = 장남의 특례 1건(한도 안).
 * 저장값이 예전 일반 산식 자동값인 행을 ④ buildInput과 같은 헬퍼(applySpecialPriorGiftTaxMigration)로 바꿔 엔진에 넣는다.
 * 수정 전 결정세액(origin/master 36eed82c4 실측) → 수정 후:
 *   C 가업 2012-06-01 20억 / 개시 2020-06-01: 자동값 628,000,000 → 150,000,000 · 결정세액 3,064,715,000 → 3,528,375,000
 *   D 가업 2016-06-01 80억 / 개시 2024-06-01: 3,515,000,000 → 1,200,000,000 · 3,174,325,000 → 5,419,875,000
 *   F 가업 2024-06-01 80억 / 개시 2026-06-01: 3,515,000,000 → 700,000,000 · 3,174,325,000 → 5,904,875,000
 *   E 창업 2015-06-01 25억 / 개시 2020-06-01: 820,000,000 → 200,000,000 · 3,120,975,000 → 3,722,375,000
 *   G 창업 2010-06-01 20억 / 개시 2019-06-01: 628,000,000 → 150,000,000 · 3,064,715,000 → 3,528,375,000
 * 결정세액 차이 = (자동값 차이) × 97%(§69 신고세액공제 3%) — 예 C: 478,000,000 × 0.97 = 463,660,000. 산출세액은 그대로.
 */
import { describe, expect, it } from "vitest";

import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1985-01-01" };
const HEIRS = [SP, CH];
const ITEMS = [
  { id: "a", category: "cash", name: "a", marketValue: 5e9, heirAllocations: [{ heirId: "sp", amount: 5e9 }] },
  { id: "b", category: "cash", name: "b", marketValue: 5e9, heirAllocations: [{ heirId: "ch", amount: 5e9 }] },
] as EstateItem[];
const mk = (deathDate: string, gifts: PriorGift[]) =>
  ({
    decedentType: "resident", deathDate, estateItems: ITEMS, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: gifts, heirs: HEIRS, deductionInput: { heirs: HEIRS },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as InheritanceTaxInput;
const gift = (type: "startup" | "family_business", giftDate: string, giftAmount: number, giftTaxPaid: number): PriorGift =>
  ({
    giftDate, isHeir: true, beneficiaryType: "heir", doneeId: "ch", doneeRelation: "lineal_descendant",
    giftAmount, giftTaxPaid, specialTreatmentType: type,
  }) as PriorGift;

// [사례, 종류, 증여일, 가액, 개시일, 예전 자동값, 특례 자동값, 수정 전 결정세액, 수정 후 결정세액]
const CASES: [string, "startup" | "family_business", string, number, string, number, number, number, number][] = [
  ["C", "family_business", "2012-06-01", 2e9, "2020-06-01", 628_000_000, 150_000_000, 3_064_715_000, 3_528_375_000],
  ["D", "family_business", "2016-06-01", 8e9, "2024-06-01", 3_515_000_000, 1_200_000_000, 3_174_325_000, 5_419_875_000],
  ["F", "family_business", "2024-06-01", 8e9, "2026-06-01", 3_515_000_000, 700_000_000, 3_174_325_000, 5_904_875_000],
  ["E", "startup", "2015-06-01", 2.5e9, "2020-06-01", 820_000_000, 200_000_000, 3_120_975_000, 3_722_375_000],
  ["G", "startup", "2010-06-01", 2e9, "2019-06-01", 628_000_000, 150_000_000, 3_064_715_000, 3_528_375_000],
];

describe("저장된 예전 일반 산식 자동값 → 특례 자동값 교체 후 결정세액", () => {
  it.each(CASES)("%s %s %s", (_k, type, date, amount, death, legacy, special, before, after) => {
    // 전제: 저장값은 예전 자동값(일반 산식) 그대로
    expect(autoComputePriorGiftTax(amount, "lineal_descendant", date)).toBe(legacy);
    const stored = [gift(type, date, amount, legacy)];
    expect(calcInheritanceTax(mk(death, stored)).finalTax).toBe(before);

    const migrated = applySpecialPriorGiftTaxMigration(stored);
    expect(migrated[0].giftTaxPaid).toBe(special);
    const r = calcInheritanceTax(mk(death, migrated));
    expect(r.finalTax).toBe(after);
    // 특례 공제(§30의5⑩) 한 성분만 바뀐다 — 산출세액은 같다
    expect(r.computedTax).toBe(calcInheritanceTax(mk(death, stored)).computedTax);
  });
});

describe("교체하지 않는 값 — 직접 입력·이력 채움·0", () => {
  it("예전 자동값이 아닌 값(신고서에서 옮긴 값)은 그대로 — 같은 배열", () => {
    const manual = [gift("family_business", "2012-06-01", 2e9, 123_456_789)];
    expect(applySpecialPriorGiftTaxMigration(manual)).toBe(manual);
  });
  it("이력에서 불러온 행(sourceCalculationId)은 예전 자동값과 같아도 그대로", () => {
    const fromHistory = [{ ...gift("family_business", "2012-06-01", 2e9, 628_000_000), sourceCalculationId: "calc-1" }];
    expect(applySpecialPriorGiftTaxMigration(fromHistory)).toBe(fromHistory);
  });
  it("일반 증여 행의 같은 값은 건드리지 않는다", () => {
    const general = [{ ...gift("startup", "2012-06-01", 2e9, 628_000_000), specialTreatmentType: undefined }];
    expect(applySpecialPriorGiftTaxMigration(general)).toBe(general);
  });
  it("§30의6② 가업승계 수증자 2명 이상이면 교체하지 않는다(자동 세액 없음 — 확인 필요)", () => {
    const multi = [
      gift("family_business", "2021-06-01", 2e9, autoComputePriorGiftTax(2e9, "lineal_descendant", "2021-06-01")),
      { ...gift("family_business", "2021-06-01", 2e9, 0), doneeId: "sp" },
    ];
    expect(applySpecialPriorGiftTaxMigration(multi)).toBe(multi);
  });
});

describe("앞 회차가 교체되면 같은 수증자 뒤 회차 자동값도 다시 계산한다", () => {
  it("창업 2016 20억(예전 자동값) + 2017 20억(그때의 특례 자동값) → 150,000,000 · 200,000,000", () => {
    const legacy = autoComputePriorGiftTax(2e9, "lineal_descendant", "2016-06-01");
    // 앞 회차에 예전 값이 남아 있을 때의 뒤 회차 특례 자동값: (40억 − 5억) × 10% − 예전 값(0 미만이면 0)
    const stale = Math.max(0, 350_000_000 - legacy);
    const gifts = [gift("startup", "2016-06-01", 2e9, legacy), gift("startup", "2017-06-01", 2e9, stale)];
    const out = applySpecialPriorGiftTaxMigration(gifts);
    expect(out.map((g) => g.giftTaxPaid)).toEqual([150_000_000, 200_000_000]);
  });
});
