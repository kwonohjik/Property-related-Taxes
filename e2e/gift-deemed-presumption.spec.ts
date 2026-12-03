import { test, expect, type Page } from "@playwright/test";

import { clickAndExpectUrl } from "./_helpers/navigation";
import { calcAndWaitResult, fillDateAndVerify } from "./_helpers/tax-flow";

/** E2E: 증여로 보는 경우 — Phase 3 추정·의제 (§45 재산취득자금·§45의2 명의신탁). 상세 입력은 모달 안. */

async function openDetail(page: Page, type: string) {
  await page.getByTestId(`deemed-type-${type}`).click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("3");
  await dialog.getByLabel("일", { exact: true }).fill("15");
}
const closeDetail = (page: Page) => page.getByTestId("deemed-detail-confirm").click();

test.describe("증여로 보는 경우 — 추정·의제", () => {
  test("§45 재산취득자금 증여추정 취득10억·입증6억 → 4억 + 증여세 연결", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "acquisition_fund_presumption");
    await page.getByTestId("af-acquisition-value").fill("1000000000");
    await page.getByPlaceholder("입증된 금액 (원)").fill("600000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("400,000,000");
    await clickAndExpectUrl(page, page.getByTestId("deemed-to-wizard"), /\/calc\/gift-tax/);
  });

  test("§45 미입증액 기준금액 미만 → 미적용", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "acquisition_fund_presumption");
    await page.getByTestId("af-acquisition-value").fill("1000000000");
    await page.getByPlaceholder("입증된 금액 (원)").fill("850000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    // ⚠️ substring 단언 금지 — 「850,000,000」도 `toHaveText("0")`을 통과한다.
    await expect(page.getByTestId("deemed-result-value")).toHaveText("0");
  });

  test("§45 배제기준 40세 이상 주택 2억·입증0 → 배제", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "acquisition_fund_presumption");
    await page.getByTestId("af-acquisition-value").fill("200000000");
    await page.getByTestId("af-age-40").click();
    await page.getByTestId("af-class-house").click();
    for (const id of ["af-prior-house", "af-prior-other", "af-prior-debt"]) await page.getByTestId(id).fill("0");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toHaveText("0");
    await expect(page.getByTestId("deemed-fund-exclusion")).toContainText("배제기준 (사무처리규정 §42) — 배제");
  });

  test("§45의2 명의신탁 증여의제 재산5억·조세회피목적 → 5억", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "nominee_trust");
    await page.getByLabel("명의신탁 재산 가액", { exact: true }).fill("500000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("500,000,000");
  });

  test("§45의2 명의신탁 유상증자 신주: 1주당15,000×18,375 → 275,625,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "nominee_trust");
    await page.getByTestId("nt-mode-per_share").click();
    await page.getByPlaceholder("1주당 평가액 (원)").fill("15000");
    await page.getByLabel("명의신탁 신주 수", { exact: true }).fill("18375");
    // 참고·비교 입력 (이미지 29 — 평가원칙 비교 표시 활성)
    await page.getByPlaceholder("신주인수가액 (원)").fill("5000");
    await page.getByPlaceholder("권리락 단가 (원)").fill("13000");
    await page.getByPlaceholder("증자 전 평가액 (원)").fill("20000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("275,625,000");
    await expect(page.getByTestId("nominee-capital-increase")).toBeVisible();
    await expect(page.getByTestId("nominee-capital-increase")).toContainText("평가에 미적용");
    // #112 긍정 짝 — §45의2는 §43① 열거 밖(§45 다음이 §45의3)이라 중복적용 배제 고지가 없어야 한다
    await expect(page.getByTestId("deemed-dup-exclusion-note")).toHaveCount(0);
  });

  test("§45의2 2019.1.1. 전 명의개서(2015) — 명의자 납세·합산 대상 안내", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "nominee_trust");
    const dialog = page.getByTestId("deemed-detail-dialog");
    await dialog.getByLabel("연도").fill("2015");
    await dialog.getByLabel("월").fill("12");
    await dialog.getByLabel("일", { exact: true }).fill("1");
    await page.getByTestId("nt-mode-per_share").click();
    await page.getByPlaceholder("1주당 평가액 (원)").fill("15000");
    await page.getByLabel("명의신탁 신주 수", { exact: true }).fill("18375");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("275,625,000");
    const section = page.getByTestId("nominee-capital-increase");
    await expect(section).toContainText("납세의무자=명의자(수증자), 실제소유자 연대납부");
    await expect(section).not.toContainText("§4의2②");
  });

  test("§45의2 → 증여세 마법사 결과 카드: §55①1호 문구, 3천만원 공제 문구 없음", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "nominee_trust");
    await page.getByLabel("명의신탁 재산 가액", { exact: true }).fill("500000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await clickAndExpectUrl(page, page.getByTestId("deemed-to-wizard"), /\/calc\/gift-tax/);
    await fillDateAndVerify(page, { year: "2025", month: "3", day: "15" });
    await page.locator("select").first().selectOption("other");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^다음/ }).click();
    await calcAndWaitResult(page, { taxType: "gift" });
    const heading = page.getByTestId("aggregation-excluded-heading");
    await expect(heading).toContainText("합산배제증여재산 (§45의2 명의신탁)");
    await expect(heading).toContainText("§55①1호 과세표준 = 명의신탁재산의 금액(3천만원 공제 없음)");
    await expect(heading).not.toContainText("§41의3");
  });

  test("§45의2 2004.1.1. 전 의제분 — 증여재산가액만, 마법사 세액 계산 차단", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "nominee_trust");
    const dialog = page.getByTestId("deemed-detail-dialog");
    await dialog.getByLabel("연도").fill("2003");
    await page.getByTestId("nt-mode-per_share").click();
    await page.getByPlaceholder("1주당 평가액 (원)").fill("15000");
    await page.getByLabel("명의신탁 신주 수", { exact: true }).fill("18375");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("275,625,000");
    await expect(page.getByTestId("nominee-capital-increase")).toContainText("세액 계산 미지원");
    await clickAndExpectUrl(page, page.getByTestId("deemed-to-wizard"), /\/calc\/gift-tax/);
    await fillDateAndVerify(page, { year: "2003", month: "3", day: "15" });
    await page.locator("select").first().selectOption("other");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(/2004\.1\.1\. 전 명의신탁 증여의제는/).first()).toBeVisible();
  });
});
