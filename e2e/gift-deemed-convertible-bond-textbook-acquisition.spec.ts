import { test, expect } from "@playwright/test";

import { addHeir, fillDateAndVerify, calcAndWaitResult, nextSteps } from "./_helpers/tax-flow";

/**
 * E2E: 교재 계산사례 「특수관계인으로부터 저가로 취득한 경우」(전환사채) 화면 출력 대조.
 * 「상증법」§40①1호 가목 · 「상증령」§30②1호 · §58의2②1호 나목.
 * 발행 2022.6.30. 10억원 · 3%(매년) · 5년 · 전환청구기간 2023.7.1.~ → 취득일 2023.6.30.은 전환 불가 기간.
 * 시가 = 발행일 현재가치 1,000,000,000 + 발생이자 30,000,000 = 1,030,000,000 → 취득가 910,000,000 → 증여재산가액 120,000,000.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/convertible-bond-textbook-acquisition.anchor.test.ts
 */

test("1단계 시가 평가 — 상속재산 전환사채 카드(평가기준일 2023.6.30.) → 1,030,000,000", async ({ page }) => {
  test.setTimeout(120_000);

  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2023", month: "6", day: "30" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: /전환사채등/ }).first().click();
  const dialog = page.getByTestId("estate-edit-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByText("전환사채", { exact: true }).first().click();

  await dialog.getByTestId(/cb-principal/).first().fill("1000000000");
  await dialog.getByTestId(/cb-coupon-rate/).first().fill("3");
  await dialog.getByTestId(/cb-maturity/).first().fill("5");
  const base = dialog.getByTestId(/cb-interest-base-date/);
  await base.getByLabel("연도").first().fill("2022");
  await base.getByLabel("월").first().fill("6");
  await base.getByLabel("일").first().fill("30");

  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();

  await nextSteps(page, 3);
  await calcAndWaitResult(page);
  await expect(page.getByText("1,030,000,000").first()).toBeVisible({ timeout: 30_000 });
});

test("2단계 증여재산가액 — 시가 1,030,000,000 · 취득가 910,000,000 → 120,000,000 과세", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-convertible_bond").click();
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2023");
  await gd.getByLabel("월").fill("6");
  await gd.getByLabel("일", { exact: true }).fill("30");

  await page.getByLabel("전환사채등 시가", { exact: true }).fill("1030000000");
  await page.getByLabel("인수·취득가액", { exact: true }).fill("910000000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("120,000,000");
  await expect(page.getByTestId("deemed-exclusion")).toHaveCount(0);
});

test("짝 — 취득가 930,000,001(이익 99,999,999)이면 기준금액(1억) 미만으로 제외된다", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-convertible_bond").click();
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2023");
  await gd.getByLabel("월").fill("6");
  await gd.getByLabel("일", { exact: true }).fill("30");

  await page.getByLabel("전환사채등 시가", { exact: true }).fill("1030000000");
  await page.getByLabel("인수·취득가액", { exact: true }).fill("930000001");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-exclusion")).toBeVisible();
});
