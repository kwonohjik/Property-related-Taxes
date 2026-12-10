/**
 * @vitest-environment jsdom
 *
 * ⑤ 사전증여 행 증여일 칸 안내 — GiftRowEditor (RO2612 별건 2). 차단은 ⑧·⑫가 같은 술어로 한다(`lib/calc/prior-gift-date-rule.ts`).
 *   - 증여 모드: 이번 증여일보다 뒤 → 차단 문구를 미리 알림 · 같은 날은 안내 없음(허용).
 *   - 상속 모드: 상속개시일보다 뒤 → 차단 문구 · 같은 날 → 허용 + 안내(재삼46014-2243·재삼46014-398).
 *   - PriorGiftInput이 상속 모드에서 개시일을 편집기로 넘긴다(배선).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { priorGiftDateAfterIssue } from "@/lib/calc/prior-gift-date-rule";
import { inheritancePriorGiftSameDayNotice } from "@/lib/calc/prior-gift-date-rule";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};
const row = (giftDate: string): PriorGift => ({ giftDate, isHeir: true, giftAmount: 100_000_000, giftTaxPaid: 0 });

const inhEditor = (giftDate: string, deathDate = "2024-06-01") =>
  render(<GiftRowEditor gift={row(giftDate)} index={0} hideHeader showIsHeir showGiftPhaseA={false} showSpecialType onUpdate={noop} onRemove={noop} heirs={[]} currentDeathDate={deathDate} />);
const giftEditor = (giftDate: string, current = "2024-06-01") =>
  render(<GiftRowEditor gift={{ ...row(giftDate), isHeir: false, donor: "father" }} index={0} hideHeader showIsHeir={false} showGiftPhaseA onUpdate={noop} onRemove={noop} currentDonor="father" currentGiftDate={current} />);

describe("상속 모드", () => {
  it("개시일 뒤 → ⑧·⑫와 같은 차단 문구", () => {
    inhEditor("2025-01-01");
    expect(screen.getByTestId("gift-prior-date-after-notice").textContent).toBe(priorGiftDateAfterIssue("2025-01-01", "2024-06-01", "inheritance"));
    expect(screen.queryByTestId("gift-prior-date-same-day-notice")).toBeNull();
  });

  it("같은 날 → 허용 + 행 안내", () => {
    inhEditor("2024-06-01");
    expect(screen.getByTestId("gift-prior-date-same-day-notice").textContent).toBe(inheritancePriorGiftSameDayNotice("2024-06-01", "2024-06-01"));
    expect(screen.queryByTestId("gift-prior-date-after-notice")).toBeNull();
  });

  it("앞 날짜 → 안내 없음", () => {
    inhEditor("2020-01-01");
    expect(screen.queryByTestId("gift-prior-date-after-notice")).toBeNull();
    expect(screen.queryByTestId("gift-prior-date-same-day-notice")).toBeNull();
  });
});

describe("증여 모드", () => {
  it("이번 증여일 뒤 → 차단 문구", () => {
    giftEditor("2025-03-01");
    expect(screen.getByTestId("gift-prior-date-after-notice").textContent).toBe(priorGiftDateAfterIssue("2025-03-01", "2024-06-01", "gift"));
  });

  it("같은 날 → 안내 없음(허용 · 상속세 같은 날 안내도 띄우지 않는다)", () => {
    giftEditor("2024-06-01");
    expect(screen.queryByTestId("gift-prior-date-after-notice")).toBeNull();
    expect(screen.queryByTestId("gift-prior-date-same-day-notice")).toBeNull();
  });
});

describe("배선 — PriorGiftInput(상속 모드)이 개시일을 편집기로 넘긴다", () => {
  it("행을 열면 같은 날 안내가 보인다", () => {
    render(<PriorGiftInput gifts={[row("2024-06-01")]} onChange={noop} mode="inheritance" heirs={[]} currentDeathDate="2024-06-01" />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    expect(screen.getByTestId("gift-prior-date-same-day-notice")).toBeTruthy();
  });
});
