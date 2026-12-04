/**
 * §41의3·§41의5 요건 판정표 — 엔진 echo만 그린다 (S1)
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ListingGainJudgmentSection } from "@/components/calc/results/ListingGainJudgmentSection";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";

const T = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const show = (r: DeemedGiftResult) => render(<ListingGainJudgmentSection result={r} />);

afterEach(cleanup);

describe("ListingGainJudgmentSection", () => {
  it("[LS-1] echo 없음(종전 이력) → 아무것도 그리지 않는다", () => {
    const { container } = show(calcListingGainGift(T));
    expect(container.innerHTML).toBe("");
  });
  it("[LS-2] 충족 → 기간·시장 충족, 관계는 판정 전, 정산기준일·정산 신고기한", () => {
    show(calcListingGainGift({ ...T, acquisitionDate: "2020-03-15", eventDate: "2023-06-01", listedMarket: "kospi" }));
    expect(screen.getByTestId("lg-judge-period").textContent).toContain("충족");
    expect(screen.getByTestId("lg-judge-market").textContent).toContain("유가증권시장");
    expect(screen.getByTestId("lg-judge-relation").textContent).toContain("판정 전");
    expect(screen.getByTestId("lg-judge-settlement").textContent).toContain("2023-09-01");
    expect(screen.getByTestId("lg-judge-filing").textContent).toContain("§68① 단서");
    expect(screen.getByTestId("lg-judge-verdict").textContent).toContain("판정하지 않았습니다");
  });
  it("[LS-3] 코넥스 → 불충족 사유 · 과세·환급 없음", () => {
    show(calcListingGainGift({ ...T, acquisitionDate: "2020-03-15", eventDate: "2023-06-01", listedMarket: "konex" }));
    expect(screen.getByTestId("lg-judge-market").textContent).toContain("불충족");
    expect(screen.getByTestId("lg-judge-verdict").textContent).toContain("환급도 하지 않습니다");
  });
  it("[LS-4] 2016.2.5. 전 취득 → 연혁 안내만", () => {
    show(calcListingGainGift({ ...T, acquisitionDate: "2016-02-04", eventDate: "2018-01-02", listedMarket: "kospi" }));
    expect(screen.getByTestId("lg-judge-era").textContent).toContain("구 상증령 §31의6");
    expect(screen.queryByTestId("lg-judge-period")).toBeNull();
  });
});
