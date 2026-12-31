/**
 * 상속인별 배부(집계표 ⑪~⑮) ↔ §29 외국납부·§30 단기재상속 세액공제 상속인별 안분 (RO2612 법령 근거 레인 inh-29-30)
 *
 * 사용자 결정(2026-12-08):
 *  1) §29·§30 공제액 합계를 상증령 §3① 납부비율(⑪ 배부와 같은 과세표준상당액 비율)로 납세의무자에게 안분해
 *     ⑬ = ⑪ + 할증 − ⑫c − 안분액. ⑭(§69)·⑮는 재계산. 영리법인 몫은 자연인 납세의무자가 흡수(Σ안분 = §29+§30).
 *     — 이 배부 방식을 직접 정한 해석례는 없다(확인 필요). 상증법 §3의2①·§28② 후단만 상속인별 귀속을 명문으로 둔다.
 *  2) 조특법 §30의5⑩ 「같은 조 제2항에도 불구하고」 — 특례 증여세액은 ⑫c에서 §28② 후단 한도를 받지 않는다.
 *  3) ⑬이 음수가 되는 상속인은 0, 다 못 뺀 공제는 나머지 납세의무자에게 같은 비율로 재배부.
 *
 * 입력: 배우자 아파트 60억·장남 현금 40억, 2026-01-01 개시, 기한 내 신고 (선행 조사 probe와 같음).
 * 기대값은 엔진 출력이 아니라 python으로 따로 계산한 정수 산술이다(bigIntRoundDiv 규칙 = round-half-up).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const CORP: Heir = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true };

const DEFAULT_ITEMS: EstateItem[] = [
  { id: "a", category: "real_estate_apartment", name: "아파트", marketValue: 6_000_000_000, heirAllocations: [{ heirId: "sp", amount: 6_000_000_000 }] },
  { id: "b", category: "cash", name: "현금", marketValue: 4_000_000_000, heirAllocations: [{ heirId: "ch", amount: 4_000_000_000 }] },
];

const F29 = { foreignTaxPaid: 300_000_000, foreignInheritanceTaxBase: 3_000_000_000 };
// 전의 상속세 4억 · 전 상속재산 100억 · 재상속분 40억 · 1년 이내(100%) → 4억 × 40억/100억 = 1.6억
const S30 = {
  shortTermReinheritPriorDeathDate: "2025-06-01",
  shortTermReinheritTaxPaid: 400_000_000,
  shortTermReinheritPriorEstateValue: 10_000_000_000,
  shortTermReinheritAssets: [{ name: "재산", priorValue: 4_000_000_000 }],
};

function mk(o: {
  heirs?: Heir[];
  items?: EstateItem[];
  credit?: Record<string, unknown>;
  gifts?: PriorGift[];
} = {}): InheritanceTaxInput {
  const heirs = o.heirs ?? [SP, CH];
  return {
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: o.items ?? DEFAULT_ITEMS,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: o.gifts ?? [],
    heirs,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    deductionInput: { heirs, spouseActualAmount: 3_000_000_000 },
    creditInput: { priorGifts: o.gifts ?? [], isFiledOnTime: true, ...(o.credit ?? {}) },
  } as InheritanceTaxInput;
}

function sums(r: ReturnType<typeof calcInheritanceTax>) {
  const ph = Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
  return {
    s13: ph.reduce((s, h) => s + h.preFilingCreditTax, 0),
    s14: ph.reduce((s, h) => s + h.filingCredit, 0),
    s15: ph.reduce((s, h) => s + h.finalTax, 0),
    share: ph.reduce((s, h) => s + (h.otherCreditShare ?? 0), 0),
  };
}
const per = (r: ReturnType<typeof calcInheritanceTax>, id: string) => r.heirAllocationResult!.perHeir[id];

describe("§29·§30 상속인별 안분 — 2인(0.6/0.4) 자연인", () => {
  it("[대조군] 공제 없음 — 값 불변, 안분 흔적 없음, Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk());
    expect(r.finalTax).toBe(2_703_875_000);
    expect(per(r, "sp").finalTax).toBe(1_622_325_000);
    expect(per(r, "ch").finalTax).toBe(1_081_550_000);
    expect(per(r, "sp").otherCreditShare).toBeUndefined();
    expect(sums(r).s15).toBe(r.finalTax);
    expect(r.heirAllocationResult!.otherCreditRedistributed).toBeUndefined();
  });

  it("[§29 3억] 안분 180,000,000/120,000,000 · ⑬ · ⑭ · ⑮ · Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk({ credit: F29 }));
    expect(r.creditDetail!.foreignTaxCredit).toBe(300_000_000);
    expect(r.finalTax).toBe(2_412_875_000);
    expect(per(r, "sp").otherCreditShare).toBe(180_000_000);
    expect(per(r, "ch").otherCreditShare).toBe(120_000_000);
    expect(per(r, "sp").preFilingCreditTax).toBe(1_492_500_000);
    expect(per(r, "ch").preFilingCreditTax).toBe(995_000_000);
    expect(per(r, "sp").filingCredit).toBe(44_775_000);
    expect(per(r, "ch").filingCredit).toBe(29_850_000);
    expect(per(r, "sp").finalTax).toBe(1_447_725_000);
    expect(per(r, "ch").finalTax).toBe(965_150_000);
    const s = sums(r);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    expect(s.s14).toBe(74_625_000);
    expect(s.s15).toBe(r.finalTax);
    expect(r.heirAllocationResult!.otherCreditTotal).toBe(300_000_000);
    expect(r.heirAllocationResult!.otherCreditRedistributed).toBeUndefined();
  });

  it("[§30 1.6억] ⑮ 1,529,205,000 / 1,019,470,000 · Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk({ credit: S30 }));
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(160_000_000);
    expect(r.finalTax).toBe(2_548_675_000);
    expect(per(r, "sp").otherCreditShare).toBe(96_000_000);
    expect(per(r, "ch").otherCreditShare).toBe(64_000_000);
    expect(per(r, "sp").finalTax).toBe(1_529_205_000);
    expect(per(r, "ch").finalTax).toBe(1_019_470_000);
    expect(sums(r).s15).toBe(r.finalTax);
  });

  it("[§29+§30 4.6억] ⑬ 1,396,500,000/931,000,000 · ⑭ 41,895,000/27,930,000 · ⑮ 1,354,605,000/903,070,000", () => {
    const r = calcInheritanceTax(mk({ credit: { ...F29, ...S30 } }));
    expect(r.finalTax).toBe(2_257_675_000);
    expect(per(r, "sp").preFilingCreditTax).toBe(1_396_500_000);
    expect(per(r, "ch").preFilingCreditTax).toBe(931_000_000);
    expect(per(r, "sp").filingCredit).toBe(41_895_000);
    expect(per(r, "ch").filingCredit).toBe(27_930_000);
    expect(per(r, "sp").finalTax).toBe(1_354_605_000);
    expect(per(r, "ch").finalTax).toBe(903_070_000);
    expect(sums(r).s15).toBe(r.finalTax);
    expect(sums(r).share).toBe(460_000_000);
  });

  it("[집계표] 안분 행·⑬ 라벨·고지 — ⑮ 합계 = 결정세액, 종전 미배부 고지 없음", () => {
    const r = calcInheritanceTax(mk({ credit: F29 }));
    const d = buildSummaryTable(r, [SP, CH]);
    const row = d.rows.find((x) => x.rowId === "row-other-credit-alloc");
    expect(row?.total).toBe(300_000_000);
    expect(row?.perHeir).toEqual({ sp: 180_000_000, ch: 120_000_000 });
    // ⑫c 다음·⑬ 앞
    const ids = d.rows.map((x) => x.rowId);
    expect(ids.indexOf("row-other-credit-alloc")).toBe(ids.indexOf("row-13-preFiling") - 1);
    expect(ids.indexOf("row-12c-credit")).toBe(ids.indexOf("row-other-credit-alloc") - 1);
    expect(d.rows.find((x) => x.rowId === "row-13-preFiling")?.label).toContain("§29·§30");
    expect(d.rows.find((x) => x.rowId === "row-15-finalTax")?.total).toBe(r.finalTax);
    expect(d.unallocatedCreditTotal).toBe(0);
    expect(d.otherCreditAllocatedTotal).toBe(300_000_000);
    expect(d.otherCreditRedistributed).toBe(0);
  });

  it("[집계표 대조군] 공제 없으면 안분 행 없음·⑬ 라벨 종전 그대로", () => {
    const d = buildSummaryTable(calcInheritanceTax(mk()), [SP, CH]);
    expect(d.rows.some((x) => x.rowId === "row-other-credit-alloc")).toBe(false);
    expect(d.rows.find((x) => x.rowId === "row-13-preFiling")?.label).toBe("차가감세액 (⑪ + *4 − ⑫c)");
    expect(d.otherCreditAllocatedTotal).toBe(0);
  });

  it("[옛 이력] otherCreditTotal echo가 없으면 종전 고지 값(미배부 합)을 유지", () => {
    const r = calcInheritanceTax(mk({ credit: F29 }));
    const ha = r.heirAllocationResult!;
    const perHeir = Object.fromEntries(
      Object.entries(ha.perHeir).map(([id, h]) => [id, { ...h, otherCreditShare: undefined }]),
    );
    const legacy = { ...r, heirAllocationResult: { ...ha, perHeir, otherCreditTotal: undefined } };
    const d = buildSummaryTable(legacy, [SP, CH]);
    expect(d.unallocatedCreditTotal).toBe(300_000_000);
    expect(d.otherCreditAllocatedTotal).toBe(0);
  });
});

describe("§29 안분 — 영리법인 유증 수유자 포함 (영리법인 몫은 자연인 납세의무자가 흡수)", () => {
  const ITEMS: EstateItem[] = [
    DEFAULT_ITEMS[0],
    { id: "b", category: "cash", name: "현금", marketValue: 2_000_000_000, heirAllocations: [{ heirId: "ch", amount: 2_000_000_000 }] },
    { id: "c", category: "cash", name: "유증", marketValue: 2_000_000_000, heirAllocations: [{ heirId: "corp", amount: 2_000_000_000 }] },
  ];
  it("Σ안분 = §29 정확히 · 납세의무자 과세표준상당액 비율(3,897,000,000 : 1,298,350,175) · Σ⑬ = 요약 §69 기준", () => {
    const r = calcInheritanceTax(mk({ heirs: [SP, CH, CORP], items: ITEMS, credit: F29 }));
    expect(r.creditDetail!.foreignTaxCredit).toBe(300_000_000);
    expect(per(r, "sp").otherCreditShare).toBe(225_028_143);
    expect(per(r, "ch").otherCreditShare).toBe(74_971_857);
    expect(per(r, "corp").otherCreditShare).toBeUndefined();
    expect(per(r, "sp").preFilingCreditTax).toBe(1_447_471_857);
    expect(per(r, "ch").preFilingCreditTax).toBe(482_249_254);
    const s = sums(r);
    expect(s.share).toBe(300_000_000);
    expect(s.s13).toBe(1_929_721_111);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    // §69 = round(1,929,721,111 × 3%) = round(57,891,633.33) = 57,891,633(총액 반올림 — RO2612 별건 1, 종전 상속인별 반올림 합 …634)
    expect(s.s15).toBe(1_871_829_478);
    expect(s.s15).toBe(r.finalTax);
    expect(per(r, "corp").finalTax).toBe(0);
  });
});

describe("⑬ 음수 재배부 — 한 상속인 ⑬이 0이면 다 못 뺀 공제는 나머지에게 같은 비율로", () => {
  // 배우자 현금 30억, 장남은 10년 내 증여 10억(증여세 2.25억, 증여세 과세표준 9.5억 — 직접배부만) → 장남 ⑬(§29 전) 16,187,215
  //   과세표준 1,095,000,000 · 산출 278,000,000 · 장남 ⑪ = 278,000,000 × 950/1,095 = 241,187,215.
  //   장남은 받은 재산 없이 장례비 200만을 분담해 다목 0(사용자 결정 2026-12-25 N-06). 수정 전에는 다목 −200만으로 16,162,632
  const GIFT: PriorGift = {
    giftDate: "2022-01-01", isHeir: true, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000,
  } as PriorGift;
  const ITEMS: EstateItem[] = [
    { id: "a", category: "cash", name: "현금", marketValue: 3_000_000_000, heirAllocations: [{ heirId: "sp", amount: 3_000_000_000 }] },
  ];
  const credit = { foreignTaxPaid: 30_000_000, foreignInheritanceTaxBase: 1_000_000_000 };

  it("장남 ⑬ = 0 · 장남 몫을 넘은 안분액은 배우자에게 재배부 · Σ⑬ = 요약 §69 기준 · Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk({ items: ITEMS, gifts: [GIFT], credit }));
    expect(r.creditDetail!.foreignTaxCredit).toBe(30_000_000);
    // 안분 전 ⑬: 배우자 278,000,000 × 145/1,095 = 36,812,785 / 장남 241,187,215 − 225,000,000 = 16,187,215
    expect(per(r, "ch").otherCreditShare).toBe(16_187_215);
    expect(per(r, "ch").preFilingCreditTax).toBe(0);
    expect(per(r, "sp").otherCreditShare).toBe(13_812_785);
    expect(per(r, "sp").preFilingCreditTax).toBe(23_000_000);
    expect(per(r, "sp").filingCredit).toBe(690_000);
    expect(per(r, "sp").finalTax).toBe(22_310_000);
    expect(per(r, "ch").finalTax).toBe(0);
    const s = sums(r);
    expect(s.share).toBe(30_000_000);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    expect(s.s15).toBe(r.finalTax);
    // 납부비율 안분(1회)이면 장남 몫은 30,000,000 × 950/1,095 = 26,027,397 — 그 중 장남이 못 뺀 9,840,182가 재배부액
    const d = buildSummaryTable(r, [SP, CH]);
    expect(r.heirAllocationResult!.otherCreditRedistributed).toBe(9_840_182);
    expect(d.otherCreditRedistributed).toBe(9_840_182);
  });
});

describe("조특법 §30의5⑩ 특례 증여세액 — ⑫c에서 §28② 후단 한도 미적용", () => {
  // 창업자금 30억 증여 · 사용자가 직접 입력한 증여세 과세표준 5억(가업상속공제 등으로 직접배부가 줄어든 경우 — 법규과-1702)
  // 증여세 2.5억 납부. 직접배부 과세표준 5억 × 평균세율 ⇒ 한도 225,776,725 < 2.5억 이라 종전 ⑫c는 한도에 걸렸다.
  const SPECIAL: PriorGift = {
    giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 3_000_000_000, giftTaxBase: 500_000_000,
    priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 250_000_000, specialTreatmentType: "startup",
  } as PriorGift;
  const GENERAL: PriorGift = {
    giftDate: "2020-01-01", isHeir: true, doneeId: "ch", giftAmount: 3_000_000_000, giftTaxBase: 500_000_000,
    priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 250_000_000,
  } as PriorGift;

  it("특례분 ⑫c = 증여세 전액(250,000,000) · 요약 specialTreatmentCredit과 같음 · Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk({ gifts: [SPECIAL] }));
    expect(r.creditDetail!.specialTreatmentCredit).toBe(250_000_000);
    // ⑫b = §28② 후단 한도(일반 증여 과세표준 분자) — 특례 과세표준은 분자에서 빠져(조특법 §30의5⑩) 특례만 있으면 0
    expect(per(r, "ch").priorGiftCreditLimit).toBe(0);
    expect(per(r, "ch").priorGiftCredit).toBe(250_000_000);
    expect(per(r, "ch").priorGiftSpecialCredit).toBe(250_000_000);
    const s = sums(r);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    expect(s.s15).toBe(r.finalTax);
    // 별지9호: ⑫c에 특례분이 들어 있어도 ㉚(§28)에는 빼고 ㉛(특례)에만 적는다 — ㉘ 이중 계상 방지
    const v = buildFilingForm9Data(r, [SP, CH], "2026-01-01").values;
    expect(v["㉚"]).toBe(0);
    expect(v["㉛"]).toBe(250_000_000);
    expect(v["㉕"] - v["㉘"]).toBe(r.finalTax);
  });

  it("같은 입력의 일반 §28 증여세는 한도 유지 — ⑫c = 한도 225,776,725 (특례분만 한도 배제)", () => {
    const r = calcInheritanceTax(mk({ gifts: [GENERAL] }));
    expect(per(r, "ch").priorGiftCredit).toBe(225_776_725);
    expect(per(r, "ch").priorGiftSpecialCredit).toBeUndefined();
  });

  it("특례 + §29 — 안분은 특례 ⑫c 차감 후 ⑬ 기준으로 같은 비율(⑪ 비율) 유지, Σ⑮ = 결정세액", () => {
    const r = calcInheritanceTax(mk({ gifts: [SPECIAL], credit: F29 }));
    expect(r.creditDetail!.specialTreatmentCredit).toBe(250_000_000);
    expect(r.creditDetail!.foreignTaxCredit).toBe(300_000_000);
    const s = sums(r);
    expect(s.share).toBe(300_000_000);
    expect(s.s13).toBe(r.creditDetail!.filingCreditBase);
    expect(s.s15).toBe(r.finalTax);
  });
});
