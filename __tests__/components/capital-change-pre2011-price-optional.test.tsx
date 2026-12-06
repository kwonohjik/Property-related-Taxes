/**
 * @vitest-environment jsdom
 *
 * CapitalChangeTable paidPriceRequired — 평가기준일 2011.7.25. 전(false)이면 1주당 납입·지급금액 칸의 필수 경고를
 * 내리고 「계산에 쓰지 않음」 안내를 보인다(⑧·⑫ 게이트와 짝 — unlisted-v2-pre2011-paid-price-optional.anchor.test.ts).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { CapitalChangeTable } from "@/components/calc/inheritance/unlisted-stock-v2/CapitalChangeTable";
import type { UnlistedCapitalChange } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(cleanup);

const ROWS: UnlistedCapitalChange[] = [
  { changeType: "paid_in", changeDate: new Date("2010-06-30"), sharesIssued: 100_000, pricePerShare: 0 },
  { changeType: "capital_reduction", changeDate: new Date("2010-09-30"), sharesIssued: 10_000, pricePerShare: 0 },
];
const WARN_PAID = "1주당 납입금액을 입력해야 합니다. (§56⑤)";
const WARN_REDUCTION = "1주당 지급금액을 입력해야 합니다. (§56⑤)";
const OPTIONAL_HINT = "평가기준일이 2011.7.25. 전이라 §56⑤ 가산이 없어 계산에 쓰지 않습니다 — 비워 두어도 됩니다";

describe("CapitalChangeTable — 2011.7.25. 전 1주당 금액 선택 입력", () => {
  it("기본(현행) — 금액 0이면 유상증자·유상감자 경고", () => {
    const { queryByText, queryAllByText } = render(<CapitalChangeTable capitalChanges={ROWS} onChange={() => {}} />);
    expect(queryByText(WARN_PAID)).not.toBeNull();
    expect(queryByText(WARN_REDUCTION)).not.toBeNull();
    expect(queryAllByText(OPTIONAL_HINT)).toHaveLength(0);
  });

  it("paidPriceRequired=false — 경고 없음, 두 행 모두 안내", () => {
    const { queryByText, queryAllByText } = render(
      <CapitalChangeTable capitalChanges={ROWS} onChange={() => {}} paidPriceRequired={false} />,
    );
    expect(queryByText(WARN_PAID)).toBeNull();
    expect(queryByText(WARN_REDUCTION)).toBeNull();
    expect(queryAllByText(OPTIONAL_HINT)).toHaveLength(2);
  });
});
