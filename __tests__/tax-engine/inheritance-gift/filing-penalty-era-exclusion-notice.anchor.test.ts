/**
 * 구 상증법 §78①에 없던 과소신고 적용제외 — 금액은 그대로(0) 두고 「확인 필요」 안내만 낸다(사용자 결정: 옛 가산세는 안내만).
 *
 * KoreanLaw 원문 확인(2026-12-26, 법령ID 001561):
 *   · 공제 착오: 법률 제6301호(2000.12.29.) §78①2호 신설 — 부칙 §2 2001.1.1. 이후 상속·증여분
 *     (법률 제6048호 시행본 §78①은 평가가액 차이만 제외)
 *   · 소유권 소송 미확정: 법률 제7010호(2003.12.30.) §78①2호 — 부칙 §12 「시행후 납부기한이 도래하는 분부터」
 *     (법률 제6780호 시행본 §78①에는 없다)
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceGiftFilingPenalty } from "@/lib/tax-engine/inheritance-gift-penalty";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnderReportExclusion } from "@/lib/tax-engine/inheritance-gift-penalty";

const run = (underReportExclusion: UnderReportExclusion, baseDate: string, taxKind?: "gift") =>
  calcInheritanceGiftFilingPenalty(
    100_000_000,
    { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 10_000_000, underReportExclusion },
    { baseDate, taxKind },
  );

const MISSING = "당시 조문에 없는 적용제외입니다";

describe.each([
  ["deduction_error", "2000-12-31", undefined, true],
  ["deduction_error", "2001-01-01", undefined, false],
  ["deduction_error", "2002-05-10", undefined, false],
  ["deduction_error", "2000-12-31", "gift", true],
  ["ownership_dispute", "2003-06-30", undefined, true],
  ["ownership_dispute", "2003-07-01", undefined, false],
  ["ownership_dispute", "2003-09-30", "gift", true],
  ["ownership_dispute", "2003-10-01", "gift", false],
  ["supplementary_valuation", "2000-05-10", undefined, false],
] as const)("%s · %s · %s", (exclusion, date, kind, notified) => {
  const r = run(exclusion, date, kind);
  it("금액은 그대로 적용제외(0)", () => {
    expect(r.filingPenalty).toBe(0);
    expect(r.exclusionApplied).toBe(exclusion);
  });
  it(notified ? "안내 1건" : "안내 없음", () => {
    const notes = (r.eraNotices ?? []).filter((n) => n.startsWith(MISSING));
    expect(notes).toHaveLength(notified ? 1 : 0);
    for (const n of notes) {
      expect(n.length).toBeLessThanOrEqual(150);
      expect(n).toContain("확인 필요");
    }
  });
});

/**
 * 외국 주소 상속인·비거주자의 상속세 신고(납부)기한은 9개월이다(2003.1.1. 시행본 §67④ 원문 확인) —
 * 2003.4.1.~6.30. 개시분은 납부기한이 2004.1.1. 이후라 법률 제7010호 부칙 §12의 개정 §78①이 적용된다.
 */
const heir = { id: "s1", relation: "child" as const, name: "아들", birthDate: "1972-01-01", isHeir: true };
const inherit = (extra: Partial<InheritanceTaxInput>, underReportExclusion?: UnderReportExclusion, deathDate = "2003-05-10") =>
  calcInheritanceTax({
    decedentType: "resident", deathDate,
    estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: 3_000_000_000 }],
    funeralExpense: 0, funeralIncludesBongan: false, debts: 0, preGiftsWithin10Years: [],
    heirs: [heir], deductionInput: { heirs: [heir], deathDate },
    creditInput: { isFiledOnTime: true, reportedTaxBase: 100_000_000 },
    filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 1_000_000, underReportExclusion },
    ...extra,
  } as InheritanceTaxInput);

describe.each([
  ["외국 주소 상속인", { foreignAddressHeir: true }, "2003-05-10", false],
  ["외국 주소 상속인", { foreignAddressHeir: true }, "2003-04-01", false],
  ["외국 주소 상속인", { foreignAddressHeir: true }, "2003-03-31", true],
  ["비거주자", { decedentType: "non_resident" as const }, "2003-05-10", false],
  ["6개월 기한", {}, "2003-05-10", true],
] as const)("%s %o · %s", (_who, extra, deathDate, notified) => {
  it(notified ? "소송 미확정 안내 있음" : "소송 미확정 안내 없음(납부기한 2004년)", () => {
    const r = inherit(extra, "ownership_dispute", deathDate);
    expect(r.warnings.some((w) => w.startsWith(MISSING))).toBe(notified);
  });
});

describe("세율 상이 판정도 같은 기한을 쓴다", () => {
  const RATE_DIFFERS = "세율이 지금과 다릅니다";

  it("9개월 기한: 개정 §78① 방식으로 계산한다 (산출세액 838,000,000 × 2,395/2,495의 10%)", () => {
    const p = inherit({ foreignAddressHeir: true }).filingPenaltyDetail!;
    expect(p.eraNotices?.some((n) => n.includes(RATE_DIFFERS))).toBe(false);
    expect(p.penaltyBase).toBe(804_412_825);
    expect(p.filingPenalty).toBe(80_441_282);
  });

  it("6개월 기한: 종전대로 현행 방식 + 확인 필요", () => {
    const p = inherit({}).filingPenaltyDetail!;
    expect(p.eraNotices?.some((n) => n.includes(RATE_DIFFERS))).toBe(true);
    expect(p.filingPenalty).toBe(83_364_128);
  });
});
