/**
 * E2E: 주식 양도세 — 과세받은 증여재산가액의 취득가액 가산·차감 (소득세법 시행령 §163⑩1호)
 *
 * 계획서 §8.1: 코스닥 대주주 · 증여 2021-07-01 · 양도 2024-06-03 · 10,000주 · 취득가액 합계 190,000,000 ·
 * §41의3 가산 1,510,000,000(대상 10,000주) → 취득가액 1,700,000,000 · 산출세액 134,375,000.
 *
 * ④⑬(폼 → body) · ⑫(Zod) · ⑭(route → 엔진)는 TypeScript가 못 잡는 구간이라 요청 본문 → 응답 → 화면까지 단언한다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillByLabel, fillItemThroughStep3, gotoStockTransferTax } from "./_helpers/stock-item-fill";

const card = (page: Page, label: string) => page.locator('[data-slot="field-card"]').filter({ hasText: label });

async function fillDateAt(page: Page, index: number, y: string, m: string, d: string) {
  await page.locator('input[type="text"][aria-label="연도"]').nth(index).fill(y);
  await page.locator('input[type="text"][aria-label="월"]').nth(index).fill(m);
  await page.locator('input[type="text"][aria-label="일"]').nth(index).fill(d);
}

/** 1단계(코스닥 · 본인 지분율 5%) → 2단계 양도가액 2,300,000,000 · 취득가액 합계 190,000,000 */
async function toStep2(page: Page, cause: "증여" | "매매") {
  await gotoStockTransferTax(page);
  await page.getByPlaceholder("종목명을 입력하세요").fill("상장이익주식");
  await page.getByRole("radio", { name: "코스닥" }).first().check();
  await fillDateAt(page, 0, "2021", "07", "01"); // 취득일
  await fillDateAt(page, 1, "2024", "06", "03"); // 양도일
  await card(page, "양도 주식수").locator("input").first().fill("10000");
  await card(page, "발행주식 총수").locator("input").first().fill("1000000");
  if (cause === "증여") await page.getByRole("radio", { name: "증여", exact: true }).check();
  await card(page, "본인 단독 지분율").locator("input").first().fill("5");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "2300000000");
  await fillByLabel(page, "취득가액 합계", "190000000");
}

async function fillTaxedGift(page: Page, amount: string, direction: "add" | "subtract" = "add") {
  const toggle = page.getByTestId("tg163-toggle").getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("tg163-provision-s41_3_5").check();
  if (direction === "subtract") await page.getByTestId("tg163-direction-subtract").check();
  await page.getByTestId("tg163-amount").fill(amount);
  await page.getByTestId("tg163-target-shares").fill("10000");
}

async function toResult(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
  await fillDateAt(page, 0, "2024", "08", "31"); // 신고일
  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST", {
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "결과 보기" }).click();
  const res = await resP;
  expect(res.status(), await res.text()).toBe(200);
  return { body: res.request().postDataJSON() as Record<string, unknown>, json: await res.json() };
}

test.describe("주식 양도세 — 과세받은 증여재산가액 가산·차감 (영 §163⑩1호)", () => {
  test("A2 — 증여 · §41의3 가산 1,510,000,000 → 취득가액 1,700,000,000 · 산출세액 134,375,000", async ({ page }) => {
    test.setTimeout(150_000);
    await toStep2(page, "증여");
    await expect(page.getByTestId("gift-valuation-only-notice")).toContainText("§163⑩1호");
    await expect(page.getByText(/과세받은 증여재산가액은 이 칸에 더하지 말고 아래 칸에/)).toBeVisible();
    await fillTaxedGift(page, "1510000000");

    // ⑤ 미리보기 (분수는 세로 `<Frac>`이라 조각별로 본다) · ⑥ 사이드바
    const delta = page.getByTestId("tg163-preview-delta");
    await expect(delta).toContainText("취득가액에 더하는 금액 1,510,000,000");
    await expect(delta).toContainText("과세 대상 주식수 10,000");
    await expect(page.getByTestId("tg163-preview-total")).toContainText("취득가액 1,700,000,000");
    await expect(page.getByTestId("tg163-preview-total")).toContainText("= 입력한 취득가액 190,000,000 + 1,510,000,000");
    await expect(page.getByText("증여재산가액 가산 (§163⑩1호)", { exact: true }).first()).toBeVisible();

    const { body, json } = await toResult(page);
    // ④⑬ 요청 본문
    expect(body.taxedGiftAdjustment).toEqual({ provision: "s41_3_5", direction: "add", amount: 1_510_000_000, targetShares: 10_000 });
    // ⑫⑭ 엔진 결과
    expect(json.result.acquisitionPrice).toBe(1_700_000_000);
    expect(json.result.calculatedTax).toBe(134_375_000);
    expect(json.result.localIncomeTax).toBe(13_437_500);

    // ⑦ 결과 카드 · 신고서 행 · ⑥ 결과 후 사이드바
    await expect(page.getByTestId("tg163-result-total")).toContainText("취득가액 1,700,000,000", { timeout: 30_000 });
    await expect(page.getByTestId("tg163-result-delta")).toContainText("취득가액에 더한 금액 1,510,000,000");
    await expect(page.getByRole("row", { name: /11-5\. 증여재산가액 가산·차감.*1,510,000,000/ }).first()).toBeVisible();
    await expect(page.getByText("└ 증여재산가액 가산 (§163⑩1호)").first()).toBeVisible();
  });

  test("환산으로 바꾸면 카드가 숨고 남은 값은 보내지 않는다", async ({ page }) => {
    test.setTimeout(150_000);
    await toStep2(page, "매매");
    await fillTaxedGift(page, "1510000000");
    await page.getByRole("radio", { name: "환산취득가" }).first().check();
    await expect(page.getByTestId("tg163-toggle")).toHaveCount(0);
    await expect(page.getByTestId("tg163-hidden-note")).toContainText("입력해 둔 금액은 이 방식에서는 반영하지 않습니다");
    await page.getByRole("textbox", { name: "양도일 이전 1개월 종가평균 (1주당)" }).fill("230000");
    await page.getByRole("textbox", { name: "취득시 1주당 기준시가 (취득일 이전 1개월 종가평균)" }).fill("19000");
    const { body, json } = await toResult(page);
    expect(body.acquisitionMode).toBe("estimated");
    expect(body).not.toHaveProperty("taxedGiftAdjustment");
    expect(json.result.taxedGiftAdjustmentDetail).toBeUndefined();
    await expect(page.getByTestId("tg163-result-card")).toHaveCount(0);
  });

  test("차감이 취득가액보다 크면 ⑧이 막고 다음 단계로 가지 않는다", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page, "증여");
    await fillTaxedGift(page, "200000000", "subtract");
    await expect(page.getByTestId("tg163-subtract-notice")).toContainText("확인 필요");
    await expect(page.getByTestId("tg163-preview")).toHaveCount(0);
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(/차감하면 취득가액이 0보다 작습니다/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "결과 보기" })).toHaveCount(0);
  });

  test("다건 — 첫 종목만 가산해도 신고서 종목 열·합계 열에 표시", async ({ page }) => {
    test.setTimeout(240_000);
    await toStep2(page, "증여");
    await fillTaxedGift(page, "1510000000");
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
    await fillDateAt(page, 0, "2024", "08", "31");
    await page.getByTestId("stock-item-add").click();
    await expect(page.getByPlaceholder("종목명을 입력하세요")).toHaveValue("");

    await fillItemThroughStep3(page, "둘째종목", { y: "2024", m: "09", d: "02" });
    await fillDateAt(page, 0, "2025", "02", "28");
    const resP = page.waitForResponse((r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST", {
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "결과 보기" }).click();
    const res = await resP;
    expect(res.status(), await res.text()).toBe(200);
    const items = (res.request().postDataJSON() as { items: Record<string, unknown>[] }).items;
    expect(items[0]).toHaveProperty("taxedGiftAdjustment");
    expect(items[1]).not.toHaveProperty("taxedGiftAdjustment");

    const row = page.getByRole("row", { name: /11-5\. 증여재산가액 가산·차감/ }).first();
    await expect(row).toBeVisible({ timeout: 30_000 });
    // 합계 열 + 첫 종목 열
    await expect(row.getByRole("cell", { name: "1,510,000,000", exact: true })).toHaveCount(2);
  });
});
