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
 *   SB. 양도 — 특수관계 없는 개인 · 정당한 사유 없음 · 대가 6억 · 시가 1억 → 양도가액 4억(증여재산가액 2억 = 차액 5억 − 3억)
 *       교재 B(5억/1억 → 4억)와 대가가 다르다 — 목적은 «양도측 키가 주식 body에 실리고 조정이 적용되는지»다.
 *       증권거래세는 조정 전 거래대가 6억 기준이다(결과 카드 부기).
 *
 *   SV. 상장 코스피 대주주 · **장외로 취득**(취득 거래 장소) + 장내 양도 → 취득가액 3.5억(교재 C 수치)
 *       정규장 취득을 고르면 취득측만 막힌다(양도 거래 장소와 무관 — 상증령 §26①2호).
 *   SW. 상장 코스피 · 취득 상대방이 **특수관계법인** + 법인세법 §67 소득처분 2천만 → 장소를 묻지 않고(정규장이 남아 있어도 보내지 않음) 취득가액 1.2억(영 §163⑩2호 — §35 무관)
 *   SX. 상장 코스피 · **양도** 상대방이 **특수관계법인** + 법인세법 §67 소득처분 있음(대가 6억 · 시가 3억) → 정규장(장내) 양도여도 양도가액 3억(법 §96③1호 — §35 무관).
 *       장내 양도의 상대방 선택지는 «해당 없음·특수관계법인»뿐이다(개인·비특수는 상증령 §26①2호로 계산하지 않아 아예 고를 수 없다 — 막다른 길 없음).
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

/** 상장 코스피 대주주로 2단계까지 — 양도 거래 장소는 기본(장내) 그대로 둔다 */
async function toStep2Listed(page: Page) {
  await gotoStockTransferTax(page);
  await fillStep1(page, "코스피주식", { y: "2025", m: "07", d: "01" });
  await page.getByRole("radio", { name: "유가증권" }).first().click();
  // 대주주(지분 5% · 시가총액 200억) — 장내 양도여도 과세 대상이라 엔진이 취득가액·세액까지 계산한다
  await page.locator('[data-slot="field-card"]').filter({ hasText: "본인 단독 지분율" }).locator("input").first().fill("5");
  await page.locator('[data-slot="field-card"]').filter({ hasText: "본인 단독 시가총액" }).locator("input").first().fill("20000000000");
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText("양도·취득가액").first()).toBeVisible({ timeout: 10_000 });
  await fillByLabel(page, "양도가액 합계", "600000000");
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
    // 전량 양도 여부(상증법 §43② 거래 단위) — 답하기 전에는 시가 칸이 열리지 않는다
    await expect(page.getByTestId("rp-purchase-market-value")).toHaveCount(0);
    await page.getByTestId("rp-purchase-whole-sold").getByRole("radio", { name: /예 — 모두 양도/ }).click();
    await fillMarketValue(page, "purchase", "500000000");
    await page.getByTestId("rp-purchase-gift-taxed").getByRole("radio", { name: "과세받음" }).click();

    // ⑤ 미리보기 · ⑥ 사이드바
    const block = page.getByTestId("rp-purchase-block");
    await expect(block).toContainText("조정 후 취득가액 350,000,000");
    await expect(block).toContainText("증여재산가액 — 특수관계인 §35① · 저가양수");
    await expect(page.getByText("조정 후 취득가액 (영 §163⑩)").first()).toBeVisible();

    const { body, result } = await calculate(page);

    // ④⑬ 요청 본문 — 양도측 키는 싣지 않는다
    expect(collectRp(body)).toEqual({ rpAcqCounterparty: "related_person", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });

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

  test("SB: 특수관계 없는 개인에게 고가양도(정당한 사유 없음) — 양도가액 4억 · 요청 본문에 rpSale* · 증권거래세는 조정 전 기준", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page);

    await expect(page.getByTestId("rp-sale-block")).toBeVisible();
    await page.getByTestId("rp-sale-kind").getByRole("radio", { name: /특수관계 없는 개인/ }).click();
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

  test("SV: 상장 코스피 — 장외 취득 + 장내 양도 → 취득가액 3.5억 · 정규장 취득은 취득측만 막힌다", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2Listed(page);

    // 양도측은 양도 거래 장소(장내)라 선택지가 «해당 없음·특수관계법인»뿐이고 근거 한 줄이 따른다 — 취득측 블록은 별개로 그려진다
    await expect(page.getByTestId("rp-listed-regular-note")).toBeVisible();
    await expect(page.getByTestId("rp-sale-block")).toBeVisible();
    await expect(page.getByTestId("rp-purchase-block")).toBeVisible();

    await page.getByTestId("rp-purchase-kind").getByRole("radio", { name: /특수관계인\(개인\)/ }).click();
    // 취득 거래 장소를 고르기 전에는 시가 칸이 없다 — 자동으로 채우지 않는다
    await expect(page.getByTestId("rp-purchase-venue")).toBeVisible();
    await expect(page.getByTestId("rp-purchase-market-value")).toHaveCount(0);

    // 정규장 → 사유가 보이고 입력 칸은 그려지지 않는다
    await page.getByTestId("rp-purchase-venue").getByRole("radio", { name: "증권시장 정규장" }).click();
    await expect(page.getByTestId("rp-purchase-venue-error")).toContainText("상증령 §26①2호");
    await expect(page.getByTestId("rp-purchase-market-value")).toHaveCount(0);

    // 장외 → 입력 칸이 열린다
    await page.getByTestId("rp-purchase-venue").getByRole("radio", { name: /장외 \(증권시장 밖\)/ }).click();
    await expect(page.getByTestId("rp-purchase-venue-error")).toHaveCount(0);
    await page.getByTestId("rp-purchase-whole-sold").getByRole("radio", { name: /예 — 모두 양도/ }).click();
    await fillMarketValue(page, "purchase", "500000000");
    await page.getByTestId("rp-purchase-gift-taxed").getByRole("radio", { name: "과세받음" }).click();
    await expect(page.getByTestId("rp-purchase-block")).toContainText("조정 후 취득가액 350,000,000");

    const { body, result } = await calculate(page);

    // ④⑬ 요청 본문 — 취득 거래 장소가 실리고 양도측 키는 없다
    expect(collectRp(body)).toEqual({ rpAcqCounterparty: "related_person", rpAcqVenue: "otc", rpAcqWholeSold: "yes", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });
    expect(body.isOnMarketTransaction).toBe(true);
    expect(result.isExempt).toBe(false); // 대주주 — 장내 양도여도 과세 대상이라 취득측 조정이 세액까지 간다

    // ⑭ 엔진 결과 — 장내 양도여도 취득측은 §35 대상
    expect(result.acquisitionPrice).toBe(350_000_000);
    const echo = result.relatedPartyPriceAdjustment as { purchase: { applied: boolean; giftAmount: number }; acqVenue: string };
    expect(echo.purchase).toMatchObject({ applied: true, giftAmount: 250_000_000 });
    expect(echo.acqVenue).toBe("otc");

    // ⑦ 결과 카드
    await expect(page.getByTestId("rp-result-purchase-formula")).toHaveText(
      "취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000",
    );
    await expect(page.getByTestId("rp-result-acq-venue")).toContainText("장외(증권시장 밖)");
  });

  test("SW: 상장 코스피 — 특수관계법인 취득은 장소를 묻지 않는다(정규장이 남아 있어도 body에 없음) · 소득처분 2천만 → 취득가액 1.2억", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2Listed(page);

    // 개인 상대방 + 정규장 → 막힌다(불변)
    await page.getByTestId("rp-purchase-kind").getByRole("radio", { name: /특수관계인\(개인\)/ }).click();
    await page.getByTestId("rp-purchase-venue").getByRole("radio", { name: "증권시장 정규장" }).click();
    await expect(page.getByTestId("rp-purchase-venue-error")).toContainText("상증령 §26①2호");

    // 특수관계법인으로 바꾸면 장소 칸이 사라지고 시가(선택)·소득처분 칸이 열린다
    await page.getByTestId("rp-purchase-kind").getByRole("radio", { name: /특수관계법인/ }).click();
    await expect(page.getByTestId("rp-purchase-venue")).toHaveCount(0);
    await expect(page.getByTestId("rp-purchase-venue-error")).toHaveCount(0);
    await page.getByTestId("rp-purchase-corp-disposition").getByRole("radio", { name: "있음" }).click();
    const amount = page.getByTestId("rp-purchase-corp-amount");
    await amount.fill("20000000");
    await amount.press("Tab");
    await expect(page.getByTestId("rp-purchase-block")).toContainText("조정 후 취득가액 120,000,000");

    const { body, result } = await calculate(page);

    // ④⑬ — 장소 키는 없고 소득처분 키만 실린다
    expect(collectRp(body)).toEqual({ rpAcqCounterparty: "related_corp", rpAcqCorpDisposition: "yes", rpAcqCorpDispositionAmount: 20_000_000 });
    // ⑭ 엔진 결과
    expect(result.acquisitionPrice).toBe(120_000_000);
    const echo = result.relatedPartyPriceAdjustment as { purchase: { applied: boolean; basis: string; disposalAdjustment: number }; acqVenue?: string };
    expect(echo.purchase).toMatchObject({ applied: true, basis: "163_10_2", disposalAdjustment: 20_000_000 });
    expect(echo.acqVenue).toBeUndefined();
    await expect(page.getByTestId("rp-result-acq-venue")).toHaveCount(0);
  });

  test("SX: 상장 코스피 장내 양도 — 특수관계법인은 허용(양도가액 3억) · 선택지는 해당 없음·특수관계법인뿐 · 시가 칸 hint가 법인세법 시행령 §89①", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2Listed(page);

    const sale = page.getByTestId("rp-sale-block");
    await expect(sale).toBeVisible();
    await expect(page.getByTestId("rp-listed-regular-note")).toContainText("특수관계법인");
    const kind = page.getByTestId("rp-sale-kind");
    await expect(kind.getByRole("radio")).toHaveCount(2);
    await expect(kind.getByRole("radio", { name: /특수관계인\(개인\)/ })).toHaveCount(0);

    await kind.getByRole("radio", { name: /특수관계법인/ }).click();
    await expect(page.getByTestId("rp-sale-structure-error")).toHaveCount(0);
    await expect(sale).toContainText("법인세법 시행령 §89 ①");
    await expect(sale).toContainText("불특정다수 거래가격");
    await expect(sale).toContainText("거래소 최종시세가액");
    await fillMarketValue(page, "sale", "300000000");
    await page.getByTestId("rp-sale-corp-disposition").getByRole("radio", { name: "있음" }).click();
    await expect(sale).toContainText("조정 후 양도가액 300,000,000");

    const { body, result } = await calculate(page);

    // ④⑬ — 장내 양도여도 양도측 키가 실린다
    expect(collectRp(body)).toEqual({ rpSaleCounterparty: "related_corp", rpSaleMarketValue: 300_000_000, rpSaleCorpDisposition: "yes" });
    // ⑭ 엔진 결과
    expect(result.transferPrice).toBe(300_000_000);
    const echo = result.relatedPartyPriceAdjustment as { sale: { applied: boolean; basis: string; contractPrice: number; adjustedPrice: number } };
    expect(echo.sale).toMatchObject({ applied: true, basis: "96_3_1", contractPrice: 600_000_000, adjustedPrice: 300_000_000 });
    await expect(page.getByTestId("rp-result-sale")).toContainText("소득세법 §96③1호");
  });
});
