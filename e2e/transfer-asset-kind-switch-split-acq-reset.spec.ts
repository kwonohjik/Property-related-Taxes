/**
 * E2E: 주택 → 단순토지 종류 전환 시 「토지·건물 취득일 다름」 잔재 초기화 (PR #4301)
 *
 * 주택에서 켠 분리취득(`hasSeperateLandAcquisitionDate` + `landAcquisitionDate` 창 안 2010-06)이 토지로 바꾼 뒤에도 남으면
 * ④가 토지 취득일을 싣고 엔진이 비사업용 토지의 위기 취득 배제를 사용자가 고르지 않은 날짜로 판정했다.
 * 종류 버튼 한 번으로 두 칸이 비워지는지(저장 상태) · 계산 요청 본문에 실리지 않는지 · 짝(주택 유지)은 그대로 실리는지 본다.
 *
 * worktree 실행: E2E_PORT=3100 npx playwright test e2e/transfer-asset-kind-switch-split-acq-reset.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { housing, seedWizard, singleSeed, calculate, type Over } from "./_helpers/split-acq-display";

const STALE_DATE = "2010-06-01";

/** 주택(별개 취득 ON · 토지 2010-06-01) — 토지로 바꿔도 계산이 성립하도록 비사업용 토지 입력을 미리 둔다. */
const seed = (over: Over = {}) =>
  singleSeed(
    [
      housing({
        addressJibun: "경기도 이천시 부발읍 1-1", regionCode: "",
        acquisitionDate: "2014-01-01", landAcquisitionDate: STALE_DATE, hasSeperateLandAcquisitionDate: true,
        fixedAcquisitionPrice: "100000000", standardPriceAtTransfer: "500000000", isNonBusinessLand: true,
        ...over,
      }),
    ],
    { transferDate: "2017-06-01", filingDate: "2017-08-31", contractTotalPrice: "900000000", isOneHousehold: false, householdHousingCount: "0" },
  );

/** sessionStorage 저장 상태의 0번 자산 — React가 렌더·저장한 결과를 읽는다(DOM 추측 금지). */
async function storedAsset(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => {
    const raw = sessionStorage.getItem("transfer-tax-wizard");
    return JSON.parse(raw ?? "{}")?.state?.formData?.assets?.[0] ?? {};
  });
}

async function openKindButtons(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await expandAssetSection(page, 1);
}

test.describe("주택 → 단순토지 종류 전환 — 분리취득 잔재", () => {
  test("SK-1: 단순토지 버튼 한 번에 분리취득 플래그·토지 취득일이 비워진다", async ({ page }) => {
    test.setTimeout(120_000);
    await seedWizard(page, seed());
    expect((await storedAsset(page)).landAcquisitionDate).toBe(STALE_DATE);
    await openKindButtons(page);

    await page.getByRole("button", { name: "단순토지" }).click();
    await expect.poll(async () => (await storedAsset(page)).assetKind).toBe("land");

    const a = await storedAsset(page);
    expect(a.hasSeperateLandAcquisitionDate).toBe(false);
    expect(a.landAcquisitionDate).toBe("");
  });

  test("SK-2: 토지로 바꾼 뒤 계산 요청 본문에 토지 취득일이 실리지 않는다", async ({ page }) => {
    test.setTimeout(120_000);
    await seedWizard(page, seed());
    await openKindButtons(page);
    await page.getByRole("button", { name: "단순토지" }).click();
    await expect.poll(async () => (await storedAsset(page)).assetKind).toBe("land");

    const body = await calculate(page);
    expect(body.propertyType).toBe("land");
    expect(body.landAcquisitionDate).toBeUndefined();
  });

  test("SK-3: 짝 — 종류를 바꾸지 않으면(주택 유지) 같은 칸이 그대로 실린다", async ({ page }) => {
    test.setTimeout(120_000);
    await seedWizard(page, seed({ isNonBusinessLand: false }));
    await openKindButtons(page);

    const a = await storedAsset(page);
    expect(a.assetKind).toBe("housing");
    expect(a.hasSeperateLandAcquisitionDate).toBe(true);
    expect(a.landAcquisitionDate).toBe(STALE_DATE);
  });
});
