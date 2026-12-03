import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 교재 계산사례 「고가 발행 실권주를 실권처리하는 경우」 — 「상증법」§39①2호 나목 · 「상증령」§29②4호.
 * 병 225,000,000(갑 187,500,000 · 을 37,500,000) · 소액주주 특수관계 없음 → 0 · 교재 「4. 검증내역」 표 전 칸 · 단건 입력 경로.
 * 손계산·근거: __tests__/tax-engine/gift-deemed/capital-increase-textbook-case5.anchor.test.ts
 */

async function openType(page: Page, type: "capital_increase" | "capital_increase_allocation") {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId(`deemed-type-${type}`).click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").first().fill("2025");
  await dialog.getByLabel("월").first().fill("7");
  await dialog.getByLabel("일", { exact: true }).first().fill("1");
}

async function fillRow(page: Page, idx: number, name: string, pre: string, subscribed: string) {
  const row = page.getByTestId(`ci-alloc-row-${idx}`);
  await page.getByTestId(`ci-alloc-name-${idx}`).fill(name);
  await row.getByPlaceholder("증자 전 보유 주식수").fill(pre);
  await row.getByPlaceholder("균등 배정 신주수").fill(pre); // 100% 증자라 당초배정 = 증자 전 보유
  await row.getByPlaceholder("실제 인수 신주수").fill(subscribed);
  await row.getByPlaceholder("재배정/제3자/초과 신주수").fill("0"); // 실권처리 — 재배정 없음
}

test.describe("교재 사례 — 고가 증자 · 실권주 실권처리", () => {
  test("cap-table — 병 225,000,000(갑·을 분할) · 소액주주 0 · 검증내역 표 4칸", async ({ page }) => {
    await openType(page, "capital_increase_allocation");
    await page.getByTestId("ci-alloc-direction-high").click();
    await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
    await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("30000");
    await page.getByTestId("ci-alloc-add-row").click();
    await page.getByTestId("ci-alloc-add-row").click();

    await fillRow(page, 0, "갑", "50000", "50000");
    await fillRow(page, 1, "을", "10000", "10000");
    await fillRow(page, 2, "병", "30000", "0");
    await fillRow(page, 3, "소액주주", "10000", "0");
    for (const id of ["2-sh-1", "2-sh-2"]) await page.getByTestId(`ci-alloc-related-${id}`).click(); // 병 ↔ 갑·을만

    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByTestId("ci-alloc-total-sh-3")).toHaveText("225,000,000");
    await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-1")).toHaveText("187,500,000");
    await expect(page.getByTestId("ci-alloc-split-value-sh-3-sh-2")).toHaveText("37,500,000");
    await expect(page.getByTestId("ci-alloc-total-sh-4")).toHaveText("0");

    const rows = page.getByTestId("ci-alloc-reconciliation").locator("tbody tr");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0).locator("td")).toHaveText(["갑", "500,000,000", "1,500,000,000", "1,750,000,000", "-250,000,000"]);
    await expect(rows.nth(1).locator("td")).toHaveText(["을", "100,000,000", "300,000,000", "350,000,000", "-50,000,000"]);
    await expect(rows.nth(2).locator("td")).toHaveText(["병", "300,000,000", "0", "525,000,000", "225,000,000"]);
    await expect(rows.nth(3).locator("td")).toHaveText(["소액주주", "100,000,000", "0", "175,000,000", "75,000,000"]);
  });

  // [포기자 본인의 실권주수, 특수관계인이 인수한 신주수, 기대값]
  for (const [label, forfeited, related, expected] of [
    ["병 ← 갑(부)", "30000", "50000", "187,500,000"],
    ["병 ← 을(모)", "30000", "10000", "37,500,000"],
    ["병 합산", "30000", "60000", "225,000,000"],
  ] as const) {
    test(`단건 나목 ${label} → ${expected}`, async ({ page }) => {
      await openType(page, "capital_increase");
      await page.getByTestId("ci-direction-high").click();
      await page.getByTestId("ci-subtype-no_realloc").click();
      await page.getByLabel("증자 전 1주당 평가가액", { exact: true }).fill("10000");
      await page.getByPlaceholder("증자 전 발행주식총수").fill("100000");
      await page.getByLabel("신주 1주당 인수가액", { exact: true }).fill("30000");
      await page.getByPlaceholder("증자 주식수").fill("60000"); // 실제 증가분 — 발행예정 100,000이 아니다
      await page.getByPlaceholder("포기한 주주의 실권주수", { exact: true }).fill(forfeited);
      await page.getByPlaceholder("특수관계인이 인수한 신주수").fill(related);
      await page.getByPlaceholder("분모 신주수").fill("100000"); // 균등 증자 시 증자주식 총수

      // 나목 입력 함정 3곳 안내(증자 주식수=실제 증가분 · 포기자 본인 실권주수 · 분모=균등 증자 총수)
      const dialog = page.getByTestId("deemed-detail-dialog");
      await expect(dialog.getByText(/발행 예정 주식수와 다릅니다/)).toBeVisible();
      await expect(dialog.getByText(/본인의 실권주수입니다\. 포기된 실권주 전체 수가 아닙니다/)).toBeVisible();
      await expect(dialog.getByText(/균등하게 증자했다면 발행됐을 증자 주식총수/)).toBeVisible();

      await page.getByTestId("deemed-detail-confirm").click();
      await page.getByTestId("deemed-calc-btn").click();

      // 정확 일치 — 부분 일치는 "25,000,000" ⊂ "225,000,000"류 구별력이 없다
      await expect(page.getByTestId("deemed-result-value")).toHaveText(expected);
    });
  }
});
