/**
 * E2E: 주식 양도세 — 상증법 §45의3 증여의제이익 취득가액 가산 (소득세법 시행령 §163⑩1호)
 *
 * 교재 계산사례: 증여의제이익 3억 · 사업연도 말 보유 20만 주 중 10만 주 양도 → 3억 × 10만/20만 = 150,000,000 가산.
 * 시료: 비상장 · 10만 주 · 양도가액 30억 · 취득가액 합계 10억 → 취득가액 1,150,000,000.
 *
 * ④⑬(폼 → body) · ⑫(Zod) · ⑭(route → 엔진)는 TypeScript가 못 잡는 구간이라 요청 본문 → 응답 → 결과 카드까지 단언한다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillByLabel, fillStep1, gotoStockTransferTax } from "./_helpers/stock-item-fill";

async function toStep2(page: Page) {
  await gotoStockTransferTax(page);
  await fillStep1(page, "수혜법인주식", { y: "2026", m: "06", d: "01" });
  await page.locator('[data-slot="field-card"]').filter({ hasText: "양도 주식수" }).locator("input").first().fill("100000");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "3000000000");
  await page.locator('input[name="acquisitionActualInputMode"][value="total"]').first().check();
  await fillByLabel(page, "취득가액 합계", "1000000000");
}

async function fillDeemedProfit(page: Page, held: string) {
  await page.getByTestId("dp453-toggle").getByRole("switch").click();
  await page.getByTestId("dp453-profit").fill("300000000");
  await page.getByTestId("dp453-held-shares").fill(held);
}

test.describe("주식 양도세 — §45의3 증여의제이익 가산", () => {
  test("교재 — 3억 × 10만주 ÷ 20만주 = 150,000,000 가산 → 취득가액 1,150,000,000", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page);
    await fillDeemedProfit(page, "200000");

    // ⑤ 미리보기 · ⑥ 사이드바
    await expect(page.getByTestId("dp453-preview")).toContainText("취득가액 가산액 150,000,000");
    await expect(page.getByText("증여의제이익 가산 (§163⑩1호)").first()).toBeVisible();

    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
    await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2026");
    await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("08");
    await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("31");
    const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/stock-transfer") && r.method() === "POST", { timeout: 30_000 });
    const resP = page.waitForResponse((r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST", { timeout: 30_000 });
    await page.getByRole("button", { name: "결과 보기" }).click();
    const [req, res] = [await reqP, await resP];
    expect(res.status(), await res.text()).toBe(200);

    // ④⑬ 요청 본문 (중첩 구조에 기대지 않는다)
    const raw = JSON.stringify(req.postDataJSON());
    expect(raw).toContain('"deemedProfit453":300000000');
    expect(raw).toContain('"deemedProfit453HeldShares":200000');

    // ⑫⑭ 엔진 결과
    const { result } = (await res.json()) as { result: Record<string, unknown> };
    expect(result.acquisitionPrice).toBe(1_150_000_000);
    expect(result.deemedProfit453Addition).toEqual({ deemedProfit: 300_000_000, heldShares: 200_000, soldShares: 100_000, addition: 150_000_000 });

    // ⑦ 결과 카드
    // 분수는 세로 `<Frac>`이라 텍스트가 이어 붙는다 — 조각별로 본다
    const formula = page.getByTestId("dp453-result-formula");
    await expect(formula).toContainText("가산액 150,000,000 = 증여의제이익 300,000,000 ×");
    await expect(formula).toContainText("양도 주식수 100,000");
    await expect(formula).toContainText("보유 주식수 200,000");
  });

  test("양도 주식수가 보유 주식수보다 많으면 ⑧이 막고 다음 단계로 가지 않는다", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page);
    await fillDeemedProfit(page, "50000");
    await expect(page.getByTestId("dp453-preview")).toHaveCount(0);
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(/보유 주식수보다 많습니다/).first()).toBeVisible();
    // 3단계(필요경비·신고)의 「결과 보기」 버튼이 나타나지 않는다 — 단계 표시줄에도 같은 문구가 있어 버튼으로 본다
    await expect(page.getByRole("button", { name: "결과 보기" })).toHaveCount(0);
  });
});
