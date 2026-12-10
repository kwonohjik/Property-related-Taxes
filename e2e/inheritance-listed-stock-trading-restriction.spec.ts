/**
 * E2E: 상장주식 매매거래정지·관리종목 사용자 선언 (상증령 §52의2③ · 상증규 §16의3②)
 *
 * 키움 자동조회는 현재 상태만 알아 과거 평가기준일을 판정하지 못하므로, 상장주식 카드의 선언 칸이
 * 상장 평가 대상 여부를 가른다. 토글 OFF=해당 없음(기본), ON+미선택=차단, 거래소 기준=차단(비상장 안내),
 * 정상 거래 예외=통과.
 *
 * 차단은 StockItemEditor의 `ls-preview-blocked` 카드로 보인다(⑧ listedStockPremiumError 단일 술어).
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";

async function gotoStep1WithDeathDate(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await page.getByLabel("연도").first().fill("2026");
  await page.getByLabel("월").first().fill("5");
  await page.getByLabel("일").first().fill("15");
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function openListedStockCard(page: Page) {
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByText("상장주식", { exact: true }).click();
}

const toggleSwitch = (page: Page) => page.getByTestId("ls-trading-restriction-toggle").getByRole("switch");
const blocked = (page: Page) => page.getByTestId("ls-preview-blocked");

test.describe("상장주식 §52의2③ 매매거래정지·관리종목 선언", () => {
  test("기본 OFF — 구분 라디오·차단 카드가 없다", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithDeathDate(page);
    await openListedStockCard(page);

    await expect(page.getByTestId("ls-trading-restriction-toggle")).toBeVisible();
    await expect(page.getByTestId("ls-trading-restriction-kind")).toHaveCount(0);
    await expect(blocked(page)).toHaveCount(0);
  });

  test("ON + 미선택 → 구분 선택 필요로 차단", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithDeathDate(page);
    await openListedStockCard(page);

    await toggleSwitch(page).click();
    await expect(page.getByTestId("ls-trading-restriction-kind")).toBeVisible();
    await expect(blocked(page)).toContainText("해당 구분을 골라야 합니다");
  });

  test("거래소 기준 선택 → 비상장 평가 안내로 차단, 예외 선택 → 차단 해제", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithDeathDate(page);
    await openListedStockCard(page);

    await toggleSwitch(page).click();
    await page.getByText(/^거래소가 정하는 기준에 따른 매매거래정지·관리종목 지정/).click();
    await expect(blocked(page)).toContainText("상장주식 평가 대상이 아닙니다");
    await expect(blocked(page)).toContainText("비상장주식으로 추가해 평가하세요");

    await page.getByText(/^공시의무 위반 및 사업보고서제출의무 위반 등으로/).click();
    await expect(blocked(page)).toHaveCount(0);
  });

  test("토글을 끄면 구분이 지워지고 차단도 풀린다", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep1WithDeathDate(page);
    await openListedStockCard(page);

    await toggleSwitch(page).click();
    await page.getByText(/^거래소가 정하는 기준에 따른 매매거래정지·관리종목 지정/).click();
    await expect(blocked(page)).toBeVisible();

    await toggleSwitch(page).click();
    await expect(blocked(page)).toHaveCount(0);
    // 다시 켜면 이전 선택이 남아 있지 않다(기본값 없음)
    await toggleSwitch(page).click();
    await expect(blocked(page)).toContainText("해당 구분을 골라야 합니다");
  });
});
