/** 가업상속공제 결과 카드 — 빠진 사유는 카드를 펼치지 않아도 보이고, 판정 출처는 뜻이 읽히는 말로 쓴다 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FamilyBusinessDetailCard } from "@/components/calc/results/deduction-breakdown/FamilyBusinessDetailCard";
import type { FamilyBusinessDeductionDetail } from "@/lib/tax-engine/types/inheritance-family-business.types";

afterEach(cleanup);

const base: FamilyBusinessDeductionDetail = {
  eligible: true,
  usedDirectInput: false,
  operatingYears: 20,
  appliedCap: 40_000_000_000,
  deduction: 1_000_000_000,
  appliedRate: 1,
} as FamilyBusinessDeductionDetail;

const card = (detail: FamilyBusinessDeductionDetail) =>
  render(<FamilyBusinessDetailCard detail={detail} triggerLabel="가업상속 공제" triggerValue="0" />);

/** 접힌 카드 안(PrintExpandable)에 있으면 true */
const insideCollapsed = (el: HTMLElement) => el.closest(".hidden") !== null;

describe("가업상속공제 결과 카드", () => {
  it("빠진 가업과 자격 미충족 사유는 접힌 채로도 보인다", () => {
    card({
      ...base,
      excludedBusinesses: [{ label: "추가 가업 1", reason: "heir_ceo_not_scheduled" }],
    });
    expect(insideCollapsed(screen.getByTestId("fb-excluded-businesses"))).toBe(false);
    cleanup();
    card({ ...base, eligible: false, deduction: 0, ineligibleReasons: ["heir_not_adult"] });
    expect(insideCollapsed(screen.getByText("가업상속공제 자격 미충족 — 공제 적용 불가"))).toBe(false);
  });

  it("날짜로 판정하지 않은 항목은 직접 고른 값과 자료 없음을 나눠 쓴다", () => {
    card({
      ...base,
      resolvedRequirements: {
        filingDeadline: "2025-07-31",
        source: { heirIsAdult: "legacy", decedentCEORequirementMet: "legacy" },
        met: { heirIsAdult: false, decedentCEORequirementMet: true },
      },
    });
    const text = document.body.textContent ?? "";
    expect(text).toContain("가. 18세 이상: 판정 자료 없음");
    expect(text).toContain("피상속인 나. 대표이사: 직접 선택");
    expect(text).not.toContain("기존 입력");
  });

  it("요건을 보지 않은 항목은 「판정 자료 없음」이 아니라 그 까닭을 쓴다", () => {
    card({
      ...base,
      resolvedRequirements: {
        filingDeadline: "2025-07-31",
        source: { heirTwoYearEngagement: "legacy", heirCEOWithinTwoYears: "legacy" },
        met: { heirTwoYearEngagement: false, heirCEOWithinTwoYears: false },
        waived: { heirTwoYearEngagement: "spouse", heirCEOWithinTwoYears: "ofz" },
      },
    });
    const text = document.body.textContent ?? "";
    expect(text).toContain("나. 2년 종사: 배우자 간주 충족");
    expect(text).toContain("라. 대표이사: 기회발전특구 특례 면제");
    expect(text).not.toContain("판정 자료 없음");
  });
});
