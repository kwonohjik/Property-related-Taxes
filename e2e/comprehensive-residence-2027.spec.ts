import { test, expect, type Page } from "@playwright/test";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";
import { addHouse, closeHouseModal, openHouseModal } from "./_helpers/tax-flow";

/**
 * 종합부동산세 2027 귀속 — 거주 여부에 따른 기본공제·납세의무 기준 (법률 제22153호 §7①·§8①).
 * 기대 세액은 docs/00-pm/comprehensive-2027-amendment.plan.md §7.1 손계산.
 * 연도 목록은 화면 시계로 만들어지므로 2027년으로 고정한다.
 */
const E = 100_000_000;

async function start(page: Page, year: number): Promise<void> {
  await page.clock.setFixedTime(new Date("2027-01-15T10:00:00+09:00"));
  await page.goto("/calc/comprehensive-tax");
  await selectAssessmentYear(page, year);
}
const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();

/** value가 null이면 이미 넣은 공시가격을 그대로 둔다 */
async function fillHouse(page: Page, value: number | null, residence?: "거주" | "거주하지 않음"): Promise<void> {
  const dialog = page.getByRole("dialog");
  if (value !== null) await dialog.getByPlaceholder("금액 입력").first().fill(String(value));
  if (residence) await dialog.getByRole("radio", { name: residence === "거주" ? /^거주 과세기준일/ : /^거주하지 않음/ }).check();
}

/** 3·4단계를 지나 계산하고 요청 본문을 돌려준다 */
async function calculate(page: Page): Promise<{ properties: Record<string, unknown>[] } & Record<string, unknown>> {
  await next(page);
  await next(page);
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("/api/calc/comprehensive") && r.method() === "POST"),
    page.getByRole("button", { name: /계산하기/ }).click(),
  ]);
  return request.postDataJSON();
}

test.describe("종부세 2027 거주 여부", () => {
  test("2주택 중 한 채 거주 → 공제 6.5억 · 7,391,576원, 미응답이면 막는다", async ({ page }) => {
    test.setTimeout(90_000);
    await start(page, 2027);
    await next(page);
    await openHouseModal(page, 0);
    await fillHouse(page, 10 * E);
    await closeHouseModal(page);
    await next(page);
    await expect(page.getByText(/현재 이 주택에 거주하는지 선택하세요/)).toBeVisible();

    await openHouseModal(page, 0);
    await fillHouse(page, null, "거주");
    await closeHouseModal(page);
    await addHouse(page);
    await fillHouse(page, 10 * E, "거주하지 않음");
    await closeHouseModal(page);
    const body = await calculate(page);
    expect(body.properties.map((p) => p.residenceStatus)).toEqual(["resident", "non_resident"]);
    await expect(page.getByText(/일반 · 거주주택 비율 650,000,000/)).toBeVisible();
    await expect(page.getByText("7,391,576").first()).toBeVisible();
  });

  test("비거주 1주택 13억 → 납세의무 기준 14억 이하로 0원", async ({ page }) => {
    test.setTimeout(90_000);
    await start(page, 2027);
    await page.getByRole("switch", { name: /1세대 1주택자/ }).first().click();
    await next(page);
    // 거주기간 미응답이면 1단계에서 막는다 (§9⑧)
    await expect(page.getByText(/거주한 기간\(만 연수\)을 입력하세요/)).toBeVisible();
    await page.getByLabel(/거주한 기간/).fill("0");
    await next(page);
    await openHouseModal(page, 0);
    await fillHouse(page, 13 * E, "거주하지 않음");
    await closeHouseModal(page);
    await calculate(page);
    await expect(page.getByText(/납세의무 기준 1,400,000,000.* 이하/).first()).toBeVisible();
  });

  test("1주택 50억·70세·10년 거주 → 세액공제 한도 800만원, 20,702,400원", async ({ page }) => {
    test.setTimeout(90_000);
    await start(page, 2027);
    await page.getByRole("switch", { name: /1세대 1주택자/ }).first().click();
    for (const [i, date] of [{ year: "1957", month: "3", day: "1" }, { year: "2017", month: "3", day: "1" }].entries()) {
      await page.getByLabel("연도", { exact: true }).nth(i).fill(date.year);
      await page.getByLabel("월").nth(i).fill(date.month);
      await page.getByLabel("일").nth(i).fill(date.day);
    }
    await page.getByLabel(/거주한 기간/).fill("10");
    await next(page);
    await openHouseModal(page, 0);
    await fillHouse(page, 50 * E, "거주");
    await closeHouseModal(page);
    const body = await calculate(page);
    expect(body.oneHouseResidenceYears).toBe(10);
    await expect(page.getByTestId("one-house-credit-cap").first()).toContainText("20,201,600");
    await expect(page.getByText("20,702,400").first()).toBeVisible();
  });

  test("부부 공동명의 각자 납부 24억·50% 비거주 → 본인 1,429,056원", async ({ page }) => {
    test.setTimeout(90_000);
    await start(page, 2027);
    await page.getByRole("switch", { name: /각자 납부/ }).click();
    await next(page);
    await openHouseModal(page, 0);
    await fillHouse(page, 24 * E, "거주하지 않음");
    // DecimalInput nth(0) = 지분율(%) (comprehensive-ownership-ratio.spec.ts와 같은 순서)
    await page.getByRole("dialog").locator('input[inputmode="decimal"]').nth(0).fill("50");
    await closeHouseModal(page);
    const body = await calculate(page);
    expect(body.isSpouseJointSeparate).toBe(true);
    await expect(page.getByText("1,429,056").first()).toBeVisible();
  });

  test("대조: 2026은 거주를 묻지 않고 종전 공제 9억 · 3,426,370원", async ({ page }) => {
    test.setTimeout(90_000);
    await start(page, 2026);
    await expect(page.getByRole("switch", { name: /각자 납부/ })).toHaveCount(0);
    await next(page);
    await openHouseModal(page, 0);
    await expect(page.getByText("과세기준일(6월 1일) 현재 거주")).toHaveCount(0);
    await fillHouse(page, 10 * E);
    await closeHouseModal(page);
    await addHouse(page);
    await fillHouse(page, 10 * E);
    await closeHouseModal(page);
    const body = await calculate(page);
    expect(body.properties[0]).not.toHaveProperty("residenceStatus");
    await expect(page.getByText("3,426,370").first()).toBeVisible();
  });
});
