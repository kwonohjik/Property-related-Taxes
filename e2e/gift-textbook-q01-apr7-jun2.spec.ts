/**
 * E2E: 증여세 — 교재(회계사 10) 문제 01 물음 1의 4/7 어머니 · 6/2 배우자 회차 화면 경로
 *   (5/12 아버지 회차는 gift-textbook-q01-may12-aggregate.spec.ts)
 *
 * 4/7 어머니 토지(시가 350M · 공시지가 250M) + 수증자 인수 채무 50M(객관 입증 — §47③ 단서):
 *   과세가액 350M − 50M = 300M · 증여재산공제 5천만 − 할머니분 15M(기사용) = 35M → 과세표준 265M
 *   산출세액 10M + (265M − 100M) × 20% = 43M · 신고세액공제 3% = 1,290,000 → 납부 41,710,000
 * 6/2 배우자 토지 700M: 배우자 공제 6억(직계존속 한도와 별개) → 과세표준 100M · 산출 10M · 신고세액공제 300,000 → 납부 9,700,000
 *
 * 엔진 anchor: __tests__/tax-engine/gift/textbook-q01-four-round-carryover.test.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify, calcAndWaitResult } from "./_helpers/tax-flow";

async function startGift(
  page: Page,
  date: { year: string; month: string; day: string },
  donor: string,
) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, date);
  await page.locator("select").first().selectOption(donor);
  await page.getByRole("button", { name: /^다음/ }).click();
}

// 토지 1건 — 시가 입력(+ 선택: 수증자 인수 채무)
async function addLandByMarketValue(
  page: Page,
  opts: { marketValue: string; debt?: string },
) {
  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /토지/ }).first().click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("예: 강남 아파트, 본가 토지").fill("토지");
  const marketToggle = dialog.getByRole("switch", { name: /^시가 \(매매/ });
  if ((await marketToggle.getAttribute("aria-checked")) !== "true") {
    await marketToggle.click();
  }
  await fillAndVerify(
    dialog.getByRole("textbox", { name: "시가 (매매·수용·경매가액)" }),
    opts.marketValue,
  );
  if (opts.debt) {
    const collateralToggle = dialog.getByRole("switch", { name: /담보·임대/ });
    if ((await collateralToggle.getAttribute("aria-checked")) !== "true") {
      await collateralToggle.click();
    }
    await fillAndVerify(
      dialog.getByRole("textbox", { name: "수증자 인수 채무액 (§47①)" }),
      opts.debt,
    );
    await expect(dialog.getByText("§47③ 주의")).toBeVisible();
  }
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
}

async function expectBesshi10Cells(page: Page, cells: Array<[string, string]>) {
  for (const [no, amountText] of cells) {
    await expect(page.getByTestId(`besshi10-0-${no}`)).toContainText(amountText);
  }
}

test("교재 회계사10 문제01 — 4/7 어머니 토지 부담부증여: 채무 50M 차감 · 기사용 공제 15M → 납부세액 41,710,000", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startGift(page, { year: "2026", month: "4", day: "7" }, "mother");
  await addLandByMarketValue(page, { marketValue: "350000000", debt: "50000000" });
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제

  // 할머니분 증여재산공제 15M — 합산 대상이 아닌 그룹의 기사용 공제
  await page.getByRole("button", { name: /10년 내 기사용 공제/ }).click();
  await fillAndVerify(
    page.getByRole("textbox", { name: "10년 내 기사용 증여재산공제 합계" }),
    "15000000",
  );
  await calcAndWaitResult(page, { taxType: "gift" });

  await expectBesshi10Cells(page, [
    ["㉒", "50,000,000"], // 인수 채무
    ["㉔", "300,000,000"], // 증여세 과세가액 = 350M − 50M
    ["㉖", "35,000,000"], // 증여재산공제 = 5천만 − 15M
    ["㉚", "265,000,000"], // 과세표준
    ["㉜", "43,000,000"], // 산출세액
    ["㊵", "1,290,000"], // 신고세액공제 3%
    ["㊺", "41,710,000"], // 자진납부할 세액
  ]);
});

test("교재 회계사10 문제01 — 6/2 배우자 토지 700M: 배우자 공제 6억 → 납부세액 9,700,000", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startGift(page, { year: "2026", month: "6", day: "2" }, "spouse");
  await addLandByMarketValue(page, { marketValue: "700000000" });
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
  await calcAndWaitResult(page, { taxType: "gift" });

  await expectBesshi10Cells(page, [
    ["㉔", "700,000,000"],
    ["㉕", "600,000,000"], // 증여재산공제 — 배우자 6억
    ["㉚", "100,000,000"],
    ["㉜", "10,000,000"],
    ["㊵", "300,000"],
    ["㊺", "9,700,000"],
  ]);
});
