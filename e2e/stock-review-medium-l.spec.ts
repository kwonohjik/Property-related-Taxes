/**
 * E2E: 주식 양도세 리뷰 L 묶음 — 막히던 화면 흐름 (ST-76·78·79)
 *
 * 설계서: docs/02-design/features/stock-review-medium-L.design.md
 *
 *   SL-1 종목을 모두 확정한 뒤 안내를 따라 「편집」하면 빈 종목 없이 계산된다
 *   SL-2 확정 종목이 있는데 국외전출세를 고르면 1단계에서 막고, 그 자리에서 지울 수 있다
 *   SL-3 코스피에서 비워 둔 대주주 칸이 기타자산의 진행을 막지 않고, 되돌리면 그대로 있다
 *
 * 실행: E2E_PORT=3200 npx playwright test e2e/stock-review-medium-l.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillItemThroughStep3, gotoStockTransferTax } from "./_helpers/stock-item-fill";

const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();
const nameInput = (page: Page) => page.getByPlaceholder("종목명을 입력하세요");
const cardInput = (page: Page, label: string) =>
  page.locator('[data-slot="field-card"]').filter({ hasText: label }).locator("input").first();

test("SL-1: 모두 확정 → 편집 → 결과 — 단건으로 계산된다", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoStockTransferTax(page);
  await fillItemThroughStep3(page, "하나뿐인종목", { y: "2024", m: "02", d: "01" });
  await page.getByTestId("stock-item-add").click();

  await expect(nameInput(page)).toHaveValue("");
  await expect(page.getByTestId("stock-item-all-committed")).toBeVisible();

  await page.getByTestId("stock-item-edit-0").click();
  await expect(nameInput(page)).toHaveValue("하나뿐인종목");
  await expect(page.getByTestId("stock-item-remove-0")).toHaveCount(0);
  await expect(page.getByText(/양도 종목 \(1건\)/)).toBeVisible();

  await next(page);
  await expect(page.getByRole("textbox", { name: "양도가액 합계" })).toBeVisible({ timeout: 10_000 });
  await next(page);
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
    { timeout: 60_000 },
  );
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await calcResponse;
  expect(resp.status()).toBe(200);
  expect(JSON.parse(resp.request().postData() ?? "{}")).not.toHaveProperty("items");
});

test("SL-2: 확정 종목 + 국외전출세 — 1단계에서 이유를 보이고 지울 수 있다", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoStockTransferTax(page);
  await fillItemThroughStep3(page, "먼저확정", { y: "2024", m: "02", d: "01" });
  await page.getByTestId("stock-item-add").click();

  await nameInput(page).fill("전출 케이스");
  await page.getByRole("radio", { name: "국외전출세 (§118의9)" }).first().click();
  await expect(page.getByText(/확정한 종목을 삭제하거나 국외전출세를 따로 계산하세요/).first()).toBeVisible();
  await expect(page.getByTestId("stock-item-edit-0")).toHaveCount(0);

  await next(page);
  await expect(page.getByRole("alert").filter({ hasText: "국외전출세는 다른 종목과 함께 계산할 수 없습니다" })).toBeVisible();
  await expect(nameInput(page)).toBeVisible(); // 1단계에 그대로 있다

  await page.getByTestId("stock-item-remove-0").click();
  await expect(page.getByText(/양도 종목 \(/)).toHaveCount(0);
  await expect(nameInput(page)).toHaveValue("전출 케이스");
});

test("SL-3: 비워 둔 대주주 칸이 기타자산의 진행을 막지 않는다", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoStockTransferTax(page);
  await nameInput(page).fill("시장바꾸기");
  await page.getByRole("radio", { name: "코스피" }).first().click();
  const sharesMode = page.getByRole("radio", { name: /주식수로 계산/ }).first();
  await sharesMode.click();
  await expect(cardInput(page, "본인 보유 주식수")).toBeVisible();

  await page.getByRole("radio", { name: "기타자산" }).first().click();
  await expect(page.getByRole("radio", { name: /주식수로 계산/ })).toHaveCount(0);
  const y = page.locator('input[type="text"][aria-label="연도"]');
  const m = page.locator('input[type="text"][aria-label="월"]');
  const d = page.locator('input[type="text"][aria-label="일"]');
  await y.nth(0).fill("2020"); await m.nth(0).fill("03"); await d.nth(0).fill("10");
  await y.nth(1).fill("2024"); await m.nth(1).fill("06"); await d.nth(1).fill("01");
  await cardInput(page, "양도 주식수").fill("8000");
  await cardInput(page, "발행주식 총수").fill("40000");
  await page.getByText("§94①4 라목 — 부동산과다보유법인").first().click();
  await next(page);
  await expect(page.getByRole("textbox", { name: "양도가액 합계" })).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "이전 단계로 이동" }).click();
  await page.getByRole("radio", { name: "코스피" }).first().click();
  await expect(sharesMode).toBeChecked();
  await expect(cardInput(page, "본인 보유 주식수")).toHaveValue("");
});
