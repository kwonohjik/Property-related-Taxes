/**
 * 취득세 감면 코드 리뷰(2026-12 · docs/review/acquisition-reduction-2026-12/report.md) 수정분 브라우저 확인.
 * 화면 입력 → 계산 → 결과 화면까지 같은 사례가 엔진 anchor와 같은 값을 내는지 본다.
 *
 * - AR-02 (#4524): 공유지분 가액 요건은 주택 전체 가액 — anchor reduction-whole-house-value
 * - AR-03 (#4525): 종전 §74① 승계조합원 면제분 — anchor urban-redev-74-legacy-successor
 * - AR-07·AR-08·AR-10·AR-11 (#4526): anchor urban-redev-74-current #2023+ · seomin S-9 · reduction-review-notices
 * - AR-08 후속: §180에서 진 감면의 「○○ 적용 — … 추징」 고지는 상세·결과 경고에서 뺀다 — anchor reduction-review-notices
 *
 * 실행: E2E_PORT=3120 npx playwright test e2e/acquisition-reduction-review.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import { pickCollectiveHousing } from "./_helpers/nat-housing";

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

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).first().click();

async function fillFirstDate(page: Page, y: string, m: string, d: string) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
  await expect(page.getByPlaceholder("YYYY").first()).toHaveValue(y);
}

async function selectHouseCount(page: Page, n: string) {
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) }).selectOption(n);
}

async function untilVisible(page: Page, title: string) {
  for (let i = 0; i < 6 && !(await toggleSwitch(page, title).isVisible()); i++) await next(page);
}

async function calcWithBody(page: Page) {
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await calcBtn.click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return { data: (json.data ?? json) as Record<string, unknown>, body: resp.request().postDataJSON() as Record<string, unknown> };
}

/** 주택 매매 → 감면 카드가 보일 때까지. area 비우면 면적 칸을 건드리지 않는다 */
async function houseBuy(page: Page, o: { price: string; date: [string, string, string]; area?: string; houses?: string; regulated?: boolean; card: string }) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), o.price);
  await fillFirstDate(page, ...o.date);
  await next(page); // 0 → 1
  if (o.area) await fillAndVerify(page.getByTestId("acq-area-sqm"), o.area);
  await next(page); // 1 → 2
  await selectHouseCount(page, o.houses ?? "1");
  await next(page); // 2 → 3
  if (o.regulated) await turnOn(page, "조정대상지역 내 주택");
  await untilVisible(page, o.card);
  if (o.area && parseFloat(o.area) <= 85) await pickCollectiveHousing(page);
}

const FIRST = "생애최초 주택 구매 감면 신청";

test("[AR-02] 20억 주택 지분 1/2(지분 가액 10억) 2026-03-01 · 생애최초 → 전체 가액 12억 초과로 감면 0 + 고지", async ({ page }) => {
  await houseBuy(page, { price: "1000000000", date: ["2026", "03", "01"], area: "100", card: FIRST });
  await turnOn(page, FIRST);
  await turnOn(page, "지분 취득 (공유지분)");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isFirstHome: true, acquisitionOwnershipShare: 0.5, reportedPrice: 1_000_000_000 });
  expect(data.reductionType).not.toBe("first_home");
  expect(data.reductionAmount ?? 0).toBe(0);
  await expect(page.getByText(/주택 전체 가액 2,000,000,000원/).first()).toBeVisible();
});

test("[AR-02 대조·AR-10] 10억 주택 지분 1/2(지분 가액 5억) · 생애최초 → 200만 × 1/2 = 1,000,000 · 미성년자 단서 고지", async ({ page }) => {
  await houseBuy(page, { price: "500000000", date: ["2026", "03", "01"], area: "100", card: FIRST });
  await turnOn(page, FIRST);
  await turnOn(page, "지분 취득 (공유지분)");

  const { data } = await calcWithBody(page);
  expect(data.reductionType).toBe("first_home");
  expect(data.reductionAmount).toBe(1_000_000);
  await expect(page.getByText(/취득자가 미성년자인 경우 제외/).first()).toBeVisible();
});

const URB = "주거환경개선·재개발사업 취득세 감면 신청";

test("[AR-03] 신축 5억 59㎡ 2024-06-10 · 종전 §74① 재개발 승계조합원(고시일 지위 해당 없음) → 면제분 8,330,000", async ({ page }) => {
  await open(page);
  await page.locator("select").filter({ has: page.locator("option", { hasText: "공유수면" }) }).selectOption("new_construction");
  await fillAndVerify(page.getByPlaceholder("공사비 + 설계비 합계"), "500000000");
  await fillFirstDate(page, "2024", "06", "10");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "59");
  await next(page); // 1 → 2
  await selectHouseCount(page, "1");
  await untilVisible(page, URB);
  await pickCollectiveHousing(page);

  await turnOn(page, URB);
  const card = page.getByTestId("urban-redev-card");
  await card.getByRole("radio", { name: /^재개발사업 \(⑤\)/ }).check();
  await card.getByRole("radio", { name: /^정비구역지정 고시일 현재 소유자 \(⑤3호/ }).check();
  await fillDateAndVerify(page, { year: "2021", month: "03", day: "01" }, { scope: page.getByTestId("urban-redev-plan-date") });
  await fillDateAndVerify(page, { year: "2022", month: "12", day: "30" }, { scope: page.getByTestId("urban-redev-mgmt-date") });
  await card.getByRole("radio", { name: "해당 없음", exact: true }).check();
  await card.getByRole("radio", { name: /^예 \(승계취득\)/ }).check();
  await fillAndVerify(page.getByTestId("urban-redev-liquidation"), "50000000");
  await fillAndVerify(page.getByTestId("urban-redev-successor-prior-base"), "350000000");
  await fillAndVerify(page.getByTestId("urban-redev-min-tax-prior"), "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    acquisitionCause: "new_construction", isUrbanRedevReduction: true, urbanRedevProject: "redevelopment",
    urbanRedevOwnerStatus: "none", urbanRedevIsSuccessor: true, urbanRedevLiquidationAmount: 50_000_000,
    urbanRedevSuccessorPriorBase: 350_000_000, urbanRedevMgmtPlanDate: "2022-12-30",
  });
  expect(data.acquisitionTax).toBe(14_000_000);
  expect(data.reductionType).toBe("urban_redev");
  expect(data.reductionAmount).toBe(8_330_000);
  await expect(page.getByTestId("urban-redev-reduction-detail")).toContainText("8,330,000원");
});

const REPL = "토지수용 등 대체취득 취득세 면제 신청";

test("[AR-07] 매매 5억 2025-06-10 · §73 보상금 3억 + §74 주거환경개선 스스로 개량 → §177의2 판정은 1차 감면 전 세액 · 2차 1,700,000 · 합계 4,700,000", async ({ page }) => {
  await houseBuy(page, { price: "500000000", date: ["2025", "06", "10"], area: "100", card: REPL });

  await turnOn(page, REPL);
  const repl = page.getByTestId("replacement-card");
  await repl.getByRole("radio", { name: /^대체취득 \(§73①\)/ }).check();
  await repl.getByRole("radio", { name: "사업인정고시일", exact: true }).check();
  await fillDateAndVerify(page, { year: "2024", month: "01", day: "01" }, { scope: page.getByTestId("replacement-start-date") });
  await fillAndVerify(page.getByTestId("replacement-compensation-total"), "300000000");
  await fillAndVerify(page.getByTestId("replacement-compensation-used"), "0");
  await fillDateAndVerify(page, { year: "2024", month: "06", day: "10" }, { scope: page.getByTestId("replacement-basis-date") });
  await fillDateAndVerify(page, { year: "2025", month: "05", day: "01" }, { scope: page.getByTestId("replacement-contract-date") });
  await repl.getByRole("radio", { name: /^종전 부동산이 있는 시·도/ }).check();
  await repl.getByRole("radio", { name: "아니오", exact: true }).check();

  await turnOn(page, URB);
  const card = page.getByTestId("urban-redev-card");
  await card.getByRole("radio", { name: /^주거환경개선사업 \(④\)/ }).check();
  await card.getByTestId("urban-redev-clause-owner").click();
  await fillDateAndVerify(page, { year: "2021", month: "03", day: "01" }, { scope: page.getByTestId("urban-redev-plan-date") });
  await card.getByRole("radio", { name: "소유자", exact: true }).check();
  await card.getByRole("radio", { name: /^스스로 개량/ }).check();
  const minTax = page.getByTestId("urban-redev-min-tax-prior");
  if (await minTax.isVisible()) await fillAndVerify(minTax, "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isReplacementReduction: true, replacementCompensationTotal: 300_000_000,
    isUrbanRedevReduction: true, urbanRedevProject: "housing_improvement", urbanRedevImproveMethod: "self_improve",
  });
  expect(data.acquisitionTax).toBe(5_000_000);
  expect(data.reductionType).toBe("replacement");
  const stacked = data.stackedReduction as Record<string, unknown>;
  expect(stacked.type).toBe("urban_redev");
  expect(stacked.remainingTax).toBe(2_000_000);
  expect(stacked.amount).toBe(1_700_000);
  expect(data.reductionAmount).toBe(4_700_000);
  await expect(page.getByText("1,700,000원").first()).toBeVisible();
});

test("[AR-08] 서민주택 35㎡ 9천만 2026-06-01 + 생애최초 → 생애최초 900,000 · 서민주택 상세는 「중복 감면 배제 — 감면 미적용」", async ({ page }) => {
  await houseBuy(page, { price: "90000000", date: ["2026", "06", "01"], area: "35", card: "서민주택 취득세 면제 신청" });
  await turnOn(page, "서민주택 취득세 면제 신청");
  await page.getByRole("radio", { name: /^취득일 현재 1주택/ }).check();
  await turnOn(page, "상시 거주할 목적으로 취득");
  await untilVisible(page, FIRST);
  await turnOn(page, FIRST);

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isSeominHouseReduction: true, isFirstHome: true, areaSqm: 35 });
  expect(data.reductionType).toBe("first_home");
  expect(data.reductionAmount).toBe(900_000);
  expect(data.totalTaxAfterReduction).toBe(0);
  const seomin = page.getByTestId("seomin-house-detail");
  await expect(seomin).toContainText("중복 감면 배제 — 감면 미적용");
  await expect(seomin).toContainText("요건은 충족하지만");
  await expect(seomin).not.toContainText("감면 900,000원");
  // AR-08 후속 — 진 감면의 「적용 — … 추징」 고지는 카드·결과 경고 어디에도 없다
  await expect(seomin).not.toContainText("서민주택 면제 적용");
  await expect(page.getByText(/서민주택 면제 적용/)).toHaveCount(0);
  if (process.env.AR_SHOT) await seomin.screenshot({ path: process.env.AR_SHOT });
});

test("[AR-11] 2주택 조정(8%) 매매 3억 55㎡ 2025-06-10 · 민간임대 → §151①1호 라목 확인 필요 고지", async ({ page }) => {
  await houseBuy(page, { price: "300000000", date: ["2025", "06", "10"], area: "55", houses: "2", regulated: true, card: "민간임대사업자 취득세 감면 신청" });
  await turnOn(page, "민간임대사업자 취득세 감면 신청");
  await page.getByRole("radio", { name: /공공지원민간임대주택/ }).check();
  await fillFirstDate(page, "2025", "06", "10");
  await page.getByRole("radio", { name: /^아파트 외 공동주택/ }).check();
  await turnOn(page, "건축주로부터 실제 입주한 사실이 없는");
  const minTax = page.getByPlaceholder("금액 입력");
  if (await minTax.first().isVisible()) await fillAndVerify(minTax.first(), "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isPrivateRentalReduction: true, houseCountAfter: 2, isRegulatedArea: true });
  expect(data.reductionType).toBe("private_rental");
  expect((data.localEducationTax as number) - ((data.localEducationTaxReduction as number) ?? 0)).toBe(180_000);
  await expect(page.getByText(/지방세법 §151①1호 라목/).first()).toBeVisible();
});
