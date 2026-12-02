import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 교재 [감자에 따른 이익의 증여 계산사례 2] 고가소각 — 「상증법」§39의2①2호.
 * gift-capital-decrease-multi.spec.ts 「사례2」는 표 전체 부분 일치라 정의 합계 60,000,000이
 * 병의 「을 60,000,000」만으로도 통과한다. 여기는 행·칸 단위로 고정하고, 검증표와 단건 경로를 더한다.
 * 손계산·근거: __tests__/tax-engine/gift-deemed/capital-decrease-textbook-case2.anchor.test.ts
 */

async function openDetail(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_decrease").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("4");
  await dialog.getByLabel("일", { exact: true }).fill("1");
  return dialog;
}

test.describe("교재 감자 사례2 — 시가보다 높은 감자대가", () => {
  test("다주주 — 수증자 표 행별 분할·합계와 감자 전·후 검증표 4행", async ({ page }) => {
    const dialog = await openDetail(page);
    await dialog.getByTestId("cd-mode-multi").click();
    await dialog.getByPlaceholder("할증 미적용(§53⑧3호)·§60 평가액").fill("6000");
    await dialog.getByPlaceholder("고가게이트 §29의2①2호 + 대주주 액면 3억 §28②").fill("10000");
    await dialog.getByPlaceholder("감자 전 발행주식총수").fill("200000");

    const input = [
      ["갑", "80000", "0"],
      ["을", "40000", "0"],
      ["병", "60000", "60000"],
      ["정", "20000", "20000"],
    ] as const;
    for (let i = 0; i < input.length; i++) await page.getByTestId("cd-sh-add").click();
    for (const [i, [name, pre, redeemed]] of input.entries()) {
      const row = page.getByTestId(`cd-shareholder-row-${i}`);
      await page.getByTestId(`cd-sh-name-${i}`).fill(name);
      await row.getByPlaceholder("감자 전 보유 주식수").fill(pre);
      await row.getByPlaceholder("소각 주식수 (0이면 잔존주주)").fill(redeemed);
      if (redeemed !== "0") await row.getByPlaceholder("소각 1주당 지급액").fill("9000");
      await page.getByTestId(`cd-sh-group-${i}`).fill("family");
    }
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const matrix = page.getByTestId("cd-multi-matrix").locator("tbody tr");
    await expect(matrix).toHaveCount(2);
    for (const [i, [name, split, total]] of (
      [
        ["병", "갑 120,000,000 · 을 60,000,000", "180,000,000"],
        ["정", "갑 40,000,000 · 을 20,000,000", "60,000,000"],
      ] as const
    ).entries()) {
      const cells = matrix.nth(i).locator("td");
      await expect(cells.nth(0)).toHaveText(name);
      await expect(cells.nth(1)).toContainText(split);
      await expect(cells.nth(2)).toHaveText(total);
      await expect(cells.nth(3)).toHaveText("○ 과세");
    }

    const verify = page.getByTestId("cd-multi-verification").locator("tbody tr");
    await expect(verify).toHaveCount(4);
    await expect(verify.nth(0).locator("td")).toHaveText(["갑", "480,000,000", "—", "320,000,000", "-160,000,000"]);
    await expect(verify.nth(1).locator("td")).toHaveText(["을", "240,000,000", "—", "160,000,000", "-80,000,000"]);
    await expect(verify.nth(2).locator("td")).toHaveText(["병", "360,000,000", "540,000,000", "0", "180,000,000"]);
    await expect(verify.nth(3).locator("td")).toHaveText(["정", "120,000,000", "180,000,000", "0", "60,000,000"]);
  });

  for (const [name, shares, expected] of [
    ["병", "60000", "180,000,000"],
    ["정", "20000", "60,000,000"],
  ] as const) {
    test(`단건 고가소각 ${name} → ${expected}`, async ({ page }) => {
      const dialog = await openDetail(page);
      await dialog.getByTestId("cd-mode-single").click();
      await dialog.getByTestId("cd-case-high").click();
      await dialog.getByLabel("감자주식 1주당 평가액", { exact: true }).fill("6000");
      await dialog.getByPlaceholder("소각 지급 1주당 금액 (원)").fill("9000");
      await dialog.getByPlaceholder("고가게이트 §29의2①2호 (평가액 < 액면가 한정)").fill("10000");
      await dialog.getByPlaceholder("해당 주주등 감자 주식수").fill(shares);
      await page.getByTestId("deemed-detail-confirm").click();
      await page.getByTestId("deemed-calc-btn").click();
      await expect(page.getByTestId("deemed-result-value")).toHaveText(expected);
    });
  }
});
