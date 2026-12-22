/**
 * E2E: 판정 메뉴 — 의제취득일(1985.1.1.) 전 매수 주택 (계획서 docs/00-pm/pre-deemed-judgment-menu.plan.md 안 A)
 *
 *   PDJ-E1. 판정 메뉴에 취득일 1983-06-15 · 거주 1983-06-15~2026-02-19 입력
 *           → 취득일 안내 · 거주 합계 41년 1개월(493) · 판정 요청 residencePeriodMonths 493
 *           → 「이 결과로 세액 계산」 → 계산기 취득일 칸 1985-01-01 · 「의제취득일 전 매수」 카드에 실제 취득일 1983-06-15
 *   PDJ-E2. 상속(상속개시일 1983-06-15) · 거주 1983-06-15~1986-06-30 (계획서 docs/00-pm/pre-deemed-inherit-gift-residence.plan.md Q-1 A)
 *           → 취득일 안내 · 거주 합계 1년 6개월(18) · 「1985.1.1. 전 거주 1년 6개월은 빼고 셉니다」 · 판정 요청 18(종전 36)
 *   PDJ-E3. 상속(2000-03-01) · 동일세대 개시일 1980-01-01 · 통산 200개월 (같은 계획서 v1.3 Q-2 B — 통산에도 의제취득일)
 *           → 통산 칸 안내(1985.1.1. 이후 개월만) · 「다음」에서 「의제취득일(1985.1.1.)부터 상속개시일까지(182개월)」 오류
 *
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/pre-deemed-judgment-menu.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { answerPhrp154_10NoIfUnanswered } from "./_helpers/judgment-seed";

/** 거주 구간 #1 날짜 칸 — FieldCard `data-field`로 스코프(같은 라벨 「입주일」이 다른 카드에도 있다) */
const periodBox = (page: Page, key: "moveInDate" | "moveOutDate") => page.locator(`[data-field="residencePeriods.0.${key}"]`);

test("PDJ-E1: 판정 메뉴 1983 매수 — 거주 493개월 · 넘기기에서 의제취득일 표현", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/calc/one-house-exemption?new=1");
  await expect(page.getByTestId("one-house-household")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByText("② 양도 대상 주택")).toBeVisible();
  await answerPhrp154_10NoIfUnanswered(page);

  await fillDateAndVerify(page, { year: "1983", month: "06", day: "15" }, { scope: page.getByTestId("one-house-acq-date") });
  await expect(page.getByTestId("one-house-acq-deemed-hint")).toBeVisible();
  await fillDateAndVerify(page, { year: "2026", month: "02", day: "19" }, { scope: page.getByTestId("one-house-sale-date") });
  await page.getByTestId("one-house-sale-price").fill("2800000000");

  // 거주 구간 — 실제 입주일 그대로(새 자산 기본값 = 구간 입력 + 빈 구간 1개)
  await fillDateAndVerify(page, { year: "1983", month: "06", day: "15" }, { scope: periodBox(page, "moveInDate") });
  await fillDateAndVerify(page, { year: "2026", month: "02", day: "19" }, { scope: periodBox(page, "moveOutDate") });
  await expect(page.getByTestId("residence-deemed-hint")).toBeVisible();
  await expect(page.getByText("합계 거주기간:").locator("..")).toContainText("41년 1개월 (493개월)");

  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByText("③ 보유 주택·권리")).toBeVisible({ timeout: 15_000 }); // 거주 구간 오류로 막히면 여기서 실패
  const res = page.waitForResponse((r) => r.url().includes("/api/calc/one-house-exemption") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByTestId("one-house-judge-cta").click();
  const resp = await res;
  expect(resp.status()).toBe(200);
  expect(JSON.parse(resp.request().postData() ?? "{}").residencePeriodMonths).toBe(493);
  await expect(page.getByTestId("one-house-judgment-result")).toBeVisible();

  // 계산기로 넘기기 — 계산기 표현(칸 1985-01-01 + 실제 날짜 보존)
  await page.getByTestId("one-house-to-calculator").click();
  await expect(page).toHaveURL(/\/calc\/transfer-tax$/, { timeout: 30_000 });
  await expandAssetSection(page, 3);
  await expect(page.getByTestId("acq-date-building").getByLabel("연도", { exact: true })).toHaveValue("1985");
  await expect(page.getByTestId("pre-deemed-purchase-card")).toBeVisible();
  await expect(page.getByTestId("pre-deemed-purchase-original-date").getByLabel("연도", { exact: true })).toHaveValue("1983");
});

test("PDJ-E2: 판정 메뉴 1983 상속 — 1985.1.1. 전 거주 제외 · 판정 요청 18개월", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/calc/one-house-exemption?new=1");
  await expect(page.getByTestId("one-house-household")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByText("② 양도 대상 주택")).toBeVisible();
  await answerPhrp154_10NoIfUnanswered(page);

  await fillDateAndVerify(page, { year: "1983", month: "06", day: "15" }, { scope: page.getByTestId("one-house-acq-date") });
  const inherited = page.getByTestId("one-house-inherited-house").getByRole("switch").first();
  await inherited.click();
  await expect(inherited).toHaveAttribute("aria-checked", "true");
  await fillDateAndVerify(page, { year: "1975", month: "01", day: "01" }, { scope: page.getByTestId("one-house-decedent-acq-date") });
  await expect(page.getByTestId("one-house-acq-deemed-hint")).toContainText("매매·상속·증여");
  await fillDateAndVerify(page, { year: "2026", month: "02", day: "19" }, { scope: page.getByTestId("one-house-sale-date") });
  await page.getByTestId("one-house-sale-price").fill("2800000000");

  await fillDateAndVerify(page, { year: "1983", month: "06", day: "15" }, { scope: periodBox(page, "moveInDate") });
  await fillDateAndVerify(page, { year: "1986", month: "06", day: "30" }, { scope: periodBox(page, "moveOutDate") });
  await expect(page.getByTestId("residence-deemed-hint")).toBeVisible();
  await expect(page.getByText("합계 거주기간:").locator("..")).toContainText("1년 6개월 (18개월)");
  await expect(page.getByTestId("residence-deemed-trimmed")).toHaveText(" — 1985.1.1. 전 거주 1년 6개월은 빼고 셉니다");

  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByText("③ 보유 주택·권리")).toBeVisible({ timeout: 15_000 });
  const res = page.waitForResponse((r) => r.url().includes("/api/calc/one-house-exemption") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByTestId("one-house-judge-cta").click();
  const resp = await res;
  expect(resp.status()).toBe(200);
  const body = JSON.parse(resp.request().postData() ?? "{}");
  expect(body.residencePeriodMonths).toBe(18);
  expect(body.acquisitionDate).toBe("1983-06-15"); // 상속개시일은 원값 그대로
});

test("PDJ-E3: 판정 메뉴 동일세대 상속 통산 — 개시일 1980이면 1985.1.1.부터 상한(182개월)", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/calc/one-house-exemption?new=1");
  await expect(page.getByTestId("one-house-household")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByText("② 양도 대상 주택")).toBeVisible();
  await answerPhrp154_10NoIfUnanswered(page);

  await fillDateAndVerify(page, { year: "2000", month: "03", day: "01" }, { scope: page.getByTestId("one-house-acq-date") });
  const inherited = page.getByTestId("one-house-inherited-house").getByRole("switch").first();
  await inherited.click();
  await expect(inherited).toHaveAttribute("aria-checked", "true");
  await fillDateAndVerify(page, { year: "1975", month: "01", day: "01" }, { scope: page.getByTestId("one-house-decedent-acq-date") });
  const same = page.getByTestId("one-house-same-household-inheritance").getByRole("switch").first();
  await same.click();
  await expect(same).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("prior-residence-deemed-hint")).toHaveCount(0); // 개시일 입력 전 — 안내 없음
  await fillDateAndVerify(page, { year: "1980", month: "01", day: "01" }, { scope: page.getByTestId("one-house-cohabitation-start") });
  await expect(page.getByTestId("prior-residence-deemed-hint")).toContainText("1985.1.1. 이후 거주 개월만");
  const months = page.getByRole("textbox", { name: "상속개시 전 동일세대 거주기간" });
  await months.fill("200");
  await expect(months).toHaveValue("200");
  await fillDateAndVerify(page, { year: "2026", month: "02", day: "19" }, { scope: page.getByTestId("one-house-sale-date") });
  await page.getByTestId("one-house-sale-price").fill("2800000000");
  await fillDateAndVerify(page, { year: "2000", month: "03", day: "01" }, { scope: periodBox(page, "moveInDate") });
  await fillDateAndVerify(page, { year: "2026", month: "02", day: "19" }, { scope: periodBox(page, "moveOutDate") });

  await page.getByRole("button", { name: "다음" }).click();
  await expect(page.getByText("의제취득일(1985.1.1.)부터 상속개시일까지(182개월)").first()).toBeVisible({ timeout: 15_000 });
});
