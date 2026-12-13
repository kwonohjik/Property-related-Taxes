/**
 * E2E: 같은 영리법인 여러 건 사전증여 ⑩a — §47② 합산 증분식 자동계산 (재산상속46014-2182)
 *
 * 구현: lib/calc/prior-gift-auto-tax.ts autoComputeCorporateGiftTaxInList
 * 계획서: docs/00-pm/inheritance-corporate-prior-gift-section28.plan.md
 *
 * 시나리오: 상속개시 2024-06-10 · 자녀 1 + 영리법인 1
 *   같은 영리법인에 2021-08-10 3억 · 2022-03-15 4억 증여
 *   · 3억 단건 산출세액 50,000,000 (영리법인은 증여재산공제 없음)
 *   · 7억 합산 산출세액 150,000,000 → 둘째 회차 = 150,000,000 − 50,000,000 = 100,000,000 (종전 단건 70,000,000)
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect, type Page } from "@playwright/test";
import {
  addHeir,
  addLandAsset,
  calcAndWaitResult,
  closePriorGiftModal,
  fillDateAndVerify,
} from "./_helpers/tax-flow";

async function gotoStep3(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child");
  await addHeir(page, "corporate");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function addCorporateGift(
  page: Page,
  date: { year: string; month: string; day: string },
  amount: string,
) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible({ timeout: 5_000 });
  await fillDateAndVerify(page, date, { scope: dialog });
  const amountInput = dialog.getByPlaceholder("금액 입력").first();
  await amountInput.fill(amount);
  await amountInput.press("Tab");
  const doneeSelect = dialog.getByTestId("gift-donee-select");
  await expect(doneeSelect).toBeVisible({ timeout: 5_000 });
  await doneeSelect.selectOption({ index: 2 }); // [선택안함, 자녀, 법인]
  await expect(dialog.getByText("⑩a 상속인외 증여세 산출세액")).toBeVisible();
}

/** ⑩a 세액란 input — 라벨 포함 wrapper (inheritance-prior-gift-corporate-tax.spec.ts 와 동일) */
function corpTaxInput(page: Page) {
  return page
    .locator("div.space-y-1\\.5")
    .filter({ hasText: "⑩a 상속인외 증여세 산출세액" })
    .locator("input");
}

const won = (n: number) => new RegExp(`^${n.toLocaleString("en-US").replace(/,/g, ",?")}$`);

test.describe("같은 영리법인 사전증여 ⑩a §47② 합산 증분식", () => {
  test("CA-1: 3억 → 50,000,000 · 같은 법인 4억 추가 → 100,000,000 (합계 150,000,000)", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStep3(page);

    await addCorporateGift(page, { year: "2021", month: "8", day: "10" }, "300000000");
    await expect(corpTaxInput(page)).toHaveValue(won(50_000_000));
    await closePriorGiftModal(page);

    await addCorporateGift(page, { year: "2022", month: "3", day: "15" }, "400000000");
    await expect(corpTaxInput(page)).toHaveValue(won(100_000_000));
    await closePriorGiftModal(page);

    // 첫 회차는 그대로 50,000,000
    await page.getByTestId("prior-gift-table-row-0").click();
    await expect(corpTaxInput(page)).toHaveValue(won(50_000_000));
    await closePriorGiftModal(page);
  });

  test("CA-2: 앞 회차 가액을 3억 → 4억으로 고치면 뒤 회차가 다시 계산된다 (합산 8억 180,000,000 − 앞 70,000,000 = 110,000,000)", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStep3(page);

    await addCorporateGift(page, { year: "2021", month: "8", day: "10" }, "300000000");
    await closePriorGiftModal(page);
    await addCorporateGift(page, { year: "2022", month: "3", day: "15" }, "400000000");
    await expect(corpTaxInput(page)).toHaveValue(won(100_000_000));
    await closePriorGiftModal(page);

    await page.getByTestId("prior-gift-table-row-0").click();
    const dialog = page.getByTestId("prior-gift-edit-dialog");
    await expect(dialog).toBeVisible();
    const amountInput = dialog.getByPlaceholder("금액 입력").first();
    // 기존 값(3억)이 있는 칸 — 먼저 비운 뒤 입력(그냥 fill 하면 뒤에 붙는다)
    await amountInput.click();
    await amountInput.fill("");
    await amountInput.fill("400000000");
    await expect(amountInput).toHaveValue(/^400,?000,?000$/);
    await amountInput.press("Tab");
    await expect(corpTaxInput(page)).toHaveValue(won(70_000_000));
    await closePriorGiftModal(page);

    await page.getByTestId("prior-gift-table-row-1").click();
    await expect(corpTaxInput(page)).toHaveValue(won(110_000_000));
    await closePriorGiftModal(page);
  });

  test("CA-3: 계산 요청 본문에 corporateGiftComputedTax 50,000,000 · 100,000,000 이 실려 간다", async ({ page }) => {
    test.setTimeout(150_000);
    await gotoStep3(page);

    await addCorporateGift(page, { year: "2021", month: "8", day: "10" }, "300000000");
    await closePriorGiftModal(page);
    await addCorporateGift(page, { year: "2022", month: "3", day: "15" }, "400000000");
    await closePriorGiftModal(page);

    await page.getByRole("button", { name: /^다음/ }).click();
    const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
    await calcAndWaitResult(page, { taxType: "inheritance", timeout: 40_000 });
    const body = (await reqP).postDataJSON() as {
      preGiftsWithin10Years?: { giftDate: string; corporateGiftComputedTax?: number }[];
    };
    const taxes = (body.preGiftsWithin10Years ?? []).map((g) => [g.giftDate.slice(0, 10), g.corporateGiftComputedTax]);
    expect(taxes).toEqual(
      expect.arrayContaining([
        ["2021-08-10", 50_000_000],
        ["2022-03-15", 100_000_000],
      ]),
    );
  });
});
