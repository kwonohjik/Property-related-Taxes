/**
 * E2E: 최대주주 할증을 켠 주식이 금융재산공제에 남아 있으면 「해당 / 해당 안 함」을 고를 때까지 막는다 (상증법 §22②)
 * 이력 「수정」 경로로 폼을 채운다.
 */
import { expect, test } from "@playwright/test";

const E = 100_000_000;
const FORM = {
  deathDate: "2026-06-10",
  heirs: [{ id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" }],
  estateItems: [{ id: "l", category: "real_estate_land", name: "토지", marketValue: 20 * E }],
  stockItems: [
    { id: "s", category: "listed_stock", name: "가나전자", listedStockAvgPrice: 10_000, listedStockShares: 200_000, isMaxShareholder: true, companySize: "large" },
  ],
};

test("할증 주식 — 답이 없으면 차단 → 「해당」을 고르면 금융재산공제 없이 계산된다", async ({ page }) => {
  await page.addInitScript((f) => {
    if (!sessionStorage.getItem("s22Seeded")) {
      sessionStorage.setItem("s22Seeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, FORM);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("step-circle-1").click();
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByTestId("inheritance-step-error")).toContainText("최대주주 주식으로 다루는데 금융재산공제에도 들어 있습니다");

  await page.getByTestId("stock-card").click();
  const question = page.getByTestId("section22-question-s");
  await question.scrollIntoViewIfNeeded();
  await question.getByRole("radio", { name: /^해당 금융재산/ }).click();
  await expect(question).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).first().click();

  await page.getByTestId("step-circle-4").click();
  await page.getByRole("button", { name: "계산하기", exact: true }).click();
  await expect(page.getByText("1,442,875,000").first()).toBeVisible({ timeout: 30_000 });
});
