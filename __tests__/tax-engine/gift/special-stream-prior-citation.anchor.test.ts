/**
 * 증여세 특례 스트림 — 과거 특례분 합산·기납부 차감 행의 인용 (KoreanLaw MCP 원문 2026-12-20)
 *
 * - 조특법 §30의6 준용 항은 시행본에 따라 ③·④ 「제30조의5제7항부터 제12항까지」(2008·2015·2019·2021), 현행 ⑤
 *   「제8항부터 제13항까지」 — §30의5① 후단(2회 이상 증여 합산)은 어느 시행본에도 준용되지 않는다. 가업승계 합산 행에 그 인용을 달지 않는다.
 *   실무 근거는 상증칙 별지 제10호의2서식 부표 2 ⑦ 「기 과세특례적용분 증여세 과세가액」(작성방법 6).
 * - 기납부 특례세액 차감은 §30의5① 후단(합산만 정한다)이 아니라 상증법 §58 납부세액공제 —
 *   별지 제10호의2서식 본표 ㉙ 「납부세액공제(「상속세 및 증여세법」 제58조)」·사전-2024-법규재산-0526.
 * 숫자는 바뀌지 않는다(라벨만) — 합산액·차감액도 함께 고정한다.
 */
import { describe, expect, it } from "vitest";

import { calcFamilyBusinessStream } from "@/lib/tax-engine/gift-special-stream-by-type";
import { calcStartupStream } from "@/lib/tax-engine/gift-special-stream-by-type";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

const prior = (type: "startup" | "family_business", giftDate: string): PriorGift =>
  ({
    giftDate,
    giftAmount: 1_000_000_000,
    specialTreatmentType: type,
    priorSpecialTaxPaid: 50_000_000,
  }) as PriorGift;

describe("특례 스트림 과거 특례분 행 인용", () => {
  it("SPC-1 가업승계: 합산 행에 §30의5①후단 인용 없음 · 기납부 차감 행은 상증법 §58", () => {
    const r = calcFamilyBusinessStream(
      2_000_000_000,
      [prior("family_business", "2020-05-01")],
      { specialTreatment: "family_business", familyBusinessYears: 20, isFiledOnTime: true },
      "2025-05-01",
      "recorded",
      [],
      { ageRequirementRecorded: true },
    );
    expect(r.isEligible).toBe(true);
    const agg = r.breakdown.find((s) => s.label.startsWith("가업승계 과거 특례 합산"));
    expect(agg?.label).toBe("가업승계 과거 특례 합산 (기 과세특례적용분, 1건)");
    expect(agg?.amount).toBe(1_000_000_000);
    expect(r.breakdown.some((s) => s.label.includes("§30의5①후단"))).toBe(false);
    const paid = r.breakdown.find((s) => s.label.startsWith("과거 가업승계 특례세액 기납부 차감"));
    expect(paid?.label).toBe(`과거 가업승계 특례세액 기납부 차감 (${GIFT.PRIOR_TAX_CREDIT})`);
    expect(paid?.label).toContain("상증법 §58");
    expect(paid?.lawRef).toBe(GIFT.PRIOR_TAX_CREDIT);
    expect(paid?.amount).toBe(-50_000_000);
    expect(r.aggregatedValue).toBe(3_000_000_000);
  });

  it("SPC-2 창업자금: 합산 행은 §30의5①후단 유지 · 기납부 차감 행은 상증법 §58", () => {
    const r = calcStartupStream(
      2_000_000_000,
      [prior("startup", "2024-05-01")],
      { specialTreatment: "startup", isFiledOnTime: true },
      "2025-05-01",
      "recorded",
      [],
      { ageRequirementRecorded: true },
    );
    expect(r.isEligible).toBe(true);
    const agg = r.breakdown.find((s) => s.label.startsWith("창업자금 과거 특례 합산"));
    expect(agg?.label).toContain("§30의5①후단");
    const paid = r.breakdown.find((s) => s.label.startsWith("과거 창업자금 특례세액 기납부 차감"));
    expect(paid?.label).toBe(`과거 창업자금 특례세액 기납부 차감 (${GIFT.PRIOR_TAX_CREDIT})`);
    expect(paid?.label).not.toContain("§30의5①후단");
    expect(paid?.lawRef).toBe(GIFT.PRIOR_TAX_CREDIT);
    expect(paid?.amount).toBe(-50_000_000);
  });
});
