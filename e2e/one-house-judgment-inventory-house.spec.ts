/**
 * 판정 메뉴 ③ — 재고주택 표시를 **명부 행**에서 지정 → 판정 → 결과 (브라우저 경로)
 *
 * 엔진·route 주장은 vitest anchor가 고정한다(`inventory-house-fe8-engine-parity.anchor.test.ts` 등). 여기서만 관측되는 것은
 * **행 편집 모달의 ⑦ 토글이 실제로 그 행에 붙어 판정 본문(`houses[].isInventoryHouse`)에 실리고, 결과가 그 주택을 가리키는가**다.
 *
 * 시나리오: 1세대 — 양도 주택 A(2015.6.15. 취득) + 보유 주택 a(2012.1.1. 취득, 재고주택). 표시하면 비과세 판정의 주택 수에서 빠져 1주택 → 비과세,
 * 표시하지 않으면 2주택 → 과세. (조정대상지역 아님 · 양도 2025.12.15. · 양도가액 4억.)
 *
 * ⚠️ 이 spec은 작성만 했고 로컬에서 실행하지 않았다(워크트리에 `.env.local` 없음 · `e2e/CLAUDE.md`) — CI E2E에서 처음 돈다.
 */
import { test, expect, type Page } from "@playwright/test";
import { gotoJudgmentHoldingsStep } from "./_helpers/judgment-seed";

const house = (id: string, acquisitionDate: string) => ({
  id,
  region: "non_capital",
  acquisitionOrigin: "general",
  acquisitionDate,
  officialPrice: "150000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: false,
  isOfficetel: false,
  isUnsoldHousing: false,
});

async function seed(page: Page) {
  await gotoJudgmentHoldingsStep(page, {
    transferDate: "2025-12-15",
    contractTotalPrice: "400000000",
    wasRegulatedAtAcquisition: false,
    isRegulatedArea: false,
    assets: [{ assetKind: "housing", acquisitionDate: "2015-06-15" }],
    houses: [house("a", "2012-01-01")],
  });
}

async function judge(page: Page) {
  const response = page.waitForResponse(
    (r) => r.url().includes("/api/calc/one-house-exemption") && r.request().method() === "POST",
  );
  await page.getByTestId("one-house-judge-cta").click();
  const res = await response;
  expect(res.ok(), `판정 API가 ${res.status()}로 응답했다`).toBe(true);
  await expect(page.getByTestId("one-house-judgment-result")).toBeVisible();
  return res.request().postDataJSON() as { houses?: { id: string; isInventoryHouse?: boolean }[] };
}

test("[IVH-1] 행 편집에서 재고주택 표시 → 「재고주택」 배지 → 비과세 · 결과가 그 주택을 가리킨다", async ({ page }) => {
  await seed(page);

  await page.getByRole("button", { name: "주택 1 편집" }).click();
  const card = page.getByTestId("house-row-inventory");
  await expect(card).toBeVisible();
  // 1세대1주택 판정 메뉴는 중과를 판정하지 않는다 — 중과 안내 문구가 없다
  await expect(page.getByTestId("house-row-inventory-surcharge-note")).toHaveCount(0);
  await card.getByRole("switch").click();
  // 누른 뒤 «그 결과»를 단언한다(e2e/CLAUDE.md §6 — React가 렌더한 aria-checked 기준, hydration 전 클릭 유실을 그 자리에서 잡는다)
  await expect(card.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "완료" }).click();

  await expect(page.getByTestId("house-inventory-badge-a")).toContainText("재고주택 — 비과세 판정 주택 수 제외");

  const body = await judge(page);
  expect(body.houses?.find((h) => h.id === "a")?.isInventoryHouse).toBe(true);
  await expect(page.getByTestId("one-house-verdict")).toHaveText("비과세");
  await expect(page.getByTestId("one-house-count-excluded")).toContainText("보유 주택 1 (2012-01-01 취득) — 재고주택");
});

test("[IVH-1+] 짝 — 표시하지 않으면 2주택 → 과세, 본문에 표지가 없다", async ({ page }) => {
  await seed(page);
  const body = await judge(page);
  expect(body.houses?.some((h) => h.isInventoryHouse)).toBe(false);
  await expect(page.getByTestId("one-house-verdict")).toHaveText("과세");
});
