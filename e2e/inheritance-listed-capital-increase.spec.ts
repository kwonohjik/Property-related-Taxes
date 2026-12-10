/**
 * E2E: PR-L3 — §63②3호 상장법인 증자 신주(미상장) 평가
 *
 * 시나리오:
 *   T-L3-A: 상장주식 카드에 §63②3호 ToggleCard 표시 (기본 OFF)
 *   T-L3-1: §63②3호 ON → 액면 5,000·배당률 0.05·사업연도개시일 2022-01-01·배당기산일 2022-07-01
 *           → 시행규칙 §18② 배당차액 자동 산출(⑫ 250·⑭ 181·⑮ 123) → preview "50,000 − 123" + 49,877 × 100주
 *           (사업연도개시일 미입력이면 산출 박스가 «입력이 더 필요» 안내)
 *   T-L3-4: 계산 요청 body에 사업연도개시일이 실려 가고(⑫ strip 방지) 직접 입력 배당차액은 없으며, 서버 평가액이 화면과 같다
 *   T-L3-2: 단서 ON → 배당차액 차감 0 (가목 동일 5,000,000)
 *   T-L3-3: §63②3호 OFF(기본) → 기존 동작 5,000,000 (배당차액 행 없음)
 *
 * ★ 검증: §63②3호 차감(§57③·§18②)이 입력 preview에 반영 + 단서(배당기산일 동일→0) UI 배선.
 *   (perShare·totalValue numeric은 엔진 anchor 10건으로 별도 고정 — e2e는 UI 배선·차감 표시만.)
 *
 * Plan: docs/00-pm/inheritance-stock-capital-increase-new-shares-section-63-2-3.plan.md
 * UI Design: §8. 진입 헬퍼는 inheritance-listed-stock-section22-toggle.spec.ts 패턴 재사용.
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect, type Page, type Request } from "@playwright/test";
import { addHeir, closeStockModal, fillDateAndVerify } from "./_helpers/tax-flow";

async function gotoStep0(page: Page) {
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

async function fillBase(page: Page) {
  // UX 개편 후 testid 기반 selector
  await page.getByTestId("ls-security-info-shares").fill("100");
  await page.getByTestId("ls-avg-price").fill("50000");
}

const TOGGLE_TITLE = /§63②3호 — 상장법인 증자 신주/;

test.describe("PR-L3: §63②3호 상장법인 증자 신주(미상장)", () => {
  test("T-L3-A: 상장주식 카드에 §63②3호 토글 표시 (기본 OFF)", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await expect(page.getByText(TOGGLE_TITLE)).toBeVisible();
  });

  test("T-L3-3: 기본 OFF — 5,000,000 (배당차액 행 없음)", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillBase(page);
    await expect(page.getByText("50,000 × 100주")).toBeVisible();
    await expect(page.getByText("상장주식 평가액")).toBeVisible();
  });

  test("T-L3-1: §63②3호 ON + 액면·배당률·사업연도개시일·배당기산일 → 배당차액 123 자동 산출 → 49,877 × 100주", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillBase(page);
    await page.getByRole("switch", { name: TOGGLE_TITLE }).click();

    const fieldCard = (label: string) =>
      page.getByText(label, { exact: true }).locator("xpath=ancestor::div[@data-slot='field-card']");
    await fieldCard("1주당 액면가 (원)").locator("input").fill("5000");
    await fieldCard("⑪ 직전기 배당률 (decimal: 0.05 = 5%)").locator("input").fill("0.05");
    await fillDateAndVerify(page, { year: "2022", month: "7", day: "1" }, { scope: fieldCard("⑬ 배당기산일 (주금납입 다음날)") });

    // 사업연도개시일 미입력 — 직접 입력 칸 없이 산식 입력이 모자라면 박스가 이유를 안내한다
    await expect(page.getByTestId("ls-capinc-dividend-pending")).toContainText("사업연도개시일");

    await fillDateAndVerify(page, { year: "2022", month: "1", day: "1" }, { scope: page.getByTestId("ls-capinc-fiscal-year-start") });

    // 시행규칙 §18②: ⑫ 250 · ⑭ 181(2022-01-01~06-30) · ⑮ floor(250×181/365)=123
    await expect(page.getByTestId("ls-capinc-prior-dividend")).toHaveText("250원");
    await expect(page.getByTestId("ls-capinc-days")).toHaveText("181일");
    await expect(page.getByTestId("ls-capinc-dividend-diff")).toHaveText("123원");
    await expect(page.getByTestId("ls-preview-per-share-formula")).toContainText("50,000 − 123");
    await expect(page.getByTestId("ls-preview-total-formula")).toContainText("49,877 × 100주");
    await expect(page.getByText("§63②3호 평가액")).toBeVisible();
  });

  test("T-L3-4: 계산 요청 body에 dividendFiscalYearStartDate 도달 · 직접 입력 배당차액 없음 · 서버 평가액 4,987,700", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillBase(page);
    await page.getByRole("switch", { name: TOGGLE_TITLE }).click();
    const fieldCard = (label: string) =>
      page.getByText(label, { exact: true }).locator("xpath=ancestor::div[@data-slot='field-card']");
    await fieldCard("1주당 액면가 (원)").locator("input").fill("5000");
    await fieldCard("⑪ 직전기 배당률 (decimal: 0.05 = 5%)").locator("input").fill("0.05");
    await fillDateAndVerify(page, { year: "2022", month: "1", day: "1" }, { scope: page.getByTestId("ls-capinc-fiscal-year-start") });
    await fillDateAndVerify(page, { year: "2022", month: "7", day: "1" }, { scope: fieldCard("⑬ 배당기산일 (주금납입 다음날)") });
    await expect(page.getByTestId("ls-capinc-dividend-diff")).toHaveText("123원");

    await closeStockModal(page);
    for (let i = 0; i < 6; i++) {
      const nextBtn = page.getByRole("button", { name: /^다음/ });
      if (await nextBtn.isVisible().catch(() => false)) {
        await nextBtn.click();
        await page.waitForTimeout(200);
      }
    }

    const isCalc = (r: Request) => r.url().includes("/api/calc/inheritance") && r.method() === "POST";
    const reqP = page.waitForRequest(isCalc);
    const resP = page.waitForResponse((r) => isCalc(r.request()));
    await page.getByRole("button", { name: /계산하기/ }).click();
    const body = (await reqP).postDataJSON();
    const item = [...(body.stockItems ?? []), ...(body.estateItems ?? [])].find(
      (i: { category: string }) => i.category === "listed_stock",
    );
    expect(item.isCapitalIncreaseUnlistedShare).toBe(true);
    expect(String(item.dividendFiscalYearStartDate)).toContain("2022-01-01");
    expect(String(item.dividendBaseDate)).toContain("2022-07-01");
    expect(item.listedStockDividendDifference).toBeUndefined();
    expect((await resP).ok()).toBe(true);

    await page.getByRole("button", { name: /재산 평가 내역 \(1건\)/ }).click();
    await expect(page.getByText(/4,987,700/).first()).toBeVisible({ timeout: 15_000 });
  });

  test("T-L3-2: 단서 ON → 배당차액 0 → 가목 동일(차감 0)", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillBase(page);
    await page.getByRole("switch", { name: TOGGLE_TITLE }).click();
    // 단서 토글 ON (배당기산일 동일 → 배당차액 차감 없음) — ToggleCard chip(Switch role)
    await page.getByRole("switch", { name: /배당기산일을 기존 상장주식과 동일/ }).click();
    // sameBaseDate=true → perShareFormula = "50,000" (차감 0), totalFormula = "50,000 × 100주"
    await expect(page.getByTestId("ls-preview-total-formula")).toContainText("50,000 × 100주");
  });
});
