/**
 * 다건 합산 — 「건별 상세」 자산별 신고서의 ③ 세율구분 코드가 비지 않는다
 * (계획서 docs/02-design/features/multi-filing-rate-code-blank.plan.md 트랙 A — 종전에는 합산 신고서만 코드가 있고 자산별 신고서는 빈칸이었다).
 *
 *   MRC-E1 일반 주택 2건 다건 → 화면의 「세율구분」 행(합산 신고서 1 + 자산별 신고서 2) 모두 1-10
 * 사람이 브라우저로 직접 한 수동 확인은 아니다(headless Playwright). 워크트리는 `E2E_PORT=<포트> npx playwright test <spec>`.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const house = (jibun: string, acq: string, price: string, sale: string) => ({
  ...makeDefaultAsset(1), addressJibun: jibun, regionCode: "2826010100", assetKind: "housing",
  actualSalePrice: sale, fixedSalePrice: sale, acquisitionCause: "purchase", acquisitionDate: acq, fixedAcquisitionPrice: price,
});
const formOf = (asset: Record<string, unknown>, transferDate: string, price: string) => ({
  assets: [asset], transferDate, filingDate: "", contractTotalPrice: price, totalTransferExpense: "0",
  householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, isOneHousehold: false,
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
        propertyId: `mrc-${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100,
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

test("MRC-E1: 다건 — 자산별 신고서에도 세율구분 코드가 적힌다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [] }) }));
  await seedMulti(page, [
    formOf(house("인천 서구 테스트동 1-1", "2015-03-01", "500000000", "800000000"), "2026-02-16", "800000000"),
    formOf(house("인천 서구 테스트동 2-2", "2016-05-01", "300000000", "500000000"), "2026-04-01", "500000000"),
  ]);
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "세액 계산" }).click();
  expect((await resp).status()).toBe(200);
  await expect(page.getByText("건별 상세").first()).toBeVisible({ timeout: 15_000 });

  // 자산별 신고서는 아코디언 안(CSS로 접혀도 DOM에 있다) — 화면의 「세율구분」 행 = 합산 1 + 자산별 2
  const codeRows = page.locator("tr", { hasText: "세율구분" });
  await expect(codeRows).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(codeRows.nth(i)).toContainText("1-10");
});
