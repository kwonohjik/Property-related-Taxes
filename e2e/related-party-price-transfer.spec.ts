/**
 * E2E: 특수관계인 등 가격 조정 — 부동산 양도소득세 (소득세법 §96③ · 소득세법 시행령 §163⑩)
 * 계획서 `docs/01-plan/features/related-party-price-adjustment.plan.md` §6 PR-7 · 교재 문제 03 Y·C.
 *
 * ## 왜 E2E여야 하는가
 * ④⑬(폼 → body) · ⑫(Zod) · ⑭(route → 엔진)는 TypeScript가 못 잡는 구간이다 — 한 곳만 빠져도 가격 조정이
 * **조용히 적용되지 않는다**(화면 미리보기는 멀쩡하고 세액만 조정 전 값). 엔진·폼 anchor는 그 구간을 직접 거치지 않는다.
 * 그래서 화면 입력 → 실제 요청 본문(rp* 키) → 응답 echo → 결과 카드·신고서 양식까지 한 번에 단언한다.
 *
 * 기본 시료(단순 토지 · 매매): 취득 2018-06-01 · 취득가액 1억 · 양도 2026-06-01 · 양도가액 10억. 기본 항목은 sessionStorage 시드,
 * 가격 조정 칸은 화면에서 직접 입력한다(③ 취득정보 · ② 양도정보 카드).
 *
 *   Y. 양도 — 부친(특수관계인 개인) · 대가 10억 · 시가 5억 → 양도가액 6.5억(증여재산가액 3.5억) · 총 납부세액 173,646,000
 *   C. 취득 — 조부(특수관계인 개인) · 대가 1억 · 시가 5억 · 증여세 과세받음 → 취득가액 3.5억(증여재산가액 2.5억)
 *   M. 양도 — 특수관계 없는 개인 · 정당한 사유 「모름」 → 조정하지 않음(양도가액 10억 그대로) + 확인 필요
 *   N. 양도 — 특수관계 없는 법인(2026.1.1. 이후 양도 소득세법 §96③2호 나목) · 처분 「없음」 → 8억 / 「있음」 → 차단 + 안내
 *   P. 취득 — 특수관계법인 · 시가 미입력 + 소득처분 2천만 → 취득가액 1억2천만(시가 선택 입력)
 *
 * 실행: E2E_PORT=3317 npx playwright test e2e/related-party-price-transfer.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";

const SALE_PRICE = "1000000000";

async function gotoSeeded(page: Page) {
  const seed = {
    state: {
      formData: {
        assets: [
          {
            ...makeDefaultAsset(1),
            addressJibun: "서울 강남구 테스트동 1-1",
            regionCode: "1168010100",
            assetKind: "land",
            acquisitionCause: "purchase",
            acquisitionDate: "2018-06-01",
            actualSalePrice: SALE_PRICE,
            fixedAcquisitionPrice: "100000000",
          },
        ],
        transferDate: "2026-06-01",
        filingDate: "2026-08-31",
        contractTotalPrice: SALE_PRICE,
        totalTransferExpense: "0",
        householdHousingCount: "0",
        isOneHousehold: false,
        householdNoOtherHousesConfirmed: true,
        householdNoPresaleRightsConfirmed: true,
        isRegulatedArea: false,
        wasRegulatedAtAcquisition: false,
        isUnregistered: false,
      },
      pendingMigration: false,
    },
    version: 0,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), seed);
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  // hydration 전 클릭 유실 방지(e2e/CLAUDE.md §6) — React가 입력칸에 붙인 키가 직접 증거다
  await page.waitForFunction(() => {
    const el = document.querySelector('input[aria-label="연도"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await expandAssetSection(page, 2);
  await expandAssetSection(page, 3);
}

/** 상대방 라디오 — 그룹 testid로 스코프한다(같은 라벨이 양도측·취득측에 모두 있다) */
async function pickCounterparty(page: Page, group: "rpSaleCounterparty" | "rpAcqCounterparty", label: RegExp) {
  await page.getByTestId(`${group}-group`).getByRole("radio", { name: label }).click();
}

async function fillMarketValue(page: Page, testId: string, value: string) {
  const input = page.getByTestId(testId);
  await input.fill(value);
  await input.press("Tab");
  await expect(input).toHaveValue(Number(value).toLocaleString());
}

/** 3단계를 거쳐 계산하고 요청 본문·응답을 돌려준다 */
async function calculate(page: Page) {
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST", { timeout: 60_000 });
  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  await page.getByRole("button", { name: /계산하기/ }).last().click();
  const [req, res] = [await reqP, await resP];
  expect(res.status(), await res.text()).toBe(200);
  const json = (await res.json()) as { data: { result: Record<string, unknown> } };
  return { body: req.postDataJSON() as Record<string, unknown>, result: json.data.result };
}

const rpKeys = (body: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(body).filter(([k]) => k.startsWith("rp")));

/** 신고서 양식 본표(합계 열)의 행 — 라벨로 시작하는 첫 행 */
const filingRow = (page: Page, label: string) =>
  page.locator('[data-print-id="form-table"] tr').filter({ hasText: new RegExp(`^\\s*${label}\\s*[0-9-]`) }).first();

test.describe("부동산 양도세 — 특수관계인 가격 조정", () => {
  test("RP-Y: 부친에게 고가양도 — 양도가액 6.5억 · 요청 본문에 rpSale* · 결과 카드 산식", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoSeeded(page);

    await pickCounterparty(page, "rpSaleCounterparty", /특수관계인\(개인\)/);
    // 누른 결과를 바로 단언 — 시가 칸이 그려져야 한다
    await expect(page.getByTestId("rp-sale-market-value")).toBeVisible();
    await fillMarketValue(page, "rp-sale-market-value", "500000000");

    // ⑤ 미리보기: 읽기 전용 — 엔진 leaf 결과
    const preview = page.getByTestId("rp-sale-preview");
    await expect(preview).toContainText("350,000,000");
    await expect(preview).toContainText("650,000,000");
    // ⑥ 사이드바: 조정 후 양도가액
    await expect(page.getByText("가격 조정 반영").first()).toBeVisible();

    const { body, result } = await calculate(page);

    // ④⑬ 요청 본문 — 취득측 키는 싣지 않는다
    expect(rpKeys(body)).toEqual({ rpSaleCounterparty: "related_person", rpSaleMarketValue: 500_000_000 });
    expect(body.transferPrice).toBe(1_000_000_000);

    // ⑭ 엔진 결과: 양도차익 = 6.5억 − 1억 = 5.5억
    expect(result.transferGain).toBe(550_000_000);
    expect(result.totalTax).toBe(173_646_000);
    const echo = result.relatedPartyPriceAdjustment as { sale: { applied: boolean; adjustedPrice: number; giftAmount: number } };
    expect(echo.sale).toMatchObject({ applied: true, adjustedPrice: 650_000_000, giftAmount: 350_000_000 });

    // ⑦ 결과 카드 — 한국어 풀어쓰기 산식(가목 없이 호 단위 근거)
    const formula = page.getByTestId("rp-result-sale-formula");
    await expect(formula).toHaveText("양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000");
    await expect(page.getByTestId("rp-result-sale-law")).toContainText("소득세법 §96 ③ 2호");
    await expect(page.getByTestId("rp-result-card")).not.toContainText("가목");
    // 접힘 상세: 펼치면 시가·차액·공제·증여재산가액
    await page.getByTestId("rp-result-card").getByRole("button", { name: /펼치기/ }).click();
    await expect(page.getByTestId("rp-result-sale-steps")).toContainText("150,000,000");

    // 신고서 양식 표: 양도가액 칸은 조정값
    await expect(filingRow(page, "양도가액")).toContainText("650,000,000");
    await expect(filingRow(page, "취득가액")).toContainText("100,000,000");
    // 총 납부세액 — 화면에 보이는 칸(인쇄용 요약은 hidden이라 visible만 센다)
    await expect(page.locator("p:visible").filter({ hasText: /^173,646,000$/ }).first()).toBeVisible();
  });

  test("RP-C: 조부에게서 저가양수 — 취득가액 3.5억 · 요청 본문에 rpAcq*", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoSeeded(page);

    await pickCounterparty(page, "rpAcqCounterparty", /특수관계인\(개인\)/);
    await expect(page.getByTestId("rp-acq-market-value")).toBeVisible();
    await fillMarketValue(page, "rp-acq-market-value", "500000000");
    // 증여세 과세받음 — 3-state 필수 칸(미선택은 ⑧이 막는다)
    await page.getByTestId("rpAcqGiftTaxed-group").getByRole("radio", { name: "과세받음" }).click();

    const preview = page.getByTestId("rp-acq-preview");
    await expect(preview).toContainText("250,000,000");
    await expect(preview).toContainText("350,000,000");

    const { body, result } = await calculate(page);

    expect(rpKeys(body)).toEqual({ rpAcqCounterparty: "related_person", rpAcqMarketValue: 500_000_000, rpAcqGiftTaxed: "yes" });
    expect(body.acquisitionPrice).toBe(100_000_000);

    const echo = result.relatedPartyPriceAdjustment as { purchase: { applied: boolean; adjustedPrice: number; giftAmount: number } };
    expect(echo.purchase).toMatchObject({ applied: true, adjustedPrice: 350_000_000, giftAmount: 250_000_000 });
    // 양도차익 = 10억 − 3.5억
    expect(result.transferGain).toBe(650_000_000);

    await expect(page.getByTestId("rp-result-purchase-formula")).toHaveText(
      "취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000",
    );
    await expect(filingRow(page, "양도가액")).toContainText("1,000,000,000");
  });

  test("RP-M: 특수관계 없는 개인 · 정당한 사유 「모름」 — 조정하지 않고 확인 필요", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoSeeded(page);

    await pickCounterparty(page, "rpSaleCounterparty", /특수관계 없는 개인/);
    await fillMarketValue(page, "rp-sale-market-value", "100000000");
    await page.getByTestId("rpSaleJustifiableReason-group").getByRole("radio", { name: "모름" }).click();
    await expect(page.getByTestId("rp-sale-preview")).toContainText("확인 필요");

    const { body, result } = await calculate(page);

    // 「모름」은 있는 그대로 전송된다 — 엔진이 미적용으로 처리(undefined를 「사유 없음」으로 오해하지 않는다)
    expect(rpKeys(body)).toEqual({
      rpSaleCounterparty: "unrelated",
      rpSaleMarketValue: 100_000_000,
      rpSaleJustifiableReason: "unknown",
    });
    // 조정 없음: 양도차익 = 10억 − 1억
    expect(result.transferGain).toBe(900_000_000);
    const echo = result.relatedPartyPriceAdjustment as { sale: { applied: boolean; needsConfirmation: boolean } };
    expect(echo.sale).toMatchObject({ applied: false, needsConfirmation: true });
    await expect(page.getByTestId("rp-result-sale-unknown")).toContainText("양도가액은 거래대가 1,000,000,000 그대로입니다 — 모름으로 선택해 조정하지 않았습니다");
    await expect(page.getByTestId("rp-result-sale-formula")).toHaveCount(0);
  });

  test("RP-N: 특수관계 없는 법인(2026 양도) — 처분 「없음」이면 개인과 같은 8억, 「있음」은 차단 + 영 §161의3 안내", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoSeeded(page);

    await pickCounterparty(page, "rpSaleCounterparty", /특수관계 없는 법인/);
    await fillMarketValue(page, "rp-sale-market-value", "500000000");
    await page.getByTestId("rpSaleJustifiableReason-group").getByRole("radio", { name: "정당한 사유 없음" }).click();
    // 2026.1.1. 이후 양도 — 처분 여부 칸이 나타난다(미선택이면 미리보기 없음)
    await expect(page.getByTestId("rpSaleCorpDisposition-group")).toBeVisible();
    await expect(page.getByTestId("rp-sale-preview")).toHaveCount(0);

    await page.getByTestId("rpSaleCorpDisposition-group").getByRole("radio", { name: "처분금액 있음" }).click();
    await expect(page.getByTestId("rp-sale-issue")).toContainText("소득세법 시행령 §161의3");
    await expect(page.getByTestId("rp-sale-preview")).toHaveCount(0);

    await page.getByTestId("rpSaleCorpDisposition-group").getByRole("radio", { name: "처분금액 없음" }).click();
    await expect(page.getByTestId("rp-sale-preview")).toContainText("800,000,000");

    const { body, result } = await calculate(page);
    expect(rpKeys(body)).toEqual({
      rpSaleCounterparty: "unrelated_corp",
      rpSaleMarketValue: 500_000_000,
      rpSaleJustifiableReason: "none",
      rpSaleCorpDisposition: "no",
    });
    const echo = result.relatedPartyPriceAdjustment as { sale: { applied: boolean; adjustedPrice: number; giftAmount: number } };
    expect(echo.sale).toMatchObject({ applied: true, adjustedPrice: 800_000_000, giftAmount: 200_000_000 });
    expect(result.transferGain).toBe(700_000_000);
  });

  test("RP-P: 특수관계법인에서 취득 — 시가 미입력 + 소득처분 2천만 → 취득가액 1억2천만 (시가는 선택 입력)", async ({ page }) => {
    test.setTimeout(240_000);
    await gotoSeeded(page);

    await pickCounterparty(page, "rpAcqCounterparty", /특수관계법인/);
    await page.getByTestId("rpAcqCorpDisposition-group").getByRole("radio", { name: "처분금액 있음" }).click();
    await fillMarketValue(page, "rp-acq-corp-disposition-amount", "20000000");
    await expect(page.getByTestId("rp-acq-preview")).toContainText("120,000,000");

    const { body, result } = await calculate(page);
    expect(body.acquisitionPrice).toBe(100_000_000);
    expect(body.rpAcqCounterparty).toBe("related_corp");
    expect(body.rpAcqCorpDispositionAmount).toBe(20_000_000);
    const echo = result.relatedPartyPriceAdjustment as { purchase: { applied: boolean; adjustedPrice: number } };
    expect(echo.purchase).toMatchObject({ applied: true, adjustedPrice: 120_000_000 });
    // 양도차익 = 10억 − 1.2억
    expect(result.transferGain).toBe(880_000_000);
  });
});
