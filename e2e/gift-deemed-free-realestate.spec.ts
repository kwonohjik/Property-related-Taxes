import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 증여로 보는 경우 §37 보완 — 경정청구(G1) + 무상사용 다기간(G2).
 * 계획서 docs/00-pm/gift-free-realestate-supplement.plan.md
 * 정책 [[feedback_browser_verify_with_playwright]] · [[feedback_e2e_worktree_port_isolation]]
 */

async function openFreeRealEstate(page: Page, date: [string, string, string] = ["2025", "3", "15"]) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-free_realestate").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  // 모달 자체 증여일 (단일 DateInput — 토글 전이라 유일)
  await dialog.getByLabel("연도").fill(date[0]);
  await dialog.getByLabel("월").fill(date[1]);
  await dialog.getByLabel("일", { exact: true }).fill(date[2]);
}

async function fillDate(page: Page, wrapTestId: string, y: string, m: string, d: string) {
  const w = page.getByTestId(wrapTestId);
  await w.getByLabel("연도").fill(y);
  await w.getByLabel("월").fill(m);
  await w.getByLabel("일", { exact: true }).fill(d);
}

const confirm = (page: Page) => page.getByTestId("deemed-detail-confirm").click();

test.describe("증여로 보는 경우 §37 — 경정청구·다기간", () => {
  test("[RECT-1] 경정청구 산출세액 55,815,740 · 2020-03-15~2023-07-20 → 18,605,246", async ({ page }) => {
    await openFreeRealEstate(page);
    await page.getByLabel("부동산 가액", { exact: true }).fill("5000000000");
    await page.getByTestId("free-rect-toggle").getByRole("switch").click();
    await page.getByLabel("증여세 산출세액", { exact: true }).fill("55815740");
    await fillDate(page, "free-rect-giftdate-wrap", "2020", "3", "15");
    await fillDate(page, "free-rect-termdate-wrap", "2023", "7", "20");
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-rectification-value")).toContainText("18,605,246");
  });

  test("[FRE-MULTI-1] 무상사용 다기간 50억×2 → 기간표 2행 · 증여재산가액=첫 기간 379,078,675", async ({ page }) => {
    await openFreeRealEstate(page);
    await page.getByTestId("free-periods-toggle").getByRole("switch").click();
    // 기간 1
    await fillDate(page, "free-period-date-wrap-0", "2020", "3", "15");
    await page.getByTestId("free-period-0").getByLabel("부동산 가액", { exact: true }).fill("5000000000");
    // 기간 2 추가
    await page.getByTestId("free-period-add").click();
    await fillDate(page, "free-period-date-wrap-1", "2025", "3", "16");
    await page.getByTestId("free-period-1").getByLabel("부동산 가액", { exact: true }).fill("5000000000");
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-period-breakdown")).toBeVisible();
    await expect(page.getByTestId("deemed-result-value")).toContainText("379,078,675");
  });

  test("[회귀] 단일 무상사용 20억 (다기간·경정 OFF) → 151,631,469", async ({ page }) => {
    await openFreeRealEstate(page);
    await page.getByLabel("부동산 가액", { exact: true }).fill("2000000000");
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("151,631,469");
  });

  test("[COL-RECT-1] 담보 경정 산출 5천만 · 2023-01-01~2023-07-01 → 25,000,000 (분모 12월)", async ({ page }) => {
    await openFreeRealEstate(page);
    await page.getByTestId("free-subtype-collateral").click();
    await page.getByLabel("차입금", { exact: true }).fill("500000000");
    await page.getByTestId("free-rect-toggle").getByRole("switch").click();
    await page.getByLabel("증여세 산출세액", { exact: true }).fill("50000000");
    await fillDate(page, "free-rect-giftdate-wrap", "2023", "1", "1");
    await fillDate(page, "free-rect-termdate-wrap", "2023", "7", "1");
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-rectification-value")).toContainText("25,000,000");
  });
});

// 집행기준 37-0-1·37-27-1 대조 후속 — 개시일 적정 이자율 · 함께 거주 제외 · 영 §27② 공동사용
test.describe("증여로 보는 경우 §37 — 시기·함께 거주·공동사용", () => {
  test("[COL-RATE-1] 무상담보 2016-02-01 개시 · 차입금 10억 → 8.5% · 85,000,000", async ({ page }) => {
    await openFreeRealEstate(page, ["2016", "2", "1"]);
    await page.getByTestId("free-subtype-collateral").click();
    await page.getByLabel("차입금", { exact: true }).fill("1000000000");
    await expect(page.getByText("차입금×8.5%−이자")).toBeVisible();
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("85,000,000");
  });

  test("[FRE-COHABIT-1] 소유자와 함께 거주하는 주택 → 증여세 미적용", async ({ page }) => {
    await openFreeRealEstate(page);
    await page.getByLabel("부동산 가액", { exact: true }).fill("5000000000");
    const sw = page.getByTestId("free-cohabit-toggle").getByRole("switch");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByText(/증여세 미적용: .*함께 거주/)).toBeVisible();
  });

  test("[FRE-JOINT-1] 2명이 같은 면적으로 함께 사용 · 50억 중 1명 몫 → 189,539,337", async ({ page }) => {
    await openFreeRealEstate(page);
    await page.getByLabel("부동산 가액", { exact: true }).fill("5000000000");
    const sw = page.getByTestId("free-joint-toggle").getByRole("switch");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("free-joint-user-count").fill("2");
    await page.getByTestId("free-joint-own-count").fill("1");
    await confirm(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("189,539,337");
  });
});
