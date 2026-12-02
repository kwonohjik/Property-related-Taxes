import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 감자 §39의2 고가소각 — 의제배당(「소득세법」§17②1호) 과세분 차감(「상증법」§4의2③ · 상속증여세과-270).
 * 교재 계산사례 ②: 평가 2,000 · 대가 12,000 · 취득 10,000 · 액면 10,000 → (10,000 − 2,000) 과세.
 * 엔진 근거·경계: __tests__/tax-engine/gift-deemed/capital-decrease-high-deemed-dividend.anchor.test.ts
 */

async function openDetail(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-capital_decrease").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("7");
  await dialog.getByLabel("일", { exact: true }).fill("1");
  return dialog;
}

async function fillSingleHigh(page: Page, acquisition?: string) {
  const dialog = await openDetail(page);
  await dialog.getByTestId("cd-case-high").click();
  await dialog.getByLabel("감자주식 1주당 평가액", { exact: true }).fill("2000");
  await dialog.getByPlaceholder("소각 지급 1주당 금액 (원)").fill("12000");
  await dialog.getByPlaceholder("고가게이트 §29의2①2호 (평가액 < 액면가 한정)").fill("10000");
  if (acquisition != null) await dialog.getByTestId("cd-acquisition-price").fill(acquisition);
  await dialog.getByPlaceholder("해당 주주등 감자 주식수").fill("1000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test.describe("§39의2 고가소각 — 의제배당 과세분 차감", () => {
  test("단건 — 취득가액 10,000 → 의제배당 2,000 차감 · 8,000 × 1,000주 = 8,000,000", async ({ page }) => {
    await fillSingleHigh(page, "10000");
    await expect(page.getByTestId("deemed-result-value")).toContainText("8,000,000");
    await expect(page.getByTestId("deemed-result-value")).not.toContainText("10,000,000");
    await expect(page.getByText("1주당 의제배당 과세분 (차감)")).toBeVisible();
  });

  test("단건 — 취득가액 미입력 → 차감 없이 10,000,000 · 확인 필요 고지", async ({ page }) => {
    await fillSingleHigh(page);
    await expect(page.getByTestId("deemed-result-value")).toContainText("10,000,000");
    await expect(page.getByText(/미입력 — 의제배당.*확인 필요/)).toBeVisible();
  });

  test("주주표 — 갑(소각 · 취득 10,000) ← 을(특수관계) 6,000,000 · 의제배당 1,500,000 차감", async ({ page }) => {
    const dialog = await openDetail(page);
    await dialog.getByTestId("cd-mode-multi").click();
    await dialog.getByPlaceholder("할증 미적용(§53⑧3호)·§60 평가액").fill("2000");
    await dialog.getByPlaceholder("고가게이트 §29의2①2호 + 대주주 액면 3억 §28②").fill("10000");
    await dialog.getByPlaceholder("감자 전 발행주식총수").fill("5000");
    const rows = [
      { name: "갑", pre: "1000", redeemed: "1000", price: "12000", acq: "10000", group: "G" },
      { name: "을", pre: "3000", redeemed: "0", group: "G" },
      { name: "병", pre: "1000", redeemed: "0", group: "other" },
    ];
    for (let i = 0; i < rows.length; i++) await page.getByTestId("cd-sh-add").click();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const row = page.getByTestId(`cd-shareholder-row-${i}`);
      await page.getByTestId(`cd-sh-name-${i}`).fill(r.name);
      await row.getByPlaceholder("감자 전 보유 주식수").fill(r.pre);
      await row.getByPlaceholder("소각 주식수 (0이면 잔존주주)").fill(r.redeemed);
      if (r.price) await row.getByPlaceholder("소각 1주당 지급액").fill(r.price);
      if (r.acq) await page.getByTestId(`cd-sh-acq-${i}`).fill(r.acq);
      await page.getByTestId(`cd-sh-group-${i}`).fill(r.group);
    }
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const matrix = page.getByTestId("cd-multi-matrix");
    await expect(matrix).toContainText("을 6,000,000");
    await expect(matrix).not.toContainText("7,500,000");
    await expect(page.getByTestId("cd-multi-dividend-갑")).toContainText("1,500,000");
  });
});
