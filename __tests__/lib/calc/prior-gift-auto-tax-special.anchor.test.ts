/**
 * 상속세 사전증여 특례 행(조특법 §30의5 창업자금·§30의6 가업승계)의 기납부 증여세 자동값 (RO2612 확인 필요 2)
 *
 * 법령(2026-12-09 KoreanLaw MCP 원문 실독):
 *   - 상증법 §28① — 공제하는 증여세액은 「증여 당시의 그 증여재산에 대한 증여세산출세액」.
 *   - 조특법 §30의5①(현행) — 「…창업자금[증여세 과세가액 50억원(…10명 이상을 신규 고용한 경우에는 100억원)을 한도로 하며…]에
 *     대해서는 증여세 과세가액에서 5억원을 공제하고 세율을 100분의 10으로 하여 증여세를 부과한다. 이 경우 창업자금을 2회 이상
 *     증여받거나 부모로부터 각각 증여받는 경우에는 각각의 증여세 과세가액을 합산하여 적용한다.」
 *   - 조특법 §30의6⑤(현행) — 「제30조의5제8항부터 제13항까지의 규정을 준용한다」 — ① 후단(2회 이상 합산)은 준용 범위에 없다.
 *     가업승계 2회차 합산 근거는 확인 필요 → 2회차 기대값을 숫자로 고정하지 않고 증여세 계산기 스트림과 같은지만 본다.
 *
 * 수정 전 실측(origin/master 36eed82c4): 특례 행도 일반 산식(§53 공제 + §56 누진세율)으로 채웠다.
 *   가업 2012 20억 → 628,000,000 · 가업 2016 80억 → 3,515,000,000 · 가업 2024 80억 → 3,515,000,000 ·
 *   창업 2016 40억 → 1,515,000,000 (아래 BEFORE 표).
 * 자동값은 증여일 시행본 최대 한도 옵션(10명 이상 신규 고용·영위 30년)으로 계산한다 — 최소~최대 한도 사이 가액은 ⑧·⑫가 막지
 * 않으므로(사용자 결정 2-1 ①) 최소 한도로 자르면 자동값이 과소해진다(2016 창업 40억: 250,000,000 ≠ 350,000,000).
 */
import { describe, expect, it } from "vitest";

import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { isAutoPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { calcSpecialTreatmentStream } from "@/lib/tax-engine/gift-special-stream";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

type Kind = "startup" | "family_business";
const EOK = 100_000_000;

const row = (giftDate: string, giftAmount: number, type: Kind | undefined, over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxPaid: 0,
  ...(type ? { specialTreatmentType: type } : {}),
  ...over,
});

// 증여세 계산기에서 연령 요건(§30의5①·§30의6①)을 갖춘 같은 증여 — 사전증여 행 자동값은 연령을 다시 묻지 않는다
const AGES_MET = { specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 } as const;
const MAX = { isFiledOnTime: false, startupNewHiresAtLeast10: true, familyBusinessYears: 30, ...AGES_MET } as const;
// 증여자 요건(§30의5①·§30의6①)도 갖춘 증여 — 부(RO2612 별건 2)
const FATHER = { donor: "father" } as const;
const stream = (type: Kind, amount: number, date: string, priors: PriorGift[] = []) =>
  calcSpecialTreatmentStream(amount, priors, { ...MAX, specialTreatment: type }, date, FATHER, []).finalTax;

// [종류, 증여일, 가액, 수정 후 기대값, 수정 전 일반 산식 값]
const SINGLE: [Kind, string, number, number, number][] = [
  ["family_business", "2012-06-01", 20 * EOK, 150_000_000, 628_000_000],
  ["family_business", "2016-06-01", 80 * EOK, 1_200_000_000, 3_515_000_000],
  ["family_business", "2024-06-01", 80 * EOK, 700_000_000, 3_515_000_000],
  // 2023 가업 500억 — 영위 10년 한도(300억)로 자르면 5,200,000,000. 30년 한도(600억) 안이라 전액 특례
  ["family_business", "2023-06-01", 500 * EOK, 9_200_000_000, 0],
  // 2016 창업 40억 — 고용 10명 미만 한도 30억과 10명 이상 50억 사이: (40억 − 5억) × 10%
  ["startup", "2016-06-01", 40 * EOK, 350_000_000, 0],
  ["startup", "2010-06-01", 20 * EOK, 150_000_000, 0],
  ["startup", "2015-06-01", 25 * EOK, 200_000_000, 0],
];

describe("특례 행 1건 — 증여일 시행본 특례 공제·세율 (최대 한도 옵션)", () => {
  it.each(SINGLE)("%s %s %d → %d", (type, date, amount, expected, before) => {
    const tax = autoComputePriorGiftTaxInList([row(date, amount, type)], 0);
    expect(tax).toBe(expected);
    if (before > 0) expect(tax).not.toBe(before);
    // 단일 소스 — 증여세 계산기 특례 스트림과 같은 값
    expect(tax).toBe(stream(type, amount, date));
  });

  it("2016 창업 40억은 최소 한도(30억)로 자르지 않는다", () => {
    const minLimit = calcSpecialTreatmentStream(40 * EOK, [], { isFiledOnTime: false, specialTreatment: "startup", ...AGES_MET }, "2016-06-01", FATHER, []);
    expect(minLimit.finalTax).toBe(250_000_000);
    expect(autoComputePriorGiftTaxInList([row("2016-06-01", 40 * EOK, "startup")], 0)).toBe(350_000_000);
  });

  it("증여일이 비었거나 신설 전이면 0 (⑧·⑫가 신설 전을 막는다)", () => {
    expect(autoComputePriorGiftTaxInList([row("", 20 * EOK, "startup")], 0)).toBe(0);
    expect(autoComputePriorGiftTaxInList([row("2005-06-01", 20 * EOK, "startup")], 0)).toBe(0);
    expect(autoComputePriorGiftTaxInList([row("2007-06-01", 20 * EOK, "family_business")], 0)).toBe(0);
  });
});

describe("같은 수증자·같은 유형 앞 회차 — 합산 특례세액 − 앞 회차 기납부 특례세액", () => {
  it("창업자금 2회(§30의5① 후단): 2016 20억(150,000,000) + 2017 20억 → (40억 − 5억) × 10% − 150,000,000 = 200,000,000", () => {
    const gifts = [row("2016-06-01", 20 * EOK, "startup", { giftTaxPaid: 150_000_000 }), row("2017-06-01", 20 * EOK, "startup")];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(200_000_000);
    // 앞 회차는 뒤 회차를 보지 않는다
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(150_000_000);
  });

  it("같은 날이면 입력 순서로 앞뒤를 정한다", () => {
    const gifts = [row("2016-06-01", 20 * EOK, "startup", { giftTaxPaid: 150_000_000 }), row("2016-06-01", 20 * EOK, "startup")];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(200_000_000);
  });

  it("다른 수증자·다른 유형·일반 증여 행은 합산하지 않는다", () => {
    const gifts = [
      row("2016-06-01", 20 * EOK, "startup", { giftTaxPaid: 150_000_000, doneeId: "c2" }),
      row("2016-06-01", 20 * EOK, undefined, { giftTaxPaid: 1 }),
      row("2017-06-01", 20 * EOK, "startup"),
    ];
    expect(autoComputePriorGiftTaxInList(gifts, 2)).toBe(150_000_000);
  });

  it("가업승계 2회차 — 증여세 계산기 스트림과 같은 값(합산 근거 §30의6⑤ 범위는 확인 필요 — 숫자 고정 안 함)", () => {
    const first = row("2016-06-01", 40 * EOK, "family_business", { giftTaxPaid: 400_000_000 });
    const gifts = [first, row("2017-06-01", 40 * EOK, "family_business")];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(
      stream("family_business", 40 * EOK, "2017-06-01", [{ ...first, priorSpecialTaxPaid: 400_000_000 }]),
    );
  });
});

describe("§30의6② 가업승계 수증자 2명 이상 — 자동 세액을 채우지 않는다(familyBusinessMultiDoneeAutoTaxBase와 같은 수증자 구분)", () => {
  it("두 수증자의 가업승계 행은 0", () => {
    const gifts = [row("2021-06-01", 50 * EOK, "family_business"), row("2021-06-01", 50 * EOK, "family_business", { doneeId: "c2" })];
    expect(autoComputePriorGiftTaxInList(gifts, 0)).toBe(0);
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(0);
  });
  it("창업자금은 수증자가 여럿이어도 각자 계산한다", () => {
    const gifts = [row("2021-06-01", 20 * EOK, "startup"), row("2021-06-01", 20 * EOK, "startup", { doneeId: "c2" })];
    expect(autoComputePriorGiftTaxInList(gifts, 1)).toBe(150_000_000);
  });
});

describe("목록 갱신 refreshAggregatedPriorGiftTaxes — 특례 행도 앞 회차가 바뀌면 다시 계산", () => {
  it("앞 창업 회차 가액을 고치면 뒤 회차 자동값이 바뀐다", () => {
    const prev = [row("2016-06-01", 20 * EOK, "startup", { giftTaxPaid: 150_000_000 }), row("2017-06-01", 20 * EOK, "startup", { giftTaxPaid: 200_000_000 })];
    // 앞 회차 카드가 자기 값을 이미 고친 상태(30억 → 250,000,000)
    const next = [{ ...prev[0], giftAmount: 30 * EOK, giftTaxPaid: 250_000_000 }, prev[1]];
    const out = refreshAggregatedPriorGiftTaxes(prev, next);
    // (50억 − 5억) × 10% − 250,000,000
    expect(out[1].giftTaxPaid).toBe(200_000_000);
    const next2 = [{ ...prev[0], giftAmount: 10 * EOK, giftTaxPaid: 50_000_000 }, prev[1]];
    // (30억 − 5억) × 10% − 50,000,000
    expect(refreshAggregatedPriorGiftTaxes(prev, next2)[1].giftTaxPaid).toBe(200_000_000);
    const next3 = [{ ...prev[0], giftAmount: 25 * EOK, giftTaxPaid: 200_000_000 }, prev[1]];
    // (45억 − 5억) × 10% − 200,000,000
    expect(refreshAggregatedPriorGiftTaxes(prev, next3)[1].giftTaxPaid).toBe(200_000_000);
    const next4 = [{ ...prev[0], giftDate: "2018-06-01" }, prev[1]];
    // 앞 회차가 뒤로 가면 2017 행은 단독: (20억 − 5억) × 10%
    expect(refreshAggregatedPriorGiftTaxes(prev, next4)[1].giftTaxPaid).toBe(150_000_000);
  });

  it("직접 입력한 뒤 회차 값은 덮지 않는다", () => {
    const prev = [row("2016-06-01", 20 * EOK, "startup", { giftTaxPaid: 150_000_000 }), row("2017-06-01", 20 * EOK, "startup", { giftTaxPaid: 123_456_789 })];
    const next = [{ ...prev[0], giftDate: "2018-06-01" }, prev[1]];
    expect(refreshAggregatedPriorGiftTaxes(prev, next)[1].giftTaxPaid).toBe(123_456_789);
  });

  it("예전 일반 산식 자동값이 남은 특례 행도 자동값으로 본다(결정 2-2 ②)", () => {
    const legacy = autoComputePriorGiftTax(20 * EOK, "lineal_descendant", "2012-06-01");
    expect(legacy).toBe(628_000_000);
    const gifts = [row("2012-06-01", 20 * EOK, "family_business", { giftTaxPaid: legacy })];
    expect(isAutoPriorGiftTax(gifts, 0)).toBe(true);
    expect(isAutoPriorGiftTax([{ ...gifts[0], giftTaxPaid: 123_456_789 }], 0)).toBe(false);
  });
});

describe("목록 갱신 — 이력에서 불러온 행(sourceCalculationId)은 실제 납부액이라 다시 계산하지 않는다 (RO2612 별건 3)", () => {
  // 이력 2회차(2020 창업 4억, 앞 1회차 3억 합산 후 그 회차에 낸 특례세액 (7억 − 5억) × 10% = 20,000,000)는 지금 목록의 자동값과
  // 우연히 같다. 수정 전(origin/master d193a2cfc)에는 앞 회차를 고치면 자동값으로 보고 다시 계산했다 — 1회차를 2억으로 고치면
  // (6억 − 5억) × 10% = 10,000,000으로 덮였다(이력의 실제 납부액 20,000,000이 사라짐).
  const r1 = row("2018-06-01", 3 * EOK, "startup", { giftTaxPaid: 0, sourceCalculationId: "h1" });
  const r2 = row("2020-06-01", 4 * EOK, "startup", { giftTaxPaid: 20_000_000, sourceCalculationId: "h2" });

  it("전제 — 이력 2회차 납부액이 지금 목록 자동값과 같다", () => {
    expect(autoComputePriorGiftTaxInList([r1, r2], 1)).toBe(20_000_000);
  });

  it("앞 회차를 고쳐도 이력 행 기납부 증여세는 그대로", () => {
    // 1회차 카드에서 가액을 고치면 hasUserEditedFields가 sourceCalculationId를 지운다
    const { sourceCalculationId: _src, ...edited } = { ...r1, giftAmount: 2 * EOK };
    const out = refreshAggregatedPriorGiftTaxes([r1, r2], [edited, r2]);
    expect(out[1].giftTaxPaid).toBe(20_000_000);
  });

  it("일반 이력 행도 같다 — 직접 입력한 일반 자동값 행은 종전대로 다시 계산", () => {
    const g1 = row("2016-06-01", 1 * EOK, undefined);
    const g2Auto = row("2018-06-01", 2 * EOK, undefined);
    const prevAuto = [g1, { ...g2Auto, giftTaxPaid: autoComputePriorGiftTaxInList([g1, g2Auto], 1) }];
    const prevHist = [g1, { ...prevAuto[1], sourceCalculationId: "h3" }];
    const nextOf = (prev: PriorGift[]) => [{ ...prev[0], giftAmount: 2 * EOK }, prev[1]];
    expect(refreshAggregatedPriorGiftTaxes(prevAuto, nextOf(prevAuto))[1].giftTaxPaid).not.toBe(prevAuto[1].giftTaxPaid);
    expect(refreshAggregatedPriorGiftTaxes(prevHist, nextOf(prevHist))[1].giftTaxPaid).toBe(prevHist[1].giftTaxPaid);
  });
});
