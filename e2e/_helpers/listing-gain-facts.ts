import { expect, type Page } from "@playwright/test";

/**
 * §41의3·§41의5 요건 판정 입력 — 상장일(합병등기일)·상장 시장(S1) + 1호 증여·관계 예(S2)·⑨ 해당 없음(S3)·보유자 사유 없음.
 * `market`을 주지 않으면 합병으로 보고 합병 상대 「예」도 고른다.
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
  await box.getByTestId("lg-route-gift_from_major").click();
  await box.getByTestId("lg-related-yes").click();
  await box.getByTestId("lg-source-major-yes").click();
  if (!opts.market) await box.getByTestId("lg-merger-counterpart-yes").click();
  await box.getByTestId("lg-unfair-method-none").click();
  await box.getByTestId("lg-settlement-none").click();
  await expect(box.getByTestId("lg-settlement-date-echo")).toContainText(/\d{4}-\d{2}-\d{2}/);
}
