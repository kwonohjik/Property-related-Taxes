/**
 * 건물(토지 제외) 두 칸 경로 · 1990.8.30. 전 취득 — 토지 칸 옆 「§164④ 환산 계산」 모달 (BL-1)
 *
 * 계획서: docs/00-pm/building-land-sec164-button.plan.md (§7 E1 · Q-1 a — 등급 입력값 저장 안 함)
 * 짝 anchor: __tests__/calc/building-land-sec164.anchor.test.ts · __tests__/components/building-land-sec164-button.anchor.test.tsx
 *
 * 수정 전: 그 시기 개별공시지가가 없어 조회가 「없음」이 되고, ㎡당 가액을 앱 밖에서 손으로 환산해 넣어야 했다.
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/building-land-sec164-button.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { calculatePre1990LandValuation } from "../lib/tax-engine/pre-1990-land-valuation";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const formData = {
  ...createDefaultTransferFormData(),
  householdNoOtherHousesConfirmed: true,
  householdNoPresaleRightsConfirmed: true,
  assets: [
    {
      ...makeDefaultAsset(1),
      assetId: "bl1",
      addressJibun: "서울특별시 강남구 테스트동 5-1",
      assetKind: "building",
      acquisitionCause: "purchase",
      acquisitionDate: "1987-03-02",
      actualSalePrice: "1000000000",
      useEstimatedAcquisition: true,
      acquisitionArea: "100",
      transferArea: "100",
      buildingStandardPriceAtAcq: "30000000",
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
    if (id === "bl1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0] ?? {});

test("BL-1 1987 취득 건물 — 모달에서 1990 공시지가·등급 3칸 → 「적용」 = ㎡당 칸 · 합계 = 토지분 + 건물분 · 등급은 저장 안 함", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await seed(page);
  await expandAssetSection(page, 3);

  const per = calculatePre1990LandValuation({
    acquisitionDate: new Date("1987-03-02"), transferDate: new Date("2026-02-16"), areaSqm: 100, pricePerSqm_1990: 345678,
    grade_1990_0830: 150, gradePrev_1990_0830: 160, gradeAtAcquisition: 140,
  }).pricePerSqmAtAcquisition;

  await page.getByTestId("bundled-land-sec164-open").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("bundled-land-sec164-apply")).toBeDisabled();
  await dialog.locator('[data-field="pre1990PricePerSqm_1990"] input').fill("345678");
  await dialog.locator('[data-field="pre1990Grade_current"] input').fill("150");
  await dialog.locator('[data-field="pre1990Grade_prev"] input').fill("160");
  await dialog.locator('[data-field="pre1990Grade_atAcq"] input').fill("140");
  await expect(dialog.getByTestId("bundled-land-sec164-preview")).toContainText(per.toLocaleString("ko-KR"));
  await dialog.getByTestId("bundled-land-sec164-apply").click();
  await expect(dialog).toHaveCount(0);

  await expect(page.getByTestId("bundled-land-std-acq-persqm")).toHaveValue(per.toLocaleString("ko-KR"));
  const total = per * 100 + 30_000_000;
  await expect(page.getByTestId("bundled-std-total-acq-value")).toHaveText(`${total.toLocaleString("ko-KR")}원`);
  await expect.poll(async () => (await stored(page)).standardPriceAtAcq).toBe(String(total));
  const a = await stored(page);
  expect(a.standardPricePerSqmAtAcq).toBe(String(per));
  expect(a.pre1990Grade_current ?? "").toBe("");
  expect(a.pre1990PricePerSqm_1990 ?? "").toBe("");
});
