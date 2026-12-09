import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 집행기준 40-30-3·40-30-5 — 전환가능기간 중 전환사채등 양도 시 증여이익 = Min[양도차익, (a−b)×c−d].
 * 「상증령」§30①2호 단서(양도가액 − 취득가액 한도) · §30⑤2호(양도일 기준 교부받을 주식가액).
 *
 * 입력은 교재 사례3(380,983,600)과 같은 값을 쓰고, 양도차익 한도만 바꿔 화면 결과를 대조한다.
 *   (8,333 − 5,000) × 200,000 − 165,616,400 − 120,000,000 = 380,983,600
 *   양도차익 200,000,000 → Min = 200,000,000 / 양도차익 500,000,000 → Min = 380,983,600
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/convertible-bond-40-30-rules.anchor.test.ts
 */

const CAP_LABEL = "전환가능기간 전환사채 양도차익 (선택 — 양도 cap §30①2 단서)";

async function fillTransferInConversionPeriod(page: Page, cap: string) {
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
  await page.getByLabel("이자손실분", { exact: true }).fill("165616400");
  await page.getByLabel("인수 시 기과세 이익 (§30①1)", { exact: true }).fill("120000000");
  await page.getByLabel(CAP_LABEL, { exact: true }).fill(cap);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("집행기준 40-30-3 — 전환가능기간 중 양도: Min[양도차익, 전환이익]", () => {
  test("양도차익 2억 < 전환이익 380,983,600 → 2억으로 제한", async ({ page }) => {
    await fillTransferInConversionPeriod(page, "200000000");
    await expect(page.getByTestId("deemed-result-value")).toHaveText("200,000,000");
    const row = (label: string) => page.getByTestId("deemed-result").getByRole("row").filter({ hasText: label }).first();
    await expect(row("양도차익 한도")).toContainText("200,000,000");
  });

  test("양도차익 5억 > 전환이익 → 한도 미작동 380,983,600", async ({ page }) => {
    await fillTransferInConversionPeriod(page, "500000000");
    await expect(page.getByTestId("deemed-result-value")).toHaveText("380,983,600");
  });

  test("양도차익 칸 안내 — 양도일 기준(교부받을 주식가액 §30⑤2호)으로 입력하라고 알린다", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-convertible_bond").click();
    await page.getByTestId("cb-case-conversion").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await expect(dialog.getByText(/양도일 기준\(교부받을 주식가액 §30⑤2호\)/)).toBeVisible();
  });
});
