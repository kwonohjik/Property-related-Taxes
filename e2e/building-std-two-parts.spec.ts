/**
 * 건물(토지 제외) · 매매 · 양쪽 소유 · 같은 날 취득 · 환산 — 취득시·양도시 기준시가 = 토지분(가목) + 건물분(나목) (BS-1·BS-2)
 *
 * 계획서: docs/00-pm/building-std-total-land-only.plan.md (Q-1 a · Q-2 a)
 * 짝 anchor(vitest): __tests__/calc/building-std-two-parts.anchor.test.ts (같은 값 → ④ → route 결정세액 128,270,588)
 *
 * 수정 전 실측: 「공시가격 조회」가 총액 칸에 ㎡당 공시지가 × 면적(토지분)만 채웠다 — 건물분은 들어갈 칸이 없었다.
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/building-std-two-parts.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

function formOf(over: Record<string, unknown> = {}) {
  return {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    assets: [
      {
        ...makeDefaultAsset(1),
        assetId: "bs1",
        addressJibun: "서울특별시 강남구 테스트동 5-1",
        assetKind: "building",
        acquisitionCause: "purchase",
        acquisitionDate: "2005-06-01",
        actualSalePrice: "1000000000",
        useEstimatedAcquisition: true,
        acquisitionArea: "100",
        transferArea: "100",
        ...over,
      },
    ],
    transferDate: "2026-02-16",
    filingDate: "2026-04-30",
    contractTotalPrice: "1000000000",
    householdHousingCount: "0",
    isOneHousehold: false,
  };
}

async function seed(page: Page, formData: Record<string, unknown>) {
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
    if (id === "bs1") break;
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

/** 토지분 칸의 「공시지가 조회」 — ㎡당 단가 입력(testid)에서 올라가 조회 버튼을 가진 첫 조상 */
async function lookup(page: Page, persqmTestId: string) {
  const persqm = page.getByTestId(persqmTestId);
  await expect(persqm).toBeVisible();
  await persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]").getByRole("button", { name: "공시지가 조회" }).click();
}

test.describe("건물(토지 제외) 기준시가 = 토지분 + 건물분", () => {
  test("BS-1 조회는 토지분만 채우고 합계는 비어 있다 → 건물분을 넣으면 합계 = 토지분 + 건물분 (수정 전: 조회가 총액에 토지분만 채움)", async ({ page }) => {
    test.setTimeout(120_000);
    await page.route("**/api/address/standard-price**", (r) => {
      const y = Number(new URL(r.request().url()).searchParams.get("year") ?? "0");
      const price = y <= 2005 ? 1_000_000 : 3_000_000;
      return r.fulfill({ json: { pnu: "1168010100100050001", priceType: "land_price", year: String(y), price, announcedDate: `${y}-05-31`, message: `${y}년 개별공시지가 (원/㎡)` } });
    });
    await seed(page, formOf());
    await expandAssetSection(page, 3);

    await lookup(page, "bundled-land-std-acq-persqm");
    await expect(page.getByTestId("bundled-land-std-acq-persqm")).toHaveValue("1,000,000");
    await expect(page.getByTestId("bundled-std-total-acq-value")).toHaveText("—");
    await expect.poll(async () => (await stored(page)).acq).toBe("");

    await page.getByTestId("bundled-building-std-acq").fill("50000000");
    await expect(page.getByTestId("bundled-std-total-acq-value")).toHaveText("150,000,000원");
    await expect.poll(async () => (await stored(page)).acq).toBe("150000000");

    await lookup(page, "bundled-land-std-transfer-persqm");
    await expect(page.getByTestId("bundled-land-std-transfer-persqm")).toHaveValue("3,000,000");
    await page.getByTestId("split-building-std-transfer").fill("40000000");
    await expect(page.getByTestId("bundled-std-total-transfer-value")).toHaveText("340,000,000원");
    await expect.poll(async () => (await stored(page)).transfer).toBe("340000000");
  });

  test("BS-2 옛 저장값(총액만 · 건물분 빈칸) — 계산에 쓰지 않는다는 안내 · 건물분을 넣으면 합계를 다시 쓴다", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, formOf({ standardPricePerSqmAtAcq: "1000000", standardPriceAtAcq: "100000000" }));
    await expandAssetSection(page, 3);
    await expect(page.getByTestId("bundled-std-total-acq-legacy")).toContainText("100,000,000원");
    await page.getByTestId("bundled-building-std-acq").fill("50000000");
    await expect(page.getByTestId("bundled-std-total-acq-legacy")).toHaveCount(0);
    await expect.poll(async () => (await stored(page)).acq).toBe("150000000");
  });
});
