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
  const S2 = { acquisitionDate: "2022-03-10", eventDate: "2024-06-03", relatedToMajor: "yes", sourceIsMajor: "yes" } as const;
  it("[LS-5] S2 충족 — 관계·경로(재분류)·합병 상대 행 · 요건 모두 충족", () => {
    show(
      calcListingGainGift({
        ...T,
        ...S2,
        eventType: "merger",
        acquisitionRoute: "fund_gift",
        fundGiftDate: "2019-03-10",
        sellerIsMajor: "yes",
        mergerCounterpartRelated: "yes",
      }),
    );
    expect(screen.getByTestId("lg-judge-relation").textContent).toContain("충족");
    expect(screen.getByTestId("lg-judge-route").textContent).toContain("최대주주등으로부터 유상으로 취득 (1호)로 판정");
    expect(screen.getByTestId("lg-judge-counterpart").textContent).toContain("상증령 §31의5③");
    expect(screen.getByTestId("lg-judge-verdict").textContent).toContain("요건을 모두 충족합니다");
    expect(screen.queryByTestId("lg-judge-confirmation")).toBeNull();
  });
  it("[LS-6] 관계 모름 + 과세 → 과세 유지 고지", () => {
    show(calcListingGainGift({ ...T, ...S2, listedMarket: "kospi", acquisitionRoute: "gift_from_major", relatedToMajor: "unknown" }));
    expect(screen.getByTestId("lg-judge-relation").textContent).toContain("확인 필요");
    expect(screen.getByTestId("lg-judge-verdict").textContent).toContain("특수관계인인지");
    expect(screen.getByTestId("lg-judge-confirmation").textContent).toContain("과세로 두었습니다");
  });
  it("[LS-7] 2호 3년 밖 → 경로 불충족 · 3년 기한 표시", () => {
    show(
      calcListingGainGift({
        ...T,
        ...S2,
        listedMarket: "kospi",
        acquisitionRoute: "fund_gift",
        fundGiftDate: "2019-03-09",
        sellerIsMajor: "no",
      }),
    );
    expect(screen.getByTestId("lg-judge-route").textContent).toContain("2022-03-09 — 불충족");
    expect(screen.getByTestId("lg-judge-verdict").textContent).toContain("소급하여 3년 이내");
  });
  const S3 = {
    acquisitionDate: "2017-01-10",
    eventDate: "2025-06-02",
    listedMarket: "kospi",
    acquisitionRoute: "gift_from_major",
    sourceIsMajor: "yes",
    unfairMethodRecognized: "recognized",
  } as const;
  it("[LS-S3-1] ⑨ 비특수관계 8년 — 기간 「기간 규정 없음」 충족 · ⑨ 행 · 확인 필요 없음", () => {
    show(calcListingGainGift({ ...T, ...S3, relatedToMajor: "no" }));
    expect(screen.getByTestId("lg-judge-period").textContent).toContain("기간 규정 없음");
    expect(screen.getByTestId("lg-judge-period").textContent).toContain("충족");
    expect(screen.getByTestId("lg-judge-unfair").textContent).toContain("관계 요건과 5년 기간을 적용하지 않음");
    expect(screen.queryByTestId("lg-judge-unfair-note")).toBeNull();
  });
  it("[LS-S3-2] ⑨ 특수관계인 8년 — 불충족 · 확인 필요 고지", () => {
    show(calcListingGainGift({ ...T, ...S3, relatedToMajor: "yes" }));
    expect(screen.getByTestId("lg-judge-period").textContent).toContain("불충족");
    expect(screen.getByTestId("lg-judge-unfair-note").textContent).toContain("특수관계인의 5년 초과분");
  });
  it("[LS-S3-3] ⑨ 유상취득 — 확인 필요 고지", () => {
    show(calcListingGainGift({ ...T, ...S3, acquisitionDate: "2022-01-10", eventDate: "2024-06-03", acquisitionRoute: "purchase_from_major", relatedToMajor: "no" }));
    expect(screen.getByTestId("lg-judge-unfair-note").textContent).toContain("유상으로 취득한 주식");
  });
  it("[LS-S3-4] ⑨ 해당 없음 → ⑨ 행 없음", () => {
    show(calcListingGainGift({ ...T, ...S3, relatedToMajor: "yes", acquisitionDate: "2022-01-10", eventDate: "2024-06-03", unfairMethodRecognized: "none" }));
    expect(screen.queryByTestId("lg-judge-unfair")).toBeNull();
  });
});
