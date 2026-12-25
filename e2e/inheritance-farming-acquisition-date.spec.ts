/**
 * E2E: 산 지 2년이 안 된 농지는 그 전부터 경작했어도 영농상속공제에서 빠지고 사유를 알린다 (상증령 §16⑤1호)
 * 이력 「수정」 경로로 폼을 채운다.
 */
import { expect, test } from "@playwright/test";

const E = 100_000_000;
const FORM = {
  deathDate: "2025-06-01",
  heirs: [{ id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" }],
  estateItems: [
    {
      id: "f",
      category: "real_estate_land",
      name: "논",
      marketValue: 10 * E,
      farmingCategory: "farmland",
      farmingUseStartDate: "2015-03-01",
      farmingAcquisitionDate: "2024-04-01",
    },
    { id: "z", category: "cash", name: "현금", marketValue: 20 * E },
  ],
};

test("취득 2년 이내 농지 — 공제 0 · 주의 사항에 취득일 사유", async ({ page }) => {
  await page.addInitScript((f) => {
    if (!sessionStorage.getItem("farmAcqSeeded")) {
      sessionStorage.setItem("farmAcqSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, FORM);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("step-circle-4").click();
  await expect(page.getByTestId("farming-excluded-notes")).toContainText("취득일이 상속개시 2년 이내인 자산 1건 제외");
  await page.getByRole("button", { name: "계산하기", exact: true }).click();
  await expect(page.getByText(/취득일이 상속개시 2년 이내인 자산 1건 제외/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/조심2014중4319/).first()).toBeVisible();
});
