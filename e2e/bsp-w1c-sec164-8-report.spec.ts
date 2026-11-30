/**
 * E2E: 묶음 C F-23 — §164⑧ 동일조정기간 양도에서 국세청 계산서는 취득당시 1벌만 나온다.
 *
 * 양도값이 취득당시 기준시가에서 파생돼 ⑧·④⑤ 가 없는 「양도당시」 벌은 그리지 않는다
 * (계획서 building-std-price-nts-report.plan.md §7 「동일연도 §164⑧ = 본 양식 비대상」).
 * 시료는 e2e/building-standard-price.spec.ts 「동일조정기간 §164⑧」과 같다(환산 62,450,000).
 */
import { test, expect, type Page } from "@playwright/test";

const URL = "/tools/building-standard-price";

async function selectOption(page: Page, triggerText: string, optionName: string | RegExp) {
  await page.getByText(triggerText, { exact: false }).first().click();
  await page.getByRole("option", { name: optionName }).first().click();
}

test("§164⑧ — 계산서는 취득당시 1벌, 양도당시 벌 없음", async ({ page }) => {
  await page.goto(URL);
  await page.getByPlaceholder("신축연도 (4자리)").fill("2005");
  await page.getByPlaceholder("건물 연면적").fill("100");

  await selectOption(page, "연도 선택", "2010년"); // 취득
  await page.getByText("구조 선택").first().click();
  await page.getByRole("option", { name: /철근콘크리트조/ }).first().click();
  await page.getByText("용도 선택").first().click();
  await page.getByRole("option", { name: /아파트/ }).first().click();
  await page.getByPlaceholder("원/㎡").first().fill("4500000");

  await selectOption(page, "연도 선택", "2010년"); // 양도 = 취득연도 → §164⑧
  await expect(page.getByText("동일조정기간 환산 (§164⑧)")).toBeVisible();
  await page.getByPlaceholder("원/㎡").nth(1).fill("4000000"); // 취득전기 공시지가
  await page.getByPlaceholder("보유월수").fill("6");

  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-result")).toContainText("62,450,000");

  const report = page.getByTestId("nts-bsp-report");
  await expect(report).toBeVisible();
  await expect(report.locator("h3")).toHaveCount(1);
  await expect(report.locator("h3")).toContainText("취득당시 기준시가 계산");
  await expect(report).not.toContainText("양도당시 기준시가 계산");
});
