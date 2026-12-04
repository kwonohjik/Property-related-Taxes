/**
 * E2E: 교재 「농지를 재차 증여한 경우 감면세액」(재재산-1454·법규재산-2314) 화면 경로
 *
 *   부 → 자녀 2015.1.19. 현금 50,000,000 / 2019.5.3. 농지A 153,754,000(감면 20,750,800) / 2021.4.19. 농지B 813,066,000
 *
 * ① 2015 회차: 공제 이하 → ⑤·⑦ 0 자동 채움, 그대로 통과
 * ② 2019 회차: 금액만 넣으면 ⑤·⑦ 자동 채움이 단독 추정(103,754,000·10,750,800)이라 ⑧ 차단
 *    (그대로 계산되면 차감세액 140,046,000 — 10,000,000원 과다, 2026-12-04 실측)
 * ③ 신고서 ⑤ 153,754,000 · ⑦ 20,750,800 입력 → 결과 카드가 교재 해설과 일치(원 단위)
 *    ㉠ 20,750,800 · ㉣ 209,295,200 · ㉤ 79,249,200 · ㉮ 307,865,780 · ㉯ 505,200,220 · 차감세액 130,046,000
 *
 * 계획: docs/00-pm/gift-prior-round-prefill-multi-round.plan.md
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify, calcAndWaitResult } from "./_helpers/tax-flow";

async function addPrior(
  page: Page,
  o: { y: string; m: string; d: string; amount: string; farmlandReduction?: string },
): Promise<void> {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
  await dialog.getByRole("textbox", { name: "연도" }).first().fill(o.y);
  await dialog.getByRole("textbox", { name: "월" }).first().fill(o.m);
  await dialog.getByRole("textbox", { name: "일" }).first().fill(o.d);
  const amount = dialog.getByPlaceholder("금액 입력").first();
  await amount.fill(o.amount);
  await amount.press("Tab");
  if (o.farmlandReduction) {
    await dialog.getByRole("switch", { name: /§71 농지 감면 적용/ }).click();
    await fillAndVerify(dialog.getByRole("textbox", { name: "감면받은 증여세액" }), o.farmlandReduction);
  }
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toHaveCount(0);
}

test("교재 농지 재차증여 — 합산 회차 자동 채움 차단 → 신고서 ⑤·⑦ 입력 → 감면 카드 교재 일치", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2021", month: "4", day: "19" });
  await page.locator("select").first().selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  // 금번 농지B — 감정평가액 813,066,000 + §71 감면
  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /토지/ }).first().click();
  const land = page.getByRole("dialog");
  await land.getByPlaceholder("예: 강남 아파트, 본가 토지").fill("농지B");
  const appraised = land.getByRole("switch", { name: /^감정평가액/ });
  if ((await appraised.getAttribute("aria-checked")) !== "true") await appraised.click();
  await fillAndVerify(land.getByRole("textbox", { name: "감정평가액" }), "813066000");
  await land.getByRole("switch", { name: /영농자녀 농지 증여세 감면/ }).click();
  await land.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  // ① 2015 현금 — 공제 이하라 ⑤·⑦ 0 자동 채움 / ② 2019 농지A — 금액만
  await addPrior(page, { y: "2015", m: "1", d: "19", amount: "50000000" });
  await addPrior(page, { y: "2019", m: "5", d: "3", amount: "153754000", farmlandReduction: "20750800" });

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/사전증여 2: 앞 회차\(2015\.1\.19\.\)/)).toBeVisible();

  // ③ 2019 회차 다시 열어 신고서 ⑤·⑦ 입력
  await page.getByText("2019-05-03").click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await expect(dialog.getByText(/자동 채움 — 이 회차 단독/)).toBeVisible();
  const taxBase = dialog.getByRole("textbox", { name: "과세표준 ⑤" });
  await taxBase.click(); // 포커스 전환 재렌더(콤마 → raw) 후 입력
  await fillAndVerify(taxBase, "153754000");
  const computedTax = dialog.getByRole("textbox", { name: "산출세액 ⑦" });
  await computedTax.click();
  await fillAndVerify(computedTax, "20750800");
  await expect(dialog.getByText(/자동 채움 — 이 회차 단독/)).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: /^다음/ }).click();

  await calcAndWaitResult(page, { taxType: "gift" });
  const card = page.getByText("영농자녀 농지 증여세 감면 (조특법 §71)").locator("xpath=..");
  await expect(card).toBeVisible({ timeout: 15_000 });
  for (const v of ["20,750,800", "209,295,200", "79,249,200", "307,865,780", "505,200,220", "130,046,000"]) {
    await expect(card).toContainText(v);
  }
});
