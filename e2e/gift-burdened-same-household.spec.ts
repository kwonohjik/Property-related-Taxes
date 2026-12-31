/**
 * E2E: 증여세 부담부증여 — 받는 사람이 증여자와 같은 세대면 일시적 2주택 비과세를 적용하지 않는다(2026-12-30 화면 조사 1번) ·
 * 배우자에게 증여받은 자산의 이월과세 차단(2번) · 입력 단계 날짜 검증(5번). 양도세 API는 모킹하지 않는다.
 * 세액은 `__tests__/api/donee-same-household-155.route.anchor.test.ts`가 고정한다.
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { addApartmentWithDebt, enableBurdenedTransferToggle, fillApartmentTransferInfo } from "./_helpers/gift-burdened-transfer";

type Page = Parameters<typeof fillDateAndVerify>[0];
const NOT_APPLIED = /수증자가 증여자와 같은 세대라 일시적 2주택/;

async function seed(page: Page) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2024", month: "5", day: "1" });
  await page.locator("select").first().selectOption({ index: 1 });
  await page.getByRole("button", { name: /^다음/ }).click();
  const dialog = await addApartmentWithDebt(page);
  await enableBurdenedTransferToggle(dialog);
  await fillApartmentTransferInfo(dialog); // 취득 2010-03-15 · 거주 120개월
  return dialog;
}

async function twoHouses(dialog: Awaited<ReturnType<typeof seed>>, newYear: string) {
  const count = dialog.getByTestId("bg-transfer-house-count");
  await count.fill("2");
  await expect(count).toHaveValue("2");
  const newDate = dialog
    .getByText("신규 주택 취득일", { exact: true })
    .locator("xpath=ancestor::div[.//input[@aria-label='연도']][1]");
  await newDate.getByRole("textbox", { name: "연도" }).fill(newYear);
  await newDate.getByRole("textbox", { name: "월" }).fill("1");
  await newDate.getByRole("textbox", { name: "일" }).fill("2");
  await expect(newDate.getByRole("textbox", { name: "연도" })).toHaveValue(newYear);
}

const closeDialog = async (page: Page) => {
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
};

test("[BSH-1] 답이 없으면 막고, 같은 세대로 답하면 과세 + 결과 화면에 이유", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await seed(page);
  await twoHouses(dialog, "2023");
  await closeDialog(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/받는 사람이 증여자와 같은 세대인지 선택하세요/).first()).toBeVisible();

  await page.getByRole("button", { name: /편집/ }).first().click();
  await page.getByTestId("donee-same-household").getByText("같은 세대", { exact: true }).click();
  await closeDialog(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
  const transfer = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const res = await transfer;
  expect((res.request().postDataJSON() as { burdenedGiftInfo: { doneeSameHousehold?: boolean } }).burdenedGiftInfo.doneeSameHousehold).toBe(true);
  expect(((await res.json()) as { data: { result: { isExempt: boolean } } }).data.result.isExempt).toBe(false);
  await expect(page.getByText(NOT_APPLIED).first()).toBeVisible();
});

test("[BSH-2] 신규 주택 취득일이 증여일 뒤면 입력 단계에서 막는다 · 배우자에게 받은 자산은 계산기로 안내한다", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await seed(page);
  await twoHouses(dialog, "2025");
  await dialog.getByTestId("donee-same-household").getByText("별도세대", { exact: true }).click();
  await closeDialog(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/신규 주택 취득일\(2025-01-02\)은 증여일\(2024-05-01\)보다 이전이어야/).first()).toBeVisible();

  await page.getByRole("button", { name: /편집/ }).first().click();
  const acqYear = page.getByTestId("bg-transfer-acq-date").getByRole("textbox", { name: "연도" });
  await acqYear.fill("2023");
  await expect(acqYear).toHaveValue("2023");
  await page.getByTestId("bg-transfer-received-by-gift").getByRole("switch").first().click();
  await page.getByTestId("bg-transfer-received-gift-from").getByText("배우자", { exact: true }).click();
  await expect(page.getByTestId("bg-transfer-carryover-block")).toContainText("양도소득세 계산기");
});
