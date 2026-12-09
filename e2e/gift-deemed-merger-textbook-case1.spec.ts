/**
 * E2E: 교재 «합병에 따른 증여이익의 계산» 사례1 화면 출력 대조 — 「상증법」§38① · 「상증령」§28③1·④1·⑤
 *
 * A(합병법인) 200,000주 × 40,000 / B(피합병) 100,000주 × 30,000, 합병비율 1:1 → 합병 후 1주 36,666(단순평균액).
 * 주주표: A 갑 120,000·을 60,000·소액주주 20,000 / B 병 70,000·정 30,000.
 * 교재 답: 병 466,620,000(과세) · 정 199,980,000(3억 미만 → 제외). 증여자(A 주주)는 병 몫을 60%·30%·10%로 안분.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/merger-textbook-case1.anchor.test.ts
 */
import { test, expect, type Page } from "@playwright/test";

async function openMerger(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-merger").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("3");
  await dialog.getByLabel("일", { exact: true }).fill("15");
}

async function fillCase1Matrix(page: Page, byungShares = "70000", jungShares = "30000") {
  await page.getByText("다수 대주주·동일인 자기증여 입력").click();
  await page.getByTestId("mrg-over-price").fill("30000"); // 이익측 B 1주평가
  await page.getByTestId("mrg-under-price").fill("40000"); // 반대측 A 1주평가
  await page.getByTestId("mrg-post-total").fill("300000");
  await page.getByTestId("mrg-ex-numer").fill("1");
  await page.getByTestId("mrg-ex-denom").fill("1");
  for (const [i, [n, s]] of [["병", byungShares], ["정", jungShares]].entries()) {
    await page.getByTestId("mrg-over-add").click();
    await page.getByTestId(`mrg-over-name-${i}`).fill(n);
    await page.getByTestId(`mrg-over-shares-${i}`).fill(s);
  }
  for (const [i, [n, s]] of [["갑", "120000"], ["을", "60000"], ["소액주주", "20000"]].entries()) {
    await page.getByTestId("mrg-under-add").click();
    await page.getByTestId(`mrg-under-name-${i}`).fill(n);
    await page.getByTestId(`mrg-under-shares-${i}`).fill(s);
  }
}

test("교재 합병 사례1 — 병 466,620,000 과세 · 정 199,980,000 제외(3억 미만) · 합계 466,620,000", async ({ page }) => {
  test.setTimeout(90_000);
  await openMerger(page);
  await page.getByPlaceholder("합병 전 주식수").fill("100000"); // B 합병 전 주식수
  await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000"); // 1:1 교부
  await fillCase1Matrix(page);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("466,620,000", { timeout: 15_000 });
  const matrix = page.getByTestId("merger-matrix");
  const byung = matrix.getByRole("row").filter({ hasText: "병" });
  const jung = matrix.getByRole("row").filter({ hasText: "정" });
  await expect(byung).toContainText("466,620,000");
  await expect(byung).toContainText("과세");
  await expect(jung).toContainText("199,980,000");
  await expect(jung).toContainText("제외");
});

test("교재 합병 사례1 — 증여자 안분: 병 ← 갑 279,972,000 · 을 139,986,000 · 소액주주 46,662,000", async ({ page }) => {
  test.setTimeout(90_000);
  await openMerger(page);
  await page.getByPlaceholder("합병 전 주식수").fill("100000");
  await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000");
  await fillCase1Matrix(page);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  const matrix = page.getByTestId("merger-matrix");
  await expect(matrix).toContainText("갑 279,972,000");
  await expect(matrix).toContainText("을 139,986,000");
  await expect(matrix).toContainText("소액주주 46,662,000");
});

test("교재 합병 사례1 — 정 45,100주(300,636,600 ≥ 3억)면 정도 과세로 바뀐다 (경계 반증)", async ({ page }) => {
  test.setTimeout(90_000);
  await openMerger(page);
  await page.getByPlaceholder("합병 전 주식수").fill("100000");
  await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000");
  await fillCase1Matrix(page, "54900", "45100");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  const matrix = page.getByTestId("merger-matrix");
  const jung = matrix.getByRole("row").filter({ hasText: "정" });
  await expect(jung).toContainText("300,636,600");
  await expect(jung).toContainText("과세");
});
