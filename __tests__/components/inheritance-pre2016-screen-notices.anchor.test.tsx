/**
 * @vitest-environment jsdom
 *
 * 상속세 계산은 2016.1.1. 이후 상속만 지원해 아래 옛 시기 화면 분기는 마법사에서 도달할 수 없다(사용자 결정 2026-12-26).
 * 코드는 남아 있으므로 E2E에서 고정하던 화면 문구를 컴포넌트 직접 렌더로 옮겼다
 * (e2e/inheritance-presumed-15-pre2003-era · foreign-credit-pre-1997-notice 삭제).
 *
 * §15: 교재 사례 1 — 부동산 처분 9억, 미소명 2억. 2002.12.31. 이전은 전액 2억, 2003.1.1. 이후는 2억 − 1.8억.
 */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PresumedItemEditor } from "@/components/calc/inheritance/presumed/PresumedItemEditor";
import { PresumedInheritanceTable } from "@/components/calc/results/source-summary/PresumedInheritanceTable";
import { ForeignTaxCreditSection } from "@/components/calc/inheritance/ForeignTaxCreditSection";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { evaluatePresumedInheritance } from "@/lib/tax-engine/presumed-inheritance";
import type { PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const ITEM: PresumedInheritanceItem = {
  id: "p1",
  category: "real_estate",
  amountWithin1Y: 900_000_000,
  amountWithin2Y: 0,
  verifiedUseAmount: 700_000_000,
};
const PRE_TEXT = "2002.12.31. 이전 상속개시라 차감하지 않고 미소명 전액을 더합니다";

describe("§15 편집 창 — 2003.1.1. 경계", () => {
  const editor = (deathDate: string) =>
    render(<PresumedItemEditor item={ITEM} deathDate={deathDate} heirs={[]} onUpdate={vi.fn()} onOpenPassbook={vi.fn()} />)
      .container.textContent ?? "";

  it("2002-06-30 — 기준금액을 빼지 않고 200,000,000 전액", () => {
    const t = editor("2002-06-30");
    expect(t).toContain(PRE_TEXT);
    expect(t).toContain("추정상속재산 가산 = 200,000,000");
  });

  it("2003-06-30 — 기준금액 180,000,000을 빼 20,000,000", () => {
    const t = editor("2003-06-30");
    expect(t).toContain("− 기준차감 180,000,000");
    expect(t).toContain("추정상속재산 가산 = 20,000,000");
    expect(t).not.toContain(PRE_TEXT);
  });
});

describe("§15 결과표 산식 안내 — 엔진 echo를 따른다", () => {
  const table = (deathDate: string) =>
    render(<PresumedInheritanceTable presumedItems={[ITEM]} resultItems={evaluatePresumedInheritance([ITEM], deathDate).items} />);

  it("2002-06-30 — 「기준금액을 빼지 않음」 분기", () => {
    table("2002-06-30");
    expect(screen.getAllByText(/2002\.12\.31\. 이전 상속개시는 기준금액을 빼지 않음/)).toHaveLength(1);
  });

  it("2003-06-30 — 차감 산식", () => {
    table("2003-06-30");
    expect(screen.queryByText(/2002\.12\.31\. 이전 상속개시는 기준금액을 빼지 않음/)).toBeNull();
    expect(screen.getByText("㉡ 추정상속재산 = 미소명액 − (처분액의 20%와 2억원 중 적은 금액), 음수면 0")).toBeTruthy();
  });
});

describe("§29 외국납부세액공제 — 1997.11.10. 전 상속개시분 안내", () => {
  const section = (deathDate: string) =>
    render(<ForeignTaxCreditSection form={{ ...INITIAL_FORM, deathDate }} set={vi.fn()} />);

  it("1997-11-09 → 안내", () => {
    section("1997-11-09");
    expect(screen.getByTestId("foreign-credit-pre-1997-notice").textContent).toContain(
      "상속재산가액 중 외국에서 상속세가 부과된",
    );
  });

  it("1997-11-10(시행일) → 안내 없음", () => {
    section("1997-11-10");
    expect(screen.queryByTestId("foreign-credit-pre-1997-notice")).toBeNull();
  });
});
