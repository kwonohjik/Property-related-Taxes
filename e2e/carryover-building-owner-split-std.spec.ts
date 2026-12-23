/**
 * 이월과세(carryover_gift) · 건물(토지 제외) · 건물만 소유 · 증여자 환산 — 소유자 분리 칸에 건물분·합계가 없고 토지 칸·안내만 있다 · 계산 성공 (CBO-1 · V-8).
 *
 * 계획서: docs/00-pm/building-std-remaining-fixes.plan.md §3 (PR-1 · Q-2 a)
 * 짝 anchor: __tests__/api/transfer.route.carryover-building-owner-split-std.anchor.test.ts · __tests__/components/carryover-building-owner-split-std.anchor.test.tsx
 *
 * 수정 전: 엔진이 읽지 않는 건물분 칸이 보였고 비우면 ⑧이 「다음」을 막았다. 총액은 이월과세 블록 값(3억)이 계산에 쓰인다.
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/carryover-building-owner-split-std.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "../lib/stores/calc-wizard-asset-carryover";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const formData = {
  ...createDefaultTransferFormData(),
  householdNoOtherHousesConfirmed: true,
  householdNoPresaleRightsConfirmed: true,
  assets: [
    {
      ...makeDefaultAsset(1),
      assetId: "cb1",
      addressJibun: "서울특별시 강남구 테스트동 1-1",
      assetKind: "building",
      acquisitionCause: "carryover_gift",
      selfOwns: "building_only",
      hasSeperateLandAcquisitionDate: true,
      actualSalePrice: "1200000000",
      acquisitionArea: "100",
      transferArea: "100",
      standardPricePerSqmAtAcq: "2400000",
      standardPricePerSqmAtTransfer: "5600000",
      buildingStandardPriceAtTransfer: "840000000",
      standardPriceAtTransfer: "1400000000",
      saleSplitMode: "apportioned",
      buildingOwnerSameHousehold: true,
      buildingOwnerHouseholdMerged: false,
      carryover: {
        ...CARRYOVER_DEFAULTS,
        giftRegistryDate: "2023-03-01",
        donorAcquisitionDate: "2015-06-01",
        donorRelation: "lineal",
        donorSameHousehold: "no",
        useEstimatedAcquisition: true,
        estimationMode: "general",
        donorStandardPriceAtAcquisition: "300,000,000",
        donorStandardPriceAtTransfer: "1,400,000,000",
        giftDateValuation: "900,000,000",
        giftTaxCalculated: "0",
        giftTaxAmount: "0",
      },
    },
  ],
  transferDate: "2025-06-30",
  filingDate: "2025-08-31",
  contractTotalPrice: "1200000000",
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
    if (id === "cb1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0] ?? {});

async function calc(page: Page) {
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const r = await resp;
  expect(r.status(), await r.text()).toBe(200);
  return { json: (await r.json()) as { data: { result?: { calculatedTax?: number } } }, body: JSON.parse(r.request().postData() ?? "{}") as Record<string, unknown> };
}

test("CBO-1 건물분·합계 칸 없음 · 토지 칸·안내 있음 → 계산 200 · 취득시 기준시가 = 이월과세 블록 300,000,000", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await seed(page);
  await expandAssetSection(page, 3);
  const block = page.getByTestId("non-purchase-split-inputs");
  await expect(block).toBeVisible();
  await expect(block.getByTestId("owner-split-donor-total-note-building")).toBeVisible();
  await expect(block.getByTestId("np-land-std-acq-persqm")).toBeVisible();
  await expect(block.getByTestId("bundled-building-std-acq")).toHaveCount(0);
  await expect(block.getByTestId("np-std-total-acq-value")).toHaveCount(0);
  const { body } = await calc(page);
  expect(body.standardPriceAtAcquisition).toBe(300_000_000);
});
