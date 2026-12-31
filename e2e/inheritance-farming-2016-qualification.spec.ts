/**
 * E2E: 2016.2.5. 전 상속의 영농상속공제 — 영농 상속인을 알 수 없는데 2명이 받으면 계산을 막고,
 * 5단계 화면에서 자격자를 고르면 풀린다. 협의분할 미입력에 비자격 상속인 몫이 있으면 공제 0 (구 상증령 §16①).
 * 이력 「수정」 경로로 폼을 채운다.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const E = 100_000_000;
const FORM = {
  deathDate: "2016-01-15",
  heirs: [
    { id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" },
    { id: "을", relation: "child", name: "을", birthDate: "1982-01-01", gender: "female" },
  ],
  estateItems: [
    { id: "f", category: "real_estate_land", name: "논", marketValue: 10 * E, farmingCategory: "farmland" },
    { id: "z", category: "cash", name: "현금", marketValue: 20 * E },
  ],
};

const toggle = (page: Page, name: RegExp) => page.getByRole("switch", { name }).first();

async function turnOn(page: Page, name: RegExp) {
  await toggle(page, name).click();
  await expect(toggle(page, name)).toHaveAttribute("aria-checked", "true");
}

const calculate = (page: Page) => page.getByRole("button", { name: "계산하기", exact: true }).click();
const breakdown = (page: Page) => page.getByTestId("deduction-breakdown-section");

test("영농 상속인 미상이면 차단 → 갑만 자격이면 0 · 협의분할 안내 → 갑·을 자격이면 10억", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript((f) => {
    if (!sessionStorage.getItem("farm2016Seeded")) {
      sessionStorage.setItem("farm2016Seeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, FORM);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("step-circle-4").click();
  await calculate(page);
  const error = page.getByTestId("inheritance-step-error");
  await expect(error).toContainText("누가 영농에 종사하는 상속인인지 알 수 없습니다");

  const group = page.getByTestId("step4-group-deduction");
  if ((await group.getAttribute("data-open")) !== "true") await group.locator("button[aria-expanded]").first().click();
  await expect(group).toHaveAttribute("data-open", "true");

  await turnOn(page, /영농상속공제 요건 입력/);
  await turnOn(page, /전부터 계속 직접 영농 종사/);
  await turnOn(page, /^거주지 충족/);
  await turnOn(page, /18세 이상/);
  await turnOn(page, /2년 이상 직접 영농 종사/);
  await turnOn(page, /상속인 거주지 충족/);
  // 일괄 토글만으로는 누가 영농 상속인인지 알 수 없다
  await expect(group.getByText("영농 상속인 선택 필요")).toBeVisible();
  await calculate(page);
  await expect(error).toContainText("누가 영농에 종사하는 상속인인지 알 수 없습니다");

  await turnOn(page, /자녀 \(갑\)/);
  await expect(group.getByText("자격 미충족")).toBeVisible();
  await calculate(page);
  await expect(breakdown(page)).toBeVisible({ timeout: 30_000 });
  await expect(breakdown(page)).toContainText("협의분할을 입력하지 않은 영농상속재산");
  await expect(breakdown(page)).toContainText("영농상속 공제 (구 §18②2호)0");
  // 미충족 사유는 카드를 따로 펼치지 않아도 보인다
  await page.getByTestId("deduction-breakdown-toggle").click();
  await expect(breakdown(page).getByText(/자격 미충족으로 공제 적용 불가/)).toBeVisible();

  await page.getByRole("button", { name: "바로 앞 단계로 돌아가기" }).first().click();
  const again = page.getByTestId("step4-group-deduction");
  await expect(again).toBeVisible();
  if ((await again.getAttribute("data-open")) !== "true") await again.locator("button[aria-expanded]").first().click();
  await turnOn(page, /자녀 \(을\)/);
  await calculate(page);
  await expect(breakdown(page)).toBeVisible({ timeout: 30_000 });
  await expect(breakdown(page)).toContainText("영농상속 공제 (구 §18②2호)1,000,000,000▼");
  await expect(page.getByText("394,200,000").first()).toBeVisible();
});
