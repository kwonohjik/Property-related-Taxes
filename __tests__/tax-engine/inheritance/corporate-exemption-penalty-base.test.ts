/**
 * 영리법인 유증 §3의2② 지분상당액(별지 9호 ㊱) × 신고불성실가산세 — 가산세 기준 금액에 ㊱ 포함.
 *
 * 근거(KoreanLaw 2026-12-01): 국세기본법 §47의2① 「그 신고로 납부하여야 할 세액」 ·
 *   상증법 §3의2② 지분상당액은 상속인 등이 납부할 의무가 있는 상속세 ·
 *   별지 제9호서식(2026.3.20.) ㊲ = ㉕ + ㉖ − ㉗ − ㉘ + ㊱ 뒤에 ㊴·㊵ 가산세 칸.
 *   ※ ㊱에 가산세가 붙는지 직접 다룬 해석례는 nts·조세심판원·판례·재정경제부 모두 0건 —
 *     사용자 결정(2026-12-01 «2번»)으로 모델 B(기준 금액에 ㊱ 포함)를 구현한다. «확인 필요» 경고를 함께 낸다.
 *
 * ★ Pre-Do anchor — P-1·P-3은 수정 전 실패(가산세 기준 = finalTax만 → ㊱ 제외).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type {
  InheritanceTaxInput,
  Heir,
  EstateItem,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-06-01";
const SH: ShareholderInfo[] = [
  { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
  { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
];
const GAP: Heir = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true };
const CORP: Heir = { id: "daehan", relation: "corporate", name: "법인", isHeir: false, isForProfit: true, shareholders: SH };
const land = (id: string, v: number, heirId: string): EstateItem => ({
  id, category: "real_estate_land", name: id, marketValue: v, heirAllocations: [{ heirId, amount: v }],
});

function input(over: Partial<InheritanceTaxInput>, heirs = [GAP, CORP], items = [land("e1", 500_000_000, "daehan")]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: items,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 },
    creditInput: { isFiledOnTime: true },
    ...over,
  };
}

describe("㊱ 지분상당액 × 신고불성실가산세 (모델 B)", () => {
  // C-1 사례: 결정세액 0 · ㊱ = 갑 15,600,000 + 을 11,700,000 = 27,300,000
  const none = calcInheritanceTax(input({ filingPenalty: { filingStatus: "none" } }));

  it("P-0 전제: 결정세액 0 · 면제분 납부세액(㊱) 27,300,000", () => {
    expect(none.finalTax).toBe(0);
    const pay = none.corporateExemption?.perCorporateBreakdown?.[0]?.shareholderPayments.reduce((s, p) => s + p.paymentAmount, 0);
    expect(pay).toBe(27_300_000);
  });
  it("P-1 무신고 20% — 기준 금액 = 결정세액 0 + ㊱ 27,300,000 → 가산세 5,460,000", () => {
    expect(none.filingPenaltyDetail?.penaltyBase).toBe(27_300_000);
    expect(none.underreportPenalty).toBe(5_460_000);
  });
  it("P-2 부정 무신고 40% — 10,920,000", () => {
    const r = calcInheritanceTax(input({ filingPenalty: { filingStatus: "none", penaltyReason: "fraudulent" } }));
    expect(r.underreportPenalty).toBe(10_920_000);
  });
  it("P-3 finalTax(결정세액)는 불변 — 가산세는 ㊴·㊵로만 나간다", () => {
    expect(none.finalTax).toBe(0);
  });
  it("P-4 확인 필요 경고 — ㊱에 가산세를 붙였다는 사실과 해석례 부재", () => {
    const w = none.warnings?.find((x) => x.includes("면제분 납부세액") && x.includes("가산세"));
    expect(w).toContain("해석례");
    expect(w).toContain("확인 필요");
  });
  it("P-5 정기·정확 신고는 가산세 0 · 경고 없음", () => {
    const ok = calcInheritanceTax(input({ filingPenalty: { filingStatus: "on_time" } }));
    expect(ok.underreportPenalty).toBe(0);
    expect(ok.warnings?.some((x) => x.includes("면제분 납부세액") && x.includes("가산세"))).toBe(false);
  });
  it("P-5b 영리법인 없음 — 가산세 기준 금액 = 결정세액(종전과 동일)", () => {
    const heirs = [GAP];
    const r = calcInheritanceTax(
      input(
        { filingPenalty: { filingStatus: "none" }, deductionInput: { heirs, deathDate: DEATH } },
        heirs,
        [land("e1", 1_500_000_000, "gap")],
      ),
    );
    expect(r.finalTax).toBeGreaterThan(0);
    expect(r.filingPenaltyDetail?.penaltyBase).toBe(r.finalTax);
    expect(r.warnings?.some((x) => x.includes("면제분 납부세액") && x.includes("가산세"))).toBe(false);
  });
  it("P-6 사전증여만 있는 영리법인(§28 공제)은 ㊱ 0 → 기준 금액 = 결정세액", () => {
    const heirs = [GAP, CORP];
    const r = calcInheritanceTax(
      input(
        {
          filingPenalty: { filingStatus: "none" },
          deductionInput: { heirs, deathDate: DEATH },
          preGiftsWithin10Years: [
            {
              giftDate: "2024-05-21",
              giftAmount: 700_000_000,
              giftTaxPaid: 0,
              isHeir: false,
              beneficiaryType: "corporate",
              doneeId: "daehan",
              corporateGiftComputedTax: 150_000_000,
            },
          ],
        },
        heirs,
        [land("e1", 2_000_000_000, "gap")],
      ),
    );
    expect(r.corporateExemption?.priorGiftCreditAmount).toBe(150_000_000);
    expect(r.finalTax).toBeGreaterThan(0);
    expect(r.filingPenaltyDetail?.penaltyBase).toBe(r.finalTax);
  });
});
