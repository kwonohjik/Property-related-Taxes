import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 교재 계산사례 「특수관계인으로부터 취득하여 전환하는 경우」 화면 출력 대조.
 * 「상증법」§40①2호 가목 · 「상증령」§30①2호·⑤1호 · 「상증칙」§10의2.
 * 을이 부(갑) 인수 전환사채 10억을 2023.6.30. 취득 → 2023.7.1. 전액 전환(전환가 5,000 · 200,000주).
 * 전환 전 2개월 평균 9,000 · 전환일 이후 2개월 평균 9,500 · 발행주식총수 1,000,000 (상장).
 * 손계산: 교부주식가액 min(9,500, (9,000×1,000,000 + 5,000×200,000) ÷ 1,200,000 = 8,333) = 8,333
 *   이자손실분 1,000,000,000 − (735,020,000 + 99,363,600) = 165,616,400 · 인수 시 기과세 120,000,000
 *   (8,333 − 5,000) × 200,000 − 165,616,400 − 120,000,000 = 380,983,600
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/convertible-bond-textbook-cases.test.ts (사례3)
 */

async function fillCase(page: Page, interest: "auto" | "manual") {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-convertible_bond").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const gd = dialog.getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2023");
  await gd.getByLabel("월").fill("7");
  await gd.getByLabel("일", { exact: true }).fill("1");

  await page.getByTestId("cb-case-conversion").click();
  await page.getByLabel("전환등 전 1주당 평가가액", { exact: true }).fill("9000");
  await page.getByPlaceholder("전환등 전 발행주식총수").fill("1000000");
  await page.getByLabel("1주당 전환가액등", { exact: true }).fill("5000");
  await page.getByPlaceholder("전환등 증가주식수").fill("200000");
  await dialog.getByRole("switch", { name: /주권상장법인/ }).click();
  await page.getByLabel("전환일 이후 2개월 종가평균", { exact: true }).fill("9500");

  if (interest === "auto") {
    await dialog.getByRole("switch", { name: /이자손실분 자동계산/ }).click();
    await page.getByLabel("만기상환금액 (원금)", { exact: true }).fill("1000000000");
    // FieldCard의 라벨은 input과 연결돼 있지 않다 — 라벨을 품은 가장 가까운 카드의 input을 잡는다
    const field = (label: string) =>
      dialog.getByText(label, { exact: true }).locator("xpath=ancestor::*[.//input][1]").locator("input");
    await field("사채발행이율").fill("3");
    await field("적정할인율 현가계수").fill("0.73502");
    await field("적정할인율 연금현가계수").fill("3.31212");
  } else {
    await page.getByLabel("이자손실분", { exact: true }).fill("165616400");
  }
  await page.getByLabel("인수 시 기과세 이익 (§30①1)", { exact: true }).fill("120000000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("교재 §40 사례 — 특수관계인으로부터 취득하여 전환", () => {
  for (const interest of ["auto", "manual"] as const) {
    test(`이자손실분 ${interest === "auto" ? "자동계산" : "직접입력"} → 380,983,600`, async ({ page }) => {
      await fillCase(page, interest);
      await expect(page.getByTestId("deemed-result-value")).toHaveText("380,983,600");
      const row = (label: string) => page.getByTestId("deemed-result").getByRole("row").filter({ hasText: label }).first();
      await expect(row("교부받은 주식가액")).toContainText("8,333");
      await expect(row("교부받은 주식수")).toContainText("200,000");
      await expect(row("이자손실분")).toContainText("165,616,400");
      await expect(row("인수 시 기과세 이익")).toContainText("120,000,000");
    });
  }
});
