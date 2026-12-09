/**
 * 조특법 §30의5⑨ 후단(가업승계 §30의6⑤ 준용) — 상증법 §24 3호 공제 한도에서 특례 증여 제외 anchor
 * (RO2612 별건 inh-indirect-negative 수정 A, 2026-12-08)
 *
 * 법문(KoreanLaw MCP 원문 대조, 2026-12-08):
 *   조특법 §30의5⑨ (현행, 시행 2026.9.18.): 「창업자금은 「상속세 및 증여세법」 제13조제1항제1호를 적용할 때
 *     증여받은 날부터 상속개시일까지의 기간과 관계없이 상속세 과세가액에 가산하되, 같은 법 제24조제3호를
 *     적용할 때에는 상속세 과세가액에 가산한 증여재산가액으로 보지 아니한다.」
 *   제정 시행본(2007.1.1., MST 76552) ⑧에도 같은 문언 — 창업자금 특례가 생길 때부터 있던 규정이라 시기 구분이 없다.
 *   조특법 §30의6⑤(현행) 「제30조의5제8항부터 제13항까지의 규정을 준용한다」 — 제정 시행본(2008.1.1., MST 82345)
 *   ③도 「제30조의5제7항부터 제12항까지」(당시 ⑧ = §24 3호 제외)를 준용했다.
 *
 * 수정 전 결함: 엔진은 특례 증여의 「공제분」만 §24 3호 계산에서 뺐고 「증여재산가액」은 그대로 남겨,
 *   특례 증여 30억이 공제 0원으로 한도에서 통째로 차감됐다(일반 증여보다도 한도가 작아짐).
 *
 * 재현 사례: 배우자 현금 1억(협의분할 100% 배우자) + 장남 창업자금 30억(증여세 과세표준 25억·증여세 2.5억),
 *   2026-01-01 개시. 과세가액 3,095,000,000(장례비 최소 5백만 차감).
 *   수정 전: §24 3호 차감 3,000,000,000 → 한도 95,000,000 → 과세표준 3,000,000,000 → 결정세액 766,300,000
 *   수정 후: §24 3호 차감 0 → 한도 3,095,000,000 → 공제 1,000,000,000(배우자 5억 + 일괄 5억)
 *            → 과세표준 2,095,000,000 → 산출 678,000,000(× 40% − 1.6억) − 특례 2.5억 = 428,000,000
 *            → 신고세액공제 12,840,000 → 결정세액 415,160,000
 *   §69는 총액 × 3% 원 미만 반올림(RO2612 별건 1)이라 12,840,000 · 결정세액 415,160,000이다. 종전에는 §69를
 *      상속인별 반올림 합으로 바꿔 배우자 음수 ⑬(−133,828,563)의 0 쪽 절사 때문에 1원 더 공제했다(415,159,999).
 *      배우자 ⑭는 음수 그대로(−4,014,857 — −∞ 방향 내림)이고 Σ⑭ = 요약 §69이다(filing-credit-69-total-round anchor).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const SP: Heir = { id: "sp", relation: "spouse", name: "배우자" };
const CH: Heir = { id: "ch", relation: "child", name: "장남", birthDate: "1975-01-01" };
const CH2: Heir = { id: "ch2", relation: "child", name: "차남", birthDate: "1977-01-01" };

const asset = (category: "cash" | "financial"): EstateItem =>
  ({
    id: "a",
    category,
    name: category === "cash" ? "현금" : "예금",
    marketValue: 100_000_000,
    heirAllocations: [{ heirId: "sp", amount: 100_000_000 }],
  }) as EstateItem;

const SPECIAL = (type: "startup" | "family_business" | undefined): PriorGift =>
  ({
    giftDate: "2020-01-01",
    isHeir: true,
    doneeId: "ch",
    doneeRelation: "lineal_descendant",
    giftAmount: 3_000_000_000,
    giftTaxBase: 2_500_000_000,
    giftTaxPaid: 250_000_000,
    ...(type ? { specialTreatmentType: type } : {}),
  }) as PriorGift;

/** 차남 일반 증여 2억(과세표준 미입력 → §53 직계비속 5천만 자동 공제) */
const GENERAL_CH2: PriorGift = {
  giftDate: "2022-01-01",
  isHeir: true,
  doneeId: "ch2",
  doneeRelation: "lineal_descendant",
  giftAmount: 200_000_000,
  giftTaxPaid: 20_000_000,
} as PriorGift;

function mk(o: {
  gifts: PriorGift[];
  category?: "cash" | "financial";
  heirs?: Heir[];
  deduction?: Record<string, unknown>;
}): InheritanceTaxInput {
  const heirs = o.heirs ?? [SP, CH];
  return {
    decedentType: "resident",
    deathDate: "2026-01-01",
    estateItems: [asset(o.category ?? "cash")],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: o.gifts,
    heirs,
    // 배우자가 실제 상속받은 금액 1억(< 5억) → §19④ 5억 공제
    deductionInput: { heirs, spouseActualAmount: 100_000_000, ...(o.deduction ?? {}) },
    creditInput: { priorGifts: o.gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}

type R = ReturnType<typeof calcInheritanceTax>;
const limit = (r: R) => r.deductionDetail.deductionLimitDetail!;

describe("§30의5⑨ 후단 — 창업자금 특례 증여는 §24 3호 「가산한 증여재산가액」이 아니다", () => {
  const r = calcInheritanceTax(mk({ gifts: [SPECIAL("startup")] }));

  it("§24 3호 차감 0 · 한도 = 과세가액 3,095,000,000 (수정 전 차감 3,000,000,000 · 한도 95,000,000)", () => {
    expect(r.taxableEstateValue).toBe(3_095_000_000);
    expect(limit(r).totalPriorGiftAmount).toBe(0);
    expect(limit(r).netPriorGiftDeducted).toBe(0);
    expect(limit(r).ceiling).toBe(3_095_000_000);
    expect(limit(r).specialPriorGiftExcluded).toBe(3_000_000_000);
  });

  it("공제 1,000,000,000 · 과세표준 2,095,000,000 · 산출 678,000,000 · 결정세액 415,160,000 (수정 전 766,300,000)", () => {
    expect(r.totalDeduction).toBe(1_000_000_000);
    expect(r.taxBase).toBe(2_095_000_000);
    expect(r.computedTax).toBe(678_000_000);
    expect(r.creditDetail!.specialTreatmentCredit).toBe(250_000_000);
    expect(r.creditDetail!.filingCreditBase).toBe(428_000_000);
    // §69 = 428,000,000 × 3% = 12,840,000(총액 반올림) — 머리말
    expect(r.creditDetail!.filingCredit).toBe(12_840_000);
    expect(r.finalTax).toBe(415_160_000);
    // Σ⑮ = 결정세액은 유지된다
    const sumFinal = Object.values(r.heirAllocationResult!.perHeir).reduce((s, h) => s + h.finalTax, 0);
    expect(sumFinal).toBe(r.finalTax);
  });

  it("§19①1호 배우자 법정상속분 분자(C)에는 창업자금이 그대로 들어간다(⑨ 후단은 §24 3호에만)", () => {
    // 법정상속분 분자 = 1억 + 30억 − 장례비 차감 없음 → spouseDeductionDetail.legalShareTable.heirPriorGiftAdded
    expect(r.deductionDetail.spouseDeductionDetail?.legalShareTable?.heirPriorGiftAdded).toBe(3_000_000_000);
  });
});

describe("§30의6⑤ 준용 — 가업승계 특례 증여도 같은 값", () => {
  it("family_business: 한도 3,095,000,000 · 결정세액 415,160,000", () => {
    const r = calcInheritanceTax(mk({ gifts: [SPECIAL("family_business")] }));
    expect(limit(r).netPriorGiftDeducted).toBe(0);
    expect(limit(r).ceiling).toBe(3_095_000_000);
    expect(r.finalTax).toBe(415_160_000);
  });
});

describe("배우자 상속재산이 예금(§22 금융재산)이면 금융재산공제 2천만이 더해져 조사 probe 값과 같다", () => {
  it("예금 1억: 공제 1,020,000,000 · 과세표준 2,075,000,000 · 결정세액 407,400,000", () => {
    // 순금융재산은 화면이 제안값으로 채워 보내는 입력(netFinancialAssets) — 엔진은 항목에서 자동 도출하지 않는다
    const r = calcInheritanceTax(
      mk({ gifts: [SPECIAL("startup")], category: "financial", deduction: { netFinancialAssets: 100_000_000 } }),
    );
    expect(r.totalDeduction).toBe(1_020_000_000);
    expect(r.taxBase).toBe(2_075_000_000);
    expect(r.finalTax).toBe(407_400_000);
  });
});

describe("특례 + 일반 증여 혼합 — 일반 증여만 §24 3호로 차감", () => {
  it("차남 일반 2억 − §53 5천만 = 1.5억만 차감 (특례 30억·특례 공제 모두 제외)", () => {
    const r = calcInheritanceTax(
      mk({ gifts: [SPECIAL("startup"), GENERAL_CH2], heirs: [SP, CH, CH2] }),
    );
    expect(limit(r).totalPriorGiftAmount).toBe(200_000_000);
    expect(limit(r).priorGiftDeductionTotal).toBe(50_000_000);
    expect(limit(r).netPriorGiftDeducted).toBe(150_000_000);
    expect(limit(r).ceiling).toBe(r.taxableEstateValue - 150_000_000);
  });

  it("사용자 직접 입력 증여재산공제(override)도 일반 증여분 기준으로 적용된다", () => {
    const r = calcInheritanceTax(
      mk({
        gifts: [SPECIAL("startup"), GENERAL_CH2],
        heirs: [SP, CH, CH2],
        deduction: { priorGiftDeductionTotal: 50_000_000 },
      }),
    );
    expect(limit(r).totalPriorGiftAmount).toBe(200_000_000);
    expect(limit(r).netPriorGiftDeducted).toBe(150_000_000);
  });
});

describe("회귀 — 일반 증여만 있으면 종전 그대로", () => {
  it("일반 증여 30억(과세표준 25억 입력 → 공제 5억): 차감 2,500,000,000 · 한도 595,000,000 · 결정세액 종전값", () => {
    const r = calcInheritanceTax(mk({ gifts: [SPECIAL(undefined)] }));
    expect(limit(r).totalPriorGiftAmount).toBe(3_000_000_000);
    expect(limit(r).netPriorGiftDeducted).toBe(2_500_000_000);
    expect(limit(r).ceiling).toBe(595_000_000);
    expect(limit(r).specialPriorGiftExcluded).toBeUndefined();
    expect(r.finalTax).toBe(572_300_000);
  });
});

describe("상속인별 배부 고지 — 가산 증여 과세표준 > 과세표준(영 §3①1호 가목 음수)", () => {
  it("재현 사례: 가목 = 2,095,000,000 − 2,500,000,000 < 0 → 고지 표시 (배분 계산은 바꾸지 않음)", () => {
    const r = calcInheritanceTax(mk({ gifts: [SPECIAL("startup")] }));
    expect(r.heirAllocationResult!.indirectNumerator).toBe(-405_000_000);
    // 배우자 ⑪이 음수 — 계산은 그대로 두고 고지만 붙인다(사용자 결정)
    expect(r.heirAllocationResult!.perHeir.sp.computedTaxShare).toBeLessThan(0);
    const keys = buildAllocationNotices(buildSummaryTable(r, [SP, CH]), r.finalTax).map((n) => n.key);
    expect(keys).toContain("negative-indirect-note");
  });

  it("가목 0(일반 증여 회귀 사례)이면 고지 없음", () => {
    const r = calcInheritanceTax(mk({ gifts: [SPECIAL(undefined)] }));
    expect(r.heirAllocationResult!.indirectNumerator).toBe(0);
    const keys = buildAllocationNotices(buildSummaryTable(r, [SP, CH]), r.finalTax).map((n) => n.key);
    expect(keys).not.toContain("negative-indirect-note");
  });
});
