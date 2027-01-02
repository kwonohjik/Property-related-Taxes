/**
 * E2E: 주식 양도세 — 국외전출세를 납부한 주식의 취득가액 (소득세법 §118의17⑤)
 *
 * 비상장 1,000주 · 취득 2021-01-02 1억 · 출국 2021-06-01(1주 500,000원) · 재입국 2027-01-02 · 양도 2027-06-01 7억 → 취득가액 5억.
 * ④⑬(폼 → body) · ⑫(Zod) · ⑭(route → 엔진)는 TypeScript가 못 잡는 구간이라 요청 본문 → 응답 → 결과 카드까지 단언한다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillByLabel, fillStep1, gotoStockTransferTax } from "./_helpers/stock-item-fill";

async function fillDate(page: Page, label: string, [y, m, d]: [string, string, string]) {
  const card = page.getByTestId("et-reentry-toggle").locator('[data-slot="field-card"]').filter({ hasText: label });
  await card.getByLabel("연도").fill(y);
  await card.getByLabel("월").fill(m);
  await card.getByLabel("일", { exact: true }).fill(d);
}

async function toStep2(page: Page, transferPrice: string) {
  await gotoStockTransferTax(page);
  await fillStep1(page, "국외전출주식", { y: "2027", m: "06", d: "01" });
  await page.locator('[data-slot="field-card"]').filter({ hasText: "양도 주식수" }).locator("input").first().fill("1000");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", transferPrice);
  await page.locator('input[name="acquisitionActualInputMode"][value="total"]').first().check();
  await fillByLabel(page, "취득가액 합계", "100000000");
  await page.getByTestId("et-reentry-toggle").getByRole("switch").click();
}

test("요건 충족 → 취득가액 500,000,000 (미리보기 · 본문 · 결과 카드)", async ({ page }) => {
  test.setTimeout(120_000);
  await toStep2(page, "700000000");

  // ⑧ — 빈 칸이면 다음 단계로 가지 않는다
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("국외전출세를 납부한 출국일을 입력하세요").first()).toBeVisible();

  await fillDate(page, "출국일", ["2021", "06", "01"]);
  await fillDate(page, "재입국일", ["2027", "01", "02"]);
  await page.getByTestId("et-reentry-price").fill("500000");
  // 5년 초과 10년 이내 재입국 — 유학이면 10년이라 유학 여부가 필수다(§118의16②)
  await page.getByTestId("et-reentry-study-no").click();
  await expect(page.getByTestId("et-reentry-preview")).toContainText("출국 당시 양도가액 500,000,000원으로 계산했습니다");
  await expect(page.getByText("취득가액 (§118의17⑤ 출국 당시 양도가액)").first()).toBeVisible();

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
  await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2027");
  await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("08");
  await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("31");
  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "결과 보기" }).click();
  const res = await resP;
  expect(res.status(), await res.text()).toBe(200);
  expect(res.request().postData()).toContain('"exitTaxReentry":{"departureDate":"2021-06-01","reentryDate":"2027-01-02","departurePricePerShare":500000,"studyAbroad":false}');
  const { result } = (await res.json()) as { result: Record<string, unknown> };
  expect(result.acquisitionPrice).toBe(500_000_000);
  await expect(page.getByTestId("et-reentry-result-card")).toContainText("적용 (소득세법 §118의17⑤)");
});
