/**
 * Anchor — 배우자상속재산분할기한 안내 (상증법 §19②)
 *
 * 「§67에 따른 상속세과세표준신고기한의 다음날부터 9개월이 되는 날」까지 분할(등기·등록·명의개서)한
 * 경우에만 §19① 공제가 적용되고, 분할하지 않으면 §19④ 5억원만 공제된다.
 * ⇒ 배우자상속공제가 5억원을 넘을 때만 결과 화면에 분할기한을 안내한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { getSpouseDivisionDeadline, getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { InheritancePostMgmtNotices } from "@/components/calc/results/inheritance/InheritancePostMgmtNotices";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

describe("getSpouseDivisionDeadline — 신고기한 다음날부터 9개월", () => {
  it("[SDD-1] 교재 사례 3: 2016-05-30 사망 → 신고기한 2016-11-30 → 분할기한 2017-08-31", () => {
    const filing = getInheritanceFilingDueDates("2016-05-30").filing;
    expect(filing).toBe("2016-11-30");
    expect(getSpouseDivisionDeadline(filing)).toBe("2017-08-31");
  });

  it("[SDD-2] 신고기한 2024-05-31 → 2024-06-01 기산 → 2025-02-28 (응당일 03-01 전날)", () => {
    expect(getSpouseDivisionDeadline("2024-05-31")).toBe("2025-02-28");
  });

  it("[SDD-3] 신고기한 미입력·오류 → undefined", () => {
    expect(getSpouseDivisionDeadline(undefined)).toBeUndefined();
    expect(getSpouseDivisionDeadline("")).toBeUndefined();
    expect(getSpouseDivisionDeadline("not-a-date")).toBeUndefined();
  });
});

function stubResult(spouseDeduction: number): InheritanceTaxResult {
  return {
    taxBase: 0,
    deductionDetail: { spouseDeduction, farmingDeduction: 0 },
  } as unknown as InheritanceTaxResult;
}

describe("InheritancePostMgmtNotices — §19② 분할기한 안내 노출 조건", () => {
  afterEach(cleanup);

  it("[SDD-UI-1] 배우자공제 1,940백만원 > 5억 → 분할기한·신고기한 표시", () => {
    render(<InheritancePostMgmtNotices result={stubResult(1_940_000_000)} deathDate="2016-05-30" filingDeadline="2016-11-30" />);
    const notice = screen.getByTestId("spouse-division-deadline-notice");
    expect(notice.textContent).toContain("2017-08-31");
    expect(notice.textContent).toContain("2016-11-30");
    expect(notice.textContent).toContain("5억원만");
  });

  it("[SDD-UI-2] 배우자공제 정확히 5억(§19④ 최소 공제) → 미표시", () => {
    render(<InheritancePostMgmtNotices result={stubResult(500_000_000)} deathDate="2016-05-30" filingDeadline="2016-11-30" />);
    expect(screen.queryByTestId("spouse-division-deadline-notice")).toBeNull();
  });

  it("[SDD-UI-3] 신고기한을 모르면(사망일 미입력) → 미표시", () => {
    render(<InheritancePostMgmtNotices result={stubResult(1_940_000_000)} />);
    expect(screen.queryByTestId("spouse-division-deadline-notice")).toBeNull();
  });
});
