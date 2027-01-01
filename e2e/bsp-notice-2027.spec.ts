/**
 * E2E: 건물 기준시가 — 2027년 고시(국세청 고시 제2026-40호) 연도 선택과 계산.
 * 금액은 notice-2026-40-year-2027.anchor.test.ts 의 손계산과 같다.
 */
import { test, expect, type Page } from "@playwright/test";

async function selectOption(page: Page, triggerText: string, optionName: string | RegExp) {
  await page.getByText(triggerText, { exact: false }).first().click();
  await page.getByRole("option", { name: optionName }).first().click();
}

test("2027년 취득·양도: 근린생활시설 지수 100 · 2026년 표로 취득전기를 계산한다", async ({ page }) => {
  await page.goto("/tools/building-standard-price");
  await page.getByPlaceholder("신축연도 (4자리)").fill("2000");
  await page.getByPlaceholder("건물 연면적").fill("100");
  await selectOption(page, "연도 선택", "2027년"); // 취득연도
  await selectOption(page, "구조 선택", /철근콘크리트조/);
  await selectOption(page, "용도 선택", /^41\./);
  await page.getByPlaceholder("원/㎡").first().fill("1000000");
  await selectOption(page, "연도 선택", "2027년"); // 양도연도
  await expect(page.getByText("동일조정기간 환산 (§164⑧)")).toBeVisible();
  await page.getByPlaceholder("원/㎡").nth(1).fill("1000000");
  await page.getByPlaceholder("보유월수").fill("6");
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();

  const result = page.getByTestId("bsp-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("890,000");
  await expect(result).toContainText("47,500,000");
  await expect(result).toContainText("48,650,000");
  await expect(page.getByTestId("bsp-error")).toHaveCount(0);
});
