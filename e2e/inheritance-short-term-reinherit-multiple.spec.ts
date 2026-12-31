/**
 * E2E: 단기재상속세액공제 — 1차 상속 2건 입력부터 결과까지 (세액공제 리뷰 N-25, 사용자 결정 2026-12-29)
 *
 * 2024-09-10 상속: ① 2020-11-02 산출 6천만(70% → 42,000,000) ② 2024-01-15 산출 2억(100% → 200,000,000).
 */
import { test, expect } from "@playwright/test";
import { addHeir, addLandAsset, calcAndWaitResult, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("REIN-M1: 1차 상속 2건을 입력하면 건별로 계산해 242,000,000을 공제한다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "9", day: "10" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "400", unitPrice: "10000000" });
  await nextSteps(page, 3);

  await page.getByRole("button", { name: /신고 상태·외국납부·단기재상속 세액공제/ }).click();
  await page.getByRole("button", { name: /단기재상속공제 §30/ }).click();
  const section = page.locator("div").filter({ has: page.getByRole("button", { name: "+ 1차 상속 추가" }) }).last();

  await fillDateAndVerify(page, { year: "2020", month: "11", day: "2" }, { scope: page.getByTestId("reinherit-prior-0") });
  await page.getByTestId("reinherit-prior-0").getByLabel("전의 상속세 산출세액").fill("60000000");
  await section.getByRole("button", { name: "+ 1차 상속 추가" }).click();
  const second = page.getByRole("group", { name: "1차 상속 ②" });
  await fillDateAndVerify(page, { year: "2024", month: "1", day: "15" }, { scope: second });
  await second.getByLabel("전의 상속세 산출세액").fill("200000000");

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const body = (await reqP).postDataJSON() as { creditInput: { shortTermReinheritExtraPriors?: unknown[] } };
  expect(body.creditInput.shortTermReinheritExtraPriors).toEqual([{ priorDeathDate: "2024-01-15", taxPaid: 200000000 }]);

  await page.getByRole("button", { name: /단기재상속.*산출근거 펼치기/ }).click();
  await expect(page.getByText(/1차 상속 ① \(2020-11-02 상속개시\)/)).toBeVisible();
  await expect(page.getByText(/1차 상속 ② \(2024-01-15 상속개시\)/)).toBeVisible();
  await expect(page.getByText(/1차 상속 2건 합계\s*242,000,000/)).toBeVisible();
});
