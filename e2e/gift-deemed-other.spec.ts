import { test, expect, type Page } from "@playwright/test";

import { clickAndExpectUrl } from "./_helpers/navigation";
import { fillListingFacts } from "./_helpers/listing-gain-facts";

/** E2E: 증여로 보는 경우 — Phase 3 기타이익·자본거래연계·법인 (§42·§41의3·§45의5). 상세 입력은 모달 안. */

async function openDetail(page: Page, type: string) {
  await page.getByTestId(`deemed-type-${type}`).click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  // listing_gain은 증여일 + 요건 판정 DateInput(상장일 등) → 증여일(첫 번째)만 채움(.first())
  await dialog.getByLabel("연도").first().fill("2025");
  await dialog.getByLabel("월").first().fill("3");
  await dialog.getByLabel("일", { exact: true }).first().fill("15");
}
const closeDetail = (page: Page) => page.getByTestId("deemed-detail-confirm").click();

test.describe("증여로 보는 경우 — 기타이익·법인", () => {
  test("§42 무상 재산사용 시가상당액 5천만 → 5천만", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "property_service_use");
    await page.getByPlaceholder("시가 상당액 (원)").fill("50000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("50,000,000");
  });

  test("§41의3 상장이익 (정산5만−과세1만−기업5천)×2만주 → 7억", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    await fillListingFacts(page, { event: ["2026", "6", "1"], market: "kospi" });
    await page.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("50000");
    await page.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("10000");
    await page.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("5000");
    await page.getByPlaceholder("증여·유상취득 주식수").fill("20000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("700,000,000");
  });

  // 교재 문제05(회계사 20) 주식상장에 따른 증여이익 — 최대주주에게서 1주 5,000원 유상취득 뒤 상장,
  // 정산기준일(상장일+3개월) 평가액 25,000원은 상증법 평가액 그대로(할증 토글 끔)
  test("§41의3 교재 문제05 (2.5만−5천−6천)×1만주 → 1억4천만·기준금액 3,300만", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    await fillListingFacts(page, { event: ["2026", "6", "1"], market: "kospi" });
    await page.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("25000");
    await page.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("5000");
    await page.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("6000");
    await page.getByPlaceholder("증여·유상취득 주식수").fill("10000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("140,000,000");
    const result = page.getByTestId("deemed-result");
    await expect(result.getByRole("row").filter({ hasText: "1주당 이익" })).toContainText("14,000");
    await expect(result.getByRole("row").filter({ hasText: "기준금액" })).toContainText("33,000,000");
  });

  // 교재 p.85(국세청 2016 주식변동실무해설) 비상장·상장법인 합병 상장차익 — §41의5 합병상장 라디오 → 15억·기준금액 3억
  test("§41의5 교재 p.85 합병상장 (3만−(5천+2만))×30만주 → 15억·기준금액 3억", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    await page.getByTestId("lg-event-merger").click();
    await fillListingFacts(page, { event: ["2026", "6", "1"] });
    await page.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("30000");
    await page.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("5000");
    await page.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("20000");
    await page.getByPlaceholder("증여·유상취득 주식수").fill("300000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("1,500,000,000");
    const result = page.getByTestId("deemed-result");
    await expect(result.getByRole("row").filter({ hasText: "1주당 이익" })).toContainText("5,000");
    await expect(result.getByRole("row").filter({ hasText: "기준금액" })).toContainText("300,000,000");
    await expect(result).toContainText("§41의5");
  });

  // 같은 사례에서 정산기준일 주가가 3,000원으로 하락(기업가치 증가 0 가정) → 환급 대상액 6억, 근거는 §41의5② 준용
  test("§41의5 교재 p.85 환급 시나리오 (정산 3천 하락) → 환급 대상액 6억·§41의5② 준용 표기", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    await page.getByTestId("lg-event-merger").click();
    await fillListingFacts(page, { event: ["2026", "6", "1"] });
    await page.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("3000");
    await page.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("5000");
    await page.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("0");
    await page.getByPlaceholder("증여·유상취득 주식수").fill("300000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("600,000,000");
    await expect(page.getByTestId("deemed-result-refund-notice")).toContainText("§41의5② 준용 §41의3④ 단서");
  });

  // 환급세액 추정 — 당초 납부 증여세 4.28억 입력 → 4.28억 × (5,000−3,000) ÷ 5,000 = 1.712억(교재 p.85, 「추정」 표기)
  test("§41의5 교재 p.85 환급세액 추정 — 당초 증여세 4.28억 → 1.712억·본문 요청에 originalGiftTaxPaid 전송", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    await page.getByTestId("lg-event-merger").click();
    await fillListingFacts(page, { event: ["2026", "6", "1"] });
    await page.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("3000");
    await page.getByPlaceholder("1주당 과세가액(취득가액) (원)").fill("5000");
    await page.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("0");
    await page.getByPlaceholder("증여·유상취득 주식수").fill("300000");
    await page.getByLabel("당초 납부한 증여세액 (선택)", { exact: true }).fill("428000000");
    await closeDetail(page);
    const request = page.waitForRequest((r) => r.url().includes("/api/calc/") && r.method() === "POST");
    await page.getByTestId("deemed-calc-btn").click();
    expect((await request).postDataJSON()).toMatchObject({ type: "listing_gain", originalGiftTaxPaid: 428_000_000 });
    await expect(page.getByTestId("deemed-result-value")).toContainText("600,000,000");
    const tax = page.getByTestId("deemed-result-refund-tax");
    await expect(tax).toContainText("171,200,000");
    await expect(tax).toContainText("추정");
  });

  // 1주당 취득가를 비우면 0으로 변환돼 이익이 과대 산정되므로 계산 전에 막는다(0 입력은 허용)
  test("§41의3 1주당 취득가 공란 → 계산 차단 안내", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    await fillListingFacts(page, { event: ["2026", "6", "1"], market: "kospi" });
    await page.getByLabel("정산기준일 1주당 평가가액", { exact: true }).fill("30000");
    await page.getByLabel("1주당 기업가치 실질증가이익", { exact: true }).fill("20000");
    await page.getByPlaceholder("증여·유상취득 주식수").fill("300000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-error")).toContainText("과세가액(취득가액)");
    await expect(page.getByTestId("deemed-result-value")).toHaveCount(0);
  });

  // 국세청 집행기준 41의3-31의3-1~4 · 41의5-0-1·0-2 문구 안내 카드 — 모드에 따라 문구가 바뀌고 펼침 시 보인다
  test("§41의3·§41의5 적용 요건 안내 카드 — 상장은 코넥스 제외·합병은 4유형·정산기준일 라벨에 예외 표기", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "listing_gain");
    const dialog = page.getByTestId("deemed-detail-dialog");
    // 정산기준일 예외(§41의3③)는 보유자 사유 질문으로 받는다 — 정산기준일은 입력받지 않고 파생한다
    await expect(dialog.getByText("상장일부터 3개월 안에 주식 보유자가 사망하거나 그 주식을 증여·양도했나요?", { exact: false })).toBeVisible();

    await dialog.getByRole("button", { name: /§41의3 적용 요건·특례/ }).click();
    const listing = dialog.getByTestId("lg-guide-listing");
    await expect(listing).toBeVisible();
    await expect(listing).toContainText("상장(코넥스시장 제외)");
    await expect(listing).toContainText("소급하여 3년 이내 증여받은 재산");
    await expect(listing).not.toContainText("증여시기는 당초 증여일");

    // 모드를 바꿔도 카드의 펼침 상태는 유지된다 — 요약만 §41의5로 바뀐다
    await page.getByTestId("lg-event-merger").click();
    await expect(dialog.getByRole("button", { name: /§41의5 적용 요건·특례/ })).toBeVisible();
    const merger = dialog.getByTestId("lg-guide-merger");
    await expect(merger).toBeVisible();
    await expect(merger).toContainText("특수관계에 있는 상장법인과 합병");
    await expect(merger).toContainText("비상장법인 주식 등의 양도");
    await expect(merger).toContainText("합병등기일부터 3개월이 되는 날");
    await expect(merger).not.toContainText("코넥스");
  });

  test("§45의5 특정법인 (거래10억−법인세2억)×50% → 4억 + 증여세 연결", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "specific_corp");
    // §45의5① 거래상대방 — W4에서 필수가 됐다(미선택이면 ⑧이 차단한다)
    await page.getByTestId("sc-cp-related").click();
    await page.getByTestId("sc-transaction-benefit").fill("1000000000");
    await page.getByTestId("sc-corporate-tax").fill("200000000");
    await page.getByTestId("sc-shareholder-ratio").fill("50");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("400,000,000");
    await clickAndExpectUrl(page, page.getByTestId("deemed-to-wizard"), /\/calc\/gift-tax/);
  });
});
