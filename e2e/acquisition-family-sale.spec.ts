/**
 * 배우자·직계존비속 매매의 증여 간주(지방세법 §7⑪) — 매도인 관계·지급 증명 금액에 따라 전체 증여 / 분리 / 전체 유상.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-family-sale.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

// 토지 거래금액·시가 10억원 (매매 4%·증여 3.5%, 농특세·지방교육세 포함)
for (const c of [
  { name: "2026 증명 없음 — 전체 증여", year: "2026", proven: "", outcome: "gift", tax: 35_000_000, text: /전체를 증여로 계산했습니다/ },
  { name: "2026 전액 증명 — 전체 유상", year: "2026", proven: "1000000000", outcome: "onerous", tax: 40_000_000, text: /전체를 유상취득으로 계산했습니다/ },
  { name: "2024 4억 증명 — 분리", year: "2024", proven: "400000000", outcome: "split", tax: 37_000_000, text: /유상·증여 분리 계산/ },
]) {
  test(`직계존속 매매 토지 10억 · ${c.name}`, async ({ page }) => {
    await page.goto("/calc/acquisition-tax");
    await page.waitForFunction(() => {
      const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });
    await page.locator("select").filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) }).selectOption("land");
    await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "1000000000");
    await page.getByPlaceholder("YYYY").first().fill(c.year);
    await page.getByPlaceholder("MM").first().fill("07");
    await page.getByPlaceholder("DD").first().fill("10");
    await next(page);

    await expect(page.getByTestId("family-sale-fields")).toHaveCount(0); // 기본값은 해당 없음
    await expect(page.getByText("특수관계인 간 거래")).toBeVisible();
    await page.getByText("직계존속 — 부모·조부모").click();
    await expect(page.getByText("특수관계인 간 거래")).toHaveCount(0);
    await expect(page.getByTestId("family-sale-deposit-notice")).toContainText("결론이 엇갈립니다");
    if (c.proven) await fillAndVerify(page.getByTestId("sale-proven-payment"), c.proven);

    await next(page); // 시가 기준 없음 → 막힘
    await expect(page.getByText(/시가인정액 또는 시가표준액을 입력하세요/).first()).toBeVisible();
    await fillAndVerify(page.getByTestId("family-sale-market-value"), "1000000000");
    await page.screenshot({ path: `e2e/_artifacts/family-sale-step1-${c.outcome}.png`, fullPage: true });

    const calc = page.getByRole("button", { name: /취득세 계산/ });
    for (let i = 0; i < 6 && !(await calc.isVisible()); i++) {
      await next(page);
      await page.waitForTimeout(300);
    }
    const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
    await calc.click();
    const resp = await respP;
    expect(resp.status()).toBe(200);
    const sent = resp.request().postDataJSON() as Record<string, unknown>;
    expect(sent.saleSellerRelation).toBe("lineal_ascendant");
    expect(sent.saleProvenPayment).toBe(c.proven ? Number(c.proven) : undefined);
    const json = (await resp.json()) as Record<string, unknown>;
    const data = (json.data ?? json) as Record<string, unknown>;
    expect(data.familySaleOutcome).toBe(c.outcome);
    expect(data.acquisitionTax).toBe(c.tax);
    await expect(page.getByText(c.text).filter({ visible: true }).first()).toBeVisible();
    await page.screenshot({ path: `e2e/_artifacts/family-sale-result-${c.outcome}.png`, fullPage: true });
  });
}
