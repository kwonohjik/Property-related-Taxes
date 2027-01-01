/**
 * E2E: 주식 — 분할로 취득한 주식의 1주당 취득가액 (소득세법 시행령 §163①5호 · 집행기준 97-163-9)
 *
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2-4·§2-5
 *
 * ⚠️ anchor가 증명하지 못하는 것을 여기서 증명한다 — 「입력 UI가 실제로 존재하고, 거기 넣은 값이 request body를
 *    거쳐 세액까지 간다」(⑫⑬⑭ 침묵 strip 탐지). anchor는 폼 객체에서 출발해 UI가 없어도 통과한다.
 *
 * 사례(집행기준 97-163-9) — 분할 전 취득비용 130억 · 분할 전 보유 5,000,000주 · 감소 3,000,000주 · 교부 1,000,000주
 *   1주당 취득가액 = 130억 × 3,000,000/5,000,000 ÷ 1,000,000 = 7,800 → 양도 1,000,000주 취득가액 7,800,000,000
 *
 * SA-1 사례 재현 — 카드·미리보기·사이드바 · request body(신규 필드) · 산출 취득가액 · 결과 카드
 * SA-2 필수 4종 빈칸이면 다음 단계로 못 간다(자동 0 금지)
 * SA-3 단건 → 분할 양도 전환 때 입력 7필드가 첫 매수 lot으로 이관된다
 * SA-4 새로고침 후에도 입력이 복원된다(③ normalize)
 *
 * 실행(워크트리): E2E_PORT=3147 npx playwright test e2e/stock-split-acquisition.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { gotoStockTransferTax, fillByLabel } from "./_helpers/stock-item-fill";
import { fillCombinedHolding } from "./_helpers/stock-item-fill";

async function fillDateCard(page: Page, label: string, ymd: [string, string, string]) {
  const card = page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) }).first();
  await card.locator('input[aria-label="연도"]').fill(ymd[0]);
  await card.locator('input[aria-label="월"]').fill(ymd[1]);
  await card.locator('input[aria-label="일"]').fill(ymd[2]);
}

async function waitHydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="종목명을 입력하세요"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

/** 1단계 — 비상장 대주주 · 취득원인 합병·분할 · 양도 1,000,000주 */
async function fillStep1(page: Page) {
  await page.getByPlaceholder("종목명을 입력하세요").fill("분할취득예제");
  await page.getByRole("radio", { name: "비상장" }).first().click();
  await fillCombinedHolding(page);
  await page.getByRole("radio", { name: /^합병·분할/ }).first().click();
  await fillDateCard(page, "취득일", ["2002", "01", "01"]);
  await fillDateCard(page, "종전 주식 취득일 (§104②3)", ["2000", "01", "01"]);
  await fillDateCard(page, "양도일", ["2025", "07", "01"]);
  await page.locator('[data-slot="field-card"]').filter({ hasText: "본인 단독 지분율" }).locator("input").first().fill("60");
  await page.locator('[data-slot="field-card"]').filter({ hasText: "본인 단독 시가총액" }).locator("input").first().fill("2000000000");
  await page.locator('[data-slot="field-card"]').filter({ hasText: "양도 주식수" }).locator("input").first().fill("1000000");
  await page.locator('[data-slot="field-card"]').filter({ hasText: "발행주식 총수" }).locator("input").first().fill("10000000");
}

async function toStep2(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
}

const splitSwitch = (page: Page) => page.getByTestId("split-acq-toggle").getByRole("switch").first();

async function setSplitAcq(page: Page, on: boolean) {
  const sw = splitSwitch(page);
  if ((await sw.getAttribute("aria-checked")) === String(on)) return;
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", String(on));
}

async function fillCase(page: Page) {
  await page.getByTestId("split-acq-pre-split-cost").fill("13000000000");
  await page.getByTestId("split-acq-pre-split-shares").fill("5000000");
  await page.getByTestId("split-acq-reduced-shares").fill("3000000");
  await page.getByTestId("split-acq-delivered-shares").fill("1000000");
}

test.describe("주식 — 분할로 취득한 주식의 1주당 취득가액 (영 §163①5호)", () => {
  test("SA-1: 사례 재현 → 미리보기 7,800 → body → 취득가액 7,800,000,000 → 결과 카드", async ({ page }) => {
    test.setTimeout(150_000);
    await gotoStockTransferTax(page);
    await waitHydrated(page);
    await fillStep1(page);
    await toStep2(page);
    await fillByLabel(page, "양도가액 합계", "20000000000");

    // 켜기 전에는 입력칸이 없고 범위 안내(합병·물적분할은 대상 아님)가 있다
    await expect(page.getByTestId("split-acq-toggle")).toBeVisible();
    await expect(page.getByTestId("split-acq-body")).toHaveCount(0);
    await expect(page.getByTestId("split-acq-toggle")).toContainText("합병(소령 §163①4호)·물적분할은 이 계산 대상이 아닙니다");
    await setSplitAcq(page, true);
    await expect(page.getByTestId("split-acq-body")).toBeVisible();
    // 켜면 단가·합계 입력 칸은 숨는다
    await expect(page.locator('input[name="acquisitionActualInputMode"]')).toHaveCount(0);

    // 필수 입력 전에는 산출 대기 — 0·추정값 없음
    await expect(page.getByTestId("split-acq-preview-pending")).toBeVisible();
    await fillCase(page);
    await expect(page.getByTestId("split-acq-preview-per-share")).toContainText("7,800");
    await expect(page.getByTestId("split-acq-preview-reduced-cost")).toContainText("7,800,000,000");
    // 사이드바 — 결과 전 취득가액 = 산출 1주당 × 양도 주식수
    await expect(page.getByText("7,800,000,000").first()).toBeVisible();

    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
    await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2025");
    await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("08");
    await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("31");

    const calc = page.waitForResponse(
      (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: "결과 보기" }).click();
    const resp = await calc;
    expect(resp.ok()).toBeTruthy();

    // ⑬ request body — 신규 필드가 실제로 실렸는가 (⑫⑭ 침묵 strip 탐지)
    const req = JSON.parse(resp.request().postData() ?? "{}");
    expect(req.splitAcquisition).toEqual({
      preSplitTotalCost: 13_000_000_000,
      preSplitShares: 5_000_000,
      reducedShares: 3_000_000,
      deliveredShares: 1_000_000,
    });
    expect(req.acquisitionActualInputMode).toBe("per_share");

    // 취득가액까지 도달 + echo
    const json = await resp.json();
    expect(json.result.acquisitionPrice).toBe(7_800_000_000);
    expect(json.result.splitAcquisitionDetail.perShareCost).toBe(7_800);

    // 결과 카드 — 산식·각 값
    await expect(page.getByTestId("split-acq-result-card")).toBeVisible();
    await expect(page.getByTestId("split-acq-result-per-share")).toContainText("7,800");
    await expect(page.getByTestId("split-acq-result-card")).toContainText("분할 전 주식 취득비용");
  });

  test("SA-2: 필수 4종이 비어 있으면 다음 단계로 가지 못한다 — 자동 0 없음", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStockTransferTax(page);
    await waitHydrated(page);
    await fillStep1(page);
    await toStep2(page);
    await fillByLabel(page, "양도가액 합계", "20000000000");
    await setSplitAcq(page, true);

    await page.getByRole("button", { name: /^다음/ }).click();
    // 2단계에 머문다 — 단계 표시줄에는 「필요경비·신고」가 항상 있으므로 2단계 입력 칸이 그대로 보이는지로 판정
    await expect(page.getByTestId("split-acq-body")).toBeVisible();
    await expect(page.getByTestId("split-acq-pre-split-cost")).toBeVisible();
  });

  test("SA-3: 단건 → 분할 양도 전환 — 입력 7필드가 첫 매수 lot으로 이관된다", async ({ page }) => {
    test.setTimeout(150_000);
    await gotoStockTransferTax(page);
    await waitHydrated(page);
    await fillStep1(page);
    await toStep2(page);
    await setSplitAcq(page, true);
    await fillCase(page);
    await page.getByTestId("split-acq-cash-received").fill("300000000");
    await page.getByRole("button", { name: /^이전/ }).first().click();
    await expect(page.getByPlaceholder("종목명을 입력하세요")).toBeVisible();

    await page.getByRole("radio", { name: /^분할 양도/ }).first().click();
    // 첫 매수 lot의 카드 — 토글이 켜진 채 값이 그대로
    await expect(page.getByTestId("split-acq-lot-0-toggle")).toBeVisible();
    await expect(page.getByTestId("split-acq-lot-0-pre-split-cost")).toHaveValue("13,000,000,000");
    await expect(page.getByTestId("split-acq-lot-0-delivered-shares")).toHaveValue("1,000,000");
    await expect(page.getByTestId("split-acq-lot-0-cash-received")).toHaveValue("300,000,000");
    // 단가 칸은 읽기 전용 자동 산출 — (7,800,000,000 − 300,000,000) ÷ 1,000,000 = 7,500
    await expect(page.getByTestId("lot-0-per-share-auto")).toHaveValue("7,500");
  });

  test("SA-4: 새로고침 후에도 입력이 복원된다", async ({ page }) => {
    test.setTimeout(150_000);
    await gotoStockTransferTax(page);
    await waitHydrated(page);
    await fillStep1(page);
    await toStep2(page);
    await setSplitAcq(page, true);
    await fillCase(page);

    await page.reload();
    await page.waitForLoadState("networkidle");
    await waitHydrated(page);
    // 복원 후 현재 단계(2단계)가 유지되지 않을 수 있어 단계 판정은 하지 않고, 2단계로 이동해 값만 본다
    if (!(await page.getByTestId("split-acq-toggle").isVisible().catch(() => false))) {
      await page.getByRole("button", { name: /^다음/ }).click();
    }
    await expect(page.getByTestId("split-acq-toggle")).toBeVisible({ timeout: 10_000 });
    await expect(splitSwitch(page)).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("split-acq-pre-split-cost")).toHaveValue("13,000,000,000");
    await expect(page.getByTestId("split-acq-preview-per-share")).toContainText("7,800");
  });
});
