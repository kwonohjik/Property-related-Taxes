/**
 * anchor: §39의3 현물출자 — 1주당 평가액의 기간 안내 (상증법 집행기준 39의3-29의3-3 (2) 표)
 *
 * 상장 「현물출자 후」 = 현물출자 이후 2개월간 종가평균, 「현물출자 전」 = 전 2개월이 되는 날부터 전일까지.
 * 종전 placeholder 「납입일 전후 각 2개월」은 출자 전 시세를 섞어 넣게 만든다.
 * 안내대로 사유발생일 칸에 납입일을 넣으면 조회 창이 실제로 다음날부터 2개월이 되는지도 함께 고정한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  ContributionFields,
  CON_PRE_PRICE_HINT,
  CON_POST_PRICE_HINT,
} from "../../components/calc/deemed-gift/contribution-form";
import { valuationWindowOverride } from "../../components/calc/deemed-gift/capital-forms-shared";
import { INITIAL_DEEMED, type DeemedFormState } from "../../components/calc/deemed-gift/shared";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

afterEach(cleanup);

function renderWith(over: Partial<DeemedFormState>) {
  const form: DeemedFormState = { ...INITIAL_DEEMED, type: "contribution", conCaseType: "low", ...over };
  render(<ContributionFields form={form} set={() => {}} />);
}

describe("§39의3 현물출자 1주당 평가액 기간 안내", () => {
  it("현물출자 전 가액 — 상장 전 2개월~전일 · 비상장 시가/보충적 평가액", () => {
    renderWith({});
    expect(screen.getByText(CON_PRE_PRICE_HINT)).toBeInTheDocument();
    expect(CON_PRE_PRICE_HINT).toContain("현물출자 전 2개월이 되는 날부터 현물출자일 전일까지");
  });

  it("상장 ON — 현물출자 후 가액은 「이후 2개월」 (「전후」 아님)", () => {
    renderWith({ conIsListed: true });
    expect(screen.getByText(CON_POST_PRICE_HINT)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("현물출자 이후 2개월 종가평균 (원)")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/전후 각 2개월/)).toBeNull();
  });

  it("안내대로 사유발생일=납입일이면 조회 창은 다음날부터 (종료일은 기본 이후 2개월)", () => {
    expect(valuationWindowOverride("2026-03-10", "2026-03-10")).toEqual({ startOverrideDate: "2026-03-11" });
  });

  it("⑫ Zod 메시지도 「이후 2개월」", () => {
    const r = deemedGiftInputSchema.safeParse({
      type: "contribution",
      caseType: "low",
      preContribPrice: 1000,
      preContribShares: 20000,
      newSharePrice: 500,
      contributedShares: 20000,
      allocatedShares: 20000,
      isListed: true,
    });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("현물출자 이후 2개월 종가평균을 입력하세요");
  });
});
