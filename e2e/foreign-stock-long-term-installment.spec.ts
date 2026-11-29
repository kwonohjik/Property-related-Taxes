/**
 * E2E: 국외주식 분할 수령 — 장기할부조건 판정 (사용자 결정 Q-3 · 소칙 §78③ · 영 §178의5②)
 *
 * LTI-1 3회 · 최종 지급기일 양도일 + 1년 3개월 → «장기할부조건 해당» · 행별 환율 열 숨김 · 양도일 기준환율 칸 →
 *       body에 행별 환율 없이 transferExchangeRate · 양도가액 150,000 × 1,350 = 202,500,000
 * LTI-2 같은 날짜 2회 중 1번째를 계약금으로 고르면 → 계약금 제외 1회 → «아님» · 행별 환율 열이 다시 보인다 ·
 *       body에 isDownPayment: true
 */
import { test, expect, type Page } from "@playwright/test";

async function gotoStockTransferTax(page: Page) {
  await page.goto("/calc/stock-transfer-tax");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/calc/stock-transfer-tax");
  await page.waitForLoadState("networkidle");
  await page.getByPlaceholder("종목명을 입력하세요").waitFor({ state: "visible", timeout: 30_000 });
}

async function fillByLabel(page: Page, label: string, value: string) {
  await page.locator(`div:has(> label:has-text('${label}')) input[type="text"]`).first().fill(value);
}

async function fillDate(page: Page, nth: number, y: string, m: string, d: string) {
  await page.locator('input[type="text"][aria-label="연도"]').nth(nth).fill(y);
  await page.locator('input[type="text"][aria-label="월"]').nth(nth).fill(m);
  await page.locator('input[type="text"][aria-label="일"]').nth(nth).fill(d);
}

async function reachInstallments(page: Page) {
  await gotoStockTransferTax(page);
  await page.getByPlaceholder("종목명을 입력하세요").fill("FX Corp");
  await page.getByRole("radio", { name: "해외주식" }).first().click();
  await fillByLabel(page, "국내 거주 연수", "10");
  await fillDate(page, 0, "2021", "03", "15");
  await fillDate(page, 1, "2025", "09", "30"); // 양도일
  await fillByLabel(page, "양도 주식수", "1000");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도가액 — 원화 환산 (§178의5)")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("radio", { name: /^분할 수령/ }).click();
}

const rateColumn = (page: Page) => page.getByText("기준환율 (KRW/USD)");

test.describe("국외주식 분할 수령 — 장기할부조건 판정", () => {
  test("LTI-1 장기할부조건 해당 → 양도일 환율 1회", async ({ page }) => {
    test.setTimeout(120_000);
    await reachInstallments(page);
    await page.getByRole("button", { name: "+ 수령 내역 추가" }).click();
    await fillDate(page, 0, "2025", "09", "30");
    await fillDate(page, 1, "2026", "06", "30");
    await fillDate(page, 2, "2026", "12", "30");
    const amounts = page.getByPlaceholder("수령액 (USD)");
    for (let i = 0; i < 3; i++) await amounts.nth(i).fill("50000");

    await expect(page.getByText("장기할부조건 해당 — 양도일 기준환율 1회 적용")).toBeVisible();
    await expect(rateColumn(page)).toHaveCount(0);
    await fillByLabel(page, "양도일 기준환율", "1350");
    await expect(page.getByText(/150,000 × 1,350 = 202,500,000/)).toBeVisible();

    await fillByLabel(page, "취득일 기준환율", "1000");
    await fillByLabel(page, "1주당 취득가액 (외화)", "100");
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
    await fillDate(page, 0, "2025", "11", "30");

    const calc = page.waitForResponse(
      (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: "결과 보기" }).click();
    const resp = await calc;
    const body = JSON.parse(resp.request().postData() ?? "{}");
    expect(body.transferExchangeRate).toBe(1350);
    expect(body.transferInstallmentReceipts.every((r: Record<string, unknown>) => !("exchangeRate" in r))).toBe(true);
    expect(resp.status(), await resp.text()).toBe(200);
    expect((await resp.json()).result.transferPriceKrw).toBe(202_500_000);
    await expect(page.getByText(/장기할부조건 해당 \(소득세법 시행규칙 §78③\)/)).toBeVisible({ timeout: 30_000 });
  });

  test("LTI-2 계약금 + 잔금 → 계약금 제외 1회 → 장기할부 아님 · 행별 환율 열 복귀 · body isDownPayment", async ({ page }) => {
    test.setTimeout(120_000);
    await reachInstallments(page);
    await fillDate(page, 0, "2025", "09", "01");
    await fillDate(page, 1, "2026", "12", "30");
    const amounts = page.getByPlaceholder("수령액 (USD)");
    await amounts.nth(0).fill("30000");
    await amounts.nth(1).fill("120000");
    // 계약금 표시 전: 2회 · 1년 이상 → 해당
    await expect(page.getByText("장기할부조건 해당 — 양도일 기준환율 1회 적용")).toBeVisible();

    await page.getByRole("radio", { name: /^1번째/ }).click();
    await expect(page.getByText("장기할부조건 아님 — 수령일별 기준환율 적용")).toBeVisible();
    await expect(rateColumn(page)).toBeVisible();
    const rates = page.getByPlaceholder("기준환율", { exact: true });
    await rates.nth(0).fill("1300");
    await rates.nth(1).fill("1250");

    await fillByLabel(page, "취득일 기준환율", "1000");
    await fillByLabel(page, "1주당 취득가액 (외화)", "100");
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
    await fillDate(page, 0, "2025", "11", "30");

    const calc = page.waitForResponse(
      (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: "결과 보기" }).click();
    const resp = await calc;
    const body = JSON.parse(resp.request().postData() ?? "{}");
    expect(body.transferInstallmentReceipts[0].isDownPayment).toBe(true);
    expect(resp.status(), await resp.text()).toBe(200);
    // 39,000,000 + 150,000,000
    expect((await resp.json()).result.transferPriceKrw).toBe(189_000_000);
  });
});
