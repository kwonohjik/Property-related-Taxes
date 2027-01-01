/**
 * 상속인별 배부표 — 배부에서 빠지던 납부의무자 (세액공제 리뷰 N-19 · N-20)
 *
 *   N-19  세대생략 할증이 있는 수유자에게 외국납부세액공제가 배부될 때 — §29·§30은 할증에서 빼지 않으므로(Q-2) 할증이 결정세액에 남는다(Σ⑮ = 결정세액)
 *   N-20  상속인 없이 수유자·비영리법인만 재산을 받은 신고도 배부표를 만든다 (상증법 §3의2① · 상증령 §3①)
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const A = { id: "a", relation: "child", name: "자녀", birthDate: "1975-01-01" } as Heir;
const G = { id: "g", relation: "legatee", name: "손녀", birthDate: "2000-01-01", isHeir: false, isGenerationSkipBeneficiary: true } as Heir;
const cash = (id: string, to: string | undefined, v: number) => ({
  id, category: "cash", name: id, marketValue: v, ...(to ? { heirAllocations: [{ heirId: to, amount: v }] } : {}),
});
function run(o: { death: string; heirs: Heir[]; items: object[]; gifts?: object[]; credit?: object; debtItems?: object[] }) {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: o.death, estateItems: o.items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    ...(o.debtItems ? { debtItems: o.debtItems } : {}),
    preGiftsWithin10Years: o.gifts ?? [], heirs: o.heirs, deductionInput: { heirs: o.heirs, deathDate: o.death },
    creditInput: { priorGifts: o.gifts ?? [], isFiledOnTime: true, ...o.credit },
  } as unknown as InheritanceTaxInput);
}
const sum15 = (r: ReturnType<typeof run>) =>
  Object.values(r.heirAllocationResult!.perHeir).filter((h) => h.isTaxPayer !== false).reduce((s, h) => s + h.finalTax, 0);

describe("N-19 — 세대생략 할증은 §29에서 빼지 않는다", () => {
  const debt = (id: string, category: string, amount: number, heirId: string) => ({ id, category, name: id, amount, heirAllocations: [{ heirId, amount }] });
  const row = { giftDate: "2023-03-01", doneeRelation: "lineal_descendant" };
  const gifts = [
    { ...row, isHeir: true, beneficiaryType: "heir", doneeId: "a", giftAmount: 5e8, giftTaxPaid: 8e7 },
    // §53 공제 5천만원 이하라 과세표준 0원. §27 분자에는 넣지 않는다(서면4팀-1447 회신 2)
    { ...row, isHeir: false, beneficiaryType: "legatee", doneeId: "g", giftAmount: 5e7, giftTaxPaid: 0 },
  ];
  // 자녀 20억 · 손녀 2.5억 + 채무 2억 인수(분자 5천만) · 자녀 증여 5억(8천만) · 손녀 증여 5천만 · 외국세액 9억/국외 과세표준 19억
  const r = run({
    death: "2025-09-09", heirs: [A, G], items: [cash("예금1", "a", 2e9), cash("예금2", "g", 2.5e8)],
    debtItems: [debt("대출", "financial", 2e8, "g"), debt("장례비", "funeral", 5e6, "a")],
    gifts, credit: { foreignTaxPaid: 9e8, foreignInheritanceTaxBase: 1.9e9 },
  });

  it("결정세액 3,801,503 = 할증 3,919,075 − 3% = 배부표 ⑮ 합계 — 외국납부세액공제는 할증에서 빼지 않는다(종전 0원)", () => {
    expect(r.finalTax).toBe(3_801_503); // 3,919,075 − 117,572(117,572.25 반올림)
    expect(r.heirAllocationResult!.perHeir.g).toMatchObject({
      computedTaxShare: 13_016_321, otherCreditShare: 13_016_321, generationSkipSurcharge: 3_919_075, preFilingCreditTax: 3_919_075, finalTax: 3_801_503,
    });
    expect(sum15(r)).toBe(r.finalTax);
    expect(r.heirAllocationResult!.otherCreditZeroShare).toBeUndefined();
    expect(r.heirAllocationResult!.otherCreditUnallocated ?? 0).toBe(0);
  });

  it("고지 — 할증에서 뺐다는 말도 「모두 0원으로 만들고도 남아」도 내지 않는다", () => {
    const keys = buildAllocationNotices(buildSummaryTable(r, [A, G]), r.finalTax).map((n) => n.key);
    expect(keys).not.toContain("other-credit-zero-share-note");
    expect(keys).not.toContain("unallocated-remainder-note");
  });

  it("[대조군] 공제가 비율 안분으로 모두 들어가면 그대로 — 손녀 할증에 손대지 않는다", () => {
    const small = run({
      death: "2025-09-09", heirs: [A, G], items: [cash("예금1", "a", 2e9), cash("예금2", "g", 2.5e8)],
      debtItems: [debt("대출", "financial", 2e8, "g"), debt("장례비", "funeral", 5e6, "a")],
      gifts, credit: { foreignTaxPaid: 1e8, foreignInheritanceTaxBase: 1.9e9 },
    });
    expect(small.heirAllocationResult!.perHeir.g).toMatchObject({ otherCreditShare: 1_919_811, preFilingCreditTax: 15_015_585 }); // 13,016,321 + 3,919,075 − 1,919,811
    expect(small.heirAllocationResult!.otherCreditZeroShare).toBeUndefined();
    expect(sum15(small)).toBe(small.finalTax);
  });
});

describe("N-19 — ⑪로 배부되지 않은 산출세액에서 공제된 몫은 할증에서 빼지 않는다", () => {
  it("산출세액 배부 분모가 0 이하인 구성 — 손녀 ⑮ = 할증 922,560 − 신고세액공제 = 결정세액", () => {
    const r = run({
      death: "2025-05-06", heirs: [A, G], items: [cash("예금1", "a", 6.8e7), cash("예금2", "g", 6.2e7)],
      gifts: [{ giftDate: "2022-03-01", isHeir: false, doneeRelation: "other_relative", giftAmount: 1.3e8, giftTaxBase: 1.2e8, giftTaxPaid: 1.4e7 }],
      credit: {
        shortTermReinheritPriorDeathDate: "2024-08-01", shortTermReinheritTaxPaid: 1.9e8, shortTermReinheritPriorEstateValue: 2e9,
        shortTermReinheritAssets: [{ name: "재산", priorValue: 1.9e9 }],
      },
    });
    expect(r.heirAllocationResult!.computedTaxShareDenominator).toBeLessThanOrEqual(0);
    expect(r.finalTax).toBe(894_883);
    expect(r.heirAllocationResult!.perHeir.g.finalTax).toBe(894_883);
    expect(r.heirAllocationResult!.otherCreditZeroShare).toBeUndefined();
  });
});

describe("N-20 — 상속인이 없는 신고", () => {
  const L1 = { id: "l1", relation: "legatee", name: "수유자1", isHeir: false } as Heir;
  const L2 = { id: "l2", relation: "legatee", name: "수유자2", isHeir: false } as Heir;
  const items = [cash("예금1", "l1", 5e8), cash("예금2", "l2", 1.5e9)];

  it("수유자 2명(5억·15억) — 결정세액 618,860,000을 받은 재산 비율로 나눈다", () => {
    const r = run({ death: "2025-05-06", heirs: [L1, L2], items });
    expect(r.finalTax).toBe(618_860_000); // 종전과 같다
    const { l1, l2 } = r.heirAllocationResult!.perHeir;
    // 산출 638,000,000 × (5억/20억, 15억/20억) × 97%
    expect([l1.computedTaxShare, l2.computedTaxShare]).toEqual([159_500_000, 478_500_000]);
    expect([l1.finalTax, l2.finalTax]).toEqual([154_715_000, 464_145_000]);
  });

  it("부담할 사람을 정하지 않은 장례비·합산 채무도 받은 재산 비율로 나누고 알린다", () => {
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2025-05-06", estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 4e8,
      preGiftsWithin10Years: [], heirs: [L1, L2], deductionInput: { heirs: [L1, L2] }, creditInput: { priorGifts: [], isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    const { l1, l2 } = r.heirAllocationResult!.perHeir;
    expect([l1.debtShare, l2.debtShare]).toEqual([101_250_000, 303_750_000]); // (4억 + 최소 장례비 5백만) × 1/4 · 3/4
    expect(l2.computedTaxShare).toBe(3 * l1.computedTaxShare);
    expect(sum15(r)).toBe(r.finalTax);
    const notices = buildAllocationNotices(buildSummaryTable(r, [L1, L2]), r.finalTax);
    expect(notices.find((n) => n.key === "debts-by-received-note")?.text).toContain("405,000,000원은 받은 재산의 비율로");
    expect(notices.map((n) => n.key)).not.toContain("aggregate-debt-legal-share-note");
  });

  it("자녀가 모두 포기하고 수유자만 받아도 만든다 — 포기한 자녀는 0원", () => {
    const waived = { id: "w", relation: "child", name: "포기", birthDate: "1975-01-01", isHeir: false } as Heir;
    const r = run({ death: "2025-05-06", heirs: [waived, L1, L2], items });
    expect(r.heirAllocationResult).toBeDefined();
    expect(sum15(r)).toBe(r.finalTax);
    expect(r.heirAllocationResult!.perHeir.w.finalTax).toBe(0);
  });

  it("[대조군] 재산을 배분하지 않으면 나눌 비율이 없어 만들지 않는다", () => {
    expect(run({ death: "2025-05-06", heirs: [L1], items: [cash("예금", undefined, 2e9)] }).heirAllocationResult).toBeUndefined();
  });

  it("비과세 재산의 받는 사람만 비어 있으면 이유를 알린다 · 인정액 0원 항목은 막지 않는다", () => {
    const withExemption = (claimedAmount: number, heirAllocations?: object[]) =>
      calcInheritanceTax({
        decedentType: "resident", deathDate: "2025-05-06", estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
        exemptions: [{ ruleId: "inh_ritual_items", claimedAmount, ...(heirAllocations ? { heirAllocations } : {}) }],
        preGiftsWithin10Years: [], heirs: [L1, L2], deductionInput: { heirs: [L1, L2] }, creditInput: { priorGifts: [], isFiledOnTime: true },
      } as unknown as InheritanceTaxInput);
    const r = withExemption(5e6);
    expect(r.exemptAmount).toBe(5e6);
    expect(r.heirAllocationResult).toBeUndefined();
    expect(r.warnings.join()).toContain("상속인별 배부표를 만들지 않았습니다");
    expect(withExemption(0).heirAllocationResult).toBeDefined();
    expect(sum15(withExemption(5e6, [{ heirId: "l1", amount: 5e6 }]))).toBe(616_920_000);
  });

  // ⑧·⑫는 이 구성에서 부담할 사람을 고르게 한다(2027-01-01 #7 — inheritance-unassigned-debt-no-statutory-heir.anchor).
  //   엔진은 넣지 않은 최소 장례비를 받은 재산 비율로 나누는 같은 함수를 쓰므로, 직접 호출한 미지정 채무도 §27 분자·배부표가 같은 금액을 쓴다
  it("세대생략 수유자가 있으면 미지정 금액을 §27 분자와 배부표에서 같은 비율로 나눈다", () => {
    const r = calcInheritanceTax({
      decedentType: "resident", deathDate: "2025-05-06", estateItems: [cash("예금1", "g", 1e9), cash("예금2", "l1", 1e9)],
      funeralExpense: 0, funeralIncludesBongan: false, debts: 4e8, preGiftsWithin10Years: [], heirs: [G, L1],
      deductionInput: { heirs: [G, L1] }, creditInput: { priorGifts: [], isFiledOnTime: true },
    } as unknown as InheritanceTaxInput);
    expect(r.finalTax).toBe(533_209_000);
    expect([r.heirAllocationResult!.perHeir.g.finalTax, r.heirAllocationResult!.perHeir.l1.finalTax]).toEqual([301_379_000, 231_830_000]);
  });

  it("법정상속인이 없는 표에는 「법정상속분 안분」이라고 적지 않는다", () => {
    const labels = buildSummaryTable(run({ death: "2025-05-06", heirs: [L1, L2], items }), [L1, L2]).rows.map((x) => x.label);
    expect(labels).toContain("추정상속재산");
    expect(labels.join()).not.toContain("법정상속분");
  });
});
