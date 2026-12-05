/**
 * §41의3·§41의5 요건 판정 S2 입력 — 경로별로 묻는 칸이 엔진 `listingRequiredFacts`와 같고, 선택지 값이 엔진 enum과 같다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ListingRelationFields } from "@/components/calc/deemed-gift/ListingRelationFields";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { radioValues } from "../_helpers/radio-values";

afterEach(cleanup);

const form = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "listing_gain",
  giftDate: "2022-03-10",
  ...over,
});

describe("ListingRelationFields", () => {
  it("[LR-1] 상장 — 경로 선택지는 1·2호뿐(3호 없음) · 경로 미선택이면 사실 질문 없음", () => {
    const { container } = render(<ListingRelationFields form={form()} set={() => {}} />);
    expect(radioValues(container, "lg-route")).toEqual(["gift_from_major", "purchase_from_major", "fund_gift"]);
    expect(screen.queryByTestId("lg-related")).toBeNull();
  });
  it("[LR-2] 합병 3호 — 관계·출처·자금 증여일·판 사람·다른 법인 두 사실·합병 상대 · 3상태 값", () => {
    const { container } = render(
      <ListingRelationFields form={form({ lgEventType: "merger", lgAcqRoute: "fund_gift_other_corp" })} set={() => {}} />,
    );
    expect(radioValues(container, "lg-route")).toContain("fund_gift_other_corp");
    for (const id of ["lg-related", "lg-source-major", "lg-seller-major", "lg-other-corp-held", "lg-becomes-major", "lg-merger-counterpart"]) {
      expect(screen.getByTestId(id)).toBeTruthy();
      expect(radioValues(container, id)).toEqual(["yes", "no", "unknown"]);
    }
    expect(screen.getByTestId("lg-fund-gift-date")).toBeTruthy();
  });
  it("[LR-3] 1호 증여 — 판 사람·자금 증여일 질문 없음 · 「예」 클릭이 폼 칸에 그 값을 쓴다", () => {
    const set = vi.fn();
    render(<ListingRelationFields form={form({ lgAcqRoute: "gift_from_major" })} set={set} />);
    expect(screen.queryByTestId("lg-seller-major")).toBeNull();
    expect(screen.queryByTestId("lg-fund-gift-date")).toBeNull();
    fireEvent.click(screen.getByTestId("lg-related-yes"));
    expect(set).toHaveBeenCalledWith({ lgRelatedToMajor: "yes" });
  });
  it("[LR-4] S3 ⑨ — 모든 경로에서 묻고 값은 엔진 enum(none·recognized), 「모름」 없음 · 클릭이 폼 칸에 쓴다", () => {
    const set = vi.fn();
    const { container } = render(<ListingRelationFields form={form({ lgAcqRoute: "purchase_from_major" })} set={set} />);
    expect(radioValues(container, "lg-unfair-method")).toEqual(["none", "recognized"]);
    fireEvent.click(screen.getByTestId("lg-unfair-method-recognized"));
    expect(set).toHaveBeenCalledWith({ lgUnfairMethod: "recognized" });
  });
  it("[LR-5] 경로 미선택이면 ⑨ 질문도 없음", () => {
    render(<ListingRelationFields form={form()} set={() => {}} />);
    expect(screen.queryByTestId("lg-unfair-method")).toBeNull();
  });
});
