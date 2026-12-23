/**
 * 축 B(지분 분할) × 부담부증여 · 건물(토지 제외) — 지분 카드 「이 지분의 취득시 기준시가」 = 토지 공시지가 + 건물 기준시가 + 읽기 전용 합계 (SBE-1 · V-1).
 * 계획서 `docs/00-pm/building-std-bg-share-card-two-parts.plan.md` (Q-1 a · Q-2 a).
 * 짝 anchor: __tests__/api/transfer.route.bg-axis-b-share-building-two-parts.anchor.test.ts · __tests__/components/bg-share-card-building-std-parts.anchor.test.tsx
 *
 * 종전: 지분 카드 칸이 단가×면적 위젯이라 조회 시 총액에 토지분만 들어갔고 ⑧이 통과했다(결정세액 48,244,160 · 정상 38,380,880).
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/bg-axis-b-share-building-std-parts.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

async function seed(page: Page) {
  // 자산 1 — 건물 · 부담부증여 기준시가 평가 · PR-3 두 칸(양도시 4,000,000 × 100㎡ + 4억 · 취득시 2,000,000 × 100㎡ + 2억)
  const primary = {
    ...makeDefaultAsset(1), assetId: "p", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "building", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
    transferType: "burdened_gift", bgDonorRelation: "lineal_descendant", bgLendingDepositTotal: "0",
    bgValuationMode: "sangjeungbeop_standard", bgMarketValueAtTransfer: "", bgAcquisitionMethod: "", bgMortgageDebtAmount: "400000000", bgMortgageSetAmount: "400000000",
    bgGiftBuildingStdPriceAtTransfer: "800000000", acquisitionArea: "100", transferArea: "100",
    standardPricePerSqmAtTransfer: "4000000", buildingStandardPriceAtTransfer: "400000000", standardPriceAtTransfer: "800000000",
    standardPricePerSqmAtAcq: "2000000", buildingStandardPriceAtAcq: "200000000", standardPriceAtAcq: "400000000",
    ownershipNumerator: "60", ownershipDenominator: "100",
  };
  // 지분 2 = 「+ 지분 추가」 기본값 + 취득원인 · 취득일 · 지분율. 취득시 기준시가는 화면에서 넣는다.
  const share = { ...makeDefaultAsset(2), assetId: "s", acquisitionCause: "purchase", acquisitionDate: "2018-01-01", ownershipNumerator: "40", ownershipDenominator: "100" };
  const s = {
    state: {
      formData: {
        assets: [primary, share], assetSplitMode: "fractional", transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: "1000000000", totalTransferExpense: "0",
        householdHousingCount: "2", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, isOneHousehold: false,
      },
      pendingMigration: false,
    },
    version: 0,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((x) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(x)), s);
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  // hydration 대기(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="bg-tranche-basis"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}
const shareStored = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[1] ?? {});

async function calc(page: Page) {
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const r = await resp;
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as { data: { aggregated: { totalTransferGain: number; determinedTax: number } } };
}

test("SBE-1 지분 카드에 ㎡당 2,500,000 · 건물분 1.5억 → 합계 400,000,000 · 결정세액 38,380,880", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 404, json: { error: "mock" } }));
  await seed(page);
  const card = page.getByTestId("bg-tranche-basis");
  // 종전 총액 칸 없음 — 세 칸
  await expect(card.locator('[data-field="standardPriceAtAcq"]')).toHaveCount(0);
  await card.getByTestId("share-land-std-acq-persqm").fill("2500000");
  await card.getByTestId("bundled-building-std-acq").fill("150000000");
  await expect(card.getByTestId("share-std-total-acq-value")).toHaveText("400,000,000원");
  await expect.poll(async () => (await shareStored(page)).standardPriceAtAcq).toBe("400000000");
  const j = await calc(page);
  expect(j.data.aggregated.determinedTax).toBe(38_380_880);
});
