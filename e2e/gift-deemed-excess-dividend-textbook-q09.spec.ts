/**
 * E2E: 교재(회계사 18 변형 · 문제 09 «초과배당») 화면 경로 — 「상증법」§41의2 · 「상증령」§31의2②
 *
 * 사례: 비상장 영리 내국법인 ㈜갑 2026.3.2. 이익배당 총 200억.
 *   A 40% 20억 · B(A의 아들) 10% 30억 · C(B의 딸 18세) 5% 90억 · D 30% 30억 · E(D의 딸) 5% 20억 · ㈜F 10% 10억.
 *   A·B·C 합 55% → 최대주주등. 납세의무자 = 특수관계인 B·C. 소득세 상당액은 45%로 가정.
 * 해답:
 *   B: 초과배당금액 10억 × 60/100 = 6억 · 소득세 2.7억 → 증여재산가액 330,000,000 → 과세표준 280,000,000 → 산출세액 46,000,000
 *   C: 초과배당금액 80억 × 60/100 = 48억 · 소득세 21.6억 → 증여재산가액 2,640,000,000 → 미성년 공제 2천만 → 과세표준 2,620,000,000
 *      산출세액 888,000,000 + 세대생략 할증 40%(미성년 · 20억 초과) 355,200,000 = 1,243,200,000
 *
 * 경로: /calc/gift-deemed 에서 주주 6명 입력 → 증여재산가액 → «이 금액으로 증여세 계산하기» → /calc/gift-tax 별지10호 칸.
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/excess-dividend-textbook-q09.anchor.test.ts
 *
 * 소득세 상당액 45% 가정은 «분리과세 확정 — 실제 세액 입력» 모드로 넣는다(미확정 율표는 교재 가정과 다르다).
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, calcAndWaitResult } from "./_helpers/tax-flow";

const ROLE_CLICKS = { major_shareholder: 1, related_party: 2, other: 0 } as const; // 기본값 «기타»에서의 순환 횟수

async function enterShareholders(page: Page, targetDonee: "B" | "C", incomeTax: string) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-excess_dividend").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder("YYYY").fill("2026");
  await dialog.getByPlaceholder("MM").fill("3");
  await dialog.getByPlaceholder("DD").fill("2");

  const rows: Array<[string, keyof typeof ROLE_CLICKS, string, string]> = [
    ["A", "major_shareholder", "2000000000", "40"],
    ["B", "related_party", "3000000000", "10"],
    ["C", "related_party", "9000000000", "5"],
    ["D", "other", "3000000000", "30"],
    ["E", "other", "2000000000", "5"],
    ["F", "other", "1000000000", "10"],
  ];
  for (const [name, role, dividend, ratio] of rows) {
    await dialog.getByRole("button", { name: "+ 주주 추가" }).click();
    const row = dialog.locator("table tbody tr").last();
    await row.getByPlaceholder("주주명").fill(name);
    const roleBtn = row.getByRole("button", { name: /최대주주등|특수관계인|기타/ });
    for (let i = 0; i < ROLE_CLICKS[role]; i++) await roleBtn.click();
    await row.getByPlaceholder("실수령 배당금").fill(dividend);
    await row.getByPlaceholder("지분율").fill(ratio);
  }

  await dialog.getByTestId("ed-target-donee").selectOption({ label: targetDonee });
  await dialog.getByTestId("ed-mode-separate").click();
  await dialog.getByRole("textbox", { name: "분리과세 소득세액" }).fill(incomeTax);
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

/** 결과 화면 공통 — 수증자 2명(B·C)만 표에 오르고 E·㈜F는 없다 · 비율 60% */
async function expectDoneeTable(page: Page) {
  const donees = page.getByTestId("ed-donee-table");
  await expect(donees.locator("tr", { hasText: "B" }).first()).toContainText("600,000,000");
  await expect(donees.locator("tr", { hasText: "C" }).first()).toContainText("4,800,000,000");
  await expect(donees.locator("tr", { hasText: /^\s*E\s/ })).toHaveCount(0);
  await expect(page.getByTestId("ed-calc-detail")).toContainText("60.0000%");
}

async function expectBesshi10Cells(page: Page, cells: Array<[string, string]>) {
  for (const [no, amountText] of cells) {
    await expect(page.getByTestId(`besshi10-0-${no}`)).toContainText(amountText);
  }
}

test("교재 문제09 — B(성년 아들): 증여재산가액 330,000,000 → 증여세 산출세액 46,000,000", async ({ page }) => {
  test.setTimeout(120_000);
  await enterShareholders(page, "B", "270000000");

  await expect(page.getByTestId("deemed-result-value")).toContainText("330,000,000", { timeout: 15_000 });
  await expectDoneeTable(page);
  await expect(page.getByTestId("ed-income-tax-detail")).toContainText("270,000,000");

  // 증여세 계산기로 이관 → 증여일·증여자(부) 입력 후 계산
  await page.getByText("이 금액으로 증여세 계산하기").click();
  await page.waitForURL(/gift-tax/, { timeout: 20_000 });
  await fillDateAndVerify(page, { year: "2026", month: "3", day: "2" });
  await page.locator("select").first().selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산 (이관된 초과배당 330,000,000)
  await expect(page.getByText("초과배당에 따른 이익 증여이익 (B)")).toBeVisible();
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
  await calcAndWaitResult(page, { taxType: "gift" });

  await expectBesshi10Cells(page, [
    ["㉔", "330,000,000"], // 증여세 과세가액
    ["㉖", "50,000,000"], // 증여재산공제 — 직계존비속(성년)
    ["㉚", "280,000,000"], // 과세표준
    ["㉜", "46,000,000"], // 산출세액 = 10,000,000 + 180,000,000 × 20%
    ["㉝", "0"], // 세대생략 할증 없음
  ]);
});

test("교재 문제09 — C(18세 손녀): 증여재산가액 2,640,000,000 → 산출세액 888,000,000 + 세대생략 할증 40% = 1,243,200,000", async ({ page }) => {
  test.setTimeout(120_000);
  await enterShareholders(page, "C", "2160000000");

  await expect(page.getByTestId("deemed-result-value")).toContainText("2,640,000,000", { timeout: 15_000 });
  await expectDoneeTable(page);
  await expect(page.getByTestId("ed-income-tax-detail")).toContainText("2,160,000,000");

  // 증여세 계산기 — 증여자 조부모(A) · 수증자 미성년자(§57① 40% 할증 판정)
  await page.getByText("이 금액으로 증여세 계산하기").click();
  await page.waitForURL(/gift-tax/, { timeout: 20_000 });
  await fillDateAndVerify(page, { year: "2026", month: "3", day: "2" });
  await page.locator("select").first().selectOption("grandparent");
  await page.getByRole("switch", { name: /수증자 미성년자/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산 (이관된 초과배당 2,640,000,000)
  await expect(page.getByText("초과배당에 따른 이익 증여이익 (C)")).toBeVisible();
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
  await calcAndWaitResult(page, { taxType: "gift" });

  await expectBesshi10Cells(page, [
    ["㉔", "2,640,000,000"], // 증여세 과세가액
    ["㉖", "20,000,000"], // 증여재산공제 — 미성년 직계존속 2천만
    ["㉚", "2,620,000,000"], // 과세표준
    ["㉜", "888,000,000"], // 산출세액 = 240,000,000 + 1,620,000,000 × 40%
    ["㉝", "355,200,000"], // 세대생략 할증 = 888,000,000 × 40%
    ["㉞", "1,243,200,000"], // 산출세액계 = 888,000,000 × 140%
  ]);
});
