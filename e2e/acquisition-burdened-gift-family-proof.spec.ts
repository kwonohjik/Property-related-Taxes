/**
 * 배우자·직계존비속 부담부증여 — 채무 상환능력 증명(지방세법 §7⑪4호) 선택에 따라 전체 증여 ↔ 유상·무상 분리.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-burdened-gift-family-proof.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

for (const c of [
  { name: "증명 안 함 — 전체 증여 40,000,000원", proven: false, total: 40_000_000, text: "40,000,000" },
  { name: "증명함 — 채무 부분 유상 42,400,000원", proven: true, total: 42_400_000, text: "42,400,000" },
]) {
  test(`배우자 부담부증여 토지 10억·채무 4억 · ${c.name}`, async ({ page }) => {
    await page.goto("/calc/acquisition-tax");
    await page.waitForFunction(() => {
      const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });
    await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("land");
    await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("burdened_gift");
    await fillAndVerify(page.getByPlaceholder("부담부증여 전체 시가"), "1000000000");
    await fillAndVerify(page.getByPlaceholder("유상분 (채무 승계 금액)"), "400000000");
    await page.getByPlaceholder("YYYY").first().fill("2026");
    await page.getByPlaceholder("MM").first().fill("06");
    await page.getByPlaceholder("DD").first().fill("10");
    await next(page);

    const spouse = page.getByText("배우자", { exact: true }); // 토지 — 주택 중과 단서의 호·목은 붙지 않는다
    for (let i = 0; i < 4 && !(await spouse.isVisible()); i++) {
      await next(page);
      await page.waitForTimeout(300);
    }
    const proof = page.getByTestId("burdened-debt-proof");
    await page.getByText("기타", { exact: true }).click();
    await expect(proof).toHaveCount(0); // 배우자·직계존비속이 아니면 묻지 않는다
    await spouse.click();
    await expect(proof).toContainText("증여받는 부동산 자체");
    const sw = proof.getByRole("switch");
    await expect(sw).not.toBeChecked();
    if (c.proven) {
      await sw.click();
      await expect(sw).toBeChecked();
    }
    await page.screenshot({ path: `e2e/_artifacts/burdened-family-step3-${c.proven}.png`, fullPage: true });

    const calc = page.getByRole("button", { name: /취득세 계산/ });
    for (let i = 0; i < 4 && !(await calc.isVisible()); i++) {
      await next(page);
      await page.waitForTimeout(300);
    }
    const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
    await calc.click();
    const resp = await respP;
    expect(resp.status()).toBe(200);
    const sent = resp.request().postDataJSON() as Record<string, unknown>;
    expect(sent.giftorRelation).toBe("spouse");
    expect(sent.giftDebtRepaymentProven).toBe(c.proven ? true : undefined);
    const json = (await resp.json()) as Record<string, unknown>;
    const data = (json.data ?? json) as Record<string, unknown>;
    expect(data.totalTax).toBe(c.total);
    await expect(page.getByText(new RegExp(c.text)).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(c.proven ? /채무 상환능력이 증명된다고 선택하여/ : /전체 무상 처리됩니다/).filter({ visible: true }).first()).toBeVisible();
    await page.screenshot({ path: `e2e/_artifacts/burdened-family-result-${c.proven}.png`, fullPage: true });
  });
}
