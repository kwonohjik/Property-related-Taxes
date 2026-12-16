/**
 * 취득세 토지수용 등 대체취득 면제(지특법 §73) — 계획 acquisition-replacement-73 PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 대체취득 칸이 실린다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-replacement-73.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";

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

/** 2025-06-10 주택 매매 5억 → 5단계 카드까지 */
async function houseToStep5(page: Page) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
}

/** 카드 입력 — 사업인정고시 2024-12-01 · 마지막 수령 2025-01-10 · 계약 2025-05-20 · 같은 시·도 · 부재부동산 아님 */
async function fillCard(page: Page, compensation: string) {
  await turnOn(page, "토지수용 등 대체취득 취득세 면제 신청");
  const card = page.getByTestId("replacement-card");
  await card.getByRole("radio", { name: /^대체취득 \(§73①\)/ }).check();
  await card.getByRole("radio", { name: "사업인정고시일", exact: true }).check();
  await fillDateAndVerify(page, { year: "2024", month: "12", day: "01" }, { scope: page.getByTestId("replacement-start-date") });
  await fillAndVerify(page.getByTestId("replacement-compensation-total"), compensation);
  await fillAndVerify(page.getByTestId("replacement-compensation-used"), "0");
  await fillDateAndVerify(page, { year: "2025", month: "01", day: "10" }, { scope: page.getByTestId("replacement-basis-date") });
  await fillDateAndVerify(page, { year: "2025", month: "05", day: "20" }, { scope: page.getByTestId("replacement-contract-date") });
  await card.getByRole("radio", { name: /^종전 부동산이 있는 시·도/ }).check();
  await card.getByRole("radio", { name: "아니오", exact: true }).check();
}

test("[REPL-a] 주택 매매 5억·보상금 3억 — 면제 3,000,000 · 요청 body에 대체취득 칸", async ({ page }) => {
  await houseToStep5(page);
  await fillCard(page, "300000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isReplacementReduction: true, replacementPath: "replacement", replacementStartKind: "project_notice",
    replacementStartDate: "2024-12-01", replacementCompensationTotal: 300_000_000, replacementCompensationUsed: 0,
    replacementBasisKind: "last_payment", replacementBasisDate: "2025-01-10", replacementContractDate: "2025-05-20",
    replacementRegion: "same_sido", replacementAbsentee: "no",
  });
  expect(data.reductionType).toBe("replacement");
  expect(data.reductionAmount).toBe(3_000_000);
  await expect(page.getByTestId("replacement-reduction-detail")).toContainText("3,000,000원");
});

test("[REPL-b] 보상금 ≥ 취득가액 — 전액 면제 5,000,000", async ({ page }) => {
  await houseToStep5(page);
  await fillCard(page, "500000000");

  const { data } = await calcWithBody(page);
  expect(data.reductionType).toBe("replacement");
  expect(data.reductionAmount).toBe(5_000_000);
  await expect(page.getByTestId("replacement-reduction-detail")).toContainText("5,000,000원");
});

test("[REPL-c] 증여로 바꾸면 카드가 사라지고 body에 대체취득 칸이 없다", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) })
    .selectOption("building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "300000000");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await next(page); // 1 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await turnOn(page, "토지수용 등 대체취득 취득세 면제 신청");
  await page.getByTestId("replacement-card").getByRole("radio", { name: /^환매권 행사 매수/ }).check();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "이전 단계로 이동" }).click(); // 5 → 4 → 3 → 1 → 0

  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 상속" }) })
    .selectOption("gift");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByPlaceholder("없으면 신고가액으로 과세"), "300000000");
  await next(page); // 1 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await expect(page.getByText("토지수용 등 대체취득 취득세 면제 신청")).toHaveCount(0);

  const { body } = await calcWithBody(page);
  expect(Object.keys(body).filter((k) => k.startsWith("replacement") || k === "isReplacementReduction")).toEqual([]);
});
