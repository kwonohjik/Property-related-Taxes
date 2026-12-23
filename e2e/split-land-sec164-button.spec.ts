/**
 * 별개 취득 · 토지만 1990.8.30. 전 매매 — 토지 파트 카드의 「§164④ 환산 계산」 모달 (SL-1 · P6)
 *
 * 계획서: docs/00-pm/building-std-land-only-other-paths.plan.md PR-4
 * 짝 anchor: __tests__/components/split-land-sec164-button.anchor.test.tsx
 *
 * 수정 전: 토지 파트 칸에 §164④ 안내·계산기가 없어 1990 공시지가를 환산 없이 넣어도 통과했다(결정세액이 달라진다 — 계획서 §1 P6).
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/split-land-sec164-button.spec.ts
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
      assetId: "sl1",
      addressJibun: "서울특별시 강남구 테스트동 5-1",
      assetKind: "building",
      acquisitionCause: "purchase",
      acquisitionDate: "1995-06-01",
      hasSeperateLandAcquisitionDate: true,
      landAcquisitionDate: "1987-03-02",
      landAcqMode: "estimated",
      buildingAcqMode: "estimated",
      actualSalePrice: "1000000000",
      useEstimatedAcquisition: true,
      acquisitionArea: "100",
      transferArea: "100",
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
    if (id === "sl1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0] ?? {});

test("SL-1 토지 1987 · 건물 1995 별개 취득 — 토지 파트 카드에서 1990 공시지가·등급 3칸 → 「적용」 = ㎡당 칸 · 등급은 저장 안 함", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await seed(page);
  await expandAssetSection(page, 3);

  const per = calculatePre1990LandValuation({
    acquisitionDate: new Date("1987-03-02"), transferDate: new Date("2026-02-16"), areaSqm: 100, pricePerSqm_1990: 345678,
    grade_1990_0830: 150, gradePrev_1990_0830: 160, gradeAtAcquisition: 140,
  }).pricePerSqmAtAcquisition;

  const card = page.getByTestId("split-land-std-acq-card");
  await expect(card).toBeVisible();
  await card.getByTestId("split-land-sec164-open").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("split-land-sec164-apply")).toBeDisabled();
  await dialog.locator('[data-field="pre1990PricePerSqm_1990"] input').fill("345678");
  await dialog.locator('[data-field="pre1990Grade_current"] input').fill("150");
  await dialog.locator('[data-field="pre1990Grade_prev"] input').fill("160");
  await dialog.locator('[data-field="pre1990Grade_atAcq"] input').fill("140");
  await expect(dialog.getByTestId("split-land-sec164-preview")).toContainText(per.toLocaleString("ko-KR"));
  await dialog.getByTestId("split-land-sec164-apply").click();
  await expect(dialog).toHaveCount(0);

  await expect.poll(async () => (await stored(page)).standardPricePerSqmAtAcq).toBe(String(per));
  const a = await stored(page);
  expect(a.pre1990Grade_current ?? "").toBe("");
  expect(a.pre1990PricePerSqm_1990 ?? "").toBe("");
});
