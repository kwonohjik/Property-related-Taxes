/**
 * 다건 합산 — 의제취득일(1985.1.1.) 전 매수 토지, ②를 산정할 수 없는 입력(환산 + 「취득 당시 실지거래가액」 빔)은 계산된다
 * (계획서 docs/02-design/features/multi-pre-deemed-purchase-no-compare-allow.plan.md §6 4단계 — 종전에는 공통 설정 단계에서
 * 「…§176조의2④)는 단건 계산기에서만 지원됩니다.」로 막혔다).
 *
 *   MPD-E1 환산 · 실가 칸 빔 + 다른 토지 → 「세액 계산」 200 · 본문 properties[0].preDeemedPurchase = 실제 취득일만 · pre1990Land 있음
 *   MPD-E2 실가 칸 입력(후속 §9 — 종전엔 막혔다) → 200 · 본문에 actualPrice · 응답 자산 행에 ② 채택 명세 · 비교 결과 카드
 * 사람이 브라우저로 직접 한 수동 확인은 아니다(headless Playwright). 워크트리는 `E2E_PORT=<포트> npx playwright test <spec>`.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const LAND_PRE_DEEMED = {
  ...makeDefaultAsset(1), addressJibun: "경남 거제시 테스트동 24", regionCode: "4831010200", assetKind: "land", landNature: "standalone",
  acquisitionArea: "200", transferArea: "200", acquisitionCause: "purchase", transferType: "regular",
  actualSalePrice: "500,000,000", fixedSalePrice: "500,000,000", acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1984-06-01",
  standardPriceAtTransfer: "250000000", standardPriceAtAcq: "100000000", useEstimatedAcquisition: true, fixedAcquisitionPrice: "",
  pre1990Enabled: true, pre1990GradeMode: "value", pre1990Grade_current: "100000", pre1990Grade_prev: "100000", pre1990Grade_atAcq: "100000",
  pre1990PricePerSqm_1990: "500000",
};
const LAND_OTHER = {
  ...makeDefaultAsset(1), addressJibun: "경기 구리시 테스트동 216", regionCode: "4131010700", assetKind: "land", landNature: "standalone",
  acquisitionArea: "300", transferArea: "300", acquisitionCause: "purchase", transferType: "regular",
  actualSalePrice: "300,000,000", fixedSalePrice: "300,000,000", acquisitionDate: "2005-02-18", fixedAcquisitionPrice: "100,000,000",
};
const formOf = (asset: Record<string, unknown>, transferDate: string, price: string) => ({
  assets: [asset], transferDate, filingDate: "", contractTotalPrice: price, totalTransferExpense: "0",
  householdHousingCount: "0", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, isOneHousehold: false,
  isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
});

async function seedMulti(page: Page, forms: Record<string, unknown>[]) {
  await page.goto("/calc/transfer-tax/multi");
  await page.waitForTimeout(2000);
  await page.evaluate(
    ([fs]) => {
      const raw = sessionStorage.getItem("multi-transfer-tax-wizard");
      if (!raw) throw new Error("persist entry 없음");
      const parsed = JSON.parse(raw);
      parsed.state.form.taxYear = 2026;
      parsed.state.form.properties = fs.map((f: unknown, i: number) => ({
        propertyId: `mpd-${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100,
      }));
      parsed.state.form.activePropertyIndex = 0;
      parsed.state.form.activeStep = "settings";
      sessionStorage.setItem("multi-transfer-tax-wizard", JSON.stringify(parsed));
    },
    [forms.map((f) => seedWithDeclaredRoster(f))],
  );
  await page.reload();
  await page.waitForTimeout(1500);
}

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

test("MPD-E1: 다건 — 1985 전 매수 토지(환산·실가 칸 빔) + 다른 토지 → 막히지 않고 계산된다", async ({ page }) => {
  test.setTimeout(150_000);
  await seedMulti(page, [formOf(LAND_PRE_DEEMED, "2026-01-12", "500000000"), formOf(LAND_OTHER, "2026-03-25", "300000000")]);
  await expect(page.getByText(/단건 계산기에서만 지원/)).toHaveCount(0);

  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "세액 계산" }).click();
  const r = await resp;
  const json = (await r.json()) as Loose;
  const sent = r.request().postDataJSON() as Loose;
  expect(r.status(), JSON.stringify(json).slice(0, 400)).toBe(200);
  expect(sent.properties?.[0]?.preDeemedPurchase).toEqual({ originalAcquisitionDate: "1984-06-01" });
  expect(sent.properties?.[0]?.pre1990Land).toBeDefined();
  expect(json.data?.determinedTax).toBeGreaterThan(0);
  await expect(page.locator(':text("납부할 세액"):visible').first()).toBeVisible({ timeout: 15_000 });
});

test("MPD-E2: 다건 — 「취득 당시 실지거래가액」을 넣어도 계산되고 ①·② 비교 명세가 자산 행에 실린다", async ({ page }) => {
  test.setTimeout(150_000);
  await seedMulti(page, [formOf({ ...LAND_PRE_DEEMED, preDeemedActualPrice: "300,000,000" }, "2026-01-12", "500000000"), formOf(LAND_OTHER, "2026-03-25", "300000000")]);
  await expect(page.getByText(/단건 계산기에서만 지원/)).toHaveCount(0);

  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "세액 계산" }).click();
  const r = await resp;
  const json = (await r.json()) as Loose;
  const sent = r.request().postDataJSON() as Loose;
  expect(r.status(), JSON.stringify(json).slice(0, 400)).toBe(200);
  expect(sent.properties?.[0]?.preDeemedPurchase).toEqual({ originalAcquisitionDate: "1984-06-01", actualPrice: 300_000_000 });
  const p1 = (json.data?.properties as Loose[]).find((p) => p.propertyId === "mpd-1");
  expect(p1?.preDeemedPurchaseDetail?.clause2Amount).toBeGreaterThan(0);
  await expect(page.getByTestId("pre-deemed-purchase-result-card").first()).toBeAttached({ timeout: 15_000 });
});
