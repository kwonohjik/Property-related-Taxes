/**
 * 구 상증법 §28②·§58② — 2001.1.1. 전 상속개시·증여분 증여세액공제 한도 = 재산가액 비율 (RO2612 별건 5, 2026-12-09)
 *
 * 법령(KoreanLaw MCP 2026-12-09 실독):
 *   §28②(1997.1.1. MST 51688 · 1999.1.1. MST 51687 · 2000.7.1. MST 52168 — 같은 글자)
 *     전단 「상속세산출세액에 상속재산(第13條의 規定에 의하여 相續財産에 加算하는 贈與財産을 포함한다…)중 가산한
 *     증여재산이 차지하는 비율을 곱하여 계산한 금액을 한도로 한다.」
 *     후단 「…각자가 납부할 상속세액에 그 상속인 또는 수유자가 받았거나 받을 상속재산중 가산한 증여재산이 차지하는 비율…」
 *   구 §3③ 「제1항의 규정에 의한 상속재산에는 제13조의 규정에 의하여 상속재산에 가산하는 증여재산중 상속인 또는 수유자가
 *     받은 증여재산을 포함한다.」 → 후단 약분 분모 = 상속재산 + 상속인·수유자 가산 증여(손자 등 비상속인 증여 제외)
 *   §58②(같은 시기) 「…당해 증여재산의 가액과 … 가산한 증여재산의 가액의 합계액에 대하여 가산한 증여재산가액이 차지하는 비율…」
 *   법률 제6301호 부칙 제2조 「이 법은 이 법 시행후 최초로 상속이 개시되거나 증여하는 것부터 적용한다.」(2001.1.1. 시행)
 * 결정(2026-12-09): 「상속재산」 = 상속세 과세가액 상당액(과세가액에 §13 가산 증여가 이미 들어 있어 다시 더하지 않는다).
 *
 * 수정 전 값은 master 4a973fd6b 엔진 실측(과세표준 비율 — 시기 분기 없음).
 */
import { describe, expect, it } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { balanceAllocationTotals } from "@/lib/tax-engine/inheritance-allocation-corporate";
import { heirValueRatioLimit } from "@/lib/tax-engine/inheritance-gift-credit-value-ratio";
import type { HeirTaxBreakdown } from "@/lib/tax-engine/types/inheritance-gift.types";
import type {
  GiftTaxInput,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

function run(deathDate: string, gifts: PriorGift[], heirs: Heir[], cash: number) {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: cash }],
    heirs,
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
}

const child: Heir = { id: "c1", name: "자녀", relation: "child", birthDate: "1960-01-01" };
const spouse: Heir = { id: "sp", name: "배우자", relation: "spouse", birthDate: "1935-01-01" };
const grandson = { id: "g1", name: "손자", relation: "other", birthDate: "1985-01-01" } as Heir;

const childGift = (giftDate: string, giftAmount = 300_000_000, giftTaxBase = 270_000_000, giftTaxPaid = 44_000_000): PriorGift => ({
  giftDate,
  isHeir: true,
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  giftAmount,
  giftTaxBase,
  giftTaxPaid,
});

const sumFinal = (r: ReturnType<typeof calcInheritanceTax>) =>
  Object.values(r.heirAllocationResult?.perHeir ?? {}).reduce((s, p) => s + p.finalTax, 0);

describe("§28② 후단 — 단일 상속인 (P1)", () => {
  // 1999-06-01 상속, 자녀 1인, 현금 10억, 1997-06-01 자녀 증여 3억(과세표준 2.7억·증여세 44,000,000)
  //   과세가액 1,295,000,000(장례비 최소 5백만 차감, 증여 3억 가산) · 산출세액 178,500,000
  //   한도 = round(178,500,000 × 300,000,000 ÷ 1,295,000,000) = round(41,351,351.35) = 41,351,351
  //   결정 = (178,500,000 − 41,351,351) − round(137,148,649 × 10%) = 137,148,649 − 13,714,865 = 123,433,784
  //   (수정 전: 과세표준 비율 한도 60,622,642 → 공제 44,000,000 전액, 결정 121,050,000)
  const r = run("1999-06-01", [childGift("1997-06-01")], [child], 1_000_000_000);

  it("⑫b 한도 41,351,351 · 공제 41,351,351 · 결정세액 123,433,784(수정 전 121,050,000)", () => {
    expect(r.computedTax).toBe(178_500_000);
    const p = r.heirAllocationResult!.perHeir.c1;
    expect(p.priorGiftCreditLimit).toBe(41_351_351);
    expect(p.priorGiftCredit).toBe(41_351_351);
    expect(p.priorGiftCreditValueRatioGiftValue).toBe(300_000_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(41_351_351);
    expect(r.finalTax).toBe(123_433_784);
    expect(sumFinal(r)).toBe(r.finalTax);
  });

  it("echo giftCreditValueRatio — 분모 = 과세가액(가산 증여 포함, 다시 더하지 않음)", () => {
    expect(r.heirAllocationResult!.giftCreditValueRatio).toEqual({
      computedTax: 178_500_000,
      taxableEstateValue: 1_295_000_000,
      heirsEstateValue: 1_295_000_000,
    });
  });

  it("경계 — 2000-12-31 개시는 재산가액 비율, 2001-01-01 개시는 과세표준 비율(현행 그대로 121,050,000)", () => {
    expect(run("2000-12-31", [childGift("1997-06-01")], [child], 1_000_000_000).finalTax).toBe(123_433_784);
    const after = run("2001-01-01", [childGift("1997-06-01")], [child], 1_000_000_000);
    expect(after.finalTax).toBe(121_050_000);
    expect(after.heirAllocationResult!.perHeir.c1.priorGiftCreditLimit).toBe(60_622_642);
    expect(after.heirAllocationResult!.giftCreditValueRatio).toBeUndefined();
    expect(after.heirAllocationResult!.perHeir.c1.priorGiftCreditValueRatioGiftValue).toBeUndefined();
  });
});

describe("§28② 후단 — 배우자+자녀 (P4, Σ⑬ = 요약)", () => {
  // 1999-06-01, 현금 20억, 자녀 증여 3억 → 과세가액 2,295,000,000 · 산출세액 73,000,000
  //   자녀 한도 = round(73,000,000 × 300,000,000 ÷ 2,295,000,000) = round(9,542,483.66) = 9,542,484
  //   §69(10%) = round((15,303,614 + 48,153,902) × 10%) = round(6,345,751.6) = 6,345,752 — 총액 반올림(RO2612 별건 1)
  //   상속인별 내림 1,530,361 + 4,815,390, 남는 1원은 나머지가 큰 배우자(.4 > .2)
  //   배우자 ⑬ 15,303,614 → ⑭ 1,530,362 → ⑮ 13,773,252 · 자녀 ⑬ 48,153,902 → 신고 4,815,390 → ⑮ 43,338,512
  //   (종전 상속인별 반올림 합: 배우자 ⑮ 13,773,253 · 결정 57,111,765)
  //   (수정 전: 한도 47,493,976 · 공제 44,000,000 · 결정 26,100,000)
  const r = run("1999-06-01", [childGift("1997-06-01")], [spouse, child], 2_000_000_000);

  it("자녀 ⑫b 9,542,484 · 결정세액 57,111,764(수정 전 26,100,000) · Σ⑮ = 결정세액", () => {
    expect(r.computedTax).toBe(73_000_000);
    expect(r.heirAllocationResult!.perHeir.c1.priorGiftCreditLimit).toBe(9_542_484);
    expect(r.heirAllocationResult!.perHeir.c1.finalTax).toBe(43_338_512);
    expect(r.heirAllocationResult!.perHeir.sp.finalTax).toBe(13_773_252);
    expect(r.finalTax).toBe(57_111_764);
    expect(sumFinal(r)).toBe(r.finalTax);
  });
});

describe("§28② 전단·후단 분모가 갈리는 사례 — 상속인 + 비상속인(손자) 증여 (1999)", () => {
  // 1999-06-01, 현금 10억, 자녀 1997 증여 3억(증여세 60,000,000) + 손자(비상속인) 1998 증여 3억(증여세 55,000,000)
  //   과세가액 1,595,000,000(증여 6억 가산) · 산출세액 278,000,000
  //   손자 ⑩b(전단) = floor(278,000,000 × 3억 ÷ 1,595,000,000) = 52,288,401 → 공제 52,288,401 (수정 전 한도 68,547,945·공제 55,000,000)
  //   자녀 ⑫b(후단, 구 §3③) = round(278,000,000 × 3억 ÷ (1,595,000,000 − 손자 3억)) = round(64,401,544.4) = 64,401,544 → 공제 60,000,000
  //   ※ 분모에 손자 증여까지 넣으면(E + G 전체) 52,288,401로 자녀 공제가 줄어든다 — 그 식이 아님을 고정한다.
  const grandsonGift: PriorGift = {
    giftDate: "1998-01-01",
    isHeir: false,
    doneeId: "g1",
    doneeRelation: "lineal_descendant",
    giftAmount: 300_000_000,
    giftTaxBase: 270_000_000,
    giftTaxPaid: 55_000_000,
  };
  const r = run(
    "1999-06-01",
    [childGift("1997-06-01", 300_000_000, 270_000_000, 60_000_000), grandsonGift],
    [child, grandson],
    1_000_000_000,
  );

  it("손자 ⑩b 52,288,401 · 자녀 ⑫b 64,401,544 · 공제 합 112,288,401", () => {
    expect(r.computedTax).toBe(278_000_000);
    const a = r.heirAllocationResult!;
    expect(a.giftCreditValueRatio).toEqual({
      computedTax: 278_000_000,
      taxableEstateValue: 1_595_000_000,
      heirsEstateValue: 1_295_000_000,
    });
    expect(a.perHeir.g1.nonHeirGiftCreditLimit).toBe(52_288_401);
    expect(a.perHeir.g1.nonHeirGiftCredit).toBe(52_288_401);
    expect(a.perHeir.g1.priorGiftCreditValueRatioGiftValue).toBe(300_000_000);
    expect(a.perHeir.c1.priorGiftCreditLimit).toBe(64_401_544);
    expect(a.perHeir.c1.priorGiftCredit).toBe(60_000_000);
    expect(r.creditDetail!.giftTaxCredit).toBe(112_288_401);
    expect(sumFinal(r)).toBe(r.finalTax);
  });
});

describe("증여가 작아 재산가액 비율 한도가 더 큰 사례 — 공제가 늘어난다 (1999)", () => {
  // 1999-06-01, 현금 30억, 자녀 1997 증여 1억(과세표준 7천만·증여세 25,000,000)
  //   과세가액 3,095,000,000 · 산출세액 878,000,000
  //   한도 = round(878,000,000 × 1억 ÷ 3,095,000,000) = 28,368,336 → 공제 25,000,000 (수정 전 한도 23,684,008·공제 23,684,008)
  const r = run("1999-06-01", [childGift("1997-06-01", 100_000_000, 70_000_000, 25_000_000)], [child], 3_000_000_000);

  it("⑫b 28,368,336 · 공제 25,000,000 · 결정세액 767,700,000(수정 전 768,884,393)", () => {
    expect(r.computedTax).toBe(878_000_000);
    expect(r.heirAllocationResult!.perHeir.c1.priorGiftCreditLimit).toBe(28_368_336);
    expect(r.creditDetail!.giftTaxCredit).toBe(25_000_000);
    expect(r.finalTax).toBe(767_700_000);
  });
});

describe("증여세 §58② — 2001.1.1. 전 증여는 재산가액 비율", () => {
  // 父 1998-06-01 2억(⑦ 33,000,000·⑤ 1.7억) 뒤 2000-06-01 3억 → 합산 과세표준 4.7억 · 산출세액 84,000,000
  //   한도 = floor(84,000,000 × 2억 ÷ (3억 + 2억)) = 33,600,000 → 공제 Min(33,000,000, 33,600,000) = 33,000,000
  //   결정 = 51,000,000 − 10% 5,100,000 = 45,900,000 (수정 전 한도 30,382,978 → 결정 48,255,320)
  const prior = {
    giftDate: "1998-06-01",
    donor: "father",
    isHeir: false,
    giftAmount: 200_000_000,
    giftTaxPaid: 0,
    computedTax: 33_000_000,
    giftTaxBase: 170_000_000,
  } as PriorGift;
  const input = (giftDate: string): GiftTaxInput =>
    ({
      giftDate,
      donorRelation: "lineal_ascendant_adult",
      donor: "father",
      giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: 300_000_000 }],
      priorGiftsWithin10Years: [prior],
      isGenerationSkip: false,
      isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult" },
      creditInput: { isFiledOnTime: true },
    }) as GiftTaxInput;

  it("2000-06-01 증여 — 한도 33,600,000 · 공제 33,000,000 · 결정 45,900,000 · echo valueRatio", () => {
    const r = calcGiftTax(input("2000-06-01"));
    expect(r.computedTax).toBe(84_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(33_600_000);
    expect(r.priorGiftCreditDetail?.valueRatio).toEqual({ priorAddedValue: 200_000_000, aggregatedValue: 500_000_000 });
    expect(r.creditDetail!.giftTaxCredit).toBe(33_000_000);
    expect(r.finalTax).toBe(45_900_000);
  });

  it("2001-01-01 증여 — 과세표준 비율 그대로(한도 30,382,978 · 결정 48,255,320)", () => {
    const r = calcGiftTax(input("2001-01-01"));
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(30_382_978);
    expect(r.priorGiftCreditDetail?.valueRatio).toBeUndefined();
    expect(r.finalTax).toBe(48_255_320);
  });
});

describe("상속세 사전증여 기납부 증여세 자동값 — 앞 회차 §58② 한도도 증여일로 가른다", () => {
  // 같은 자녀 1998-07-01 1억(기납부 13,000,000 직접 입력) 뒤 2000-07-01 2억: 합산 과세표준 2.7억 · 합산 산출세액 44,000,000
  //   2000 증여 — 한도 = floor(44,000,000 × 1억 ÷ 3억) = 14,666,666 → 앞 회차 공제 13,000,000 → 자동값 31,000,000
  //   (과세표준 비율이면 floor(44,000,000 × 7천만 ÷ 2.7억) = 11,407,407 → 32,592,593)
  const row = (giftDate: string, giftAmount: number, giftTaxPaid: number): PriorGift => ({
    giftDate,
    giftAmount,
    giftTaxPaid,
    isHeir: true,
    beneficiaryType: "heir",
    doneeId: "c1",
    doneeRelation: "lineal_descendant",
  });

  it("2000-07-01 분 31,000,000 · 2001-07-01 분은 과세표준 비율", () => {
    expect(autoComputePriorGiftTaxInList([row("1998-07-01", 100_000_000, 13_000_000), row("2000-07-01", 200_000_000, 0)], 1)).toBe(31_000_000);
    expect(autoComputePriorGiftTaxInList([row("1998-07-01", 100_000_000, 13_000_000), row("2001-07-01", 200_000_000, 0)], 1)).toBe(32_592_593);
  });
});

describe("§28② 후단 — 잔차 흡수자가 아닌 상속인(배우자) 일반 경로 (1999)", () => {
  // 현금 20억, 배우자 1997 증여 3억(증여세 30,000,000) + 자녀 1997 증여 3억(증여세 44,000,000)
  //   과세가액 2,595,000,000 · 산출세액 100,500,000 · 흡수자 = 자녀(과세표준 상당액 최다)
  //   배우자·자녀 한도 = round(100,500,000 × 3억 ÷ 2,595,000,000) = round(11,618,497.1) = 11,618,497
  const g = (doneeId: string, doneeRelation: PriorGift["doneeRelation"], giftTaxBase: number, giftTaxPaid: number): PriorGift => ({
    giftDate: "1997-06-01", isHeir: true, doneeId, doneeRelation, giftAmount: 300_000_000, giftTaxBase, giftTaxPaid,
  });
  const r = run("1999-06-01", [g("sp", "spouse", 0, 30_000_000), g("c1", "lineal_descendant", 270_000_000, 44_000_000)], [spouse, child], 2_000_000_000);

  it("배우자·자녀 ⑫b 11,618,497 · 공제 합 23,236,994 · 결정세액 69,536,705 = Σ⑮", () => {
    const a = r.heirAllocationResult!;
    expect(r.computedTax).toBe(100_500_000);
    expect(a.perHeir.c1.taxBaseShare).toBeGreaterThan(a.perHeir.sp.taxBaseShare);
    expect(a.perHeir.sp.priorGiftCreditLimit).toBe(11_618_497);
    expect(a.perHeir.c1.priorGiftCreditLimit).toBe(11_618_497);
    expect(r.creditDetail!.giftTaxCredit).toBe(23_236_994);
    expect(r.finalTax).toBe(69_536_705);
    expect(sumFinal(r)).toBe(r.finalTax);
  });
});

describe("§28② 후단 — 세대생략 수유자(손자) 수증: 할증 몫 = 할증 × 증여재산가액 ÷ 그 수유자 과세가액 상당액 (1999)", () => {
  // 할증 포함 결정(2026-12-09) 유지. 입력: 배우자 30억 · 장남 20억 · 손자 수유자 10억(협의분할), 손자 1997 증여 10억(증여세 6억)
  //   과세가액 6,995,000,000 · 산출세액 1,238,000,000 · 손자 할증 106,190,135 · 손자 과세가액 상당액 2,000,000,000
  //   한도 = round(1,238,000,000 × 10억 ÷ 6,995,000,000) + round(106,190,135 × 10억 ÷ 20억)
  //        = 176,983,560 + 53,095,068 = 230,078,628 → 공제 230,078,628 (손자가 잔차 흡수자 — ⑪ 바뀌어도 한도 그대로)
  const SP2: Heir = { id: "sp", relation: "spouse", name: "배우자" };
  const CH2: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1955-01-01" };
  const GS = { id: "gs", relation: "legatee", name: "손자", birthDate: "1975-01-01", isHeir: false, isGenerationSkipBeneficiary: true } as Heir;
  const item = (id: string, heirId: string, v: number) =>
    ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] });
  const G: PriorGift = {
    giftDate: "1997-06-01", isHeir: true, doneeId: "gs", giftAmount: 1_000_000_000, giftTaxPaid: 600_000_000,
    giftTaxBase: 970_000_000, priorGiftTaxBaseInputMode: "manual",
  } as PriorGift;
  const heirs = [SP2, CH2, GS];
  const r = calcInheritanceTax({
    decedentType: "resident", deathDate: "1999-06-01",
    estateItems: [item("a", "sp", 3e9), item("b", "ch", 2e9), item("c", "gs", 1e9)],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [G], heirs,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate: "1999-06-01" }, creditInput: { priorGifts: [G], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);

  it("손자 ⑫b 230,078,628 = 176,983,560 + 53,095,068 · Σ⑮ = 결정세액", () => {
    const p = r.heirAllocationResult!.perHeir.gs;
    expect(r.computedTax).toBe(1_238_000_000);
    expect(p.generationSkipSurcharge).toBe(106_190_135);
    expect(p.taxableValueShare).toBe(2_000_000_000);
    expect(r.heirAllocationResult!.giftCreditValueRatio?.heirsEstateValue).toBe(6_995_000_000);
    expect(p.priorGiftCreditLimit).toBe(176_983_560 + 53_095_068);
    expect(p.priorGiftCredit).toBe(230_078_628);
    expect(r.creditDetail!.giftTaxCredit).toBe(230_078_628);
    expect(sumFinal(r)).toBe(r.finalTax);
  });
});

describe("§28② 후단 한도 ≤ 각자가 납부할 상속세액 — 채무가 상속재산을 넘어 비율이 1을 넘는 사례 (1999, 리뷰 지적)", () => {
  // 법문: 「각자가 납부할 상속세액에 … 받았거나 받을 상속재산중 가산한 증여재산이 차지하는 비율을 곱하여 계산한 금액을 한도로
  //   각자가 납부할 상속세액에서 공제한다」 — 비율(부분 ÷ 전체)은 1을 넘지 않으므로 한도 ≤ 각자가 납부할 상속세액(⑪ + 할증).
  // 입력: 배우자 현금 2억 · 장남 현금 1억 · 채무 10억, 장남 1997 증여 10억(증여세 3억) · 며느리(비상속인) 1998 증여 10억(증여세 3억)
  //   과세가액 1,295,000,000 · 상속인 분모 295,000,000(= 과세가액 − 며느리 10억) · 산출세액 358,000,000 · 장남 ⑪ 263,685,201
  //   약분식 round(358,000,000 × 10억 ÷ 2.95억) = 1,213,559,322(비율 3.39)는 장남 ⑪을 넘는다 → 한도 = ⑪ 263,685,201
  //   (수정 전: ⑫b 1,213,559,322 · ⑫c 300,000,000 · 장남 ⑮ −32,683,320 · Σ⑮ −32,683,320 ≠ 결정세액 0)
  const SP3: Heir = { id: "sp", relation: "spouse", name: "배우자" };
  const CH3: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1955-01-01" };
  const DIL = { id: "dl", relation: "other", name: "며느리", birthDate: "1958-01-01", isHeir: false } as Heir;
  const item = (id: string, heirId: string, v: number) =>
    ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] });
  const chGift: PriorGift = {
    giftDate: "1997-06-01", isHeir: true, doneeId: "ch", doneeRelation: "lineal_descendant",
    giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000,
  };
  const dlGift: PriorGift = {
    giftDate: "1998-06-01", isHeir: false, doneeId: "dl", doneeRelation: "other_relative",
    giftAmount: 1_000_000_000, giftTaxBase: 995_000_000, giftTaxPaid: 300_000_000,
  };
  const runDebt = (gifts: PriorGift[], heirs: Heir[], estate: { sp: number; ch: number }, debt: number) =>
    calcInheritanceTax({
      decedentType: "resident", deathDate: "1999-06-01",
      estateItems: [item("a", "sp", estate.sp), item("b", "ch", estate.ch)],
      heirs, preGiftsWithin10Years: gifts, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
      debtItems: [{ id: "d1", category: "debt", name: "채무", amount: debt, heirAllocations: [{ heirId: "sp", amount: debt / 2 }, { heirId: "ch", amount: debt / 2 }] }],
      // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
      deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate: "1999-06-01" }, creditInput: { priorGifts: gifts, isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);

  it("장남 ⑫b = ⑪ + 할증 263,685,201 · ⑫c 263,685,201 · ⑮ ≥ 0 · Σ⑮ = 결정세액 0", () => {
    const r = runDebt([chGift, dlGift], [SP3, CH3, DIL], { sp: 200_000_000, ch: 100_000_000 }, 1_000_000_000);
    const a = r.heirAllocationResult!;
    expect(r.computedTax).toBe(358_000_000);
    expect(a.giftCreditValueRatio?.heirsEstateValue).toBe(295_000_000);
    const p = a.perHeir.ch;
    expect(p.computedTaxShare).toBe(263_685_201);
    expect(p.priorGiftCreditLimit).toBe(p.computedTaxShare + p.generationSkipSurcharge);
    expect(p.priorGiftCredit).toBe(263_685_201);
    expect(p.finalTax).toBe(0);
    // 며느리 ⑩b(전단) = floor(358,000,000 × 10억 ÷ 12.95억) = 276,447,876 — 비율 1 미만이라 그대로
    expect(a.perHeir.dl.nonHeirGiftCreditLimit).toBe(276_447_876);
    // 각자의 공제 합(263,685,201 + 276,447,876)이 산출세액을 넘는 부분은 없는 것으로 한다(서일46014-10996 — 세액공제 리뷰 N-11).
    //   종전에는 540,133,077을 공제하고 외국납부세액공제가 −182,133,077로 나왔다.
    expect(r.creditDetail!.giftTaxCredit).toBe(358_000_000);
    expect(r.creditDetail!.foreignTaxCredit).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(sumFinal(r)).toBe(r.finalTax);
  });

  it("전단 ⑩b — 비상속인 증여재산가액이 과세가액을 넘으면 비율 1(한도 = 산출세액)", () => {
    // 같은 입력에서 장남 증여 없이 며느리 증여만: 과세가액 2.95억 < 며느리 증여 10억 → 한도 = 산출세액
    const r = runDebt([dlGift], [SP3, CH3, DIL], { sp: 200_000_000, ch: 100_000_000 }, 1_000_000_000);
    const a = r.heirAllocationResult!;
    expect(a.giftCreditValueRatio!.taxableEstateValue).toBeLessThan(1_000_000_000);
    expect(a.perHeir.dl.nonHeirGiftCreditLimit).toBe(r.computedTax);
    expect(sumFinal(r)).toBe(r.finalTax);
  });
});

describe("증여세 §58② 2-스트림(조특법 특례 선택) — 일반 스트림도 2001.1.1. 전 증여는 재산가액 비율 (리뷰 지적 M15)", () => {
  // 엔진 단독 방어 anchor — 2006.1.1. 전 증여 + 창업자금 특례는 조특법 §30의5 신설 전(법률 제7839호 부칙 §2④)이라
  // ⑧·⑫가 막는 조합이다(`special-treatment-era-floor-parity.anchor.test.ts`). 화면·API로는 들어오지 않고,
  // 엔진을 직접 부를 때 일반 스트림 재산가액 비율 산식(2001.1.1. 전)만 고정한다.
  // 엔진은 신설 전 증여일에 연혁표 첫 구간(2006.1.1. 신설본 — 한도 30억·공제 5억·10%)을 쓴다(special-treatment-eras.ts).
  //   종전 입력 55억(현행 한도 50억 기준)은 한도 30억에서 초과분이 25억이 돼 이 anchor의 일반 스트림이 달라지므로,
  //   같은 초과분 5억을 남기도록 35억으로 바꿨다(일반 스트림 수치·한도·공제는 그대로, 특례분만 4.5억 → 2.5억).
  // 父 1998-06-01 2억(그 회차 산출세액 38,000,000 입력·과세표준 1.7억) 뒤 2000-06-01 현금 35억 창업자금 특례 →
  //   특례 한도 초과 5억이 일반 스트림으로: 일반 합산 증여가액 7억 · 과세표준 6.7억 · 산출세액 141,000,000
  //   특례분 (30억 − 5억) × 10% = 250,000,000 · 일반분 141,000,000 − 공제 − §69 10%
  //   한도 = floor(141,000,000 × 2억 ÷ 7억) = 40,285,714 → 공제 Min(38,000,000, 40,285,714) = 38,000,000
  //   (과세표준 비율이면 floor(141,000,000 × 1.7억 ÷ 6.7억) = 35,776,119 → 공제 35,776,119)
  const prior = {
    giftDate: "1998-06-01", donor: "father", isHeir: false, giftAmount: 200_000_000, giftTaxPaid: 0,
    computedTax: 38_000_000, giftTaxBase: 170_000_000,
  } as PriorGift;
  const calc = (giftDate: string) =>
    calcGiftTax({
      giftDate, donorRelation: "lineal_ascendant_adult", donor: "father",
      giftItems: [{ id: "g", category: "cash", name: "현금", marketValue: 3_500_000_000 }],
      priorGiftsWithin10Years: [prior], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult" },
      creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
    } as GiftTaxInput);

  it("2000-06-01 — ⑮ 한도 40,285,714 · echo valueRatio · 공제 38,000,000 · 결정 342,700,000", () => {
    const r = calc("2000-06-01");
    expect(r.computedTax).toBe(141_000_000);
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(40_285_714);
    expect(r.priorGiftCreditDetail?.valueRatio).toEqual({ priorAddedValue: 200_000_000, aggregatedValue: 700_000_000 });
    expect(r.creditDetail!.giftTaxCredit).toBe(38_000_000);
    expect(r.finalTax).toBe(342_700_000); // 특례 250,000,000 + 일반 92,700,000
  });

  it("2001-01-01 — 과세표준 비율 그대로(한도 35,776,119 · 결정 344,701,493)", () => {
    const r = calc("2001-01-01");
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(35_776_119);
    expect(r.priorGiftCreditDetail?.valueRatio).toBeUndefined();
    expect(r.creditDetail!.giftTaxCredit).toBe(35_776_119);
    expect(r.finalTax).toBe(344_701_493); // 특례 250,000,000 + 일반 94,701,493
  });
});

describe("흡수자 재계산 — 잔차로 ⑪이 바뀌면 상한(각자가 납부할 상속세액)도 따라간다 (balanceAllocationTotals 단위)", () => {
  // 합성 입력: 배부대상 산출세액 1,000,001 · 장남 ⑪ 600,000 · 배우자 ⑪ 400,000 → 잔차 +1은 과세표준상당액 최다 장남이 흡수(⑪ 600,001).
  //   장남 가산 증여재산가액 800 ≥ 상속인 분모 500 → 비율 1 이상이라 한도 = ⑪ + 할증. 재계산이 없으면 ⑫b·⑫c가 600,000에 남아 ⑬ = 1.
  const row = (id: string, tbs: number, c11: number, giftValue: number): HeirTaxBreakdown =>
    ({
      heirId: id, taxBaseShare: tbs, indirectTaxBaseShare: tbs, directTaxBaseShare: 0, computedTaxShare: c11,
      generationSkipSurcharge: 0, taxableValueShare: 1_000, priorGiftCredit: giftValue > 0 ? c11 : 0,
      priorGiftCreditLimit: giftValue > 0 ? c11 : 0, priorGiftCreditValueRatioGiftValue: giftValue,
      preFilingCreditTax: giftValue > 0 ? 0 : c11, filingCredit: 0, finalTax: 0, isTaxPayer: true,
    }) as HeirTaxBreakdown;
  const perHeir = { ch: row("ch", 600, 600_000, 800), sp: row("sp", 400, 400_000, 0) };
  balanceAllocationTotals({
    perHeir, payerIds: ["ch", "sp"], corporateBequestIds: [], indirectNumerator: 1_000, indirectDenominator: 1_000,
    distributableTax: 1_000_001, computedTaxShareDenominator: 1_000, isFiledOnTime: false, filingRatePct: 0,
    computedTaxByDonee: new Map([["ch", 900_000]]), creditTaxBaseByDonee: new Map(), giftCreditExcludedByThreshold: false,
    giftCreditValueRatio: true,
    valueRatioLimitOf: (h) =>
      heirValueRatioLimit(
        { computedTax: 1_000_001, heirsEstateValue: 500, surcharge: h.generationSkipSurcharge, heirValue: h.taxableValueShare, payableTax: h.computedTaxShare + h.generationSkipSurcharge },
        h.priorGiftCreditValueRatioGiftValue ?? 0,
      ),
  });

  it("장남 ⑪ 600,001 · ⑫b 600,001 · ⑫c 600,001 · ⑬ 0", () => {
    expect(perHeir.ch.computedTaxShare).toBe(600_001);
    expect(perHeir.ch.priorGiftCreditLimit).toBe(600_001);
    expect(perHeir.ch.priorGiftCredit).toBe(600_001);
    expect(perHeir.ch.preFilingCreditTax).toBe(0);
  });
});
