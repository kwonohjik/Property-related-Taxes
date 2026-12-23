/**
 * 부담부증여 · 건물(토지 제외) · 양쪽 소유 · 같은 날 — 양도시·취득시 기준시가 = 토지분 + 건물분 (BG-1)
 *
 * 계획서: docs/00-pm/building-std-land-only-other-paths.plan.md PR-3 (P3)
 * 짝 anchor: __tests__/calc/building-std-bg-two-parts.anchor.test.ts (두 부분 → 결정세액 11,332,800 · 토지분만 16,336,500)
 *
 * 수정 전: 두 칸 모두 단가×면적 위젯이라 「공시가격 조회」가 총액에 토지분만 썼다.
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/building-bg-std-parts.spec.ts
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
      ...makeDefaultAsset(1), assetId: "bg1", addressJibun: "서울특별시 강남구 테스트동 1-1", transferType: "burdened_gift", bgDonorRelation: "lineal_descendant",
      bgValuationMode: "sangjeungbeop_standard", assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2010-03-15",
      bgMortgageDebtAmount: "200000000", bgLendingDepositTotal: "0", bgGiftBuildingStdPriceAtTransfer: "400000000", acquisitionArea: "100", transferArea: "100",
    },
  ],
  transferDate: "2023-02-16",
  filingDate: "2023-04-30",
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
    if (id === "bg1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const stored = (page: Page) =>
  page.evaluate(() => {
    const a = JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0] ?? {};
    return { acq: a.standardPriceAtAcq, transfer: a.standardPriceAtTransfer };
  });

async function lookup(page: Page, persqmTestId: string) {
  const persqm = page.getByTestId(persqmTestId);
  await expect(persqm).toBeVisible();
  await persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]").getByRole("button", { name: "공시지가 조회" }).click();
}

test("BG-1 부담부증여 건물 — 조회는 토지분만 · 건물분을 넣으면 양도시 400,000,000 · 취득시 200,000,000 (수정 전: 조회가 총액에 토지분)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/standard-price**", (r) => {
    const y = Number(new URL(r.request().url()).searchParams.get("year") ?? "0");
    const price = y <= 2010 ? 1_500_000 : 3_000_000;
    return r.fulfill({ json: { pnu: "1168010100100010001", priceType: "land_price", year: String(y), price, announcedDate: `${y}-05-31`, message: `${y}년 개별공시지가 (원/㎡)` } });
  });
  await seed(page);
  await expandAssetSection(page, 2);

  await lookup(page, "sale-land-std-transfer-persqm");
  await expect(page.getByTestId("sale-land-std-transfer-persqm")).toHaveValue("3,000,000");
  await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("—");
  await page.getByTestId("split-building-std-transfer").fill("100000000");
  await expect(page.getByTestId("sale-std-total-transfer-value")).toHaveText("400,000,000원");

  await lookup(page, "bg-land-std-acq-persqm");
  await expect(page.getByTestId("bg-land-std-acq-persqm")).toHaveValue("1,500,000");
  await expect(page.getByTestId("bg-std-total-acq-value")).toHaveText("—");
  await page.getByTestId("bundled-building-std-acq").fill("50000000");
  await expect(page.getByTestId("bg-std-total-acq-value")).toHaveText("200,000,000원");
  await expect.poll(() => stored(page)).toEqual({ acq: "200000000", transfer: "400000000" });
});
