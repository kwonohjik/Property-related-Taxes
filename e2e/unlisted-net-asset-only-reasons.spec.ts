/**
 * E2E: 상증령 §54④ 순자산가치 단독 사유 여러 개 선택 (docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.3)
 *   칩 켜기 → 미선택 안내 → 3호·6호 선택 → 요청 본문 배열 · 200 · 순자산가치 단독 금액 · 별지 제1쪽 [v] 두 개
 */
import { expect, test } from "@playwright/test";
import { addHeir, calcAndWaitResult, closeStockModal, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("RS-E1 3호 + 6호 → 요청 본문·평가액·별지 제1쪽", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/calc/inheritance-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "30" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();

  const fillCurrency = async (label: string, value: string) => {
    const input = page.getByLabel(label, { exact: true }).first();
    await input.fill(value);
    await input.press("Tab");
  };
  await page.getByTestId("unlisted-v2-corp-name").fill("시험법인");
  const start = page.locator('[data-slot="field-card"]').filter({ has: page.getByText("사업개시일", { exact: true }) }).first();
  await start.getByLabel("연도").fill("2010");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency("보유 주식수", "10000");
  await fillCurrency("1주당 액면가액", "5000");
  await fillCurrency("발행주식총수", "10000");
  await fillCurrency("재무상태표상 자산가액", "400000000");
  await fillCurrency("재무상태표상 부채액", "100000000");

  await page.getByText("순자산가치만 평가", { exact: true }).click();
  await expect(page.getByTestId("net-asset-only-required")).toBeVisible();
  await page.getByTestId("net-asset-only-real_estate_80").getByRole("switch").click();
  await page.getByTestId("net-asset-only-remaining_3y").getByRole("switch").click();
  await expect(page.getByTestId("net-asset-only-required")).toBeHidden();
  await expect(page.getByTestId("net-asset-only-lt3y").getByRole("switch")).not.toBeChecked();

  await closeStockModal(page);
  await nextSteps(page, 3);
  const isCalc = (url: string, method: string) => url.includes("/api/calc/inheritance") && method === "POST";
  const reqPromise = page.waitForRequest((r) => isCalc(r.url(), r.method()), { timeout: 30_000 });
  const respPromise = page.waitForResponse((r) => isCalc(r.url(), r.request().method()), { timeout: 30_000 });
  await calcAndWaitResult(page);
  expect(JSON.stringify((await reqPromise).postDataJSON())).toContain(
    '"netAssetOnlyReasons":["real_estate_80","remaining_3y"]',
  );
  const resp = await respPromise;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as { result: { valuationResults: { valuatedAmount: number }[] } };
  // 순자산가치 단독 = 400,000,000 − 100,000,000 (사유가 없으면 80% 하한 240,000,000)
  expect(json.result.valuationResults[0].valuatedAmount).toBe(300_000_000);

  await page.getByRole("button", { name: /별지 제4호 부표3 비상장주식 평가서/ }).click();
  await expect(page.getByTestId("p1-2-라")).toContainText("[v]");
  await expect(page.getByTestId("p1-2-바")).toContainText("[v]");
  await expect(page.getByTestId("p1-2-나")).toContainText("[ ]");
});
