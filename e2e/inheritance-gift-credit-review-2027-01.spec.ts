/**
 * E2E: 상속세·증여세 세액공제 리뷰 잔여 항목(2027-01-01)의 화면 경로
 *
 * RC-1 감면 농지 회차(조특법 §71): 조부모 증여가 쓴 공제를 모르면 3단계에서 묻고, 칸에 5천만원을 넣으면 계산한다.
 *      부 2022-03-01 농지 5천만(㉯ 0에 해당하는 몫) + 현금 2.5억 · ⑤ 2.5억 · ⑦ 4천만 → 이번 1억 → 결정세액 19,400,000
 * RC-2 법정상속인이 없는 신고: 손녀·수유자가 받은 재산이 있으면 채무 부담자를 고르게 하고, 2억씩 고르면 533,209,000
 */
import { test, expect, type Page } from "@playwright/test";
import { nextSteps, calcAndWaitResult, fillAndVerify } from "./_helpers/tax-flow";

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

test("RC-1: 감면 농지 회차 — 이미 쓴 공제를 묻고, 넣으면 감면분을 두 번 빼지 않는다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    sessionStorage.setItem("giftTaxResumeInput", JSON.stringify({
      giftDate: "2025-06-01", donor: "father", priorUsedDeduction: "50000000",
      giftItems: [{ id: "x", category: "cash", name: "현금", marketValue: 100_000_000 }],
      priorGifts: [{
        giftDate: "2022-03-01", donor: "father", isHeir: true, giftAmount: 300_000_000, giftTaxBase: 250_000_000, computedTax: 40_000_000, giftTaxPaid: 0,
        roundMarriageBirthDeduction: 0, farmlandReductionApplied: true, farmlandReductionAmount: 1, farmlandTaxablePortion: 250_000_000,
      }],
    }));
  });
  await page.goto("/calc/gift-tax");
  await expect(page.getByTestId("gift-donor-select")).toHaveValue("father");
  await nextSteps(page, 2);
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/이미 쓴 증여재산공제를 알아야 합니다/).first()).toBeVisible();
  await shot(page, "rc1-blocked");

  await page.getByText("2022-03-01").first().click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  const used = dialog.getByTestId("gift-prior-round-other-used-deduction");
  await expect(used).toBeVisible();
  await used.click();
  await used.fill("50000000");
  await used.press("Tab");
  await expect(used).toHaveValue("50,000,000");
  await shot(page, "rc1-dialog");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toHaveCount(0);
  await nextSteps(page, 1);

  const reqP = page.waitForRequest((r) => r.url().endsWith("/api/calc/gift") && r.method() === "POST");
  const respP = page.waitForResponse((r) => r.url().endsWith("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
  const body = (await reqP).postDataJSON() as { priorGiftsWithin10Years: { roundOtherUsedDeduction?: number }[] };
  expect(body.priorGiftsWithin10Years[0].roundOtherUsedDeduction).toBe(50_000_000);
  const { result } = (await (await respP).json()) as { result: { finalTax: number } };
  expect(result.finalTax).toBe(19_400_000);
  await expect(page.getByRole("button", { name: /납부세액공제 산출근거 펼치기/ })).toBeVisible();
  await shot(page, "rc1-result");
});

test("RC-2: 손녀·수유자만 받은 상속 — 채무 부담자를 비우면 막고, 고르면 계산한다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("rc2-seeded")) return;
    sessionStorage.setItem("rc2-seeded", "1");
    sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({
      deathDate: "2026-05-01",
      heirs: [
        { id: "g", relation: "legatee", name: "손녀", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "1995-09-09" },
        { id: "l", relation: "legatee", name: "지인", isHeir: false, legateeKinship: "none", birthDate: "1980-01-01" },
      ],
      estateItems: [{ id: "x", category: "cash", name: "예금", marketValue: 2_000_000_000, heirAllocations: [{ heirId: "g", amount: 1_000_000_000 }, { heirId: "l", amount: 1_000_000_000 }] }],
      debtItems: [{ id: "d", category: "personal", name: "은행 대출", amount: 400_000_000 }],
    }));
  });
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("손녀").first()).toBeVisible();
  await nextSteps(page, 2);
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/부담할 사람을 고르세요/).first()).toBeVisible();
  await shot(page, "rc2-blocked");

  await page.getByText("은행 대출").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await shot(page, "rc2-debt");
  await dialog.getByRole("button", { name: /손녀/ }).click();
  await dialog.getByRole("button", { name: /지인/ }).click();
  for (const i of [0, 1]) {
    const amount = dialog.getByPlaceholder("분배 금액").nth(i);
    await amount.click(); // 포커스 전환 재렌더(콤마 → raw) 후 입력
    await fillAndVerify(amount, "200000000");
  }
  await shot(page, "rc2-debt-filled");
  await dialog.getByRole("button", { name: "닫기", exact: true }).last().click();
  await nextSteps(page, 2);
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page, { timeout: 60_000 });
  const { result } = (await (await respP).json()) as { result: { finalTax: number } };
  expect(result.finalTax).toBe(533_209_000);
  await shot(page, "rc2-result");
});
