/**
 * E2E: 가산세 신고-단위 산정 — 「과소신고납부세액등」 + §47조의4 납부지연
 *
 * 계획서: docs/00-pm/stock-transfer-pr3-followup-closeout.plan.md (Phase A′)
 *
 * ## 무엇을 증명하는가
 *
 * 엔진·⑫⑬⑭ 배선은 anchor 가 덮지만, **사용자가 실제로 그 칸에 값을 넣어 세액이 움직이는지**는
 * 브라우저에서만 알 수 있다. 종전에는 §47조의4 가 placeholder 0 이라 결과 화면의 납부지연
 * 행이 **한 번도 렌더된 적이 없었다**(`StockTransferPenaltySection.tsx` 의 `> 0` 게이트).
 *
 * 실행: npx playwright test e2e/stock-penalty-filing-unit.spec.ts
 * 정책: [[feedback_browser_verify_with_playwright]]
 */

import { test, expect, type Page } from "@playwright/test";
import { chooseAcqPerShare } from "./_helpers/stock-acq-input-mode";
import { fillItemThroughStep3 } from "./_helpers/stock-item-fill";
import { fillCombinedHolding } from "./_helpers/stock-item-fill";

async function gotoStockTransferTax(page: Page) {
  await page.goto("/calc/stock-transfer-tax");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/calc/stock-transfer-tax");
  await page.waitForLoadState("networkidle");
  await page.getByPlaceholder("종목명을 입력하세요").waitFor({ state: "visible", timeout: 30_000 });
}

async function fillByLabel(page: Page, label: string, value: string) {
  await page.locator(`div:has(> label:has-text('${label}')) input[type="text"]`).first().fill(value);
}

/** 1 → 2 → 3단계 — 비상장 100주 · 양도소득 50,000,000 */
async function fillThroughStep3(page: Page) {
  await page.getByPlaceholder("종목명을 입력하세요").fill("가산세종목");
  await page.getByRole("radio", { name: "비상장" }).first().click();
  await fillCombinedHolding(page);

  const y = page.locator('input[type="text"][aria-label="연도"]');
  const m = page.locator('input[type="text"][aria-label="월"]');
  const d = page.locator('input[type="text"][aria-label="일"]');
  await y.nth(0).fill("2021");
  await m.nth(0).fill("01");
  await d.nth(0).fill("02");
  await y.nth(1).fill("2024");
  await m.nth(1).fill("02");
  await d.nth(1).fill("01");

  await page
    .locator('[data-slot="field-card"]')
    .filter({ hasText: "양도 주식수" })
    .locator("input")
    .first()
    .fill("100");
  await page
    .locator('[data-slot="field-card"]')
    .filter({ hasText: "발행주식 총수" })
    .locator("input")
    .first()
    .fill("1000000");

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "100000000");
  await chooseAcqPerShare(page);
  await fillByLabel(page, "1주당 취득가액", "500000");

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
  await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2025");
  await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("02");
  await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("28");
}

async function fillCardDate(page: Page, label: string, y: string, m: string, d: string) {
  const card = page.locator('[data-slot="field-card"]').filter({ hasText: label });
  await card.locator('input[aria-label="연도"]').fill(y);
  await card.locator('input[aria-label="월"]').fill(m);
  await card.locator('input[aria-label="일"]').fill(d);
}

async function calculate(page: Page) {
  const response = page.waitForResponse(
    (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
    { timeout: 60_000 },
  );
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await response;
  expect(resp.ok()).toBeTruthy();
  return { body: JSON.parse(resp.request().postData() ?? "{}"), json: await resp.json() };
}

test.describe("가산세 신고-단위 산정", () => {
  test("PE-1: 정상 신고에는 신고위반 상세 칸만 없다 (납부지연 칸은 남는다)", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStockTransferTax(page);
    await fillThroughStep3(page);

    // §47조의3① 기준금액 차감 항목은 신고 위반 게이트 **안** — 정상 신고에는 없다.
    await expect(page.getByText("가산세 기준금액 (과소신고납부세액등)")).toHaveCount(0);
    await expect(page.getByText("당초 신고세액")).toHaveCount(0);

    // §47조의4 납부지연은 게이트 **밖**이라 정상 신고에도 남는다 — 「기한 내 정확히 신고하고
    // 납부만 늦은」 사안이 이 축의 핵심이고, 종전에는 입력 경로가 아예 없었다.
    // 이 단언을 `toHaveCount(0)` 으로 되돌리면 그 입력 경로가 다시 사라진다.
    await expect(page.getByText("법정납부기한")).toBeVisible();
  });

  test("PE-2: 과소신고를 고르면 기준금액 차감 칸과 납부지연 칸이 열린다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoStockTransferTax(page);
    await fillThroughStep3(page);

    await page.getByRole("radio", { name: /과소신고/ }).first().click();

    await expect(page.getByText("법정납부기한")).toBeVisible();
    await expect(page.getByText(/당초 신고세액/)).toBeVisible();
    await expect(page.getByText(/신고서 한 장에 한 번 계산합니다/)).toBeVisible();
  });

  test("PE-3: 납부지연가산세가 결과 화면에 실제로 렌더된다 (종전 placeholder 0)", async ({ page }) => {
    test.setTimeout(180_000);
    await gotoStockTransferTax(page);
    await fillThroughStep3(page);

    await page.getByRole("radio", { name: /과소신고/ }).first().click();
    await fillByLabel(page, "미납·과소납부세액", "10000000");

    // 법정납부기한 2024-04-30 (양도 2024-02-01 → 예정신고 기한)
    const deadline = page.locator('[data-slot="field-card"]').filter({ hasText: "법정납부기한" });
    await deadline.locator('input[aria-label="연도"]').fill("2024");
    await deadline.locator('input[aria-label="월"]').fill("04");
    await deadline.locator('input[aria-label="일"]').fill("30");

    const paidAt = page.locator('[data-slot="field-card"]').filter({ hasText: "실제 납부일" });
    await paidAt.locator('input[aria-label="연도"]').fill("2024");
    await paidAt.locator('input[aria-label="월"]').fill("05");
    await paidAt.locator('input[aria-label="일"]').fill("31");

    const calcResponse = page.waitForResponse(
      (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
      { timeout: 60_000 },
    );
    await page.getByRole("button", { name: "결과 보기" }).click();
    const resp = await calcResponse;
    expect(resp.ok()).toBeTruthy();

    // ⑬ 신규 6칸이 payload 에 실렸는가
    const reqBody = JSON.parse(resp.request().postData() ?? "{}");
    expect(reqBody.unpaidTax).toBe(10_000_000);
    expect(reqBody.paymentDeadline).toBe("2024-04-30");

    // 2026.6.30.까지 납부한 건의 산정기간은 「법정납부기한의 다음 날부터 납부일까지」다(국세기본법 §47의4①1호 — 끝일 연혁은 late-payment-period.ts).
    // 2024-05-01 ~ 2024-05-31 = 31일 × 10,000,000 × 0.022% = 68,200 (국기령 §27조의4① 1일 10만분의 22).
    const json = await resp.json();
    expect(json.result.latePaymentPenalty).toBe(68_200);

    // 결과 화면에 실제로 렌더된다 — 종전에는 placeholder 0 이라 이 행이 나온 적이 없다.
    // 🔴 G-17: 결과 카드 행과 별지84호 표 27번 행이 **둘 다** 현행 조문 제목(§47조의4
    //          「납부지연가산세」)을 쓴다. 종전에는 「납부불성실」이었다. 같은 문자열이 두 곳에
    //          나오므로 각각의 역할로 좁힌다(느슨한 getByText는 strict mode 위반).
    await expect(
      page.getByText("납부지연 가산세 (국세기본법 §47조의4)", { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByRole("cell", { name: "27. 납부지연 가산세", exact: true }),
    ).toBeVisible();
    // 결과 카드 · 별지84호 표 · 총액 등 여러 곳에 나오므로 정확일치 첫 요소로 좁힌다
    await expect(page.getByText("68,200", { exact: true }).first()).toBeVisible();
    // 기준금액 echo — 「산출세액 × 세율」이 아니라는 것을 화면이 말한다
    await expect(page.getByText(/기준금액/)).toBeVisible();
  });

  /**
   * PE-4 (ST-57) — 양도 2024-02-01 → 예정신고기한 2024-08-31(토)이라 9.2., 신고일 2025-02-28은 그 뒤이고
   * 확정신고기한(2025-05-31) 전이라 §48②3호라목 50%.
   * 손계산: 100,000,000 − 50,000,000 − 2,500,000 = 47,500,000 × 20%(비상장 중소기업 아닌 소액주주)
   *        = 9,500,000 → 무신고 20% = 1,900,000 → 50% 감면 950,000
   */
  test("PE-4: 기한 후 신고 감면 줄이 보이고, 「미리 알고 신고」를 켜면 사라진다", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoStockTransferTax(page);
    await fillThroughStep3(page);
    await page.getByRole("radio", { name: /무신고/ }).first().click();

    const calculate = async () => {
      const response = page.waitForResponse(
        (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
        { timeout: 60_000 },
      );
      await page.getByRole("button", { name: "결과 보기" }).click();
      const resp = await response;
      expect(resp.ok()).toBeTruthy();
      return { body: JSON.parse(resp.request().postData() ?? "{}"), json: await resp.json() };
    };

    const first = await calculate();
    expect(first.body).not.toHaveProperty("lateFilingNotified");
    expect(first.json.result.underReportPenalty).toBe(950_000);
    await expect(page.getByTestId("stock-late-filing-reduction")).toContainText(
      "기한 후 신고 감면 50% (국세기본법 §48②3호라목) −950,000",
      { timeout: 30_000 },
    );
    await expect(page.getByText("기준금액 9,500,000 × 20% = 1,900,000")).toBeVisible();

    await page.getByRole("button", { name: "이전 단계로 이동" }).click();
    await page.getByRole("switch", { name: /결정할 것을 미리 알고 신고/ }).click();

    const second = await calculate();
    expect(second.body.lateFilingNotified).toBe(true);
    expect(second.json.result.underReportPenalty).toBe(1_900_000);
    await expect(page.getByText("기준금액 9,500,000 × 20%", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("stock-late-filing-reduction")).toHaveCount(0);
  });

  test("PE-5: 법정신고기한 이내 신고일 + 무신고는 3단계에서 막힌다", async ({ page }) => {
    test.setTimeout(180_000);
    await gotoStockTransferTax(page);
    await fillThroughStep3(page);
    await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2024");
    await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("08");
    await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("30");
    await page.getByRole("radio", { name: /무신고/ }).first().click();

    await page.getByRole("button", { name: "결과 보기" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "법정신고기한(2024-09-02) 이내" }),
    ).toBeVisible();
    await expect(page.getByRole("radio", { name: /무신고/ }).first()).toBeChecked();
  });

  /**
   * PE-6 (ST-55) — 가산세는 신고 전체에 하나. 두 번째 종목에서 적은 값이 확정한 첫 종목에도 실린다.
   * 손계산: 두 종목 (50,000,000 + 50,000,000 − 2,500,000) × 20% = 19,500,000
   *        과소신고 (19,500,000 − 당초 10,000,000) × 10% = 950,000
   *        납부지연 — 기한 2025-05-31이 토요일이라 6.2.(월)로 밀린다(국세기본법 §5①).
   *        1,000,000 × 120일(2025-06-03 ~ 09-30) × 10만분의 22 = 26,400
   */
  test("PE-6: 두 번째 종목에서 고친 가산세 값이 모든 종목에 실린다", async ({ page }) => {
    test.setTimeout(300_000);
    await gotoStockTransferTax(page);

    await fillItemThroughStep3(page, "첫째종목", { y: "2024", m: "02", d: "01" });
    await page.getByRole("radio", { name: /과소신고/ }).first().click();
    await page.getByTestId("stock-item-add").click();

    await fillItemThroughStep3(page, "둘째종목", { y: "2024", m: "09", d: "01" });
    // 앞 종목의 선언이 이어진다
    await expect(page.getByRole("radio", { name: /과소신고/ }).first()).toBeChecked();
    await fillByLabel(page, "당초 신고세액", "10000000");
    await fillByLabel(page, "미납·과소납부세액", "1000000");
    await fillCardDate(page, "법정납부기한", "2025", "05", "31");
    await fillCardDate(page, "실제 납부일", "2025", "09", "30");

    const { body, json } = await calculate(page);
    expect(body.items).toHaveLength(2);
    for (const item of body.items) {
      expect(item.filingViolation).toBe("under_report");
      expect(item.originalFiledTax).toBe(10_000_000);
      expect(item.unpaidTax).toBe(1_000_000);
      expect(item.paymentDeadline).toBe("2025-05-31");
      expect(item.actualPaymentDate).toBe("2025-09-30");
    }
    expect(json.result.totalUnderReportPenalty).toBe(950_000);
    expect(json.result.totalLatePaymentPenalty).toBe(26_400);
    expect(json.result.totalFinalTax).toBe(20_476_400);
    await expect(page.getByTestId("stock-aggregate-total-final-tax")).toHaveText("20,476,400원", {
      timeout: 30_000,
    });
  });

  /**
   * PE-7 (Q-12) — 신고불성실 직접 입력. 손계산: 산출 9,500,000, 자동 과소신고 10% = 950,000,
   * 직접 200,000 → 결정세액 9,700,000
   */
  test("PE-7: 직접 입력한 금액이 결과·신고서·사이드바에 실리고 자동 금액을 병기한다", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoStockTransferTax(page);
    await fillThroughStep3(page);
    await page.getByRole("radio", { name: /과소신고/ }).first().click();
    await page.getByRole("switch", { name: /신고불성실가산세 직접 입력/ }).click();

    // 켜고 비우면 3단계에서 막힌다 — 0으로 보지 않는다
    await page.getByRole("button", { name: "결과 보기" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "「신고불성실가산세 직접 입력」을 켰습니다" }),
    ).toBeVisible();

    await page.getByRole("textbox", { name: "신고불성실가산세 (직접 입력)" }).fill("200000");
    const { body, json } = await calculate(page);
    expect(body.manualFilingPenalty).toBe(200_000);
    expect(body).not.toHaveProperty("manualLatePaymentPenalty");
    expect(json.result.underReportPenalty).toBe(200_000);
    expect(json.result.finalTax).toBe(9_700_000);
    expect(json.result.manualPenalty.filing.autoAmount).toBe(950_000);

    const row = page.getByTestId("stock-penalty-manual-filing");
    await expect(row).toContainText("직접 입력", { timeout: 30_000 });
    await expect(row).toContainText("200,000");
    await expect(page.getByTestId("stock-penalty-auto-filing")).toContainText(
      "자동 계산한 금액 950,000 (적용하지 않음)",
    );
    await expect(page.getByRole("row", { name: /26\. 신고불성실 가산세/ })).toContainText("200,000");
    await expect(page.getByText("＋ 가산세 (직접 입력 포함)")).toBeVisible();
    await expect(
      page.getByText("가산세 (직접 입력 포함)", { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
  });
});
