import { test, expect, type Page } from "@playwright/test";

import { clickAndExpectUrl } from "./_helpers/navigation";
import { calcAndWaitResult, closePriorGiftModal, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/**
 * E2E: 2004~2018 명의신탁 증여의제의 §47② 10년 합산 (증여의제 계산 → 증여세 마법사 → 결과)
 * 설계: docs/02-design/features/gift-nominee-trust-prior-aggregation.ui.design.md §6.1
 */

type Ymd = [string, string, string];
const ymd = ([year, month, day]: Ymd) => ({ year, month, day });
const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();

/** 증여의제(§45의2) 계산 → 마법사 이관 → 증여자(실제소유자와의 관계) 선택 */
async function transferNominee(page: Page, date: Ymd, value: string, donor = "other") {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-nominee_trust").click();
  await fillDateAndVerify(page, ymd(date), { scope: page.getByTestId("deemed-detail-dialog") });
  await page.getByLabel("명의신탁 재산 가액", { exact: true }).fill(value);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  await clickAndExpectUrl(page, page.getByTestId("deemed-to-wizard"), /\/calc\/gift-tax/);
  // 이관 payload가 폼에 반영된 뒤에 조작한다
  await expect(page.getByLabel("연도").first()).toHaveValue(date[0]);
  await page.getByTestId("gift-donor-select").selectOption(donor);
}

interface PriorRow {
  date: Ymd;
  amount: string;
  taxBase?: string;
  computedTax?: string;
  donor?: string;
}

async function openPrior(page: Page, row: PriorRow) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const modal = page.getByTestId("prior-gift-edit-dialog");
  await expect(modal).toBeVisible();
  await fillDateAndVerify(page, ymd(row.date), { scope: modal });
  await modal.getByTestId("gift-prior-donor-select").selectOption(row.donor ?? "other");
  // §47② 타인끼리는 사람을 구별할 수 없어 답을 요구한다 — 명의신탁 회차는 같은 실제소유자의 것
  if ((row.donor ?? "other") === "other") await modal.getByTestId("gift-prior-same-donor-yes").check();
  await fillAndVerify(modal.getByRole("textbox", { name: "증여재산가액" }), row.amount);
  if (row.taxBase) await fillAndVerify(modal.getByTestId("gift-prior-tax-base"), row.taxBase);
  if (row.computedTax) await fillAndVerify(modal.getByTestId("gift-prior-computed-tax"), row.computedTax);
  return modal;
}

async function addPrior(page: Page, row: PriorRow) {
  await openPrior(page, row);
  await closePriorGiftModal(page);
}

/** 서울고법 2016누33027 — ⑤·⑦은 엔진 anchor(NA-1)와 같은 값 */
const ROW_1998: PriorRow = { date: ["1998", "12", "31"], amount: "3060828000", taxBase: "3060828000", computedTax: "1070414000" };
const ROWS_2000_2003: PriorRow[] = [
  { date: ["2000", "12", "31"], amount: "210340000", taxBase: "3271168000", computedTax: "1175584000" },
  { date: ["2001", "12", "31"], amount: "5654220000", taxBase: "8925388000", computedTax: "4002694000" },
  { date: ["2003", "12", "31"], amount: "2779608000", taxBase: "11704996000", computedTax: "5392498000" },
];

test.describe("§45의2 2004~2018 의제분 — §47② 10년 합산", () => {
  test("E-C2 판결 사례: 4회차 사전증여 → 별지10호·근거 카드, 합산배제 카드 없음", async ({ page }) => {
    test.setTimeout(150_000);
    await transferNominee(page, ["2004", "12", "31"], "2035688512");
    await expect(page.getByTestId("gift-nominee-donor-notice")).toBeVisible();
    await nextSteps(page, 2);
    await expect(page.getByTestId("gift-nominee-prior-guide")).toBeVisible();
    await expect(page.getByTestId("gift-prior-nominee-scope-hint")).toBeVisible();

    const modal = await openPrior(page, ROW_1998);
    await expect(modal.getByTestId("gift-prior-pre1999-notice")).toContainText("§53①");
    await expect(modal).toContainText("누적 금액이 아닙니다");
    await closePriorGiftModal(page);
    for (const row of ROWS_2000_2003) await addPrior(page, row);

    await next(page);
    await expect(page.getByTestId("gift-nominee-deduction-notice")).toBeVisible();
    await calcAndWaitResult(page, { taxType: "gift" });

    for (const [no, amount] of [
      ["㉓", "8,644,168,000"],
      ["㉞", "10,679,856,512"],
      ["㊱", "4,879,928,256"],
      ["㊷", "3,949,764,645"],
    ]) {
      await expect(page.getByTestId(`besshi10-0-${no}`)).toContainText(amount);
    }
    await expect(page.getByTestId("nominee-basis-five-year")).toContainText("1998-12-31");
    await expect(page.getByTestId("nominee-basis-aggregated")).toContainText("3건 8,644,168,000원");
    await expect(page.getByTestId("nominee-basis-credit")).toContainText("4,322,084,000원");
    await expect(page.getByTestId("aggregation-excluded-card")).toHaveCount(0);
  });

  test("E-C1 사전증여 없음: 공제 0·합산 없음 근거 카드", async ({ page }) => {
    test.setTimeout(90_000);
    await transferNominee(page, ["2015", "12", "1"], "500000000");
    await nextSteps(page, 3);
    await calcAndWaitResult(page, { taxType: "gift" });
    await expect(page.getByTestId("nominee-basis-no-deduction")).toContainText("§55①1호");
    await expect(page.getByTestId("nominee-basis-aggregated")).toContainText("합산 대상 사전증여가 없습니다.");
    await expect(page.getByTestId("besshi10-0-㉞")).toContainText("500,000,000");
    await expect(page.getByTestId("aggregation-excluded-card")).toHaveCount(0);
  });

  test("E-U2 사전증여 ⑤·⑦은 자동으로 채우지 않는다 (증여자 부)", async ({ page }) => {
    test.setTimeout(90_000);
    await transferNominee(page, ["2015", "12", "1"], "275625000", "father");
    await nextSteps(page, 2);
    const modal = await openPrior(page, { date: ["2012", "5", "1"], amount: "100000000", donor: "father" });
    await expect(modal.getByTestId("gift-prior-tax-base")).toHaveValue("");
    await expect(modal.getByTestId("gift-prior-computed-tax")).toHaveValue("");
  });

  test("E-C4 ⑤가 가액보다 작으면 차단", async ({ page }) => {
    test.setTimeout(90_000);
    await transferNominee(page, ["2015", "12", "1"], "275625000");
    await nextSteps(page, 2);
    await addPrior(page, { date: ["2012", "5", "1"], amount: "100000000", taxBase: "50000000", computedTax: "5000000" });
    await next(page);
    await expect(page.getByText(/합산 대상 증여재산가액 합계 100,000,000원보다 작습니다/)).toBeVisible();
    await expect(page.getByRole("button", { name: /사전증여 추가/ })).toBeVisible();
  });

  test("E-C12 합산기간이 지난 회차를 빼면 차단", async ({ page }) => {
    test.setTimeout(120_000);
    await transferNominee(page, ["2004", "12", "31"], "2035688512");
    await nextSteps(page, 2);
    for (const row of ROWS_2000_2003) await addPrior(page, row);
    await next(page);
    await expect(page.getByText(/11,704,996,000원이 합산 대상 증여재산가액 합계 8,644,168,000원보다 큽니다/)).toBeVisible();
    await expect(page.getByRole("button", { name: /사전증여 추가/ })).toBeVisible();
  });

  test("E-C7 다른 증여재산과 섞으면 차단", async ({ page }) => {
    test.setTimeout(90_000);
    await transferNominee(page, ["2015", "12", "1"], "275625000");
    await next(page);
    await page.getByTestId("gift-add-header-estate").click();
    await page.getByRole("button", { name: /현금/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "현금 금액" }).fill("100000000");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();
    await next(page);
    await expect(page.getByTestId("gift-nominee-prior-guide")).toHaveCount(0);
    await next(page);
    await expect(page.getByText(/다른 증여재산과 한 신고로 계산하는 것은 지원하지 않습니다/)).toBeVisible();
  });

  test("E-C8 조특법 과세특례를 고르면 계산 차단", async ({ page }) => {
    test.setTimeout(90_000);
    await transferNominee(page, ["2015", "12", "1"], "275625000");
    await nextSteps(page, 3);
    await page.getByText("조특법 과세특례 (§30의5·6)").click();
    await page.getByText("창업자금 증여세 과세특례 (§30의5)").click();
    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.getByText(/「공제·세액공제」 단계에서 과세특례를 해제하세요/)).toBeVisible();
    await expect(page.getByTestId("nominee-aggregation-basis")).toHaveCount(0);
  });
});
