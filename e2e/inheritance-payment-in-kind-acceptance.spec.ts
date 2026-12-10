/**
 * E2E: 상속세 물납 — 유가증권 수납가액 (상증령 §75①3호)
 *
 * 시나리오: 자녀 1명 · 토지 30억 + 처분 제한 상장주식 102,000주 × 15,000원(1,530,000,000원).
 *   주식은 이력 복원 경로(sessionStorage inheritanceTaxResumeInput)로 넣는다 — 상장주식 입력 UI는 이 기능 범위 밖.
 *   Step4: 물납 ON · 희망 물납액 396,000,000원 · 수납가액 하위 토글 ON · 종목 선택 ·
 *          신청일 2025.3.10.(100분의 30 시기) · 발송일 전일 1주당 5,000원 · 하락 사유 해당.
 * 기대: 결과 카드에 발송일 전일 전체평가액 510,000,000원 · 물납할 주식 79,200주(교재 ㉯와 같은 수치).
 *
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset,
  nextSteps,
  calcAndWaitResult,
  addHeir,
} from "./_helpers/tax-flow";

const STOCK = {
  id: "estate_listed_pik_sec",
  name: "갑사 주식",
  category: "listed_stock",
  listedStockAvgPrice: 15_000,
  listedStockShares: 102_000,
  isNewlyListedDisposalRestricted: true,
};

test("PIK-SEC-E2E-1: 수납가액 — 30% 이상 하락 + 사유 해당 → 79,200주", async ({ page }) => {
  test.setTimeout(120_000);

  // 마운트 hydration이 소비할 부분 폼 — stockItems만 넣고 나머지는 화면에서 입력
  await page.addInitScript((stock) => {
    if (!sessionStorage.getItem("pikSecSeeded")) {
      sessionStorage.setItem("pikSecSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({ stockItems: [stock] }));
    }
  }, STOCK);

  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await nextSteps(page, 3); // → Step4

  await page.getByRole("button", { name: /납부 방법/ }).click();
  await page.getByRole("switch", { name: /물납 신청/ }).click();
  await page.getByLabel("희망 물납액").fill("396000000");

  await page.getByRole("switch", { name: /유가증권 수납가액 계산/ }).click();
  await page.getByText("갑사 주식 (102,000주)").click();
  const dateBox = page.getByTestId("pik-sec-application-date");
  await dateBox.getByLabel("연도").fill("2025");
  await dateBox.getByLabel("월").fill("3");
  await dateBox.getByLabel("일").fill("10");
  await page.getByLabel("물납허가통지서 발송일 전일 1주당 평가액").fill("5000");
  await page.getByRole("switch", { name: /하락 사유에 해당/ }).click();
  // 다른 상속재산 = 토지 30억 — 빈칸은 ⑧에서 막힌다(0으로 보면 근거 없이 미달 세액이 가산됨)
  await page.getByLabel("물납 신청 주식 외 상속받은 다른 재산 가액").fill("3000000000");

  await calcAndWaitResult(page);

  const block = page.getByTestId("pik-sec-block");
  await expect(block).toBeVisible();
  await expect(block.getByTestId("pik-sec-verdict")).toContainText(
    "100분의 30 이상 하락 + 하락 사유 해당",
  );
  await expect(block).toContainText("510,000,000");
  await expect(block).toContainText("79,200주");
});

test("PIK-SEC-E2E-2: 수납가액 — 상속개시 후 유상증자 2회(재산세과-91) → 1주당 11,428 · 34,651주", async ({ page }) => {
  test.setTimeout(120_000);

  await page.addInitScript((stock) => {
    if (!sessionStorage.getItem("pikSecSeeded")) {
      sessionStorage.setItem("pikSecSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify({ stockItems: [stock] }));
    }
  }, STOCK);

  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await nextSteps(page, 3); // → Step4

  await page.getByRole("button", { name: /납부 방법/ }).click();
  await page.getByRole("switch", { name: /물납 신청/ }).click();
  await page.getByLabel("희망 물납액").fill("396000000");

  await page.getByRole("switch", { name: /유가증권 수납가액 계산/ }).click();
  await page.getByText("갑사 주식 (102,000주)").click();

  // 증자·감자 — 켜면 1행이 생긴다
  await page.getByRole("switch", { name: /상속개시 후 증자·감자 있음/ }).click();
  const row0 = page.getByTestId("pik-cc-row-0");
  await expect(row0).toBeVisible();
  await row0.getByRole("radio", { name: "유상증자" }).click();
  await row0.getByTestId("pik-cc-ratio-0").fill("0.4");
  await row0.getByLabel("신주 1주당 주금납입액").fill("5000");
  await page.getByTestId("pik-cc-add").click();
  const row1 = page.getByTestId("pik-cc-row-1");
  await row1.getByRole("radio", { name: "유상증자" }).click();
  await row1.getByTestId("pik-cc-ratio-1").fill("0.5");
  await row1.getByLabel("신주 1주당 주금납입액").fill("10000");
  await page.getByTestId("pik-cc-current-shares").fill("214200");

  const dateBox = page.getByTestId("pik-sec-application-date");
  await dateBox.getByLabel("연도").fill("2025");
  await dateBox.getByLabel("월").fill("3");
  await dateBox.getByLabel("일").fill("10");
  await page.getByLabel("물납허가통지서 발송일 전일 1주당 평가액").fill("11000");
  await page.getByLabel("물납 신청 주식 외 상속받은 다른 재산 가액").fill("3000000000");

  await calcAndWaitResult(page);

  const block = page.getByTestId("pik-sec-block");
  await expect(block).toBeVisible();
  const steps = block.getByTestId("pik-sec-capital-steps");
  await expect(steps).toContainText("12,142");
  await expect(steps).toContainText("11,428");
  await expect(block.getByTestId("pik-sec-verdict")).toContainText("평가기준일 가액으로 수납");
  await expect(block).toContainText("34,651주");
});
