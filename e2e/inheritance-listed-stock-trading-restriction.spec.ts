/**
 * E2E: 상장주식 매매거래정지·관리종목 사용자 선언 (상증령 §52의2③ · 상증규 §16의3②)
 *
 * 키움 자동조회는 현재 상태만 알아 과거 평가기준일을 판정하지 못하므로, 상장주식 카드의 선언 칸이
 * 상장 평가 대상 여부를 가른다. 토글 OFF=해당 없음(기본), ON+미선택=차단, 거래소 기준=차단(비상장 안내),
 * 정상 거래 예외=통과.
 *
 * 차단은 StockItemEditor의 `ls-preview-blocked` 카드로 보인다(⑧ listedStockPremiumError 단일 술어).
 */

import { test, expect, type Page, type Request } from "@playwright/test";
import { addHeir, closeHeirEditModal, closeStockModal, fillDateAndVerify } from "./_helpers/tax-flow";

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

// ── 계산 요청 body 도달(⑫ Zod가 선언 필드를 조용히 지우지 않는지) ──────────────────────────
// 화면 차단 단언만으로는 선언 필드가 API까지 가는지 알 수 없다 — 요청 body를 직접 본다.
// 평균 종가 8,452 × 100주 = 845,200원(할증 없음).

const isCalcRequest = (r: Request) => r.url().includes("/api/calc/inheritance") && r.method() === "POST";

async function setupListedStock(page: Page) {
  await page.goto("/calc/inheritance-tax");
  // hydration 대기 — 클릭·fill 유실 방지(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2026", month: "5", day: "15" });
  await addHeir(page, "heir", "child");
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();
  await openListedStockCard(page);
  await page.getByPlaceholder("주식 수 입력").fill("100");
  await page.getByTestId("ls-avg-price").fill("8452");
}

async function goToLastStep(page: Page) {
  await closeStockModal(page);
  for (let i = 0; i < 6; i++) {
    const nextBtn = page.getByRole("button", { name: /^다음/ });
    if (await nextBtn.isVisible().catch(() => false)) {
      await nextBtn.click();
      await page.waitForTimeout(200);
    }
  }
}

test.describe("상장주식 §52의2③ 선언 — 계산 요청 body", () => {
  test("정상 거래 예외 → 두 필드가 body에 도달 · 200 · 예외 고지 · 평가액 불변", async ({ page }) => {
    test.setTimeout(120_000);
    await setupListedStock(page);
    await toggleSwitch(page).click();
    await page.getByText(/^공시의무 위반 및 사업보고서제출의무 위반 등으로/).click();
    await goToLastStep(page);

    const reqP = page.waitForRequest(isCalcRequest);
    const resP = page.waitForResponse((r) => isCalcRequest(r.request()));
    await page.getByRole("button", { name: /계산하기/ }).click();
    const body = (await reqP).postDataJSON();
    const res = await resP;

    const item = [...(body.stockItems ?? []), ...(body.estateItems ?? [])].find(
      (i: { category: string }) => i.category === "listed_stock",
    );
    expect(item.listedStockTradingRestriction).toBe(true);
    expect(item.listedStockTradingRestrictionKind).toBe("normal_trading_exception");
    expect(res.ok()).toBe(true);

    await page.getByRole("button", { name: /재산 평가 내역 \(1건\)/ }).click();
    await expect(page.getByText(/공시의무 위반 및 사업보고서제출의무 위반/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/845,200/).first()).toBeVisible();
  });

  test("토글 OFF(기본) → 두 필드가 body에 없다", async ({ page }) => {
    test.setTimeout(120_000);
    await setupListedStock(page);
    await goToLastStep(page);

    const reqP = page.waitForRequest(isCalcRequest);
    const resP = page.waitForResponse((r) => isCalcRequest(r.request()));
    await page.getByRole("button", { name: /계산하기/ }).click();
    const raw = (await reqP).postData() ?? "";
    expect(raw).not.toContain("listedStockTradingRestriction");
    expect((await resP).ok()).toBe(true);
  });

  test("거래소 기준 → 1단계 「다음」에서 막혀 계산 요청 0건", async ({ page }) => {
    test.setTimeout(120_000);
    const calls: string[] = [];
    page.on("request", (r) => {
      if (isCalcRequest(r)) calls.push(r.url());
    });
    await setupListedStock(page);
    await toggleSwitch(page).click();
    await page.getByText(/^거래소가 정하는 기준에 따른 매매거래정지·관리종목 지정/).click();
    await closeStockModal(page);
    await page.getByRole("button", { name: /^다음/ }).click();

    await expect(page.getByText(/비상장주식으로 추가해 평가하세요/).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("button", { name: /계산하기/ })).toHaveCount(0);
    expect(calls).toHaveLength(0);
  });
});
