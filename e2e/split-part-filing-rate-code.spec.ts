/**
 * 토지·건물 파트별 세율(소득세법 §104⑤) 자산의 신고서 ③ 세율구분 코드가 비지 않는다
 * (계획서 docs/02-design/features/split-part-filing-rate-code.plan.md 트랙 B — 종전에는 엔진의 파트별 세율 분기가
 * 적용 호를 싣지 않아 단건·다건 신고서 모두 이 자산의 세율구분 칸이 빈칸이었다).
 *
 *   SPRC-E1 3시점 환산 단독 소유 주택(토지·건물 두 파트 모두 104-1-1) + 아파트 다건 →
 *           응답 자산 echo `splitPartRateClauses` 있음 · 자산별 신고서(3시점 주택)의 「세율구분」 행 1-10 · 합산 신고서 행에 1-10 두 칸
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
        propertyId: `sprc-${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100,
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

test("SPRC-E1: 다건 — 3시점 환산 단독 소유 주택의 세율구분 코드가 자산별·합산 신고서에 적힌다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [] }) }));
  await seedMulti(page, [formOf(PHD_HOUSE, "2026-02-16", "1500000000"), formOf(APT, "2026-04-01", "800000000")]);

  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "세액 계산" }).click();
  const r = await resp;
  const json = (await r.json()) as Loose;
  expect(r.status(), JSON.stringify(json).slice(0, 400)).toBe(200);
  const phd = (json.data?.properties as Loose[]).find((p) => p.propertyId === "sprc-1");
  expect(phd?.rateClause).toBeUndefined(); // 그룹 키는 그대로(세액 축)
  expect((phd?.splitPartRateClauses as Loose[] | undefined)?.map((p) => `${p.kind}:${p.rateClause}`)).toEqual(["land:104-1-1", "building:104-1-1"]);

  await expect(page.getByText("건별 상세").first()).toBeVisible({ timeout: 15_000 });
  // 화면의 「세율구분」 행 = 합산 신고서 1 + 자산별 신고서 2(3시점 주택 · 아파트). 자산별 신고서는 아코디언 안(CSS로 접혀도 DOM에 있다).
  const codeRows = page.locator("tr", { hasText: "세율구분" });
  await expect(codeRows).toHaveCount(3);
  expect(((await codeRows.nth(0).innerText()).match(/1-10/g) ?? []).length).toBeGreaterThanOrEqual(2);
  await expect(codeRows.nth(1)).toContainText("1-10");
  await expect(codeRows.nth(2)).toContainText("1-10");
});
