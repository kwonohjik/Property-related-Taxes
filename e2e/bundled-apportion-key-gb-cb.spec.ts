/**
 * 일괄양도 §166⑥ 단서 안분 · 일반건물 — 판매 블록의 안분 키 = 일반건물 카드의 양도시 토지분 + 건물기준시가 (V-2)
 *
 * 계획서: docs/00-pm/building-std-remaining-fixes.plan.md §5 (Q-1 a)
 * 짝 anchor: __tests__/calc/bundled-apportion-key-gb-cb.anchor.test.ts · __tests__/components/derived-sale-std-key.anchor.test.tsx
 *
 * 수정 전: 판매 블록이 토지용 「단가 × 면적」 위젯(조회하면 토지분만)이라 일반건물 카드 칸과 따로 놀았다 — 키가 비어 ⑧ 또는 토지분 키.
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/bundled-apportion-key-gb-cb.spec.ts --retries=0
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
  bundledSaleMode: "apportioned",
  assets: [
    {
      ...makeDefaultAsset(1), assetId: "gb1", addressJibun: "서울특별시 강남구 테스트동 5-1", assetKind: "general_building", acquisitionCause: "purchase",
      acquisitionDate: "2005-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "200000000", standardPriceAtTransfer: "",
      gbLandArea: "100", gbBuildingFootprintArea: "100", gbBuildingArea: "100", gbZoneType: "general_residential",
      gbAcqLandPricePerSqm: "1000000", gbAcqBuildingValue: "100000000",
    },
    {
      ...makeDefaultAsset(2), assetId: "gb2", addressJibun: "서울특별시 강남구 테스트동 5-2", assetKind: "land", acquisitionCause: "purchase",
      acquisitionDate: "2020-06-01", useEstimatedAcquisition: false, fixedAcquisitionPrice: "100000000", acquisitionArea: "100", transferArea: "100",
      standardPricePerSqmAtTransfer: "3000000", standardPriceAtTransfer: "300000000",
    },
  ],
  transferDate: "2026-02-16",
  filingDate: "2026-04-30",
  contractTotalPrice: "1000000000",
  householdHousingCount: "0",
  isOneHousehold: false,
};

async function seed(page: Page, data: typeof formData = formData) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/calc/transfer-tax");
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    await page.evaluate(
      (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
      seedWithDeclaredRoster({ state: { formData: data, currentStep: 0, pendingMigration: false }, version: 0 }),
    );
    await page.reload();
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.assetId);
    if (id === data.assets[0].assetId) break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const storedKey = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.standardPriceAtTransfer);

test("V2-1 일반건물 + 토지 안분 — ③ 일반건물 카드 입력만으로 판매 블록 합계 500,000,000 · 입력 칸 없음 · 본문 안분 키 500,000,000", async ({ page }) => {
  test.setTimeout(150_000);
  await seed(page);
  await expandAssetSection(page, 2);
  await expandAssetSection(page, 3);
  const card = page.locator('[data-asset-card-index="0"]');
  await card.locator('[data-field="gbTransferLandPricePerSqm"] input').first().fill("3000000");
  await card.locator('[data-field="gbTransferBuildingValue"] input').first().fill("200000000");
  const sale = card.getByTestId("sale-std-price-transfer");
  await expect(sale.getByTestId("sale-derived-std-total-value")).toHaveText("500,000,000원");
  await expect(sale.locator("input")).toHaveCount(0);
  await expect(card.locator('[data-field="standardPriceAtTransfer"]')).toHaveCount(0);
  await expect.poll(() => storedKey(page)).toBe("500000000");
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.standardPriceAtTransferForApportion).toBe(500_000_000);
});

/**
 * V9-1 의제취득일(1985.1.1.) 전 상속 상가 + 토지 안분 — ③ 의제취득일 전 환산 칸의 양도시 ㎡당 호별고시가 하나가 안분 키이자 ③ 분모다.
 * 계획서 docs/00-pm/building-std-pre-deemed-key.plan.md §7.3 (V-9 PR-B · Q-1 a). 짝 anchor: __tests__/api/transfer.route.pre-deemed-key-cb-gb.anchor.test.ts
 * 수정 전: 판매 블록이 토지용 「단가 × 면적」 위젯이었고 ③ 분모와 같은 총액 필드를 함께 그렸다(조회하면 둘 다 토지분).
 */
const pdCbFormData = {
  ...formData,
  assets: [
    {
      ...makeDefaultAsset(1), assetId: "cb1", addressJibun: "서울특별시 강남구 테스트동 1-1", assetKind: "commercial_building", acquisitionCause: "inheritance",
      acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1975-01-01", transferType: "regular",
      publishedValueAtInheritance: "50000000", standardPriceAtAcq: "30000000", standardPriceAtTransfer: "", cbExclusiveArea: "100", cbSharedArea: "50",
    },
    { ...formData.assets[1], assetId: "l2" },
  ],
} as unknown as typeof formData;

test("V9-1 의제취득일 전 상속 상가 + 토지 안분 — ③ 호별고시가 입력 → 판매 블록 합계 450,000,000 · 본문 안분 키·③ 분모 모두 450,000,000", async ({ page }) => {
  test.setTimeout(150_000);
  await seed(page, pdCbFormData);
  await expandAssetSection(page, 2);
  await expandAssetSection(page, 3);
  const card = page.locator('[data-asset-card-index="0"]');
  await expect(card.locator('[data-field="cbUnitPriceAtTransfer"]')).toHaveCount(1);
  await card.getByTestId("pre-deemed-cb-unit-transfer").fill("3000000");
  await expect(card.getByTestId("pre-deemed-cb-transfer-total")).toHaveText("450,000,000원");
  const sale = card.getByTestId("sale-std-price-transfer");
  await expect(sale.getByTestId("sale-derived-std-total-value")).toHaveText("450,000,000원");
  await expect(sale.locator("input")).toHaveCount(0);
  await expect(card.locator('[data-field="standardPriceAtTransfer"]')).toHaveCount(0);
  await expect.poll(() => storedKey(page)).toBe("450000000");
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.standardPriceAtTransferForApportion).toBe(450_000_000);
  expect((body.inheritedAcquisition as Record<string, unknown>).standardPriceAtTransfer).toBe(450_000_000);
});
