import { test, expect, type Page } from "@playwright/test";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";
import { openHouseModal, closeHouseModal } from "./_helpers/tax-flow";

/**
 * 종합부동산세 — 직전연도 재산세상당액 §111의2 1세대 1주택 특례세율 표시 E2E
 *
 * 2022 귀속 1세대1주택(15억·67세·'12.1.1 취득) + 직전 공시 8.8억(1세대1주택):
 *   직전 과표 5.28억 → 특례 0.35% − 630,000 = 1,218,000 (표준세율이면 1,482,000).
 * 별지 제35호서식 부표 ⑦ 칸 = 1,218,000 + 각주(comp-b5sub-note-special-rate).
 * 대조: 직전 9.5억(9억 초과) → 표준세율, 각주 없음.
 *
 * worktree: E2E_PORT=3178 npx playwright test e2e/comprehensive-prior-special-rate.spec.ts
 */

const PAGE = "/calc/comprehensive-tax";

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function calcAndWait(page: Page): Promise<void> {
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/comprehensive") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 ${resp.status()}`).toBe(true);
}

/** Step1(2022·1세대1주택·67세·장기보유) → Step2 당해 공시 15억 → 직전연도 자동계산 + 직전 공시 입력 → 계산 */
async function runCase(page: Page, priorValue: string): Promise<void> {
  await page.goto(PAGE);
  // hydration 대기 — React 키가 붙기 전 클릭·fill은 조용히 유실된다(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[role="switch"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await selectAssessmentYear(page, 2022);
  await page.getByRole("switch").first().click();
  await page.getByLabel("연도", { exact: true }).first().fill("1955");
  await page.getByLabel("월").first().fill("3");
  await page.getByLabel("일").first().fill("1");
  await page.getByLabel("연도", { exact: true }).nth(1).fill("2012");
  await page.getByLabel("월").nth(1).fill("1");
  await page.getByLabel("일").nth(1).fill("1");
  await clickNext(page); // → Step2
  await openHouseModal(page, 0);
  await page.getByPlaceholder("금액 입력").first().fill("1500000000");
  await page.getByPlaceholder("0.00").first().fill("168");
  await closeHouseModal(page);

  await page.getByTestId("cap-mode-auto").click();
  await openHouseModal(page, 0);
  await page.getByLabel("직전연도 공시가격").first().fill(priorValue);
  await closeHouseModal(page);
  // 공통설정 switch: [0]당해 조정2주택(2022<2023) [1]직전 1세대1주택
  await page.getByRole("switch").nth(1).click();
  // 토글 안내 — 직전연도(2021)가 특례 연도 범위 안이면 특례세율 한 줄이 보인다
  await expect(page.getByText(/직전연도 재산세상당액에 특례세율\(지방세법 §111의2\)을 적용합니다/)).toBeVisible();
  await clickNext(page); // → Step3
  await clickNext(page); // → Step4
  await calcAndWait(page);
  await page.getByRole("button", { name: /신고서 서식/ }).click();
}

test.describe("종합부동산세 — 직전연도 재산세상당액 특례세율(§111의2) 표시", () => {
  test("직전 8.8억(9억 이하) → 부표 ⑦ 1,218,000 + 각주 · 산출근거 카드 특례세율 행", async ({ page }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    await runCase(page, "880000000");

    await expect(page.locator('[data-besshi-cell="comp-b5sub-⑦-housing"]')).toContainText("1,218,000");
    await expect(page.getByTestId("comp-b5sub-note-special-rate")).toContainText("특례세율(지방세법 §111의2)이 적용되었습니다");
    // ⑨ 총표준세율 재산세액은 표준세율 그대로
    await expect(page.locator('[data-besshi-cell="comp-b5sub-⑨-housing"]')).toContainText("1,482,000");

    const card = page.getByTestId("housing-payable-calc");
    await card.scrollIntoViewIfNeeded();
    await card.getByRole("button", { name: /종합부동산세 납부할 세액 산출 근거/ }).click();
    await expect(page.getByTestId("payable-step5-na-1")).toBeVisible();
    await expect(card).toContainText("특례세율 0.35% − 630,000원 = 1,218,000원");
    await expect(card).toContainText("1세대 1주택 특례세율 재산세액 — 지방세법 §111의2");

    expect(consoleErrors, `콘솔 에러: ${consoleErrors.join("\n")}`).toEqual([]);
  });

  test("직전 9.5억(9억 초과) → 표준세율 · 각주 없음", async ({ page }) => {
    test.setTimeout(120_000);
    await runCase(page, "950000000");

    await expect(page.locator('[data-besshi-cell="comp-b5sub-⑦-housing"]')).toBeVisible();
    await expect(page.getByTestId("comp-b5sub-note-special-rate")).toHaveCount(0);
  });
});
