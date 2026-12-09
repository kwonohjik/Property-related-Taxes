/**
 * anchor: §39 증자 — 상장 「증자 후 1주당 평가가액」 기간 안내
 *
 * 교재: 「상장주식의 경우 … 이론적 권리락 주가와 권리락일 이후 2월간의 종가평균가액 중 …」.
 * 종전 placeholder 「평가기준일 전후 각 2개월」은 권리락 전 시세를 섞어 넣게 만든다.
 * 현물출자 §39의3 칸(집행기준 39의3-29의3-3)과 같은 방향의 수정이다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { CapitalIncreaseFields } from "../../components/calc/deemed-gift/capital-forms";
import { CI_POST_PRICE_HINT, valuationWindowOverride } from "../../components/calc/deemed-gift/capital-forms-shared";
import { INITIAL_DEEMED, type DeemedFormState } from "../../components/calc/deemed-gift/shared";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

afterEach(cleanup);

describe("§39 증자 후 1주당 평가가액 기간 안내", () => {
  it("상장 ON — placeholder·hint 「이후 2개월」 (「전후」 아님)", () => {
    const form: DeemedFormState = { ...INITIAL_DEEMED, type: "capital_increase", ciIsListed: true };
    render(<CapitalIncreaseFields form={form} set={() => {}} />);
    expect(screen.getByPlaceholderText("평가기준일 이후 2개월 종가평균 (원)")).toBeInTheDocument();
    expect(screen.getByText(CI_POST_PRICE_HINT)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/전후 각 2개월/)).toBeNull();
  });

  it("안내대로 사유발생일=평가기준일(권리락일)이면 조회 창은 다음날부터", () => {
    expect(valuationWindowOverride("2026-05-20", "2026-05-20")).toEqual({ startOverrideDate: "2026-05-21" });
  });

  it("⑫ Zod 메시지도 「이후 2개월」", () => {
    const r = deemedGiftInputSchema.safeParse({
      type: "capital_increase",
      preIssuePrice: 10_000,
      preIssueShares: 100_000,
      newSharePrice: 5_000,
      issuedShares: 50_000,
      forfeitedShares: 10_000,
      isListed: true,
    });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("증자 후 1주당 평가가액(평가기준일 이후 2개월 종가평균)이 필요합니다");
  });
});
