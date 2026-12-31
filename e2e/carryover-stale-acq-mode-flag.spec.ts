/**
 * E2E — 매매 토지에서 「환산취득가」 + 기준시가를 넣은 뒤 취득원인을 「이월과세(증여)」로 바꾸면 환산 플래그는 남지만(지우지 않는다)
 * 그 화면에는 산정 방식 라디오가 없고 ④가 남은 플래그를 읽지 않는다 — 계산 요청 본문이 실지거래가액(actual)이고 결과가 나온다.
 * 수정 전: 같은 흐름이 ⑧ 통과 · 본문 `acquisitionMethod: "estimated"`(숨은 기준시가로 시나리오 A 재환산 — 결정세액 133,060,000 · 바른 값 169,060,000).
 * 계획서 `docs/00-pm/carryover-actual-stale-estimated-flag.plan.md` §7.3.
 *
 * 실행(워크트리): E2E_PORT=3102 npx playwright test e2e/carryover-stale-acq-mode-flag.spec.ts --retries=0 --workers=1
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "../lib/stores/calc-wizard-asset-carryover";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWizard, calculate } from "./_helpers/split-acq-display";

const land = {
  ...makeDefaultAsset(1),
  addressJibun: "서울 강남구 테스트동 1-1",
  regionCode: "1168010100",
  assetKind: "land",
  landNature: "standalone",
  acquisitionCause: "purchase",
  acquisitionDate: "2023-06-01",
  actualSalePrice: "800000000",
  acquisitionArea: "100",
  transferArea: "100",
  useEstimatedAcquisition: true,
  standardPriceAtAcq: "100000000",
  standardPriceAtTransfer: "300000000",
};
const seed = {
  state: {
    formData: {
      assets: [land],
      transferDate: "2026-02-16",
      filingDate: "2026-04-30",
      contractTotalPrice: "800000000",
      totalTransferExpense: "0",
      householdHousingCount: "0",
      householdNoOtherHousesConfirmed: true,
      householdNoPresaleRightsConfirmed: true,
      isOneHousehold: false,
      isRegulatedArea: false,
      wasRegulatedAtAcquisition: false,
      isUnregistered: false,
    },
    pendingMigration: false,
  },
  version: 0,
};
const stored = (page: import("@playwright/test").Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]);

test("매매 · 환산 → 이월과세(증여) — 남은 환산 플래그를 읽지 않고 실지거래가액으로 계산한다", async ({ page }) => {
  test.setTimeout(240_000);
  await seedWizard(page, seed);
  const card = page.locator('[data-asset-card-index="0"]');
  await expandAssetSection(page, 3, 0);
  await expect(card.locator("[data-field=useEstimatedAcquisition]").first()).toBeVisible();

  await card.getByRole("radio", { name: "이월과세(증여)" }).click();
  await expect.poll(async () => (await stored(page))?.acquisitionCause, { timeout: 30_000 }).toBe("carryover_gift");
  // 플래그는 지우지 않는다(Q-1 a) · 그 라디오는 화면에 없다
  expect((await stored(page))?.useEstimatedAcquisition).toBe(true);
  await expect(card.locator("[data-field=useEstimatedAcquisition]")).toHaveCount(0);

  // 이월과세 블록 값(증여자 실가 1억 · 증여일 평가액 4억 · 배우자)을 저장소에 넣고 다시 읽는다 — 블록 입력 UI는 이 결함과 무관하다.
  await page.evaluate((carryover) => {
    const s = JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}");
    s.state.formData.assets[0].carryover = carryover;
    sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s));
  }, {
    ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2005-06-01", donorAcquisitionPrice: "100000000", useEstimatedAcquisition: false,
    giftDateValuation: "400000000", giftTaxAmount: "0", donorRelation: "spouse", donorSameHousehold: "no",
  });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  expect((await stored(page))?.useEstimatedAcquisition).toBe(true);

  const body = (await calculate(page)) as { acquisitionMethod?: string; useEstimatedAcquisition?: boolean; standardPriceAtAcquisition?: number };
  expect([body.acquisitionMethod, body.useEstimatedAcquisition, body.standardPriceAtAcquisition]).toEqual(["actual", false, undefined]);
});
