import { expect, type Page } from "@playwright/test";

/**
 * §41의3·§41의5 요건 판정 S1 입력 — 상장일(합병등기일)·상장 시장·보유자 사유 없음.
 * 모달 안 `lg-eligibility`로 스코프한다(증여일 DateInput과 섞이지 않게).
 */
export async function fillListingFacts(
  page: Page,
  opts: { event: [string, string, string]; market?: "kospi" | "kosdaq" | "konex" },
) {
  const box = page.getByTestId("deemed-detail-dialog").getByTestId("lg-eligibility");
  const ev = box.getByTestId("lg-event-date");
  await ev.getByLabel("연도").fill(opts.event[0]);
  await ev.getByLabel("월").fill(opts.event[1]);
  await ev.getByLabel("일", { exact: true }).fill(opts.event[2]);
  if (opts.market) await box.getByTestId(`lg-market-${opts.market}`).click();
  await box.getByTestId("lg-settlement-none").click();
  await expect(box.getByTestId("lg-settlement-date-echo")).toContainText(/\d{4}-\d{2}-\d{2}/);
}
