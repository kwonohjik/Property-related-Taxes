/**
 * 「건물(토지 제외)」 소유자 분리 · 매매 · 환산 — ③ 양도시 기준시가 = 위 축 A 카드 두 칸의 합(읽기 전용) (OT-1 · building-std-remaining-fixes §6 V-6)
 *
 * 계획서: docs/00-pm/building-std-remaining-fixes.plan.md §6 (Q-1~Q-4 a)
 * 짝 anchor: __tests__/calc/building-std-owner-split-transfer-total.anchor.test.ts · __tests__/components/owner-split-std-total-transfer.anchor.test.tsx
 *
 * 수정 전: ③에 단가×면적 총액 칸(`StandardPriceInput`)이 남아 계산에 쓰이지 않는 총액을 따로 요구했다(빈칸이면 ⑧ · ⑫ 400).
 * 세액은 단언하지 않는다(DB 세율 의존). worktree 실행: E2E_PORT=3101 npx playwright test e2e/building-std-owner-split-transfer-total.spec.ts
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
      ...makeDefaultAsset(1), assetId: "ot1", addressJibun: "서울특별시 강남구 테스트동 5-1", assetKind: "building", acquisitionCause: "purchase",
      selfOwns: "building_only", hasSeperateLandAcquisitionDate: true, acquisitionDate: "2005-06-01", landAcquisitionDate: "2005-06-01",
      useEstimatedAcquisition: true, actualSalePrice: "1000000000", acquisitionArea: "100", transferArea: "100",
      standardPricePerSqmAtAcq: "100000", buildingStandardPriceAtAcq: "5000000", standardPriceAtAcq: "15000000",
      standardPricePerSqmAtTransfer: "3000000", landStandardPriceAtTransfer: "300000000", buildingStandardPriceAtTransfer: "", standardPriceAtTransfer: "",
    },
  ],
  transferDate: "2026-02-16",
  filingDate: "2026-04-30",
  householdHousingCount: "0",
  isOneHousehold: false,
};

async function seed(page: Page, fd: typeof formData = formData) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/calc/transfer-tax");
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    await page.evaluate(
      (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
      seedWithDeclaredRoster({ state: { formData: fd, currentStep: 0, pendingMigration: false }, version: 0 }),
    );
    await page.reload();
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.assetId);
    if (id === "ot1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const storedTransfer = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.standardPriceAtTransfer);

test("OT-1 소유자 분리(건물만) 매매 환산 — 축 A 건물분 입력 → ③ 합계 340,000,000원 · 총액 칸 없음 · 본문 standardPriceAtTransfer 340,000,000", async ({ page }) => {
  test.setTimeout(150_000);
  await seed(page);
  await expandAssetSection(page, 3);
  const card = page.locator('[data-asset-card-index="0"]');
  await expect(card.getByTestId("owner-split-std-total-transfer-value")).toHaveText("—");
  await expect(card.locator('[data-field="standardPriceAtTransfer"]')).toHaveCount(0);
  await card.getByTestId("split-sale-std-card").getByTestId("split-building-std-transfer").fill("40000000");
  await expect(card.getByTestId("owner-split-std-total-transfer-value")).toHaveText("340,000,000원");
  await expect.poll(() => storedTransfer(page)).toBe("340000000");
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.standardPriceAtTransfer).toBe(340_000_000);
});

test("OT-2 실지취득에서 축 A 건물분을 먼저 넣고 「환산취득가」를 고르면 같은 이벤트에서 ③ 합계 340,000,000원 (수정 전 「—」 · 총액 \"\")", async ({ page }) => {
  test.setTimeout(150_000);
  await seed(page, { ...formData, assets: [{ ...formData.assets[0], useEstimatedAcquisition: false }] });
  await expandAssetSection(page, 3);
  const card = page.locator('[data-asset-card-index="0"]');
  await card.getByTestId("split-sale-std-card").getByTestId("split-building-std-transfer").fill("40000000");
  await expect(card.getByTestId("owner-split-std-total-transfer")).toHaveCount(0); // 실지취득 — ③ 양도시 칸 없음
  await expect.poll(() => storedTransfer(page)).toBe("");
  await card.getByRole("radio", { name: /환산취득가/ }).first().click();
  await expect(card.getByTestId("owner-split-std-total-transfer-value")).toHaveText("340,000,000원");
  await expect(card.getByTestId("owner-split-std-total-transfer-unrecorded")).toHaveCount(0);
  await expect.poll(() => storedTransfer(page)).toBe("340000000");
});
