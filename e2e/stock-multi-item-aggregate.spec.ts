/**
 * E2E: 주식 다종목 합산신고 — §103①2호 공동 기본공제 + 별지 제84호서식 종목별 열
 *
 * 계획서: docs/02-design/features/foreign-stock-118-6-limit-bc-apportionment.plan.md (Phase 5~7)
 *
 * ## 무엇을 증명하는가
 *
 * 엔진·API는 PR #1223·#1224에서 완성됐지만 **사용자가 도달할 경로가 없었다**
 * (클라이언트가 `items`를 한 번도 보내지 않았다). 이 spec은 실제 브라우저에서 종목을 2건
 * 입력해 **합산 경로가 실제로 호출되고 서식이 종목별 열로 렌더되는지**를 본다.
 *
 * 🔑 종목 확정 버튼은 **마지막 입력 단계(3단계)**에 있다 — 양도가액은 2단계, 필요경비·신고는
 *    3단계라 1단계에서 확정하면 금액이 빈 종목이 목록에 들어간다.
 *
 * 실행: E2E_PORT=3200 npx playwright test e2e/stock-multi-item-aggregate.spec.ts
 * 정책: [[feedback_browser_verify_with_playwright]] · [[feedback_worktree_e2e_port_isolation]]
 */

import { test, expect, type Locator, type Page } from "@playwright/test";

import { gotoStockTransferTax, fillItemThroughStep3, fillByLabel } from "./_helpers/stock-item-fill";
import { fillCombinedHolding } from "./_helpers/stock-item-fill";
import { chooseAcqPerShare } from "./_helpers/stock-acq-input-mode";

async function fillDate(scope: Locator, ymd: string, nth = 0) {
  const [y, m, d] = ymd.split("-");
  await scope.locator('input[type="text"][aria-label="연도"]').nth(nth).fill(y);
  await scope.locator('input[type="text"][aria-label="월"]').nth(nth).fill(m);
  await scope.locator('input[type="text"][aria-label="일"]').nth(nth).fill(d);
}

/** 비상장 비중소 대주주 — 1년 미만 30% 가 걸리는 축 */
async function fillMajor(page: Page) {
  await page.locator('[data-slot="field-card"]').filter({ hasText: "본인 단독 지분율" }).locator("input").first().fill("5");
}

async function goNext(page: Page, heading: string) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(heading).first()).toBeVisible({ timeout: 10_000 });
}

async function fillIssuedShares(page: Page) {
  await page
    .locator('[data-slot="field-card"]')
    .filter({ hasText: "발행주식 총수" })
    .locator("input")
    .first()
    .fill("100000");
}

test.describe("주식 다종목 합산신고", () => {
  test("MI-E2E-1: 1단계 목록 카드는 **확정 버튼 없이** 현황만 보인다", async ({ page }) => {
    await gotoStockTransferTax(page);
    await expect(page.getByText(/양도 종목 \(1건\)/)).toBeVisible();
    // 금액을 채우기 전 단계라 확정 버튼이 있으면 안 된다.
    await expect(page.getByTestId("stock-item-add")).toHaveCount(0);
  });

  test("MI-E2E-2: 3단계에서 종목을 확정하면 목록에 쌓이고 1단계로 돌아간다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStockTransferTax(page);
    await fillItemThroughStep3(page, "첫째종목", { y: "2024", m: "02", d: "01" });

    const addBtn = page.getByTestId("stock-item-add");
    await expect(addBtn).toBeEnabled();
    await addBtn.click();

    // 1단계로 복귀 + 목록 1건 + 편집기는 2번째 종목
    await expect(page.getByPlaceholder("종목명을 입력하세요")).toHaveValue("");
    await expect(page.getByText(/양도 종목 \(2건\)/)).toBeVisible();
    await expect(page.getByTestId("stock-item-edit-0")).toBeVisible();
  });

  test("MI-E2E-3: 확정한 종목을 삭제하면 목록에서 빠진다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStockTransferTax(page);
    await fillItemThroughStep3(page, "삭제될종목", { y: "2024", m: "03", d: "01" });
    await page.getByTestId("stock-item-add").click();
    await expect(page.getByTestId("stock-item-remove-0")).toBeVisible();

    await page.getByTestId("stock-item-remove-0").click();

    await expect(page.getByTestId("stock-item-remove-0")).toHaveCount(0);
    await expect(page.getByText(/양도 종목 \(1건\)/)).toBeVisible();
  });

  test("MI-E2E-4: 2종목 계산 → items 전송 · 기본공제 1회 · 서식 종목별 열", async ({ page }) => {
    test.setTimeout(180_000);
    await gotoStockTransferTax(page);

    // 종목 1 (2월 양도 — §103②로 기본공제를 가져간다)
    await fillItemThroughStep3(page, "첫째종목", { y: "2024", m: "02", d: "01" });
    await page.getByTestId("stock-item-add").click();

    // 종목 2 (9월 양도)
    await fillItemThroughStep3(page, "둘째종목", { y: "2024", m: "09", d: "01" });

    const calcResponse = page.waitForResponse(
      (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
      { timeout: 60_000 },
    );
    await page.getByRole("button", { name: "결과 보기" }).click();
    const resp = await calcResponse;
    expect(resp.ok()).toBeTruthy();

    // ⑬ 클라이언트가 **items 배열**을 보낸다 (종전에는 단건 body였다)
    const reqBody = JSON.parse(resp.request().postData() ?? "{}");
    expect(Array.isArray(reqBody.items)).toBe(true);
    expect(reqBody.items).toHaveLength(2);
    expect(reqBody.deductionMode).toBe("aggregate");

    // §103①2호 — 기본공제 250만원이 **한 번만**
    const json = await resp.json();
    expect(json.result.basicDeductionByGroup.stock).toBe(2_500_000);

    // 다종목 합산 요약 카드 + 별지 제84호서식 종목별 열
    await expect(page.getByText(/다종목 합산 \(2건\)/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/다자산 합산 \(2종목\)/)).toBeVisible();

    // ⑥ 사이드바가 **신고 전체**를 말한다 — 종전에는 편집 중 1건만 보였다(Phase D · A-1)
    await expect(page.getByText("2건 합산")).toBeVisible();
    // 결과 표(StockAggregateResultTable)에도 같은 라벨이 생겼다 — 사이드바·결과 표 둘 다 보이는지 따로 본다 (RO2612 D1)
    await expect(page.getByText("양도소득금액 합계")).toHaveCount(2);
    await expect(page.getByText(/계산 결과 \(2종목 합산/)).toBeVisible();

    // ⑦ 증권거래세 합계 — 엔진은 계산했는데 화면에 나온 적이 없었다(Phase D · A-2)
    await expect(page.getByText("증권거래세 합계 (정보성)")).toBeVisible();
    await expect(page.getByText(/별도로 납부/)).toBeVisible();
  });

  /**
   * MI-E2E-5 (Phase E · A-3) — **불완전 종목이 목록에 들어가면 계산이 종목을 지목해 막는다.**
   *
   * 🔄 **경로가 바뀌었다 (F-8b, 2026-09-25).** 종전에는 「종목명·시장만 넣고 사이드바로 ③에
   *    점프」해 확정 게이트(종목명+시장 2개)를 통과시켰다. 그 점프는 이제 `handleStepJump`가
   *    막는다 — ③에 가려면 ①②가 유효해야 한다.
   *
   * 🔑 **그래도 불완전 종목은 만들 수 있다.** 입력하던 종목을 두고 목록의 다른 종목을 「수정」하면,
   *    입력하던 종목이 빈칸이 있는 채로 목록에 들어간다(`editSavedItem`). ③의 미납세액·납부기한·신고일은
   *    신고 전체에 하나라 다음 종목의 편집기에서도 막히므로 수단이 되지 못한다(ST-55·ST-56). 이 테스트의 **주제**
   *    (`validateFilingItems`가 몇 번째 종목인지 지목한다)는 그대로 살아 있고,
   *    **수단**만 바뀌었다. 종전 수단으로 다시 쓰면 게이트 회귀를 놓친다
   *    ([[feedback_shared_assertion_reversal_erases_sibling_net]]).
   *
   * 종전에는 그대로 계산돼 엔진이 `transferDate.getTime is not a function` 으로 터졌고
   * (500), 사용자는 어느 종목이 문제인지 알 수 없었다.
   */
  test("MI-E2E-5: 불완전 종목을 확정하면 계산이 **종목을 지목해** 막힌다", async ({ page }) => {
    test.setTimeout(180_000);
    await gotoStockTransferTax(page);

    // 1) 완전한 종목을 하나 확정한다.
    await fillItemThroughStep3(page, "정상종목", { y: "2024", m: "09", d: "01" });
    await page.getByTestId("stock-item-add").click();

    // 2) 다음 종목은 이름만 적은 채 확정한 종목을 「수정」한다 → 적던 종목이 목록으로 간다.
    await page.getByPlaceholder("종목명을 입력하세요").fill("빈종목");
    await page.getByTestId("stock-item-edit-0").click();
    await expect(page.getByPlaceholder("종목명을 입력하세요")).toHaveValue("정상종목");
    await expect(page.getByText("입력 미완료")).toBeVisible();

    // 3) 편집기(정상종목)는 유효하므로 「결과 보기」까지 간다.
    await goNext(page, "양도·취득가액");
    await goNext(page, "필요경비·신고");

    // 4) 계산 시도 → 순번과 종목명으로 지목해 차단 (종전에는 500)
    await page.getByRole("button", { name: "결과 보기" }).click();
    await expect(page.getByText(/1번째 종목 「빈종목」/)).toBeVisible({ timeout: 15_000 });
  });

  /**
   * MI-E2E-6 (ST-41) — 분할 종목의 장기분 1억·단기분 1억 + 다른 종목의 단기 차손 1억.
   * 차손은 단기분에서 먼저 빠진다 → 남은 장기 1억: (1억 − 250만) × 20% = 19,500,000
   */
  test("MI-E2E-6: 혼합 분할 종목의 단기분에서 차손을 먼저 통산한다", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoStockTransferTax(page);

    await page.getByPlaceholder("종목명을 입력하세요").fill("혼합종목");
    await page.getByRole("radio", { name: "비상장" }).first().click();
    await fillCombinedHolding(page);
    await page.getByRole("radio", { name: "분할 양도" }).first().click();
    const lots = ["2024-01-10", "2026-01-05"];
    for (const [i, date] of lots.entries()) {
      await page.getByRole("button", { name: /매수 행 추가/ }).click();
      const card = page.locator("div.border-amber-300").filter({ hasText: `매수 #${i + 1}` });
      await fillDate(card, date);
      await card.locator('[data-slot="field-card"]').filter({ hasText: "주식수" }).locator("input").first().fill("1000");
      await card.locator(`div:has(> label:has-text('1주당 단가')) input[type="text"]`).first().fill("100000");
    }
    await page.getByRole("button", { name: /매도 행 추가/ }).click();
    const sale = page.locator("div.border-emerald-300").filter({ hasText: "매도 #1" });
    await fillDate(sale, "2026-06-01");
    await sale.locator('[data-slot="field-card"]').filter({ hasText: "주식수" }).locator("input").first().fill("2000");
    await sale.locator(`div:has(> label:has-text('1주당 단가')) input[type="text"]`).first().fill("200000");
    await page.getByText("선입선출법", { exact: true }).click();
    await fillIssuedShares(page);
    await fillMajor(page);
    await goNext(page, "양도·취득가액");
    await goNext(page, "필요경비·신고");
    await fillDate(page.locator("body"), "2026-08-31");
    await page.getByTestId("stock-item-add").click();

    await page.getByPlaceholder("종목명을 입력하세요").fill("단기차손종목");
    await page.getByRole("radio", { name: "비상장" }).first().click();
    await fillCombinedHolding(page);
    await fillDate(page.locator("body"), "2026-01-05", 0);
    await fillDate(page.locator("body"), "2026-06-01", 1);
    await fillByLabel(page, "양도 주식수", "1000");
    await fillIssuedShares(page);
    await fillMajor(page);
    await goNext(page, "양도·취득가액");
    await fillByLabel(page, "양도가액 합계", "100000000");
    await chooseAcqPerShare(page);
    await fillByLabel(page, "1주당 취득가액", "200000");
    await goNext(page, "필요경비·신고");

    const calcResponse = page.waitForResponse(
      (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
      { timeout: 60_000 },
    );
    await page.getByRole("button", { name: "결과 보기" }).click();
    const resp = await calcResponse;
    expect(resp.status()).toBe(200);
    const json = await resp.json();
    expect(json.result.items[0].calculatedTax).toBe(19_500_000);
    expect(json.result.totalCalculatedTax).toBe(19_500_000);
    await expect(page.getByText("단기분 동일그룹 -100,000,000원")).toBeVisible({ timeout: 30_000 });
  });
});
