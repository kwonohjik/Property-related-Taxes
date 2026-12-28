/**
 * 상속세 본 계산 입력 4건의 화면 동작 (상속공제 리뷰 N-32·N-33·N-59·N-100).
 */
import { test, expect, type Page } from "@playwright/test";
import {
  addHeir, addLandAsset, closeHeirEditModal, fillAndVerify, fillDateAndVerify, nextSteps,
} from "./_helpers/tax-flow";

async function start(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "10" });
}

async function toDeductionStep(page: Page) {
  await start(page);
  await addHeir(page, "heir", "spouse");
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await addLandAsset(page, { area: "1000", unitPrice: "1000000" }); // 10억
  await nextSteps(page, 3);
  await page.getByTestId("step4-group-deduction").getByRole("button").first().click();
}

test("N-33: 받을 수 있는 재산을 넘는 배우자 실제 상속액은 4단계에서 막고, 낮추면 진행", async ({ page }) => {
  test.setTimeout(120_000);
  await toDeductionStep(page);
  const spouse = page.getByLabel(/^배우자 실제 상속액/);
  await fillAndVerify(spouse, "1800000000");
  await page.getByRole("button", { name: /^다음|계산/ }).last().click();
  const message = page.getByText(/배우자가 받을 수 있는 재산 1,000,000,000원/);
  await expect(message).toBeVisible();
  // 사용자처럼 칸을 눌러 바로 새 금액을 친다 — 기존 값은 전체 선택돼 덮어써진다
  await page.getByRole("heading").first().click();
  await spouse.click();
  await expect
    .poll(() => spouse.evaluate((el: HTMLInputElement) => el.value.length > 0 && el.selectionEnd! - el.selectionStart! === el.value.length))
    .toBe(true);
  await spouse.pressSequentially("1000000000");
  await expect(spouse).toHaveValue("1000000000");
  await page.getByRole("button", { name: /^다음|계산/ }).last().click();
  await expect(message).toHaveCount(0);
});

test("N-59: 재산 카드 없는 순 금융재산 입력은 알리고, 지울 수 있다", async ({ page }) => {
  test.setTimeout(120_000);
  await toDeductionStep(page);
  const netFin = page.getByLabel(/^순 금융재산/);
  await fillAndVerify(netFin, "500000000");
  const notice = page.getByTestId("auto-suggest-no-source");
  await expect(notice).toContainText("500,000,000원");
  await notice.getByRole("button", { name: "입력값 지우기" }).click();
  await expect(netFin).toHaveValue("");
  await expect(notice).toHaveCount(0);
});

test("N-32 · N-100: 대습 배우자 안내가 뜨고, 한 그룹에 순위가 섞이면 1단계에서 막는다", async ({ page }) => {
  test.setTimeout(150_000);
  await start(page);
  await addHeir(page, "heir", "child");
  await addHeir(page, "substitute", undefined, { keepModalOpen: true });
  const dialog = page.getByRole("dialog", { name: "상속인 편집" });
  await dialog.getByRole("radio", { name: /사망한 자녀 \(1순위\)/ }).check();
  await expect(dialog.getByTestId(/^heir-substitute-spouse-death-only-/)).toBeVisible();
  await dialog.getByRole("radio", { name: /사망한 피대습자의 배우자/ }).check();
  await closeHeirEditModal(page);

  await addHeir(page, "substitute", undefined, { keepModalOpen: true });
  // 첫 그룹에 합류 → 순위가 복사된다. 그 뒤 순위만 바꾸면 섞인다
  await dialog.locator('input[type="radio"][name^="subst-group-"]').first().check();
  await dialog.getByRole("radio", { name: /피대습자의 직계비속/ }).check();
  await dialog.getByRole("radio", { name: /사망한 형제자매 \(3순위\)/ }).check();
  await closeHeirEditModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/원래 상속순위가 섞여 있습니다/)).toBeVisible();
});
