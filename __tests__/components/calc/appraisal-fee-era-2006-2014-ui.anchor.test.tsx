/**
 * 감정평가수수료 옛 한도 — 신청일·감정일 칸은 증여세의 애매한 구간에서만 보인다 (사용자 결정 16번=a)
 * 술어·⑧·⑫·엔진: `__tests__/tax-engine/inheritance-gift/appraisal-fee-era-2006-2014.anchor.test.ts`
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { AppraisalFeeSection } from "@/components/calc/deductions/AppraisalFeeSection";

afterEach(cleanup);

const APPLY = "appraisal-unlisted-apply-date";
const APPRAISED = "appraisal-tangible-date";
const FEES = { appraisalUnlistedFee: "30,000,000", appraisalTangibleFee: "5,000,000" };
const shown = () => [screen.queryByTestId(APPLY) !== null, screen.queryByTestId(APPRAISED) !== null];

const gift = (o: Partial<FormState>) =>
  render(<GiftCreditChecklist form={{ ...INITIAL_FORM, ...o }} set={vi.fn()} />);

describe("증여 — 증여일 구간별 날짜 칸", () => {
  it.each([
    ["2003-12-31", false, false],
    ["2004-01-01", true, true],
    ["2006-02-08", true, true],
    ["2006-02-09", false, true],
    ["2014-02-20", false, true],
    ["2014-02-21", false, false],
    ["", false, false],
  ])("%s → 신청일 %s · 감정일 %s", (giftDate, apply, appraised) => {
    gift({ giftDate, ...FEES });
    expect(shown()).toEqual([apply, appraised]);
  });

  it("수수료가 빈 호의 날짜 칸은 없다", () => {
    gift({ giftDate: "2005-06-01", appraisalTangibleFee: "5,000,000" });
    expect(shown()).toEqual([false, true]);
  });

  it("옛 저장분(날짜 키 없음)도 그려지고, 입력하면 그 칸만 갱신한다", () => {
    const onChange = vi.fn();
    render(
      <AppraisalFeeSection
        taxType="gift"
        giftDate="2005-06-01"
        value={{ ...INITIAL_FORM, ...FEES, appraisalUnlistedApplyDate: undefined as unknown as string }}
        onChange={onChange}
        hasAppraisalAsset={false}
      />,
    );
    const year = screen.getByTestId(APPLY).querySelector("input")!;
    expect(year.value).toBe("");
    fireEvent.change(year, { target: { value: "2005" } });
    expect(onChange.mock.calls.every(([p]) => Object.keys(p).join() === "appraisalUnlistedApplyDate")).toBe(true);
  });
});

describe("상속 — giftDate를 넘기지 않으면 날짜 칸이 없다", () => {
  it("수수료가 있어도 두 칸 모두 없음", () => {
    render(
      <AppraisalFeeSection
        taxType="inheritance"
        value={{ ...INITIAL_FORM, ...FEES }}
        onChange={vi.fn()}
        hasAppraisalAsset={false}
      />,
    );
    expect(shown()).toEqual([false, false]);
  });
});
