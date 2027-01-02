/**
 * 주식 리뷰 묶음 K — 저장된 옛 납부유예 사유를 다시 고르기(ST-68) · 국내+국외 다종목 결과의 환율 환산과 환차익 고지(ST-69·70)
 * 설계: docs/02-design/features/stock-review-medium-K.design.md
 *
 * 이력을 IndexedDB에 넣고 시작한다. 폼은 앱의 기본 폼에서 출발한다. 세액은 손계산이다.
 */
import { expect, test, type Page } from "@playwright/test";
import { putCalculationRecord } from "./_helpers/history-seed";
import { EXIT_LEGACY_REASON_FORM, MULTI_DOMESTIC_AND_FOREIGN } from "./_helpers/stock-review-k-forms";

const NOW = "2026-09-17T00:00:00.000Z";

async function openFromHistory(page: Page, title: string, inputData: unknown) {
  await page.goto("/history");
  await putCalculationRecord(page, {
    id: "k-1", userId: "local-user", taxType: "stock_transfer", title, inputData, resultData: {}, taxLawVersion: "2026",
    linkedCalculationId: null, clientId: null, createdAt: NOW, updatedAt: NOW,
  });
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "편집" }).first().click();
  const step3 = page.getByRole("button", { name: "필요경비·신고 단계로 이동" });
  await expect(step3).toBeVisible({ timeout: 30_000 });
  await step3.click();
  await expect(page.getByRole("button", { name: "결과 보기" })).toBeVisible({ timeout: 30_000 });
}
const stockResponse = (page: Page) =>
  page.waitForResponse((r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST", { timeout: 60_000 });

test.beforeEach(() => test.setTimeout(180_000));

test("K-1: 「기타 10년 연장 사유」로 저장된 국외전출세 이력은 사유를 다시 골라야 계산된다", async ({ page }) => {
  await openFromHistory(page, "국외전출 2026", EXIT_LEGACY_REASON_FORM);

  const reason = page.locator('[data-field="etDeferralReason"]');
  await expect(page.getByText(/이전에 고른 「기타 10년 연장 사유」/)).toBeVisible();
  await expect(reason.getByRole("radio")).toHaveCount(2);
  await expect(reason.locator('input[type="radio"]:checked')).toHaveCount(0);

  await page.getByRole("button", { name: "결과 보기" }).click();
  await expect(page.getByText(/납부유예 사유를 다시 고르세요/).first()).toBeVisible({ timeout: 10_000 });

  await reason.getByRole("radio", { name: /그 밖의 경우/ }).click();
  await expect(page.getByText(/이전에 고른 「기타 10년 연장 사유」/)).toHaveCount(0);
  const response = stockResponse(page);
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.ok(), await resp.text()).toBeTruthy();
  expect(JSON.parse(resp.request().postData() ?? "{}").deferralReason).toBe("none");
  // (400,000,000 − 2,500,000) × 25% − 15,000,000 = 84,375,000 · 유예 5년
  await expect(page.getByText("84,375,000").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/납부유예 5년 신청 — 납세담보 제공과 납세관리인 신고를 모두/)).toBeVisible();
});

test("K-2: 국내 + 국외 2종목 결과 — 마지막 국외 종목은 환율 환산을 보이고 환차익 미반영을 알린다", async ({ page }) => {
  await openFromHistory(page, "주식 다종목 2026", MULTI_DOMESTIC_AND_FOREIGN);
  const response = stockResponse(page);
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.ok(), await resp.text()).toBeTruthy();

  await expect(page.getByText("환율 환산 (§178의5)")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("USD 100,000 × 1,350 = 135,000,000")).toBeVisible();
  await expect(page.getByText("USD 50,000 × 1,200 = 60,000,000")).toBeVisible();
  await expect(page.getByText(/합계 직접 입력 =/)).toHaveCount(0);
  await expect(page.getByText(/국외에서 외화를 차입해 취득한 자산의 환차익/)).toHaveCount(1);
});
