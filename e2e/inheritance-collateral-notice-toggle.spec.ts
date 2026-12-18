/**
 * E2E: 담보채무 안내 — §14 자동 공제 토글 ON이면 결과 화면 재산 평가 내역에 「부채 명세(§14)에 입력해야 공제」가 없다
 * (2026-12-18 실측 결함: ON인데도 이 안내가 나와 그대로 따르면 같은 채무가 두 번 공제됐다).
 *
 * 정책: feedback_browser_verify_with_playwright — 이 spec 통과로 브라우저 확인을 갈음한다.
 *
 *  CN-1: 토글 ON → 안내 0건 (재산 평가 내역을 펼쳐 확인)
 *  CN-2: 토글 OFF(기본) → 안내 1건 (짝)
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillDateAndVerify, nextSteps, calcAndWaitResult } from "./_helpers/tax-flow";

const NOTICE = /부채 명세\(§14\)에 입력해야 과세가액에서 공제됩니다/;

async function toResult(page: Page, toggleOn: boolean) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2023", month: "3", day: "10" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: /토지/ }).first().click();

  await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
  await page.getByPlaceholder("면적 입력").fill("200");
  await page.getByPlaceholder("공시지가 단가").fill("1000000");
  await page.getByRole("switch", { name: /담보·임대/ }).click();
  await page
    .getByText("저당권 등에 의해 담보된 채권액", { exact: true })
    .locator("xpath=ancestor::div[@data-slot='field-card']//input")
    .fill("50000000");
  if (toggleOn) {
    const sw = page.getByRole("switch", { name: /§14 부채로 자동 공제/ });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
  }
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();

  await nextSteps(page, 3);
  await calcAndWaitResult(page);
  await page.getByRole("button", { name: /재산 평가 내역/ }).click();
}

test("CN-1: 토글 ON → 결과 재산 평가 내역에 §14 입력 안내 없음", async ({ page }) => {
  test.setTimeout(120_000);
  await toResult(page, true);
  await expect(page.getByText(NOTICE)).toHaveCount(0);
});

test("CN-2: 토글 OFF → 안내 있음(짝)", async ({ page }) => {
  test.setTimeout(120_000);
  await toResult(page, false);
  await expect(page.getByText(NOTICE)).toHaveCount(1);
  await expect(page.getByText(NOTICE)).toBeVisible();
});
