/**
 * 재산세 전세사기피해주택 경감 (지방세특례제한법 §36의4②) E2E
 *
 * 1. 주택 + 토글 ON(59.99㎡) → body에 3필드 · 결과 «경감 (50%)» · «확정세액 (경감 후)» 행
 * 2. 60.01㎡ → 25%
 * 3. 토글 ON + 전용면적 비움 → 계산 차단(⑧)
 * 4. 주택에서 켠 뒤 건축물로 바꿈 → body에 새 필드 없음(stale 미전송) · 계산 성공
 *
 * 실행: E2E_PORT=3150 npx playwright test e2e/property-jeonse-fraud-36-4-2.spec.ts
 * 계획서: docs/00-pm/property-jeonse-fraud-36-4-2.plan.md
 */

import { test, expect, type Page } from "@playwright/test";

const THIS_YEAR = String(new Date().getFullYear());

function amountInputByLabel(page: Page, labelText: string | RegExp) {
  return page
    .locator("div")
    .filter({ hasText: labelText })
    .locator('input[inputmode="numeric"]')
    .last();
}

async function openJeonseFraud(page: Page, area: string, year: string) {
  await page.goto("/calc/property-tax");
  await amountInputByLabel(page, /^공시가격/).fill("300000000");
  // ToggleCard는 role=switch — label 중앙 클릭은 도움말(TaxHelp) 버튼에 걸린다
  const sw = page.getByRole("switch", { name: /^전세사기피해주택 재산세 경감 신청/ });
  await expect(sw).toBeVisible();
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  if (area !== "") await page.locator("#pt-jeonse-fraud-area").fill(area);
  if (year !== "") await page.locator("#pt-jeonse-fraud-year").fill(year);
}

async function calcAndCapture(page: Page) {
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/property") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /^다음$/ }).click();
  await page.getByRole("button", { name: /재산세 계산하기/ }).click().catch(() => undefined);
  const resp = await calcResponse;
  expect(resp.ok(), `재산세 계산 API 비정상 ${resp.status()}`).toBe(true);
  await expect(page.getByText("총 납부세액").first()).toBeVisible({ timeout: 30_000 });
  return JSON.parse(resp.request().postData() ?? "{}") as Record<string, unknown>;
}

test.describe("재산세 전세사기피해주택 경감 §36의4②", () => {
  test("1: 59.99㎡ → body 3필드 · 경감 50% 행 · 경감 후 확정세액", async ({ page }) => {
    await openJeonseFraud(page, "59.99", THIS_YEAR);
    const body = await calcAndCapture(page);

    expect(body.isJeonseFraudVictimHouse).toBe(true);
    expect(body.jeonseFraudExclusiveArea).toBe(59.99);
    expect(body.jeonseFraudFirstLiabilityYear).toBe(Number(THIS_YEAR));
    await expect(page.getByText(/전세사기피해주택 재산세 경감 \(50%\)/)).toBeVisible();
    await expect(page.getByText("확정세액 (경감 후)")).toBeVisible();
  });

  test("2: 60.01㎡ → 25% 경감", async ({ page }) => {
    await openJeonseFraud(page, "60.01", THIS_YEAR);
    await calcAndCapture(page);
    await expect(page.getByText(/전세사기피해주택 재산세 경감 \(25%\)/)).toBeVisible();
  });

  test("3: 토글 ON + 전용면적 비움 → 계산 차단(⑧)", async ({ page }) => {
    await openJeonseFraud(page, "", THIS_YEAR);
    let called = false;
    page.on("request", (r) => {
      if (r.url().includes("/api/calc/property") && r.method() === "POST") called = true;
    });
    await page.getByRole("button", { name: /^다음$/ }).click();
    await expect(page.getByText(/전용면적이 필요합니다/).first()).toBeVisible();
    expect(called).toBe(false);
  });

  test("4: 주택에서 켠 뒤 건축물로 변경 → 새 필드 미전송 · 계산 성공", async ({ page }) => {
    await openJeonseFraud(page, "59.99", THIS_YEAR);
    await page.locator("label").filter({ hasText: "건축물 (비주거용)" }).first().click();
    await expect(page.locator("#pt-jeonse-fraud-area")).toHaveCount(0);
    const body = await calcAndCapture(page);

    expect(body.isJeonseFraudVictimHouse).toBeUndefined();
    expect(body.jeonseFraudExclusiveArea).toBeUndefined();
    expect(body.jeonseFraudFirstLiabilityYear).toBeUndefined();
  });
});
