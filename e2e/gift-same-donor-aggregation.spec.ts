/**
 * E2E: 상증법 §47② — 관계가 같아도 «다른 사람»의 증여는 합산하지 않는다 (교재 §53 기타②)
 * 계획: docs/00-pm/gift-same-donor-aggregation.plan.md §2
 */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";

const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();
const cell = (page: Page, no: string) => page.locator(`[data-testid="besshi10-0-${no}"]`);

/** 2023.2.2. 기타친족 → 현금 2억 · 2022.5.2. 기타친족 1억 사전증여 (편집 모달을 연 채 돌려준다) */
async function openUnclePrior(page: Page) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2023", month: "2", day: "2" });
  await page.getByTestId("gift-donor-select").selectOption("other_relative");
  await next(page);

  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "현금 금액" }).fill("200000000");
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
  await next(page);

  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const modal = page.getByTestId("prior-gift-edit-dialog");
  await fillDateAndVerify(page, { year: "2022", month: "5", day: "2" }, { scope: modal });
  await modal.getByTestId("gift-prior-donor-select").selectOption("other_relative");
  await fillAndVerify(modal.getByRole("textbox", { name: "증여재산가액" }), "100000000");
  return modal;
}

test.describe("§47② 관계가 같은 다른 사람", () => {
  test("SDA-1: 답 없이는 다음 단계 차단 → 「다른 사람」 + 기사용 공제 → 결정세액 29,100,000", async ({ page }) => {
    test.setTimeout(150_000);
    await openUnclePrior(page);
    await closePriorGiftModal(page);
    await expect(page.getByTestId("prior-gift-table-row-0")).toContainText("같은 사람 여부 선택");
    await next(page);
    await expect(page.locator("div.text-destructive")).toContainText("이번 증여자와 같은 사람인지 선택하세요");

    await page.getByTestId("prior-gift-table-row-0").click();
    await page.getByTestId("gift-prior-same-donor-no").check();
    await closePriorGiftModal(page);
    await expect(page.getByTestId("prior-gift-table-row-0")).toContainText("다른 사람 · 합산 제외");
    await next(page);

    // §53 후단 — 합산하지 않아도 같은 호의 공제는 10년 한도
    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText("§53 후단");
    await page.getByRole("button", { name: /10년 내 기사용 공제/ }).click();
    await page.getByRole("textbox", { name: "10년 내 기사용 증여재산공제 합계" }).fill("10000000");

    await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
    await expect(cell(page, "㊺")).toContainText("29,100,000");
    await expect(page.getByTestId("gift-result-prior-different-donor-0")).toBeVisible();
  });

  test("SDA-2: 대조 — 「같은 사람」이면 합산 · 결정세액 37,830,000", async ({ page }) => {
    test.setTimeout(150_000);
    const modal = await openUnclePrior(page);
    await modal.getByTestId("gift-prior-same-donor-yes").check();
    await closePriorGiftModal(page);
    await nextSteps(page, 1);
    await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
    await expect(cell(page, "㊺")).toContainText("37,830,000");
    await expect(page.getByTestId("gift-result-prior-different-donor-0")).toHaveCount(0);
  });
});

test.describe("§47② 동시증여 — 관계가 같은 다른 사람", () => {
  test("SDA-3: 형 + 누나 각 1억 — 답 없이는 차단 → 「다른 사람」 → 건별 9,215,000", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/calc/gift-tax");
    await fillDateAndVerify(page, { year: "2023", month: "2", day: "2" });
    await page.getByTestId("gift-donor-select").selectOption("sibling");
    await next(page);

    const addCash = async () => {
      const dialog = page.getByRole("dialog");
      await page.getByRole("button", { name: /현금/ }).first().click();
      await dialog.getByRole("textbox", { name: "현금 금액" }).fill("100000000");
      await dialog.getByRole("button", { name: "닫기" }).click();
      await expect(dialog).toBeHidden();
    };
    await page.getByRole("button", { name: /증여재산 추가/ }).click();
    await addCash();
    await nextSteps(page, 2);

    await page.getByRole("switch", { name: /같은 날 다른 분으로부터도/ }).click();
    await page.getByRole("button", { name: "+ 동시증여 추가" }).click();
    await page.getByTestId("sim-card-0-donor-sibling").check();
    await page.getByRole("button", { name: "+ 증여재산 추가" }).click();
    await addCash();

    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.locator("div.text-destructive")).toContainText("다른 사람인지 선택하세요");

    await page.getByTestId("sim-card-0-same-donor-different").check();
    await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
    await expect(cell(page, "㊺")).toContainText("9,215,000");
    await expect(page.getByTestId("sim-result-header-0")).toBeVisible();
    await expect(page.getByText("18,430,000").first()).toBeVisible();
  });
});
