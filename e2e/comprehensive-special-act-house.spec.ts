/**
 * 종부세 조특법 1세대 1주택 의제 — 인구감소지역 주택(§71의2②)·준공후미분양(§98의9②), 화면 → 본문 → 결과
 *
 * 기대 세액은 손계산(계획서 T-13 · `special-act-house.anchor.test.ts`). 요건 경계는 vitest가 맡고,
 * 여기서는 칸이 실제로 보이고 · 빠진 요건을 막고 · 본문에 실리고 · 결과에 근거 조문이 뜨는지 본다.
 */
import { test, expect, type Page } from "@playwright/test";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";
import { addHouse, closeHouseModal, expandHouseAdvanced, fillDateAndVerify, openHouseModal } from "./_helpers/tax-flow";

const E = 100_000_000;
const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();

async function fillSpecialHouse(page: Page, option: RegExp): Promise<void> {
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("금액 입력").first().fill(String(3 * E));
  await dialog.getByPlaceholder("0.00").first().fill("84");
  await dialog.locator('select:has(option[value="non_metro"])').first().selectOption("non_metro");
  await expandHouseAdvanced(page);
  await dialog.getByRole("switch", { name: /1세대 1주택 의제/ }).click();
  await dialog.getByRole("radio", { name: option }).check();
  await fillDateAndVerify(page, { year: "2024", month: "3", day: "1" }, { scope: dialog.locator('[data-testid^="special-act-acq-date-"]') });
}

/** 2단계에서 3·4단계를 지나 계산한다 */
async function calculate(page: Page): Promise<{ properties: Record<string, unknown>[] }> {
  await next(page);
  await next(page);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/calc/comprehensive") && r.request().method() === "POST", { timeout: 30_000 }),
    page.getByRole("button", { name: /계산하기/ }).click(),
  ]);
  expect(response.ok(), `계산 API ${response.status()}`).toBe(true);
  return response.request().postDataJSON();
}

test("2027 12억(거주)+3억 인구감소지역 → 공제 14억 · 248,946원, 지역을 고르지 않으면 막는다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.setFixedTime(new Date("2027-01-15T10:00:00+09:00"));
  await page.goto("/calc/comprehensive-tax");
  await selectAssessmentYear(page, 2027);
  await next(page);
  await openHouseModal(page, 0);
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("금액 입력").first().fill(String(12 * E));
  await dialog.getByRole("radio", { name: /^거주 과세기준일/ }).check();
  await closeHouseModal(page);

  await addHouse(page);
  await dialog.getByRole("radio", { name: /^거주하지 않음/ }).check();
  await fillSpecialHouse(page, /^인구감소지역 주택 \(조특법/);
  await dialog.locator('[data-testid^="special-act-std-price-"]').getByRole("textbox").fill(String(2.8 * E));
  await dialog.getByRole("switch", { name: /아래 요건을 모두 갖췄습니다/ }).click();
  await closeHouseModal(page);
  await next(page);
  await expect(page.getByText(/인구감소지역인지 인구감소관심지역인지 선택해야 합니다/)).toBeVisible();

  await openHouseModal(page, 1);
  await dialog.getByRole("radio", { name: /^인구감소지역 기준시가/ }).check();
  await closeHouseModal(page);
  const body = await calculate(page);
  expect(body.properties[1]).toMatchObject({
    section8para4Type: "population_decline_71_2",
    specialActAcquisitionDate: "2024-03-01",
    specialActAcquisitionStdPrice: 2.8 * E,
    specialActRegion: "decline",
    specialActDeclared: true,
  });
  await expect(page.getByText(/조세특례제한법 §71의2② 1세대1주택자 의제 · 거주 1,400,000,000/)).toBeVisible();
  await expect(page.getByText("248,946").first()).toBeVisible();
});

test("2026 12억+3억 준공후미분양 → 기본공제 12억, 근거 조문과 신청 안내", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/comprehensive-tax");
  await selectAssessmentYear(page, 2026);
  await next(page);
  await openHouseModal(page, 0);
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("금액 입력").first().fill(String(12 * E));
  await closeHouseModal(page);
  await addHouse(page);
  await fillSpecialHouse(page, /^준공후미분양주택 \(조특법/);
  await dialog.locator('[data-testid^="special-act-price-"]').getByRole("textbox").fill(String(5 * E));
  await dialog.getByRole("switch", { name: /아래 요건을 모두 갖췄습니다/ }).click();
  await closeHouseModal(page);
  const body = await calculate(page);
  expect(body.properties[1]).toMatchObject({ section8para4Type: "unsold_98_9", specialActAcquisitionPrice: 5 * E });
  await expect(page.getByText(/조세특례제한법 §98의9② 1세대1주택자 의제 1,200,000,000/)).toBeVisible();
  await expect(page.getByText(/9월 16일~30일에 관할 세무서장에게 신청/).first()).toBeVisible();
});
