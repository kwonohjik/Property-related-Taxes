/**
 * E2E: 교재(회계사 25 · 문제 16 «증여예시 (3)») 화면 출력 대조 — 「상증법」§37 부동산 무상사용 · §79②1호 경정청구
 *
 * 사례: 2026.1.1.~6.30. 을이 부친 갑의 토지(시가 20억)를 무상사용 → 2026.7.1. 갑이 병에게 양도(무상사용 종료).
 * 교재 해답(연금현가계수 3.7907): 증여재산가액 151,628,000 · 산출세액 10,325,600 · 경정청구대상금액 9,293,040(= × 54/60)
 *
 * ⚠️ 엔진은 시행규칙 §10③ 산식 그대로 정확한 현가합(Σ 1/1.1ⁿ)을 쓰므로 증여재산가액이 151,631,469(교재와 3,469원 차이 — 계수 반올림),
 *    산출세액 10,326,293이다. 그래서
 *    ① 증여재산가액·② 증여세 산출세액은 엔진 값으로, ③ 경정청구는 «당초 산출세액» 칸에 교재 값(10,325,600)을 넣어 교재 9,293,040과 원 단위로 대조한다.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/free-realestate-textbook-q16.anchor.test.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, calcAndWaitResult } from "./_helpers/tax-flow";

async function openFreeUse(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-free_realestate").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await expect(dialog).toBeVisible();
  // 무상사용 개시일 = 증여일 2026-01-01
  await dialog.getByLabel("연도").fill("2026");
  await dialog.getByLabel("월").fill("1");
  await dialog.getByLabel("일", { exact: true }).fill("1");
  await page.getByLabel("부동산 가액", { exact: true }).fill("2000000000");
}

async function fillWrapDate(page: Page, wrapTestId: string, y: string, m: string, d: string) {
  const w = page.getByTestId(wrapTestId);
  await w.getByLabel("연도").fill(y);
  await w.getByLabel("월").fill(m);
  await w.getByLabel("일", { exact: true }).fill(d);
}

test("교재 문제16 — 증여재산가액: 연간 이익 40,000,000 · 5년 현가합 151,631,469 (≥ 1억 과세)", async ({ page }) => {
  test.setTimeout(90_000);
  await openFreeUse(page);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("151,631,469", { timeout: 15_000 });
  await expect(page.getByRole("row", { name: /연간 무상사용이익.*40,000,000/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /5년 현가합.*151,631,469/ })).toBeVisible();
});

test("교재 문제16 — 증여세 산출세액: 증여재산가액 이관 → 공제 5천만 → 과세표준 101,631,469 · 산출세액 10,326,293", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openFreeUse(page);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  await expect(page.getByTestId("deemed-result-value")).toContainText("151,631,469", { timeout: 15_000 });

  // 증여세 계산기 — 수증자 을의 증여자는 부(갑)
  await page.getByText("이 금액으로 증여세 계산하기").click();
  await page.waitForURL(/gift-tax/, { timeout: 20_000 });
  await fillDateAndVerify(page, { year: "2026", month: "1", day: "1" });
  await page.locator("select").first().selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산 (이관된 무상사용 이익)
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
  await calcAndWaitResult(page, { taxType: "gift" });

  for (const [no, amountText] of [
    ["㉔", "151,631,469"], // 증여세 과세가액
    ["㉖", "50,000,000"], // 증여재산공제 — 직계존비속(성년)
    ["㉚", "101,631,469"], // 과세표준
    ["㉜", "10,326,293"], // 산출세액 = 10,000,000 + 1,631,469 × 20%
  ] as const) {
    await expect(page.getByTestId(`besshi10-0-${no}`)).toContainText(amountText);
  }
});

test("교재 문제16 — 경정청구대상금액: 당초 산출세액 10,325,600(교재) × 54/60 = 9,293,040", async ({ page }) => {
  test.setTimeout(90_000);
  await openFreeUse(page);
  await page.getByTestId("free-rect-toggle").getByRole("switch").click();
  await page.getByLabel("증여세 산출세액", { exact: true }).fill("10325600");
  await fillWrapDate(page, "free-rect-giftdate-wrap", "2026", "1", "1"); // 무상사용 개시일
  await fillWrapDate(page, "free-rect-termdate-wrap", "2026", "7", "1"); // 갑의 토지 양도일(사유발생일, 영 §81⑥1호)
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-rectification-value")).toContainText("9,293,040", { timeout: 15_000 });
  await expect(page.getByText(/잔여 54개월/).first()).toBeVisible();
});
