/**
 * E2E: 순자산가액 ⑤~⑰ 칸별 행 단위 입력 · ④ 음수 (docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.2)
 *   ⑰ 총액 입력 → 행으로 입력(총액 이월) → 넣지 않는 금액 → 요청 본문·200·평가액 → 별지 제2쪽 명세
 */
import { expect, test } from "@playwright/test";
import { addHeir, calcAndWaitResult, closeStockModal, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("AR-E1 ⑰ 행 입력 + ④ 유상감자 → 요청 본문·평가액·별지 제2쪽", async ({ page }) => {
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

  await fillCurrency("유상증자 등", "-20000000");
  await fillCurrency("제충당금", "30000000");
  await page.getByTestId("adjust-start-allowanceExcluded").click();
  const panel = page.getByTestId("adjust-panel-allowanceExcluded");
  await panel.getByRole("textbox", { name: "과목" }).fill("퇴직급여충당금");
  await panel.getByLabel("⑰ 1번째 행 넣지 않는 금액").fill("10000000");
  await panel.getByLabel("⑰ 1번째 행 넣지 않는 금액").press("Tab");
  await expect(page.getByTestId("net-asset-allowanceExcluded")).toBeDisabled();
  await expect(page.getByTestId("net-asset-allowanceExcluded")).toHaveValue("20,000,000");
  await expect(page.getByTestId("adjust-total-allowanceExcluded")).toHaveText("20,000,000원");

  await closeStockModal(page);
  await nextSteps(page, 3);
  const isCalc = (url: string, method: string) => url.includes("/api/calc/inheritance") && method === "POST";
  const reqPromise = page.waitForRequest((r) => isCalc(r.url(), r.method()), { timeout: 30_000 });
  const respPromise = page.waitForResponse((r) => isCalc(r.url(), r.request().method()), { timeout: 30_000 });
  await calcAndWaitResult(page);
  const body = JSON.stringify((await reqPromise).postDataJSON());
  expect(body).toContain('"cell":"allowanceExcluded","accountName":"퇴직급여충당금","amount":30000000,"excludedAmount":10000000');
  expect(body).toContain('"allowanceExcluded":0');
  expect(body).toContain('"paidInCapitalIncrease":-20000000');
  const resp = await respPromise;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as { result: { valuationResults: { valuatedAmount: number }[] } };
  // 순자산 (400,000,000 − 20,000,000) − (100,000,000 − 20,000,000) = 300,000,000 → 순손익 0이라 80% 하한
  expect(json.result.valuationResults[0].valuatedAmount).toBe(240_000_000);

  await page.getByRole("button", { name: /별지 제4호 부표3 비상장주식 평가서/ }).click();
  await expect(page.getByTestId("p2-⑰")).toContainText("20,000,000");
  await expect(page.getByTestId("p2-adjustment-rows")).toContainText("퇴직급여충당금");
});
