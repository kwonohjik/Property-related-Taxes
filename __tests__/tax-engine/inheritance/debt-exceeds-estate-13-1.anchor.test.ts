/**
 * 상속세 과세가액 — 공과금·채무 등이 상속재산가액을 넘는 경우 (상증법 §13①, RO2612 별건 inh-debt-exceeds-estate)
 *
 * 법령(KoreanLaw MCP 2026-12-09 원문 재확인):
 *  - 1997.1.1.·1999.1.1. 시행본 §13①: 「상속재산의 가액에 다음 각호에 규정하는 재산가액을 가산한 금액에서
 *    제14조의 규정에 의한 것을 차감한 금액」 — 넘는 채무가 가산 증여재산과 상계된다(현행 엔진 그대로).
 *  - 2000.1.1. 시행본(법률 제6048호) §13①: 「…차감한 후 다음 각호의 규정에 의한 재산가액을 가산한 금액」,
 *    부칙 제2조 「이 법 시행후 최초로 상속이 개시되거나 증여하는 분부터 적용」. 국심2001전2251·국심2004구1464
 *    (넘는 금액을 가산 증여재산가액에서 공제할 수 없음 — 2004구1464는 상속재산 + §15 처분재산 산입액을 채무와 대조).
 *  - 2013.1.1. 시행본(법률 제11609호) 이후 §13① 후단: 「그 초과액은 없는 것으로 본다」, 부칙 제2조 시행 후 개시분.
 *
 * 종전 엔진은 시기 구분 없이 max(0, 재산 + 추정 − 비과세 − 채무 등 + 가산 증여)라 2000.1.1. 이후 개시분의
 * 넘는 채무가 가산 증여재산을 깎았다. 수정 전 값은 각 it 이름에 적었다(수정 전 실측).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { INH } from "@/lib/tax-engine/legal-codes";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";
import type { InheritanceSummaryFormInput } from "@/lib/stores/inheritance-summary";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
  PriorGift,
  PresumedInheritanceItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP = { id: "sp", relation: "spouse", name: "배우자" } as Heir;
const CH = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" } as Heir;
const DIL = { id: "dil", relation: "other", name: "며느리", isHeir: false } as Heir;
const GC = {
  id: "gc", relation: "legatee", name: "손자", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "2000-01-01",
} as Heir;
const cash = (id: string, heirId: string, v: number): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }] }) as EstateItem;
const gift = (o: Partial<PriorGift>): PriorGift => ({ isHeir: true, priorGiftTaxBaseInputMode: "manual", ...o }) as PriorGift;

function mk(
  deathDate: string,
  heirs: Heir[],
  items: EstateItem[],
  gifts: PriorGift[],
  debts: number,
  extra: Partial<InheritanceTaxInput> = {},
): InheritanceTaxInput {
  return {
    decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts,
    preGiftsWithin10Years: gifts, heirs, deductionInput: { heirs, deathDate },
    creditInput: { priorGifts: gifts, isFiledOnTime: true }, ...extra,
  } as InheritanceTaxInput;
}

const payers = (r: InheritanceTaxResult) =>
  Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false);
const s11 = (r: InheritanceTaxResult) => payers(r).reduce((s, h) => s + h.computedTaxShare, 0);
const s15 = (r: InheritanceTaxResult) => payers(r).reduce((s, h) => s + h.finalTax, 0);
const gapWarnings = (r: InheritanceTaxResult) => r.warnings.filter((w) => w.includes("배부표 ⑮"));
const noticeKeys = (r: InheritanceTaxResult, heirs: Heir[]) =>
  buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax).map((n) => n.key);
const excessStep = (r: InheritanceTaxResult) => r.breakdown.find((b) => b.label.includes("없는 것으로 봄"));

/** 과제 사례 — 배우자 현금 2억 · 장남 현금 1억 · 채무 10억, 장남 증여 10억(과세표준 9.7억·증여세 3억) + 며느리 증여 10억(같음) */
const TASK_HEIRS = [SP, CH, DIL];
const task = (deathDate: string, chGiftDate: string, dilGiftDate: string, debts = 1_000_000_000) =>
  calcInheritanceTax(
    mk(deathDate, TASK_HEIRS, [cash("a", "sp", 200_000_000), cash("b", "ch", 100_000_000)], [
      gift({ giftDate: chGiftDate, doneeId: "ch", giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000 }),
      gift({ giftDate: dilGiftDate, isHeir: false, doneeId: "dil", giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000 }),
    ], debts),
  );

describe("과제 사례 2001-06-01 개시 — 넘는 채무 7.05억은 없는 것으로 봄", () => {
  const r = task("2001-06-01", "1999-06-01", "2000-06-01");

  it("과세가액 2,000,000,000(수정 전 1,295,000,000) · 넘는 금액 echo 705,000,000", () => {
    expect(r.taxableEstateValue).toBe(2_000_000_000);
    expect(r.debtExcessDisregarded).toBe(705_000_000);
  });

  it("과세표준 1,940,000,000 · 산출 616,000,000 · 결정세액 14,400,000(수정 전 0)", () => {
    expect(r.taxBase).toBe(1_940_000_000);
    expect(r.computedTax).toBe(616_000_000);
    expect(r.finalTax).toBe(14_400_000);
  });

  it("Σ⑪ 316,000,000 = 배부대상 산출세액 · Σ⑮ = 결정세액 · 경고·나목 고지 없음", () => {
    expect(s11(r)).toBe(316_000_000);
    expect(r.heirAllocationResult!.distributableTax).toBe(316_000_000);
    expect(s15(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
    expect(noticeKeys(r, TASK_HEIRS)).not.toContain("nonpositive-indirect-base-note");
  });

  it("2013.1.1. 전 개시분 — 내역 근거는 계산 순서·국심 결정(§13① 후단 인용 아님)", () => {
    expect(excessStep(r)?.amount).toBe(705_000_000);
    expect(excessStep(r)?.lawRef).toBe(INH.TAXABLE_VALUE);
    expect(excessStep(r)?.note).toContain("국심2001전2251");
    expect(r.appliedLaws).not.toContain(INH.TAXABLE_VALUE_DEBT_EXCESS);
  });
});

describe("과제 사례 2015-06-01 개시 — 같은 수치 · 근거는 §13① 후단", () => {
  const r = task("2015-06-01", "2012-06-01", "2013-06-01");

  it("과세가액 2,000,000,000 · 결정세액 14,400,000 · Σ⑮ = 결정세액", () => {
    expect(r.taxableEstateValue).toBe(2_000_000_000);
    expect(r.finalTax).toBe(14_400_000);
    expect(s15(r)).toBe(r.finalTax);
  });

  it("내역 근거 = 상증법 §13① 후단 · appliedLaws 포함", () => {
    expect(excessStep(r)?.lawRef).toBe(INH.TAXABLE_VALUE_DEBT_EXCESS);
    expect(r.appliedLaws).toContain(INH.TAXABLE_VALUE_DEBT_EXCESS);
  });
});

describe("시기 경계 짝 — 2012-12-31 / 2013-01-01 (근거만 바뀜) · 1999-12-31 / 2000-01-01 (계산이 바뀜)", () => {
  it("2012-12-31 개시 → 국심 근거 · 2013-01-01 개시 → §13① 후단, 과세가액은 둘 다 2,000,000,000", () => {
    const a = task("2012-12-31", "2011-06-01", "2012-06-01");
    const b = task("2013-01-01", "2011-06-01", "2012-06-01");
    expect([a.taxableEstateValue, b.taxableEstateValue]).toEqual([2_000_000_000, 2_000_000_000]);
    expect(excessStep(a)?.lawRef).toBe(INH.TAXABLE_VALUE);
    expect(excessStep(b)?.lawRef).toBe(INH.TAXABLE_VALUE_DEBT_EXCESS);
  });

  it("1999-12-31 개시 → 1,295,000,000(구 §13① 상계 · 불변) · 2000-01-01 개시 → 2,000,000,000", () => {
    const a = task("1999-12-31", "1998-06-01", "1999-06-01");
    const b = task("2000-01-01", "1998-06-01", "1999-06-01");
    expect(a.taxableEstateValue).toBe(1_295_000_000);
    expect(a.debtExcessDisregarded).toBeUndefined();
    expect(excessStep(a)).toBeUndefined();
    expect(b.taxableEstateValue).toBe(2_000_000_000);
    expect(b.debtExcessDisregarded).toBe(705_000_000);
  });
});

describe("1999-06-01 개시 — 계산 불변 + 나목 ≤ 0 고지 (2026-12-09 결정 B: 안내만)", () => {
  const r = task("1999-06-01", "1998-06-01", "1998-07-01");

  it("과세가액 1,295,000,000 · 결정세액 0 · 나목 −705,000,000 (수정 전과 같음)", () => {
    expect(r.taxableEstateValue).toBe(1_295_000_000);
    expect(r.finalTax).toBe(0);
    expect(r.heirAllocationResult!.indirectDistributionBase).toBe(-705_000_000);
  });

  it("새 고지만 — 나목 > 0 대상인 negative-indirect-note와 겹치지 않음", () => {
    const keys = noticeKeys(r, TASK_HEIRS);
    expect(keys).toContain("nonpositive-indirect-base-note");
    expect(keys).not.toContain("negative-indirect-note");
  });
});

/** 비상속인 없음 — 배우자 현금 2억 · 장남 현금 1억 · 채무 8억 · 장남 증여 20억(과세표준 19.7억·증여세 1억) */
const nodil = (deathDate: string, giftDate: string) =>
  calcInheritanceTax(
    mk(deathDate, [SP, CH], [cash("a", "sp", 200_000_000), cash("b", "ch", 100_000_000)], [
      gift({ giftDate, doneeId: "ch", giftAmount: 2_000_000_000, giftTaxBase: 1_970_000_000, giftTaxPaid: 100_000_000 }),
    ], 800_000_000),
  );

describe("비상속인 없는 사례 2001-06-01 — 결정세액 304,200,000 → 475,200,000", () => {
  const r = nodil("2001-06-01", "1999-06-01");

  it("과세가액 2,000,000,000(수정 전 1,495,000,000) · 넘는 금액 505,000,000 · 결정세액 475,200,000", () => {
    expect(r.taxableEstateValue).toBe(2_000_000_000);
    expect(r.debtExcessDisregarded).toBe(505_000_000);
    expect(r.finalTax).toBe(475_200_000);
  });

  it("Σ⑪ = 산출세액 628,000,000 · Σ⑮ = 결정세액 · ⑮ 경고 없음(수정 전 125,247,492원 많음)", () => {
    expect(r.computedTax).toBe(628_000_000);
    expect(s11(r)).toBe(628_000_000);
    expect(s15(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toEqual([]);
  });
});

describe("비상속인 없는 사례 1999-06-01 — 계산 불변 · ⑮ 경고와 나목 고지가 함께 뜸", () => {
  const r = nodil("1999-06-01", "1998-06-01");

  it("과세가액 1,495,000,000 · 결정세액 304,200,000 (불변)", () => {
    expect(r.taxableEstateValue).toBe(1_495_000_000);
    expect(r.finalTax).toBe(304_200_000);
  });

  it("⑮ 합계 경고(125,247,492원 많음) + nonpositive-indirect-base-note", () => {
    expect(gapWarnings(r)).toHaveLength(1);
    expect(gapWarnings(r)[0]).toContain("125,247,492원 많습니다");
    expect(noticeKeys(r, [SP, CH])).toContain("nonpositive-indirect-base-note");
  });
});

describe("초과 아님 회귀 — 채무 2억(상속재산 3억 미만)은 수정 전후 같음", () => {
  const r = task("2001-06-01", "1999-06-01", "2000-06-01", 200_000_000);

  it("과세가액 2,095,000,000 · 결정세액 14,400,000 · echo·내역 행 없음", () => {
    expect(r.taxableEstateValue).toBe(2_095_000_000);
    expect(r.finalTax).toBe(14_400_000);
    expect(r.debtExcessDisregarded).toBeUndefined();
    expect(excessStep(r)).toBeUndefined();
  });
});

describe("§15 추정상속재산 포함 — 넘는 금액은 상속재산 + 추정액 기준(국심2004구1464 구조) · 2020-06-01", () => {
  const presumed: PresumedInheritanceItem = {
    id: "p1", category: "real_estate", amountWithin1Y: 200_000_000, amountWithin2Y: 0, verifiedUseAmount: 0,
  } as PresumedInheritanceItem;
  const r = calcInheritanceTax(
    mk("2020-06-01", [SP, CH], [cash("a", "sp", 100_000_000)], [
      gift({ giftDate: "2018-06-01", doneeId: "ch", giftAmount: 500_000_000, giftTaxBase: 450_000_000, giftTaxPaid: 80_000_000 }),
    ], 500_000_000, { presumedItems: [presumed] } as Partial<InheritanceTaxInput>),
  );

  it("추정 160,000,000 · 넘는 금액 = 5.05억 − (1억 + 1.6억) = 245,000,000 · 과세가액 500,000,000(수정 전 255,000,000)", () => {
    expect(r.presumedInheritanceDetail!.total).toBe(160_000_000);
    expect(r.debtExcessDisregarded).toBe(245_000_000);
    expect(r.taxableEstateValue).toBe(500_000_000);
  });
});

describe("§27 세대생략 수유자 + 넘는 채무 — 할증 분모(과세가액)가 커짐 · 2020-06-01", () => {
  // 배우자 2억 · 장남 1억 · 손자(수유자) 1억 · 채무 8억 · 장남 2018 증여 20억(과세표준 19.5억·증여세 1억)
  const heirs = [SP, CH, GC];
  const r = calcInheritanceTax(
    mk("2020-06-01", heirs, [cash("a", "sp", 200_000_000), cash("b", "ch", 100_000_000), cash("c", "gc", 100_000_000)], [
      gift({ giftDate: "2018-06-01", doneeId: "ch", giftAmount: 2_000_000_000, giftTaxBase: 1_950_000_000, giftTaxPaid: 100_000_000 }),
    ], 800_000_000),
  );

  it("과세가액 2,000,000,000(수정 전 1,595,000,000) · 산출 640,000,000 · 할증 9,600,000(수정 전 8,990,595) · 결정 533,112,000(수정 전 375,380,878)", () => {
    expect(r.taxableEstateValue).toBe(2_000_000_000);
    expect(r.computedTax).toBe(640_000_000);
    expect(r.generationSkipSurcharge).toBe(9_600_000);
    expect(r.finalTax).toBe(533_112_000);
  });

  // 나목 0 · 가목 > 0이라 비율로 나누지 못한 몫은 받은 순재산 비율로 배부한다(사용자 결정 2027-01-01).
  //   결정 B(2026-12-09, 안내만)의 대상이던 「확인 필요」 표시는 그대로다.
  it("2000+ — 나목 0 · 가목 50,000,000 → 남는 산출세액을 받은 순재산 비율로 배부 · Σ⑮ = 결정세액", () => {
    expect(r.heirAllocationResult!.indirectDistributionBase).toBe(0);
    expect(r.heirAllocationResult!.indirectNumerator).toBe(50_000_000);
    expect(r.heirAllocationResult!.unratedTax?.cause).toBe("nonPositiveIndirectBase");
    expect(s15(r)).toBe(r.finalTax);
    expect(gapWarnings(r)).toHaveLength(0);
    const keys = noticeKeys(r, heirs);
    expect(keys).toEqual(expect.arrayContaining(["nonpositive-indirect-base-note", "unrated-tax-by-received-note"]));
    expect(keys).not.toContain("negative-indirect-note");
  });
});

describe("§24 3호 5억 단서 판정이 바뀜 — 2020-06-01", () => {
  // 배우자 현금 2억 · 채무 5억 · 장남 2018 증여 6억(과세표준 5.5억·증여세 1억)
  const r = calcInheritanceTax(
    mk("2020-06-01", [SP, CH], [cash("a", "sp", 200_000_000)], [
      gift({ giftDate: "2018-06-01", doneeId: "ch", giftAmount: 600_000_000, giftTaxBase: 550_000_000, giftTaxPaid: 100_000_000 }),
    ], 500_000_000),
  );

  it("과세가액 600,000,000(수정 전 295,000,000 — 5억 이하라 3호 미적용) → 5억 초과라 한도 = 6억 − 증여 과세표준 5.5억 = 50,000,000", () => {
    expect(r.taxableEstateValue).toBe(600_000_000);
    expect(r.totalDeduction).toBe(50_000_000);
    expect(r.finalTax).toBe(4_850_000);
    expect(s15(r)).toBe(r.finalTax);
  });
});

describe("상속인 외 수증자 증여분만 과세표준에 남는 2000+ 사례 — 상증령 §3①2호 분모 0 · 2015-06-01", () => {
  // 배우자 현금 1억 · 채무 5억 · 며느리(상속인 아님) 2012 증여 10억(과세표준 9.9억·증여세 2억)
  // 수정 전(넘는 채무가 며느리 증여와 상계)은 결정세액 0이라 생기지 않던 경우다(리뷰 P1 재현).
  const heirs = [SP, DIL];
  const r = calcInheritanceTax(
    mk("2015-06-01", heirs, [cash("a", "sp", 100_000_000)], [
      gift({ giftDate: "2012-06-01", isHeir: false, doneeId: "dil", giftAmount: 1_000_000_000, giftTaxBase: 990_000_000, giftTaxPaid: 200_000_000 }),
    ], 500_000_000),
  );

  it("과세가액 1,000,000,000 · 넘는 금액 405,000,000 · 산출 237,000,000 · 결정세액 33,300,000(§13① 후단 — 계산 불변)", () => {
    expect(r.taxableEstateValue).toBe(1_000_000_000);
    expect(r.debtExcessDisregarded).toBe(405_000_000);
    expect(r.taxBase).toBe(990_000_000);
    expect(r.computedTax).toBe(237_000_000);
    expect(r.finalTax).toBe(33_300_000);
  });

  it("분모 0 · 받은 순재산 0원 → 나눌 비율이 없어 Σ⑮ 0 · 분모 고지 · ⑮ 경고는 그 이유를 적음", () => {
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBe(0);
    expect(r.heirAllocationResult!.distributableTax).toBe(37_000_000);
    expect(r.heirAllocationResult!.unratedTax).toBeUndefined();
    expect(s15(r)).toBe(0);
    const t = buildSummaryTable(r, heirs);
    expect(t.unallocatableComputedTax).toBe(37_000_000);
    const keys = buildAllocationNotices(t, r.finalTax).map((n) => n.key);
    expect(keys).toContain("unallocatable-computed-tax-note");
    expect(keys).not.toContain("nonpositive-indirect-base-note");
    expect(gapWarnings(r)).toHaveLength(1);
    expect(gapWarnings(r)[0]).toContain("재산이 0원이라 나눌 비율이 없습니다");
    expect(gapWarnings(r)[0]).toContain("33,300,000원 적습니다");
    expect(gapWarnings(r)[0]).not.toContain("사전증여 수증자 지정");
  });

  it("분모가 양수인 과제 사례에는 분모 고지 없음", () => {
    expect(buildSummaryTable(task("2015-06-01", "2012-06-01", "2013-06-01"), TASK_HEIRS).unallocatableComputedTax).toBeNull();
  });
});

describe("표시 자기일관 — 요약 카드·PDF 요약 행·배부표 ④", () => {
  const r = task("2015-06-01", "2012-06-01", "2013-06-01");

  it("PDF 요약 행: 평가액 − 장례·채무 + 넘는 금액 + 사전증여 = 과세가액", () => {
    const rows = buildInheritanceSummaryRows(r);
    const sign = (row: (typeof rows)[number]) => (row.sign === "-" ? -1 : 1);
    const upTo = rows.slice(0, rows.findIndex((x) => x.label === "상속세 과세가액"));
    expect(upTo.some((x) => x.label.includes("없는 것으로 봄") && x.amount === 705_000_000)).toBe(true);
    expect(upTo.reduce((s, x) => s + sign(x) * x.amount, 0)).toBe(r.taxableEstateValue);
  });

  it("배부표: 넘는 금액 행 705,000,000 · ④ 라벨에 「넘는 금액」", () => {
    const t = buildSummaryTable(r, TASK_HEIRS);
    expect(t.rows.find((x) => x.rowId === "row-b-debt-excess")?.total).toBe(705_000_000);
    expect(t.rows.find((x) => x.rowId === "row-4-taxableEstate")?.label).toContain("넘는 금액");
  });

  const rowTotal = (t: ReturnType<typeof buildSummaryTable>, id: string) => t.rows.find((x) => x.rowId === id)?.total ?? 0;
  const labelSum = (t: ReturnType<typeof buildSummaryTable>) =>
    rowTotal(t, "row-1-gross") -
    rowTotal(t, "row-a-nontaxable") - rowTotal(t, "row-a-notincluded") -
    rowTotal(t, "row-b-debt-principal") - rowTotal(t, "row-b-debt-publiccharge") - rowTotal(t, "row-b-debt-funeral") -
    rowTotal(t, "row-b-debt-aggregate") +
    rowTotal(t, "row-b-debt-excess") + rowTotal(t, "row-2-priorGift") + rowTotal(t, "row-3-presumed");

  it("채무 항목(debtItems) 입력 — 배부표 합계 열: ① − ㉠ − ㉡ + 넘는 금액 + ② + ③ = ④", () => {
    const ri = calcInheritanceTax(
      mk("2015-06-01", TASK_HEIRS, [cash("a", "sp", 200_000_000), cash("b", "ch", 100_000_000)], [
        gift({ giftDate: "2012-06-01", doneeId: "ch", giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000 }),
        gift({ giftDate: "2013-06-01", isHeir: false, doneeId: "dil", giftAmount: 1_000_000_000, giftTaxBase: 970_000_000, giftTaxPaid: 300_000_000 }),
      ], 0, { debtItems: [
        { id: "d1", category: "financial", name: "은행", amount: 1_000_000_000,
          heirAllocations: [{ heirId: "sp", amount: 600_000_000 }, { heirId: "ch", amount: 400_000_000 }] },
      ] } as Partial<InheritanceTaxInput>),
    );
    const t = buildSummaryTable(ri, TASK_HEIRS);
    expect(rowTotal(t, "row-b-debt-principal")).toBe(1_000_000_000);
    expect(labelSum(t)).toBe(ri.taxableEstateValue);
    expect(ri.taxableEstateValue).toBe(2_000_000_000);
  });

  // 합산 채무(legacy debts) 입력 — 엔진이 법정상속분(민법 §1009 · 대법원 97다8809)으로 상속인별 배분하고(RO2612 확인 필요 1 ·
  //   사용자 결정 B) 배부표 ㉡에 「공과금·채무 합산 입력」 행을 둔다. 공과금·채무 구분이 없어 채무(§14①3호) 행은 그대로 비어 있다.
  //   수정 전: 행이 없어 라벨 산식 합 3,000,000,000 ≠ ④ 2,000,000,000.
  it("합산 채무 입력 — ㉡ 「공과금·채무 합산 입력」 행 1,000,000,000 · 라벨 산식 합 = ④ 2,000,000,000", () => {
    const t = buildSummaryTable(r, TASK_HEIRS);
    expect(t.rows.find((x) => x.rowId === "row-b-debt-principal")?.total).toBeNull();
    expect(rowTotal(t, "row-b-debt-aggregate")).toBe(1_000_000_000);
    expect(labelSum(t)).toBe(2_000_000_000);
    expect(r.taxableEstateValue).toBe(2_000_000_000);
  });

  it("넘는 금액이 없으면 배부표 행 없음 · ④ 라벨 종전 그대로", () => {
    const t = buildSummaryTable(task("2001-06-01", "1999-06-01", "2000-06-01", 200_000_000), TASK_HEIRS);
    expect(t.rows.find((x) => x.rowId === "row-b-debt-excess")).toBeUndefined();
    expect(t.rows.find((x) => x.rowId === "row-4-taxableEstate")?.label).toBe("상속세 과세가액 (① − ㉠ − ㉡ + ② + ③)");
  });
});

describe("⑥ 사이드바 — 결과 도착 전 추정 과세가액도 같은 헬퍼", () => {
  const form = (deathDate: string): InheritanceSummaryFormInput => ({
    estateItems: [cash("a", "sp", 200_000_000), cash("b", "ch", 100_000_000)],
    stockItems: [],
    presumedItems: [],
    debtItems: undefined,
    debts: "1000000000",
    funeralExpense: "",
    funeralIncludesBongan: false,
    priorGifts: [
      gift({ giftDate: "1999-06-01", doneeId: "ch", giftAmount: 1_000_000_000 }),
      gift({ giftDate: "2000-06-01", isHeir: false, doneeId: "dil", giftAmount: 1_000_000_000 }),
    ],
    deathDate,
  });

  it("2001-06-01 개시 → 2,000,000,000 (엔진과 같음) · 1999-12-31 개시 → 1,295,000,000", () => {
    expect(computeInheritanceSummary(form("2001-06-01"), null).taxableEstateValue).toBe(2_000_000_000);
    expect(computeInheritanceSummary(form("1999-12-31"), null).taxableEstateValue).toBe(1_295_000_000);
  });

  // 사이드바 표시 행: ① + 사전증여 가산 − 채무·공과·장례 − 비과세·불산입 + 넘는 채무 등 = ②
  const sidebarRowSum = (sm: ReturnType<typeof computeInheritanceSummary>) =>
    sm.totalEstate + sm.priorGiftTotal - (sm.totalDebts + sm.funeralApplied) - sm.exemptEstimate + sm.debtExcessDisregarded;

  it("표시 행 합 = ② — 2001-06-01 개시: 넘는 채무 등 705,000,000(수정 전 행 없음 → 합 1,295,000,000 ≠ ②)", () => {
    const sm = computeInheritanceSummary(form("2001-06-01"), null);
    expect(sm.debtExcessDisregarded).toBe(705_000_000);
    expect(sidebarRowSum(sm)).toBe(sm.taxableEstateValue);
  });

  it("1999-12-31 개시는 넘는 금액 0(구 §13① 상계) · 표시 행 합 = ②", () => {
    const sm = computeInheritanceSummary(form("1999-12-31"), null);
    expect(sm.debtExcessDisregarded).toBe(0);
    expect(sidebarRowSum(sm)).toBe(sm.taxableEstateValue);
  });

  it("결과 도착 후에는 엔진 echo를 씀", () => {
    const r = task("2001-06-01", "1999-06-01", "2000-06-01");
    expect(computeInheritanceSummary(form("2001-06-01"), r).debtExcessDisregarded).toBe(705_000_000);
  });
});
