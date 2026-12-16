/**
 * 종부세 세율 적용 주택 수 제외 (령 §4의3③3호 바목1) 소형 신축 · 집행기준 9-4의3-7 ⑦) — 화면 → 본문 → 엔진
 *
 * 2026 귀속 3주택(15억·12억 수도권 + 3억 수도권 밖)에서 세 번째를 소형 신축으로 지정하면 세율 주택 수가 2가 되어
 * 3주택 중과가 풀린다. 엔진 수치는 vitest anchor(`comprehensive-house-count-corp-era.anchor.test.ts`)가 고정한다 —
 * 여기서는 칸이 실제로 보이고, 요건 칸이 본문에 실리고, 결과에 주택 수 제외 안내가 뜨는지 본다.
 */
import { test, expect, type Page } from "@playwright/test";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";
import { openHouseModal, addHouse, closeHouseModal, expandHouseAdvanced, fillDateAndVerify } from "./_helpers/tax-flow";

const PAGE = "/calc/comprehensive-tax";

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^다음/ }).click();
}

test("RC-E2E-1: 2026 3주택 — 소형 신축 지정 → 본문 전송 · 주택 수 제외 안내 · 3주택 중과 없음", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(PAGE);
  await selectAssessmentYear(page, 2026);
  await clickNext(page);

  await openHouseModal(page, 0);
  await page.getByPlaceholder("금액 입력").first().fill("1500000000");
  await page.getByPlaceholder("0.00").first().fill("84");
  await closeHouseModal(page);

  await addHouse(page);
  await page.getByPlaceholder("금액 입력").first().fill("1200000000");
  await page.getByPlaceholder("0.00").first().fill("84");
  await closeHouseModal(page);

  await addHouse(page);
  const dialog = page.getByRole("dialog");
  await page.getByPlaceholder("금액 입력").first().fill("300000000");
  await page.getByPlaceholder("0.00").first().fill("59");
  await dialog.locator('select:has(option[value="non_metro"])').first().selectOption("non_metro");
  await expandHouseAdvanced(page);
  await dialog.getByRole("switch", { name: /세율 적용 주택 수 제외/ }).click();
  await expect(dialog.getByRole("radio", { name: /소형 신축주택/ })).toBeChecked();
  await fillDateAndVerify(page, { year: "2024", month: "5", day: "1" }, { scope: dialog.locator('[data-testid^="rate-count-acq-date-"]') });
  await dialog.locator('[data-testid^="rate-count-acq-price-"]').getByRole("textbox").fill("280000000");
  await fillDateAndVerify(page, { year: "2024", month: "4", day: "1" }, { scope: dialog.locator('[data-testid^="rate-count-completion-date-"]') });
  await dialog.getByRole("switch", { name: /아래 요건을 모두 갖췄습니다/ }).click();
  await closeHouseModal(page);

  await clickNext(page);
  await clickNext(page);
  const response = page.waitForResponse((r) => r.url().includes("/api/calc/comprehensive") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const res = await response;
  expect(res.ok(), `계산 API ${res.status()}`).toBe(true);
  const body = res.request().postDataJSON() as { properties: Record<string, unknown>[] };
  expect(body.properties[2]).toMatchObject({
    rateCountExclusionType: "small_new_build",
    rateCountAcquisitionDate: "2024-05-01",
    rateCountAcquisitionPrice: 280_000_000,
    rateCountCompletionDate: "2024-04-01",
    rateCountDeclared: true,
  });

  await expect(page.getByText(/세율 적용 주택 수에서 1채를 뺐습니다/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/3주택 이상 중과세율 적용/)).toHaveCount(0);
});
