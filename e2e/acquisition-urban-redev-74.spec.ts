/**
 * 취득세 주거환경개선·재개발 감면(지특법 §74④⑤) — 계획 acquisition-redevelopment-74 PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 감면 칸이 실린다. 감면액은 엔진 anchor와 같아야 한다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-urban-redev-74.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import { pickCollectiveHousing } from "./_helpers/nat-housing";

const CARD = "주거환경개선·재개발사업 취득세 감면 신청";

function toggleSwitch(page: Page, title: string) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.getByRole("switch", { name: new RegExp(`^${escaped}`) });
}

async function turnOn(page: Page, title: string) {
  const sw = toggleSwitch(page, title);
  await expect(sw).toBeVisible();
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
}

async function open(page: Page) {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

async function fillFirstDate(page: Page, y: string, m: string, d: string) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
  await expect(page.getByPlaceholder("YYYY").first()).toHaveValue(y);
}

async function selectHouseCountOne(page: Page) {
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) })
    .selectOption("1");
}

async function calcWithBody(page: Page) {
  const respP = page.waitForResponse(
    (r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return { data: (json.data ?? json) as Record<string, unknown>, body: resp.request().postDataJSON() as Record<string, unknown> };
}

/** 2025-06-10 주택 매매 5억 · 전용 59㎡ → 5단계 카드까지 */
async function houseToStep5(page: Page) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "59");
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await pickCollectiveHousing(page);
}

async function pickRedevOwner(page: Page) {
  await turnOn(page, CARD);
  const card = page.getByTestId("urban-redev-card");
  await card.getByRole("radio", { name: /^재개발사업 \(⑤\)/ }).check();
  await card.getByRole("radio", { name: /^정비구역지정 고시일 현재 소유자 \(⑤3호/ }).check();
  await fillDateAndVerify(page, { year: "2021", month: "03", day: "01" }, { scope: page.getByTestId("urban-redev-plan-date") });
  return card;
}

test("[URB-a] 현행 ⑤3호 재개발 소유자 1주택 59㎡ — 75% 경감 3,750,000 · 요청 body에 감면 칸", async ({ page }) => {
  await houseToStep5(page);
  const card = await pickRedevOwner(page);
  await fillDateAndVerify(page, { year: "2023", month: "05", day: "01" }, { scope: page.getByTestId("urban-redev-mgmt-date") });
  await card.getByRole("radio", { name: "소유자", exact: true }).check();
  await card.getByRole("radio", { name: /^1가구 1주택/ }).check();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isUrbanRedevReduction: true, urbanRedevProject: "redevelopment", urbanRedevClause: "owner",
    urbanRedevPlanApprovalDate: "2021-03-01", urbanRedevMgmtPlanDate: "2023-05-01",
    urbanRedevOwnerStatus: "owner", urbanRedevHousehold: "one_house", areaSqm: 59,
  });
  expect(body).not.toHaveProperty("urbanRedevLiquidationAmount");
  expect(data.reductionType).toBe("urban_redev");
  expect(data.reductionAmount).toBe(3_750_000);
  const detail = page.getByTestId("urban-redev-reduction-detail");
  await expect(detail).toContainText("3,750,000원");
  await expect(detail).toContainText("현행 §74④⑤");
});

test("[URB-b] 종전 ⓑ 재개발 원조합원(관리처분 2022-12-30) 청산금 1억 — 감면 4,150,000 · 면제분·과세분", async ({ page }) => {
  await houseToStep5(page);
  const card = await pickRedevOwner(page);
  await fillDateAndVerify(page, { year: "2022", month: "12", day: "30" }, { scope: page.getByTestId("urban-redev-mgmt-date") });
  await expect(page.getByTestId("urban-redev-legacy-note")).toContainText("종전 §74①②와 종전 ⑤3호");
  await card.getByRole("radio", { name: "소유자", exact: true }).check();
  await card.getByRole("radio", { name: /^아니오 \(원조합원\)/ }).check();
  await fillAndVerify(page.getByTestId("urban-redev-liquidation"), "100000000");
  await card.getByRole("radio", { name: /^1가구 1주택/ }).check();
  await fillAndVerify(page.getByTestId("urban-redev-min-tax-prior"), "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isUrbanRedevReduction: true, urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false,
    urbanRedevLiquidationAmount: 100_000_000, urbanRedevHousehold: "one_house", minTaxSameOwnerPriorTax: 0,
  });
  expect(data.reductionType).toBe("urban_redev");
  expect(data.reductionAmount).toBe(4_150_000);
  const detail = page.getByTestId("urban-redev-reduction-detail");
  await expect(page.getByTestId("urban-redev-route")).toContainText("종전 규정 — 재개발 소유자");
  await expect(detail).toContainText("면제분 취득세");
  await expect(detail).toContainText("4,000,000원");
  await expect(detail).toContainText("4,150,000원");
});

test("[URB-c] 필수칸 미입력은 ⑧이 계산을 막는다", async ({ page }) => {
  await houseToStep5(page);
  await pickRedevOwner(page);
  // 관리처분 인가일 · 지위 · 세대를 비운 채 계산 → 차단 메시지
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/관리처분계획 인가일을 입력하세요/).first()).toBeVisible();
});
