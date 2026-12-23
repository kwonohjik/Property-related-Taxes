/**
 * 건물(토지 제외) · 소유자 분리(건물만 본인) · 증여 — 취득시 기준시가 = 토지분 + 건물분 (BO-1)
 *
 * 계획서: docs/00-pm/building-std-land-only-other-paths.plan.md PR-2 (P4 · Q-3 a)
 * 짝 anchor: __tests__/calc/building-std-owner-split-two-parts.anchor.test.ts (같은 값 → route 결정세액 697,058)
 *
 * 수정 전: 「공시가격 조회」가 총액 칸에 토지분만 써서 엔진의 「총액 − 토지분」 건물분이 0이었다(결정세액 16,626,176).
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/building-owner-split-std-parts.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const formData = {
  ...createDefaultTransferFormData(),
  householdNoOtherHousesConfirmed: true,
  householdNoPresaleRightsConfirmed: true,
  assets: [
    {
      ...makeDefaultAsset(1), assetId: "bo1", addressJibun: "서울특별시 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "gift",
      acquisitionDate: "2015-06-01", landAcquisitionDate: "2015-06-01", hasSeperateLandAcquisitionDate: true, selfOwns: "building_only",
      fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000", acquisitionArea: "100", transferArea: "100",
    },
  ],
  transferDate: "2026-02-16",
  filingDate: "2026-04-30",
  contractTotalPrice: "1000000000",
  householdHousingCount: "0",
  isOneHousehold: false,
};

async function seed(page: Page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/calc/transfer-tax");
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    await page.evaluate(
      (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
      seedWithDeclaredRoster({ state: { formData, currentStep: 0, pendingMigration: false }, version: 0 }),
    );
    await page.reload();
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.assetId);
    if (id === "bo1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const storedAcq = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.standardPriceAtAcq);

test("BO-1 증여 · 건물만 소유 — 토지 조회는 토지분만 · 건물분을 넣으면 합계 150,000,000 (수정 전: 조회가 총액에 토지분 100,000,000)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/standard-price**", (r) => {
    const y = String(new URL(r.request().url()).searchParams.get("year") ?? "");
    return r.fulfill({ json: { pnu: "1168010100100050001", priceType: "land_price", year: y, price: 1_000_000, announcedDate: `${y}-05-31`, message: `${y}년 개별공시지가 (원/㎡)` } });
  });
  await seed(page);
  await expandAssetSection(page, 3);
  const persqm = page.getByTestId("np-land-std-acq-persqm");
  await expect(persqm).toBeVisible();
  await persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]").getByRole("button", { name: "공시지가 조회" }).click();
  await expect(persqm).toHaveValue("1,000,000");
  await expect(page.getByTestId("np-std-total-acq-value")).toHaveText("—");
  await expect.poll(() => storedAcq(page)).toBe("");
  await page.getByTestId("bundled-building-std-acq").fill("50000000");
  await expect(page.getByTestId("np-std-total-acq-value")).toHaveText("150,000,000원");
  await expect.poll(() => storedAcq(page)).toBe("150000000");
});
