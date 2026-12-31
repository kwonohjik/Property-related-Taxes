/**
 * 상속인별 배부에도 상증법 §28① 단서를 적용한다 (RO2612 별건 3 — inh-28-1-proviso-allocation).
 *
 * 법령(KoreanLaw MCP 재확인 2026-12-09):
 *  - 상증법 §28①(시행 2026.1.2.) 단서: 「다만, 상속세 과세가액에 가산하는 증여재산에 대하여 「국세기본법」
 *    제26조의2제4항 또는 제5항에 따른 기간의 만료로 인하여 증여세가 부과되지 아니하는 경우와 상속세 과세가액이
 *    5억원 이하인 경우에는 그러하지 아니하다.」
 *  - 조특법 §30의5⑩ 「…같은 조 제2항에도 불구하고 …공제한다」 — §28②만 배제. §30의6⑤가 §30의5⑧~⑬ 준용.
 *    사용자 결정 (가): 특례 증여에도 ① 단서 적용.
 *
 * 수정 전: 요약(calcGiftTaxCredit)은 단서를 적용하는데 배부 엔진(⑩c·⑫c·흡수자 재계산)은 몰라서 Σ⑮ ≠ 결정세액.
 *   실측(수정 전): A 29,100,000 vs 38,800,000 · B 51,410,000 vs 269,660,000 · C 4,183,125,000 vs 4,401,375,000.
 *   V(제척만료 며느리 + 장남 후단 한도): 배부 ⑪이 ⑩c만큼 작아 요약 §28 후단 한도도 작았다 → 결정세액 −61,392,406.
 * 기대값은 엔진 출력을 옮긴 것이 아니라 ⑥(수정과 무관)으로 python round-half-up 정수 산술로 따로 계산했다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const DIL: Heir = { id: "dil", relation: "other", name: "며느리", isHeir: false };
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
function mk(heirs: Heir[], items: EstateItem[], gifts: PriorGift[], decedentType = "resident"): InheritanceTaxInput {
  return {
    decedentType, deathDate: "2026-01-01", estateItems: items, funeralExpense: 0, funeralIncludesBongan: false,
    // 배우자공제 = 한도액으로 고정(30억 = 상한) — 이 시료가 검증하는 것은 배우자 실제 상속액 기본값이 아니다
    debts: 0, preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs, spouseActualAmount: 3_000_000_000, deathDate: "2026-01-01" },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}
const gift = (o: Partial<PriorGift>): PriorGift => ({ isHeir: true, giftTaxPaid: 0, ...o }) as PriorGift;
const CH_GIFT_1_5 = gift({ giftDate: "2022-01-01", doneeId: "ch", giftAmount: 150_000_000, giftTaxPaid: 10_000_000 });

const per = (r: InheritanceTaxResult, id: string) => r.heirAllocationResult!.perHeir[id];
function sums(r: InheritanceTaxResult) {
  const ph = Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
  return {
    s11: ph.reduce((s, h) => s + h.computedTaxShare, 0),
    s13: ph.reduce((s, h) => s + h.preFilingCreditTax, 0),
    s15: ph.reduce((s, h) => s + h.finalTax, 0),
  };
}

describe("A 비거주자 과세가액 4.5억(≤5억) — ⑫c 0 (§28① 단서 후단)", () => {
  const r = calcInheritanceTax(mk([SP, CH], [cash("a", "sp", 300_000_000)], [CH_GIFT_1_5], "non_resident"));

  it("요약 §28 0 · 결정세액 38,800,000 (종전과 같음)", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(0);
    expect(r.finalTax).toBe(38_800_000);
    expect(r.heirAllocationResult!.giftCreditExcludedByThreshold).toBe(true);
  });

  it("장남 ⑫a 1,000만(서식 칸 그대로) · ⑫b 0 · ⑫c 0 · ⑬ 16,000,000 · ⑭ 480,000 · ⑮ 15,520,000", () => {
    expect(per(r, "ch").priorGiftComputedTax).toBe(10_000_000);
    expect(per(r, "ch").priorGiftCreditLimit).toBe(0);
    expect(per(r, "ch").priorGiftCredit).toBe(0);
    expect(per(r, "ch").preFilingCreditTax).toBe(16_000_000);
    expect(per(r, "ch").filingCredit).toBe(480_000);
    expect(per(r, "ch").finalTax).toBe(15_520_000);
    expect(per(r, "sp").finalTax).toBe(23_280_000);
  });

  it("Σ⑮ = 결정세액", () => {
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("A4 ≤5억 + 장남 창업자금 특례 증여 — 특례 공제도 0, ⑫c 특례분·잘림 echo 없음 (리뷰 지적 M23)", () => {
  // 거주자 · 배우자 현금 1억 · 채무 없음 · 장남 2022 일반 증여 1억(과세표준 5천만·증여세 500만) + 2020 창업자금 3억(과세표준 1억·증여세 1천만 직접 입력)
  //   과세가액 = 1억 − 장례비 500만 + 4억 = 495,000,000(≤ 5억, 2016.1.1. 이후 개시) → §28① 단서: 일반·특례 모두 공제하지 않음
  //   배부의 특례 증여세를 0으로 두지 않으면 ⑫c에 1천만이 남아 ⑪ + 할증(0)을 넘고, 그 잘림(priorGiftSpecialCut)이 결과에 남는다.
  // ⚠️ 종전 픽스처(현금 3억 − 채무 6억 − 장례비 + 증여 8억 = 4.95억)는 상속재산을 넘는 채무 3.05억을 가산 증여에서 뺀
  //   결함에 기댔다 — §13① 후단(2013.1.1. 이후 개시)에 따르면 과세가액은 8억이라 단서가 풀린다(RO2612 별건 inh-debt-exceeds-estate).
  //   창업자금 특례 증여세가 0보다 크려면 증여가액이 특례 공제(5억)를 넘어야 해 법문대로는 과세가액 ≤ 5억이 될 수 없으므로,
  //   특례분 과세표준·증여세는 직접 입력(manual)으로 두고 배부 경로 성질(단서 → 특례분 0)만 고정한다.
  const r = calcInheritanceTax(
    mk([SP, CH], [cash("a", "sp", 100_000_000)], [
      gift({ giftDate: "2022-01-01", doneeId: "ch", giftAmount: 100_000_000, giftTaxPaid: 5_000_000, giftTaxBase: 50_000_000 }),
      gift({ giftDate: "2020-01-01", doneeId: "ch", giftAmount: 300_000_000, giftTaxPaid: 10_000_000, giftTaxBase: 100_000_000, priorGiftTaxBaseInputMode: "manual", specialTreatmentType: "startup" } as Partial<PriorGift>),
    ]),
  );

  it("과세가액 495,000,000 · 단서 echo · 요약 §28·특례 공제 0", () => {
    expect(r.taxableEstateValue).toBe(495_000_000);
    expect(r.heirAllocationResult!.giftCreditExcludedByThreshold).toBe(true);
    expect(r.creditDetail!.giftTaxCredit).toBe(0);
    expect(r.creditDetail!.specialTreatmentCredit ?? 0).toBe(0);
  });

  it("장남 ⑫a 1,500만(서식 칸 그대로) · ⑫c 0 · 특례분·잘림 echo 없음 · 넘친 특례분 배부 없음 · Σ⑮ = 결정세액", () => {
    const ch = per(r, "ch");
    expect(ch.priorGiftComputedTax).toBe(15_000_000);
    expect(ch.priorGiftCredit).toBe(0);
    expect(ch.priorGiftSpecialCredit).toBeUndefined();
    expect(ch.priorGiftSpecialCut).toBeUndefined();
    expect(r.heirAllocationResult!.priorGiftOverflowTotal).toBeUndefined();
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("A2 ≤5억 · 수증 장남이 잔차 흡수자 — 흡수자 재계산도 ⑫c 0", () => {
  const r = calcInheritanceTax(
    mk([SP, CH], [cash("a", "sp", 100_000_000), cash("b", "ch", 100_000_000)], [CH_GIFT_1_5], "non_resident"),
  );

  it("⑥ 장남 125,000,000 > 배우자 25,000,000 · ⑪ 16,666,667 · 3,333,333 · ⑫c 0 · ⑮ 16,166,667 · 3,233,333 = 결정 19,400,000", () => {
    expect(per(r, "ch").taxBaseShare).toBe(125_000_000);
    expect(per(r, "sp").taxBaseShare).toBe(25_000_000);
    expect(per(r, "ch").computedTaxShare).toBe(16_666_667);
    expect(per(r, "ch").priorGiftCreditLimit).toBe(0);
    expect(per(r, "ch").priorGiftCredit).toBe(0);
    expect(per(r, "ch").finalTax).toBe(16_166_667);
    expect(per(r, "sp").finalTax).toBe(3_233_333);
    expect(r.finalTax).toBe(19_400_000);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("A3 ≤5억 + 며느리(상속인 외) 증여 — ⑩c 0이라 ⑪ 재원 = 산출세액 전부", () => {
  const r = calcInheritanceTax(
    mk(
      [SP, CH, DIL],
      [cash("a", "sp", 250_000_000)],
      [
        CH_GIFT_1_5,
        gift({ giftDate: "2022-01-01", isHeir: false, doneeId: "dil", giftAmount: 50_000_000, giftTaxPaid: 4_000_000, giftTaxBase: 40_000_000, beneficiaryType: "legatee" }),
      ],
      "non_resident",
    ),
  );

  it("며느리 ⑩a 400만 · ⑩c 0 · 배부대상 산출세액 40,000,000", () => {
    expect(per(r, "dil").priorGiftComputedTax).toBe(4_000_000);
    expect(per(r, "dil").nonHeirGiftCredit).toBe(0);
    expect(r.heirAllocationResult!.nonPayerNaturalGiftCredit).toBe(0);
    expect(r.heirAllocationResult!.distributableTax).toBe(40_000_000);
  });

  it("⑪ = round(40,000,000 × ⑥ / 210,000,000): 배우자 20,952,381 · 장남 19,047,619 · ⑮ 20,323,810 · 18,476,190", () => {
    expect(per(r, "sp").computedTaxShare).toBe(20_952_381);
    expect(per(r, "ch").computedTaxShare).toBe(19_047_619);
    expect(per(r, "ch").priorGiftCredit).toBe(0);
    expect(per(r, "sp").finalTax).toBe(20_323_810);
    expect(per(r, "ch").finalTax).toBe(18_476_190);
    expect(sums(r).s15).toBe(r.finalTax);
    expect(r.finalTax).toBe(38_800_000);
  });
});

describe("B 장남 증여 제척기간 만료 — 흡수자(장남) 재계산 지점", () => {
  const r = calcInheritanceTax(
    mk([SP, CH], [cash("a", "sp", 2_000_000_000), cash("b", "ch", 1_000_000_000)], [
      gift({ giftDate: "2018-01-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000, giftTaxTimeBarred: true }),
    ]),
  );

  it("전제: 장남이 잔차 흡수자(⑥ 최대)", () => {
    expect(per(r, "ch").taxBaseShare).toBeGreaterThan(per(r, "sp").taxBaseShare);
  });

  // 2026-12-21: ⑫b 분자는 「가산한 증여재산의 과세표준」(§28②) — 만료 증여도 남는다. 공제할 증여세가 0이라 ⑫c는 0 그대로.
  it("장남 ⑫a 2.25억(서식 칸) · 제척만료 echo 2.25억 · ⑫b = 만료 과세표준 분자 · ⑫c 0 · ⑬ 253,454,046 · ⑭ 7,603,621 · ⑮ 245,850,425", () => {
    const ch = per(r, "ch");
    const a = r.heirAllocationResult!;
    expect(ch.priorGiftComputedTax).toBe(225_000_000);
    expect(ch.priorGiftTimeBarredTax).toBe(225_000_000);
    expect(ch).not.toHaveProperty("priorGiftTimeBarredTaxBase");
    expect(ch.priorGiftCreditLimit).toBe(
      roundDiv(BigInt(a.distributableTax), BigInt(ch.directTaxBaseShare), BigInt(a.computedTaxShareDenominator)),
    );
    expect(ch.priorGiftCreditLimit).toBeGreaterThan(0);
    expect(ch.priorGiftCredit).toBe(0);
    expect(ch.preFilingCreditTax).toBe(253_454_046);
    expect(ch.filingCredit).toBe(7_603_621);
    expect(ch.finalTax).toBe(245_850_425);
    expect(per(r, "sp").priorGiftTimeBarredTax).toBeUndefined();
  });

  it("Σ⑬ = 요약 §69 기준 · Σ⑮ = 결정세액 269,660,000", () => {
    expect(r.creditDetail!.giftTaxCredit).toBe(0);
    expect(sums(r).s13).toBe(r.creditDetail!.filingCreditBase);
    expect(r.finalTax).toBe(269_660_000);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("B4 같은 입력 · 배우자가 흡수자 — 상속인별 루프 지점", () => {
  const r = calcInheritanceTax(
    mk([SP, CH], [cash("a", "sp", 20_000_000_000), cash("b", "ch", 1_000_000_000)], [
      gift({ giftDate: "2018-01-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000, giftTaxTimeBarred: true }),
    ]),
  );

  it("배우자 흡수자 · 장남 ⑫c 0 · Σ⑮ = 결정세액", () => {
    expect(per(r, "sp").taxBaseShare).toBeGreaterThan(per(r, "ch").taxBaseShare);
    expect(per(r, "ch").priorGiftCredit).toBe(0);
    expect(per(r, "ch").preFilingCreditTax).toBe(per(r, "ch").computedTaxShare);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

/**
 * B2 같은 상속인이 제척만료 일반 증여와 공제 대상 일반 증여를 함께 받음 — ⑫c = Min(공제 대상 증여세, ⑫b),
 *   ⑫b 분자 = 가산한 일반 증여 과세표준 전부(9.5억 + 2억 — 2026-12-21, §28② 「가산한 증여재산」). 흡수자 경로(장남 흡수)·
 *   상속인별 루프 경로(배우자 흡수) 둘 다. 엔진 한도는 반올림 전 ⑪(배부대상 산출세액 × ⑥ ÷ 분모)로 내므로
 *   테스트도 round(배부대상 산출세액 × 분자 ÷ 산출세액 배부 분모)로 따로 계산한다(할증 없음).
 */
const B2_GIFTS = [
  gift({ giftDate: "2018-01-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000, giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual", giftTaxTimeBarred: true } as Partial<PriorGift>),
  gift({ giftDate: "2022-01-01", doneeId: "ch", giftAmount: 200_000_000, giftTaxPaid: 30_000_000, giftTaxBase: 200_000_000, priorGiftTaxBaseInputMode: "manual" } as Partial<PriorGift>),
];
const roundDiv = (a: bigint, b: bigint, c: bigint) => {
  const q = (a * b) / c;
  return Number(2n * ((a * b) % c) >= c ? q + 1n : q);
};
describe.each([
  ["장남 흡수(재계산 지점)", 2_000_000_000, (r: InheritanceTaxResult) => per(r, "ch").taxBaseShare > per(r, "sp").taxBaseShare],
  ["배우자 흡수(상속인별 루프)", 20_000_000_000, (r: InheritanceTaxResult) => per(r, "sp").taxBaseShare > per(r, "ch").taxBaseShare],
])("B2 제척만료 + 공제 대상 일반 증여 — %s", (_n, spouseCash, absorberCheck) => {
  const r = calcInheritanceTax(mk([SP, CH], [cash("a", "sp", spouseCash), cash("b", "ch", 1_000_000_000)], B2_GIFTS));
  const ch = per(r, "ch");

  it("⑫b = round(배부대상 산출세액 × 1,150,000,000 / 분모) · ⑫c = Min(3천만, ⑫b) · 제척만료 echo 2.25억 · 요약 §28 = ⑫c · Σ⑮ = 결정세액", () => {
    expect(absorberCheck(r)).toBe(true);
    const a = r.heirAllocationResult!;
    const limit = roundDiv(BigInt(a.distributableTax), 1_150_000_000n, BigInt(a.computedTaxShareDenominator));
    expect(ch.priorGiftCreditLimit).toBe(limit);
    expect(ch.priorGiftCredit).toBe(Math.min(30_000_000, limit));
    expect(ch.priorGiftComputedTax).toBe(255_000_000);
    expect(ch.priorGiftTimeBarredTax).toBe(225_000_000);
    expect(ch).not.toHaveProperty("priorGiftTimeBarredTaxBase");
    expect(r.creditDetail!.giftTaxCredit).toBe(ch.priorGiftCredit);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("C 특례(창업자금) + 제척만료 일반 증여 — ⑫c = 특례만 · ⑫b 분자 = 만료 일반 증여 과세표준", () => {
  const r = calcInheritanceTax(
    mk([SP, CH], [cash("a", "sp", 6_000_000_000), cash("b", "ch", 4_000_000_000)], [
      gift({ giftDate: "2020-01-01", doneeId: "ch", giftAmount: 3_000_000_000, giftTaxPaid: 250_000_000, giftTaxBase: 2_500_000_000, priorGiftTaxBaseInputMode: "manual", specialTreatmentType: "startup" } as Partial<PriorGift>),
      gift({ giftDate: "2018-01-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 225_000_000, giftTaxBase: 950_000_000, priorGiftTaxBaseInputMode: "manual", giftTaxTimeBarred: true } as Partial<PriorGift>),
    ]),
  );

  it("장남 ⑫a 4.75억 · 제척만료 2.25억 · ⑫b = round(배부대상 산출세액 × 9.5억 / 분모) · ⑫c 2.5억 · ⑮ 2,530,992,949", () => {
    const ch = per(r, "ch");
    const a = r.heirAllocationResult!;
    expect(ch.priorGiftComputedTax).toBe(475_000_000);
    expect(ch.priorGiftTimeBarredTax).toBe(225_000_000);
    expect(ch).not.toHaveProperty("priorGiftTimeBarredTaxBase");
    expect(ch.priorGiftCreditLimit).toBe(
      roundDiv(BigInt(a.distributableTax), 950_000_000n, BigInt(a.computedTaxShareDenominator)),
    );
    expect(ch.priorGiftCredit).toBe(250_000_000);
    expect(ch.preFilingCreditTax).toBe(2_609_271_081);
    expect(ch.finalTax).toBe(2_530_992_949);
    expect(per(r, "sp").finalTax).toBe(1_870_382_051);
  });

  it("결정세액 4,401,375,000 = Σ⑮", () => {
    expect(r.finalTax).toBe(4_401_375_000);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("C3 특례 증여에 제척만료 표시 — 사용자 결정 (가): 특례 공제도 0", () => {
  const r = calcInheritanceTax(
    mk([SP, CH], [cash("a", "sp", 6_000_000_000), cash("b", "ch", 4_000_000_000)], [
      gift({ giftDate: "2020-01-01", doneeId: "ch", giftAmount: 3_000_000_000, giftTaxPaid: 250_000_000, giftTaxBase: 2_500_000_000, priorGiftTaxBaseInputMode: "manual", specialTreatmentType: "startup", giftTaxTimeBarred: true } as Partial<PriorGift>),
    ]),
  );

  it("요약 특례 공제 0 · 결정세액 4,287,500,000 − 3% = 4,158,875,000 (종전 3,916,375,000) · Σ⑮ = 결정세액", () => {
    expect(r.creditDetail!.specialTreatmentCredit).toBe(0);
    expect(r.finalTax).toBe(4_158_875_000);
    expect(per(r, "ch").priorGiftCredit).toBe(0);
    expect(per(r, "ch").priorGiftTimeBarredTax).toBe(250_000_000);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("V 제척만료 며느리 증여 + 장남 일반 증여 후단 한도 — 결정세액이 바뀐다 (검증 렌즈 사례)", () => {
  const r = calcInheritanceTax(
    mk([SP, CH, DIL], [cash("a", "sp", 6_000_000_000), cash("b", "ch", 4_000_000_000)], [
      gift({ giftDate: "2022-01-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxPaid: 600_000_000 }),
      gift({ giftDate: "2022-01-01", isHeir: false, doneeId: "dil", giftAmount: 2_000_000_000, giftTaxPaid: 500_000_000, beneficiaryType: "legatee", giftTaxTimeBarred: true }),
    ]),
  );

  it("며느리 ⑩c 0 → ⑪ 재원 = 산출세액 4,287,500,000 · 장남 ⑪ round(× 3,572,000,000 / 7,505,000,000) = 2,040,632,911", () => {
    expect(per(r, "dil").nonHeirGiftCredit).toBe(0);
    expect(per(r, "dil").priorGiftTimeBarredTax).toBe(500_000_000);
    expect(r.heirAllocationResult!.distributableTax).toBe(4_287_500_000);
    expect(per(r, "ch").computedTaxShare).toBe(2_040_632_911);
  });

  it("장남 ⑫b = round(2,040,632,911 × 950,000,000 / 3,572,000,000) = 542,721,519 = 요약 §28 (종전 479,430,380)", () => {
    expect(per(r, "ch").priorGiftCreditLimit).toBe(542_721_519);
    expect(per(r, "ch").priorGiftCredit).toBe(542_721_519);
    expect(r.creditDetail!.giftTaxCredit).toBe(542_721_519);
  });

  it("결정세액 3,632,435,127 (종전 3,693,827,532 → −61,392,405) = Σ⑮", () => {
    // §69 총액 원 미만 반올림(RO2612 별건 1) — 종전 상속인별 반올림 합 기준 3,632,435,126보다 1원 많다
    expect(r.finalTax).toBe(3_632_435_127);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});

describe("E 며느리 증여만 제척만료 — Σ⑪ = 산출세액", () => {
  const r = calcInheritanceTax(
    mk([SP, CH, DIL], [cash("a", "sp", 2_000_000_000), cash("b", "ch", 1_000_000_000)], [
      gift({ giftDate: "2022-01-01", isHeir: false, doneeId: "dil", giftAmount: 300_000_000, giftTaxPaid: 30_000_000, beneficiaryType: "legatee", giftTaxTimeBarred: true }),
    ]),
  );

  it("⑪ = round(238,500,000 × ⑥ / 705,000,000): 159,026,544 · 79,473,456 · Σ⑮ 231,345,000 = 결정세액", () => {
    expect(per(r, "sp").computedTaxShare).toBe(159_026_544);
    expect(per(r, "ch").computedTaxShare).toBe(79_473_456);
    expect(sums(r).s11).toBe(r.computedTax);
    expect(r.finalTax).toBe(231_345_000);
    expect(sums(r).s15).toBe(r.finalTax);
  });
});
