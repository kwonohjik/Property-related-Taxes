import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: 교재 계산사례 4 「주주가 발행회사로부터 균등지분을 초과하여 취득한 후 전환하는 경우」(전환사채) 화면 대조.
 * 「상증법」§40①2호 나목 · 「상증령」§30①2호·⑤1호 · 「상증칙」§10의2.
 * 상장·사모 발행 2021.6.30. 50억원(발행이율 3%) → 갑(지분 30%)이 전량 인수, 2023.7.1. 전액 전환.
 * 교부주식가액 Min(8,200, (8,500×100만 + 5,000×100만)/200만 = 6,750) = 6,750 · 초과 교부 700,000주 ·
 * 이자손실분 (50억 − 4,001,806,500) × 70% = 698,735,450 → 증여재산가액 526,264,550.
 * 엔진·API anchor: __tests__/tax-engine/gift-deemed/convertible-bond-{textbook-cases,api-auto}.test.ts
 */

async function fillCase4(page: Page) {
  await page.goto("/calc/gift-deemed");
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="deemed-type-convertible_bond"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.getByTestId("deemed-type-convertible_bond").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill("2023");
  await giftDate.getByLabel("월").fill("7");
  await giftDate.getByLabel("일", { exact: true }).fill("1");

  await dialog.getByTestId("cb-case-conversion").click();
  await dialog.getByTestId("cb-clause-major_excess").click();

  const money = (label: string, v: string) => dialog.getByLabel(label, { exact: true }).fill(v);
  const decimal = (label: string, v: string) =>
    dialog.getByText(label, { exact: true }).locator("xpath=ancestor::*[.//input][1]").locator("input").fill(v);

  await money("전환등 전 1주당 평가가액", "8500");
  await dialog.getByPlaceholder("전환등 전 발행주식총수").fill("1000000");
  await money("1주당 전환가액등", "5000");
  await dialog.getByPlaceholder("전환등 증가주식수", { exact: true }).fill("1000000");
  await dialog.getByRole("switch", { name: /주권상장법인/ }).click();
  await money("전환일 이후 2개월 종가평균", "8200");

  await dialog.getByRole("switch", { name: /초과분 자동산정/ }).click();
  await dialog.getByPlaceholder("인수(전환) 주식수", { exact: true }).fill("1000000");
  await dialog.getByPlaceholder("총인수가능 주식수").fill("1000000");
  await decimal("본인 전환전 지분율", "30");

  await dialog.getByRole("switch", { name: /이자손실분 자동계산/ }).click();
  await money("만기상환금액 (원금)", "5000000000");
  await decimal("사채발행이율", "3");
  await decimal("적정할인율 현가계수", "0.68058");
  await decimal("적정할인율 연금현가계수", "3.99271");
  return dialog;
}

async function calculate(page: Page) {
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test("사례4 나목 초과인수 후 전환 — 교부주식가액·초과주식수·이자손실분 → 526,264,550", async ({ page }) => {
  test.setTimeout(120_000);
  await fillCase4(page);
  await calculate(page);

  await expect(page.getByTestId("deemed-result-value")).toContainText("526,264,550");
  await expect(page.getByTestId("deemed-exclusion")).toHaveCount(0);

  const rows = page.getByTestId("deemed-result").locator("tbody tr");
  const expected: [RegExp, string][] = [
    [/^교부받은 주식가액/, "6,750"],
    [/^1주당 전환가액등/, "5,000"],
    [/^교부받은 주식수/, "700,000"],
    [/^이자손실분/, "698,735,450"],
    [/^인수 시 기과세 이익/, "0"],
    [/^증여재산가액/, "526,264,550"],
  ];
  await expect(rows).toHaveCount(expected.length);
  for (const [i, [label, amount]] of expected.entries()) {
    await expect(rows.nth(i).locator("td").nth(0)).toHaveText(label);
    await expect(rows.nth(i).locator("td").nth(1)).toHaveText(amount);
  }
});

test("짝 — 같은 수치라도 상장법인의 공모 발행(§9⑦)이면 나목은 적용 제외", async ({ page }) => {
  test.setTimeout(120_000);
  const dialog = await fillCase4(page);
  await dialog.getByTestId("cb-issuance-public_offering").click();
  await calculate(page);

  await expect(page.getByTestId("deemed-exclusion")).toContainText("모집방법");
});
