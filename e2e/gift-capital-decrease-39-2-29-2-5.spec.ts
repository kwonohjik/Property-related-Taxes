import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 집행기준 39의2-29의2-5 「감자에 따른 증여이익의 계산사례」 — 「상증법」§39의2①1호 저가소각(무상감자).
 * A사 2,000주(액면 5,000) · 감자주식 1주당 평가액 15,000 · 乙 500주 무상 감자 ·
 * 감자 전 甲 1,200주(60%) · 乙 500주 · 丙 300주 → 감자 후 甲 80% · 丙 20%.
 * 교재 답: 甲 6,000,000 · 丙 1,500,000.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/capital-decrease-39-2-29-2-5.anchor.test.ts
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

test.describe("집행기준 39의2-29의2-5 — 저가소각(무상감자)", () => {
  test("다주주 — 甲 6,000,000 · 丙 1,500,000 (모두 乙에게서) · 검증표 합계 증감 0", async ({ page }) => {
    const dialog = await openDetail(page);
    await dialog.getByTestId("cd-mode-multi").click();
    await dialog.getByPlaceholder("할증 미적용(§53⑧3호)·§60 평가액").fill("15000");
    await dialog.getByPlaceholder("고가게이트 §29의2①2호 + 대주주 액면 3억 §28②").fill("5000");
    await dialog.getByPlaceholder("감자 전 발행주식총수").fill("2000");

    const input = [
      ["甲", "1200", "0"],
      ["乙", "500", "500"],
      ["丙", "300", "0"],
    ] as const;
    for (let i = 0; i < input.length; i++) await page.getByTestId("cd-sh-add").click();
    for (const [i, [name, pre, redeemed]] of input.entries()) {
      const row = page.getByTestId(`cd-shareholder-row-${i}`);
      await page.getByTestId(`cd-sh-name-${i}`).fill(name);
      await row.getByPlaceholder("감자 전 보유 주식수").fill(pre);
      await row.getByPlaceholder("소각 주식수 (0이면 잔존주주)").fill(redeemed);
      if (redeemed !== "0") await row.getByPlaceholder("소각 1주당 지급액").fill("0");
      await page.getByTestId(`cd-sh-group-${i}`).fill("family");
    }
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const matrix = page.getByTestId("cd-multi-matrix").locator("tbody tr");
    await expect(matrix).toHaveCount(2);
    for (const [i, [name, split, total]] of (
      [
        ["甲", "乙 6,000,000", "6,000,000"],
        ["丙", "乙 1,500,000", "1,500,000"],
      ] as const
    ).entries()) {
      const cells = matrix.nth(i).locator("td");
      await expect(cells.nth(0)).toHaveText(name);
      await expect(cells.nth(1)).toContainText(split);
      await expect(cells.nth(2)).toHaveText(total);
      await expect(cells.nth(3)).toHaveText("○ 과세");
    }

    const verify = page.getByTestId("cd-multi-verification").locator("tbody tr");
    await expect(verify).toHaveCount(3);
    await expect(verify.nth(0).locator("td")).toHaveText(["甲", "18,000,000", "—", "24,000,000", "6,000,000"]);
    await expect(verify.nth(1).locator("td")).toHaveText(["乙", "7,500,000", "—", "0", "-7,500,000"]); // 무상감자 — 대가 0은 「—」로 표시
    await expect(verify.nth(2).locator("td")).toHaveText(["丙", "4,500,000", "—", "6,000,000", "1,500,000"]);
  });

  for (const [name, ratioPct, expected] of [
    ["甲", "80", "6,000,000"],
    ["丙", "20", "1,500,000"],
  ] as const) {
    test(`단건 저가소각 ${name} — 감자 후 지분 ${ratioPct}% → ${expected}`, async ({ page }) => {
      const dialog = await openDetail(page);
      await dialog.getByTestId("cd-mode-single").click();
      await dialog.getByTestId("cd-case-low").click();
      await dialog.getByLabel("감자주식 1주당 평가액", { exact: true }).fill("15000");
      await dialog.getByPlaceholder("소각 지급 1주당 금액 (원)").fill("0");
      await dialog.getByPlaceholder("총감자 주식수").fill("500");
      // FieldCard가 입력 칸과 label을 htmlFor로 잇지 않아 라벨 뒤 첫 input으로 잡는다(probe로 확인)
      await dialog.locator("label", { hasText: "대주주등 감자후 지분비율" }).locator("xpath=following::input[1]").fill(ratioPct);
      await dialog.getByPlaceholder("대주주등 특수관계인 감자 주식수").fill("500");
      await page.getByTestId("deemed-detail-confirm").click();
      await page.getByTestId("deemed-calc-btn").click();
      await expect(page.getByTestId("deemed-result-value")).toHaveText(expected);
    });
  }
});
