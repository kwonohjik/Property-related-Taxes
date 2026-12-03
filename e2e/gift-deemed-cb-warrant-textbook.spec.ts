import { test, expect } from "@playwright/test";

/**
 * E2E: 교재 계산사례 「주주가 발행회사로부터 균등지분을 초과하여 저가로 취득한 경우」 — 「상증법」§40①1호 나목.
 * 최대주주 갑(30%)이 신주인수권증권을 주당 500원에 전부 취득 · 과세대상 = 균등지분 초과분 70%.
 * 시가 1,050,000,000(「상증령」§58의2②2호 다목) − 인수가액 350,000,000 = 700,000,000 · 기준금액 1억.
 * 시가 산출 근거: __tests__/tax-engine/gift-deemed/convertible-bond-warrant-textbook.anchor.test.ts
 */
test("§40①1호 나목 — 상장·사모 · 시가 1,050,000,000 · 인수가액 350,000,000 → 700,000,000", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-convertible_bond").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const gd = dialog.getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2022");
  await gd.getByLabel("월").fill("6");
  await gd.getByLabel("일", { exact: true }).fill("30");

  await page.getByTestId("cb-clause-major_excess").click();
  await dialog.getByRole("switch", { name: /주권상장법인/ }).click();
  await page.getByTestId("cb-issuance-normal").click();
  await page.getByLabel("전환사채등 시가", { exact: true }).fill("1050000000");
  await page.getByLabel("인수·취득가액", { exact: true }).fill("350000000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("700,000,000");
});
