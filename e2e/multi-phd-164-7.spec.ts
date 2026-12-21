/**
 * 다건 합산 — 개별주택가격 미공시 취득 3시점 환산(소득세법 시행령 §164⑦) 주택을 같은 해 아파트와 함께 계산한다
 * (계획서 docs/02-design/features/multi-phd-164-7-support.plan.md §6-5 — 종전에는 공통 설정 단계에서
 * 「개별주택가격 미공시 환산취득가(영 §164⑦)는 단건 계산기에서만 지원됩니다.」로 막혔다).
 *
 *   MPHD-E1 차단 문구 없음 → 「세액 계산」 200 · 본문 properties[0].preHousingDisclosure 있음 · 취득시 기준시가 없음 ·
 *           결과 화면 건별 상세에 3시점 환산 카드(V-a)
 * 사람이 브라우저로 직접 한 수동 확인은 아니다(headless Playwright). 워크트리는 `E2E_PORT=<포트> npx playwright test <spec>`.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

/** 교재 길음동 21-15 값(3시점) · 단독 소유 */
const PHD_HOUSE = {
  ...makeDefaultAsset(1), addressJibun: "서울 성북구 테스트동 21-15", regionCode: "1129013400", assetKind: "housing",
  acquisitionCause: "purchase", acquisitionDate: "1999-05-20", useEstimatedAcquisition: true, actualSalePrice: "1500000000", fixedSalePrice: "1500000000",
  acquisitionArea: "350", transferArea: "350", standardPricePerSqmAtTransfer: "2548000", buildingStandardPriceAtTransfer: "10235000",
  standardPriceAtAcq: "100000000",
  usePreHousingDisclosure: true, phdHousingType: "individual", phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "430000000",
  phdLandPriceYearAtAcq: "1998", phdLandPricePerSqmAtAcq: "930000", phdBuildingStdPriceAtAcq: "6044400",
  phdLandPriceYearAtFirst: "2004", phdLandPricePerSqmAtFirst: "1470000", phdBuildingStdPriceAtFirst: "3220000",
  phdTransferHousingPrice: "690000000", phdLandPriceYearAtTransfer: "2025", phdLandPricePerSqmAtTransfer: "2548000", phdBuildingStdPriceAtTransfer: "10235000",
};
const APT = {
  ...makeDefaultAsset(1), addressJibun: "서울 성북구 테스트동 21", regionCode: "1129013400", assetKind: "housing",
  actualSalePrice: "800000000", fixedSalePrice: "800000000", acquisitionCause: "purchase", acquisitionDate: "2015-03-01",
  fixedAcquisitionPrice: "500000000",
};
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
        propertyId: `mphd-${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100,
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

test("MPHD-E1: 다건 — 3시점 환산 주택 + 아파트 → 막히지 않고 계산되며 3시점 환산 카드가 뜬다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [] }) }));
  await seedMulti(page, [formOf(PHD_HOUSE, "2026-02-16", "1500000000"), formOf(APT, "2026-04-01", "800000000")]);
  await expect(page.getByText(/단건 계산기에서만 지원/)).toHaveCount(0);

  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "세액 계산" }).click();
  const r = await resp;
  const json = (await r.json()) as Loose;
  const sent = r.request().postDataJSON() as Loose;
  expect(r.status(), JSON.stringify(json).slice(0, 400)).toBe(200);
  expect(sent.properties?.[0]?.preHousingDisclosure?.firstDisclosureHousingPrice).toBe(430_000_000);
  expect(sent.properties?.[0]?.standardPriceAtAcquisition).toBeUndefined();
  const phd = (json.data?.properties as Loose[]).find((p) => p.propertyId === "mphd-1");
  expect(phd?.preHousingDisclosureDetail).toBeDefined();
  expect(json.data?.determinedTax).toBeGreaterThan(0);

  await expect(page.locator(':text("납부할 세액"):visible').first()).toBeVisible({ timeout: 15_000 });
  // V-a — 건별 상세(아코디언 본문은 CSS로 접혀 있어도 DOM에 있다)에 3시점 환산 카드
  await expect(page.getByText("개별주택가격 미공시 취득 환산 (소득세법 시행령 §164⑦)").first()).toBeAttached({ timeout: 15_000 });
});
