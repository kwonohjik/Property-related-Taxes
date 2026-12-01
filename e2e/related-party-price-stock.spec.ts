/**
 * E2E: 특수관계인 등 가격 조정 — 주식 양도소득세 단건 (소득세법 §96③ · 소득세법 시행령 §163⑩)
 * 계획서 `docs/01-plan/features/related-party-price-adjustment.plan.md` §6 PR-7 · 교재 문제 03 C.
 *
 * ④⑬(폼 → body) · ⑫(Zod) · ⑭(route → 엔진)는 TypeScript가 못 잡는 구간이라, 화면 입력 → 실제 요청 본문(rp* 키)
 * → 응답 echo → 결과 카드·사이드바까지 한 번에 단언한다(`stock-acquisition-total-input.spec.ts`와 같은 이유).
 *
 * 시료: 비상장 · 100주 · 취득 2021-01-02 / 양도 2025-07-01 · 양도가액 6억 · 취득가액 1억.
 *   SC. 취득 — 조부(특수관계인 개인) · 대가 1억 · 시가 5억 · 증여세 과세받음 → 취득가액 3.5억(증여재산가액 2.5억)
 *       양도소득 = 6억 − 3.5억 = 2.5억
 *   SB. 양도 — 특수관계인이 아닌 자 · 정당한 사유 없음 · 대가 6억 · 시가 1억 → 양도가액 4억(증여재산가액 2억 = 차액 5억 − 3억)
 *       교재 B(5억/1억 → 4억)와 대가가 다르다 — 목적은 «양도측 키가 주식 body에 실리고 조정이 적용되는지»다.
 *       증권거래세는 조정 전 거래대가 6억 기준이다(결과 카드 부기).
 *
 * 실행: E2E_PORT=3317 npx playwright test e2e/related-party-price-stock.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillByLabel, fillStep1, gotoStockTransferTax } from "./_helpers/stock-item-fill";

async function toStep2(page: Page) {
  await gotoStockTransferTax(page);
  await fillStep1(page, "조부주식", { y: "2025", m: "07", d: "01" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "600000000");
  // 입력 방식 라디오는 name으로 집는다(양도가액 축에도 같은 라벨이 있다)
  await page.locator('input[name="acquisitionActualInputMode"][value="total"]').first().check();
  await fillByLabel(page, "취득가액 합계", "100000000");
}

/** 블록 안 시가 칸 — FieldCard 라벨이 「시가」인 CurrencyInput */
async function fillMarketValue(page: Page, side: "sale" | "purchase", value: string) {
  const input = page.getByTestId(`rp-${side}-market-value`);
  await expect(input).toBeVisible();
  await input.fill(value);
  await input.press("Tab");
  await expect(input).toHaveValue(Number(value).toLocaleString());
}

async function calculate(page: Page) {
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("필요경비·신고").first()).toBeVisible({ timeout: 10_000 });
  await page.locator('input[type="text"][aria-label="연도"]').nth(0).fill("2025");
  await page.locator('input[type="text"][aria-label="월"]').nth(0).fill("08");
  await page.locator('input[type="text"][aria-label="일"]').nth(0).fill("31");
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/stock-transfer") && r.method() === "POST", { timeout: 30_000 });
  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "결과 보기" }).click();
  const [req, res] = [await reqP, await resP];
  expect(res.status(), await res.text()).toBe(200);
  const json = (await res.json()) as { result: Record<string, unknown> };
  return { body: req.postDataJSON() as Record<string, unknown>, result: json.result };
}

/** 요청 본문 어디에 있든 rp* 키를 모은다(본문 중첩 구조에 기대지 않는다) */
function collectRp(node: unknown, out: Record<string, unknown> = {}): Record<string, unknown> {
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k.startsWith("rp")) out[k] = v;
      else collectRp(v, out);
    }
  }
  return out;
}

test.describe("주식 양도세 — 특수관계인 가격 조정", () => {
  test("SC: 조부에게서 저가양수 — 취득가액 3.5억 · 요청 본문에 rpAcq* · 결과 카드 산식", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page);

    await expect(page.getByTestId("rp-purchase-block")).toBeVisible();
    await page.getByTestId("rp-purchase-kind").getByRole("radio", { name: /특수관계인\(개인\)/ }).click();
    await fillMarketValue(page, "purchase", "500000000");
    await page.getByTestId("rp-purchase-gift-taxed").getByRole("radio", { name: "과세받음" }).click();

    // ⑤ 미리보기 · ⑥ 사이드바
    const block = page.getByTestId("rp-purchase-block");
    await expect(block).toContainText("조정 후 취득가액 350,000,000");
    await expect(block).toContainText("증여재산가액 — 특수관계인 §35① · 저가양수");
    await expect(page.getByText("조정 후 취득가액 (영 §163⑩)").first()).toBeVisible();

    const { body, result } = await calculate(page);

    // ④⑬ 요청 본문 — 양도측 키는 싣지 않는다
    expect(collectRp(body)).toEqual({ rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });

    // ⑭ 엔진 결과
    expect(result.acquisitionPrice).toBe(350_000_000);
    expect(result.transferPrice).toBe(600_000_000);
    const echo = result.relatedPartyPriceAdjustment as { purchase: { applied: boolean; adjustedPrice: number; giftAmount: number } };
    expect(echo.purchase).toMatchObject({ applied: true, adjustedPrice: 350_000_000, giftAmount: 250_000_000 });

    // ⑦ 결과 카드
    await expect(page.getByTestId("rp-result-purchase-formula")).toHaveText(
      "취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000",
    );
    await expect(page.getByTestId("rp-result-purchase")).toContainText("소득세법 시행령 §163⑩1호");
    await page.getByTestId("rp-result-card").getByRole("button", { name: /펼치기/ }).click();
    await expect(page.getByTestId("rp-result-purchase")).toContainText("공제 — 시가의 30%와 3억 중 적은 금액");
    // 양도소득금액 = 양도가액 6억 − 취득가액 3.5억
    expect(result.transferIncome).toBe(250_000_000);
  });

  test("SB: 특수관계인이 아닌 자에게 고가양도(정당한 사유 없음) — 양도가액 4억 · 요청 본문에 rpSale* · 증권거래세는 조정 전 기준", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page);

    await expect(page.getByTestId("rp-sale-block")).toBeVisible();
    await page.getByTestId("rp-sale-kind").getByRole("radio", { name: /특수관계인이 아닌 자/ }).click();
    await fillMarketValue(page, "sale", "100000000");
    await page.getByTestId("rp-sale-justifiable").getByRole("radio", { name: "없음" }).click();
    await expect(page.getByTestId("rp-sale-block")).toContainText("조정 후 양도가액");

    const { body, result } = await calculate(page);

    expect(collectRp(body)).toEqual({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: 100_000_000, rpSaleJustifiableReason: "none" });
    const echo = result.relatedPartyPriceAdjustment as { sale: { applied: boolean; adjustedPrice: number; giftAmount: number } };
    expect(echo.sale).toMatchObject({ applied: true, adjustedPrice: 400_000_000, giftAmount: 200_000_000 });
    await expect(page.getByTestId("rp-result-sale-formula")).toContainText("양도가액");
    await expect(page.getByTestId("rp-result-sale")).toContainText("증권거래세는 조정 전 거래대가 600,000,000 기준");
    await expect(page.getByTestId("rp-result-card")).not.toContainText("가목");
  });
});
