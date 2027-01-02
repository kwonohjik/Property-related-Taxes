/**
 * E2E: 연도별 증여재산공제 (상증법 §53 · §53의2 · 법률 제6780호 부칙 §10)
 * 계획: docs/00-pm/gift-deduction-by-year.plan.md
 */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";

const SPOUSE_LABEL = "2002.12.31. 이전 배우자 증여에서 공제받은 금액";

/** Step0(증여일·증여자) → Step1(현금) → Step3(공제·세액공제) */
async function toStep3(page: Page, date: { year: string; month: string; day: string }, donor: string, cash: string) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, date);
  await page.getByTestId("gift-donor-select").selectOption(donor);
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "현금 금액" }).fill(cash);
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();

  await nextSteps(page, 2);
  await expect(page.getByText("공제·세액공제 항목 선택")).toBeVisible();
}

const calc = (page: Page) => calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
const cell = (page: Page, no: string) => page.locator(`[data-testid="besshi10-0-${no}"]`);
const currency = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("xpath=following-sibling::div//input");

test.describe("연도별 증여재산공제", () => {
  test("DY-1: 2012년 부→성년 1억 — 공제 3천만 · 결정세액 6,300,000", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep3(page, { year: "2012", month: "5", day: "1" }, "father", "100000000");
    // 2024 전 — 혼인·출산 칩 없음, 기사용 공제 안내는 증여일에 맞는 문구
    await expect(page.getByText("혼인·출산 공제 (§53의2)")).toHaveCount(0);
    await page.getByRole("button", { name: /10년 내 기사용 공제/ }).click();
    await expect(page.getByTestId("gift-prior-used-clause-hint")).toContainText("같은 호");

    await calc(page);
    await expect(cell(page, "㉖")).toContainText("30,000,000");
    await expect(cell(page, "㊿")).toContainText("6,300,000");
  });

  test("DY-2: 2005년 배우자 10억 — 부칙 §10 칸 미입력 차단 → 0 입력 → 공제 3억", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep3(page, { year: "2005", month: "3", day: "2" }, "spouse", "1000000000");
    const field = page.getByTestId("gift-spouse-before-2003");
    await expect(field).toBeVisible();

    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText(`${SPOUSE_LABEL}`);

    await field.getByRole("textbox").fill("0");
    await calc(page);
    await expect(cell(page, "㉕")).toContainText("300,000,000");
    await expect(cell(page, "㊿")).toContainText("135,000,000");
    await expect(page.getByTestId("gift-spouse-transition-note")).toHaveCount(0);
  });

  test("DY-3: 2005년 배우자 5억 · 2002년 이전 공제 5억 — 한도 5억이 결과에 보인다", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep3(page, { year: "2005", month: "3", day: "2" }, "spouse", "500000000");
    await page.getByTestId("gift-spouse-before-2003").getByRole("textbox").fill("500000000");
    await page.getByRole("button", { name: /10년 내 기사용 공제/ }).click();
    await currency(page, "10년 내 기사용 증여재산공제 합계").fill("500000000");

    await calc(page);
    await expect(cell(page, "㊿")).toContainText("81,000,000");
    await expect(page.getByTestId("gift-spouse-transition-note")).toContainText("500,000,000원 적용");
  });

  test("DY-4: 혼인공제 입력 뒤 증여일을 2023년으로 — 차단 → 지우기 → 계산", async ({ page }) => {
    test.setTimeout(150_000);
    await toStep3(page, { year: "2024", month: "5", day: "1" }, "father", "100000000");
    await page.getByRole("button", { name: /혼인·출산 공제 \(§53의2\)/ }).click();
    await currency(page, "혼인공제").fill("50000000");

    const back = page.getByRole("button", { name: "이전 단계로 이동" }).first();
    await back.click();
    await back.click();
    await back.click();
    await fillDateAndVerify(page, { year: "2023", month: "5", day: "1" });
    await nextSteps(page, 3);

    const notice = page.getByTestId("gift-marriage-birth-before-era");
    await expect(notice).toBeVisible();
    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText("혼인·출산 증여재산공제가 없습니다");

    await page.getByRole("button", { name: "혼인·출산 공제 입력 지우기" }).click();
    await expect(page.getByTestId("gift-marriage-birth-block")).toHaveCount(0);
    await calc(page);
    await expect(cell(page, "㉖")).toContainText("50,000,000");
    await expect(cell(page, "㊿")).toContainText("4,850,000");
  });

  test("DY-5: 동시증여 추가 건 — 첫 건 증여일 표시 · 배우자 칸은 접힘 밖", async ({ page }) => {
    test.setTimeout(150_000);
    await toStep3(page, { year: "2005", month: "5", day: "1" }, "father", "100000000");
    await page.getByRole("switch", { name: /같은 날 다른 분으로부터도/ }).click();
    await page.getByRole("button", { name: "+ 동시증여 추가" }).click();
    await expect(page.getByTestId("sim-card-0-gift-date")).toContainText("2005-05-01");

    await page.getByTestId("sim-card-0-donor-spouse").click();
    await page.getByRole("button", { name: "+ 증여재산 추가" }).last().click();
    await page.getByRole("button", { name: /현금/ }).last().click();
    const modal = page.getByRole("dialog");
    await modal.getByRole("textbox", { name: "현금 금액" }).fill("500000000");
    await modal.getByRole("button", { name: "닫기" }).click();
    await expect(modal).toBeHidden();

    const field = page.getByTestId("gift-spouse-before-2003");
    await expect(field).toHaveCount(1);
    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText(`${SPOUSE_LABEL}`);
    await field.getByRole("textbox").fill("0");

    await calc(page);
    await expect(page.getByTestId("sim-result-header-0")).toBeVisible();
    await expect(page.locator('[data-testid="besshi10-1-㉕"]')).toContainText("300,000,000");
  });

  test("DY-6: 2000.1.1. 전 증여일 — 첫 단계에 이유 안내", async ({ page }) => {
    await page.goto("/calc/gift-tax");
    await fillDateAndVerify(page, { year: "1999", month: "12", day: "31" });
    await expect(page.getByTestId("gift-date-floor-notice")).toBeVisible();
  });

  /** Step0 → Step1(현금) → Step2에서 부(父) 사전증여 1건 입력(⑤·⑦은 자동 채움) */
  async function addPriorFromFather(
    page: Page,
    current: { year: string; month: string; day: string },
    prior: { year: string; month: string; day: string; amount: string },
    cash = "100000000",
  ) {
    await toStep3(page, current, "father", cash);
    await page.getByRole("button", { name: "이전 단계로 이동" }).first().click();
    await page.getByRole("button", { name: /사전증여 추가/ }).click();
    const dialog = page.getByTestId("prior-gift-edit-dialog");
    await dialog.getByTestId("gift-prior-donor-select").selectOption("father");
    await dialog.getByRole("textbox", { name: "연도" }).fill(prior.year);
    await dialog.getByRole("textbox", { name: "월" }).fill(prior.month);
    await dialog.getByRole("textbox", { name: "일" }).fill(prior.day);
    const amount = dialog.getByPlaceholder("금액 입력").first();
    await amount.fill(prior.amount);
    await amount.press("Tab");
    return dialog;
  }

  test("DY-7: 2013년 사전증여는 당시 한도(3천만)로 자동 채움 → 그대로 계산", async ({ page }) => {
    test.setTimeout(150_000);
    const dialog = await addPriorFromFather(
      page,
      { year: "2016", month: "7", day: "1" },
      { year: "2013", month: "6", day: "30", amount: "40000000" },
    );
    await expect(dialog.getByTestId("gift-prior-computed-tax")).toHaveValue("1,000,000");
    await expect(dialog.getByText("증여일의 공제 한도 기준 추정")).toBeVisible();
    await closePriorGiftModal(page);
    await nextSteps(page, 1);
    await calc(page);
    await expect(cell(page, "㊿")).toContainText("7,200,000");
  });

  test("DY-8: 1999.12.31. 사전증여의 자동 채움 값은 차단 → 신고서 값 입력 요구", async ({ page }) => {
    test.setTimeout(150_000);
    await addPriorFromFather(
      page,
      { year: "2008", month: "7", day: "1" },
      { year: "1999", month: "12", day: "31", amount: "60000000" },
    );
    await closePriorGiftModal(page);
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText("2000.1.1. 전 증여라 당시 세율");
  });

  test("DY-9: 한도 인상 뒤 합산 — 추가 공제는 금번 증여가액까지 (2012 5천만 → 2015 1천만)", async ({ page }) => {
    test.setTimeout(150_000);
    await addPriorFromFather(
      page,
      { year: "2015", month: "7", day: "1" },
      { year: "2012", month: "6", day: "1", amount: "50000000" },
      "10000000",
    );
    await closePriorGiftModal(page);
    await nextSteps(page, 1);
    await calc(page);
    // 3천만(2012) + 1천만(금번) = 4천만 — 합산 6천만 − 4천만 = 과세표준 2천만
    await expect(cell(page, "㉖")).toContainText("40,000,000");
    await expect(page.getByTestId("gift-prior-undeducted-note")).toContainText("당시 공제받지 못한 20,000,000원");
  });

  test("DY-10: 조부 증여 때 미성년 — 표시하면 자동 채움이 미성년 한도로 바뀌고, 앞 회차가 그때 받은 공제도 달라진다", async ({ page }) => {
    test.setTimeout(150_000);
    // 조부 2015-05 1억(미성년 공제 2천만) → 부 2020-03 2억(성년 · 남은 3천만 공제 → 1.7억) → 이번 부 3천만
    const dialog = await addPriorFromFather(
      page,
      { year: "2025", month: "6", day: "1" },
      { year: "2015", month: "5", day: "1", amount: "100000000" },
      "30000000",
    );
    await dialog.getByTestId("gift-prior-donor-select").selectOption("grandparent");
    await expect(dialog.getByTestId("gift-prior-computed-tax")).toHaveValue("5,000,000"); // 성년 한도 5천만
    const minor = dialog.getByRole("switch", { name: /^그 증여 때 수증자가 미성년/ });
    await minor.click();
    await expect(minor).toHaveAttribute("aria-checked", "true");
    await expect(dialog.getByTestId("gift-prior-computed-tax")).toHaveValue("8,000,000"); // 미성년 한도 2천만
    await dialog.screenshot({ path: test.info().outputPath("minor-at-gift.png") });
    await closePriorGiftModal(page);

    await page.getByRole("button", { name: /사전증여 추가/ }).click();
    const father = page.getByTestId("prior-gift-edit-dialog");
    await father.getByTestId("gift-prior-donor-select").selectOption("father");
    await fillDateAndVerify(page, { year: "2020", month: "3", day: "1" }, { scope: father });
    for (const [box, value] of [
      [father.getByPlaceholder("금액 입력").first(), "200000000"],
      [father.getByTestId("gift-prior-tax-base"), "170000000"],
      [father.getByTestId("gift-prior-computed-tax"), "24000000"],
    ] as const) {
      await box.click(); // 포커스하면 콤마 없는 값으로 바뀐다 — 그 뒤에 채워야 자동 채움 값과 이어 붙지 않는다
      await fillAndVerify(box, value);
    }
    await expect(father.getByRole("switch", { name: /^그 증여 때 수증자가 미성년/ })).toHaveAttribute("aria-checked", "false");
    await closePriorGiftModal(page);

    await nextSteps(page, 1);
    await calc(page);
    // 표시하지 않으면 과세표준 200,000,000 · 결정세액 5,820,000
    await expect(cell(page, "㊿")).toContainText("1,940,000");
  });
});
