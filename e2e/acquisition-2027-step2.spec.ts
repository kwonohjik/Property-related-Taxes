/**
 * 2027 개정으로 새로 생긴 취득세 입력 칸 — 폼 → 계산 요청 본문 → 결과 금액.
 * 금액은 route anchor(`__tests__/api/acquisition.route.{first-home-2027,startup-region-2027,urban-redev-74-6,overseas-decedent}`)와 같아야 한다.
 *
 * 실행: E2E_PORT=3217 npx playwright test e2e/acquisition-2027-step2.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import { pickCollectiveHousing } from "./_helpers/nat-housing";

type Ymd = [string, string, string];

const SU = "창업중소기업 감면 (지방세특례제한법 §58의3)";
const REDEV = "주거환경개선·재개발사업 취득세 감면 신청";

async function turnOn(page: Page, title: string) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sw = page.getByRole("switch", { name: new RegExp(`^${escaped}`) });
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
const calcButton = (page: Page) => page.getByRole("button", { name: /취득세 계산/ });

/** 결과 요약 표의 금액은 「원」 없이 표시한다 — 행 라벨과 붙여 확인한다 */
const expectSummary = (page: Page, row: RegExp) => expect(page.locator("body")).toContainText(row, { useInnerText: true });

/** 첫 단계의 첫 날짜 칸(매매 = 잔금 지급일 · 상속 = 상속개시일) */
async function fillFirstDate(page: Page, [y, m, d]: Ymd) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
  await expect(page.getByPlaceholder("YYYY").first()).toHaveValue(y);
}

const fillCardDate = (page: Page, testId: string, [year, month, day]: Ymd) =>
  fillDateAndVerify(page, { year, month, day }, { scope: page.getByTestId(testId) });

const pickProperty = (page: Page, value: string) =>
  page.locator("select").filter({ has: page.locator("option", { hasText: "토지 (주택 외)" }) }).selectOption(value);

/** 주택이 아니면 「주택 현황」 단계가 빠져 단계 수가 다르다 — 계산 버튼이 보일 때까지 넘긴다 */
async function toLastStep(page: Page) {
  for (let i = 0; i < 8; i++) {
    if (await calcButton(page).isVisible()) return;
    await next(page);
  }
  await expect(calcButton(page)).toBeVisible();
}

async function calculate(page: Page) {
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  await calcButton(page).click();
  const req = await reqP;
  const resp = await req.response();
  const json = await resp!.json();
  expect(resp!.status(), JSON.stringify(json)).toBe(200);
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return { body: req.postDataJSON() as Record<string, unknown>, data: (json.data ?? json) as Record<string, unknown> };
}

/** 2027-03-02 주택 매매 4억 · 전용 84㎡ · 1주택 → 감면 단계 */
async function houseToStep5(page: Page) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "400000000");
  await fillFirstDate(page, ["2027", "03", "02"]);
  await next(page);
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
  await next(page);
  await page.locator("select").filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) }).selectOption("1");
  await toLastStep(page);
  await pickCollectiveHousing(page);
}

test("[1] 생애최초 40세 미만 — 2027 주택 4억 · 감면 3,000,000 · 합계 1,400,000", async ({ page }) => {
  await houseToStep5(page);
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  await turnOn(page, "40세 미만 (감면 한도 300만원)");

  const { body, data } = await calculate(page);
  expect(body).toMatchObject({ isFirstHome: true, isUnder40FirstHome: true });
  expect(data.reductionAmount).toBe(3_000_000);
  expect(data.totalTaxAfterReduction).toBe(1_400_000);
  await expectSummary(page, /생애최초 감면 — 취득세 \(-\)\s*3,000,000(?!\d)/);
  await expectSummary(page, /감면 후 최종 납부세액\s*1,400,000(?!\d)/);
});

test("[2] 생애최초 오피스텔 — 2027 건물 2억 · 40㎡ · 수도권 외 · 감면 3,000,000 · 합계 6,500,000", async ({ page }) => {
  await open(page);
  await pickProperty(page, "building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, ["2027", "03", "02"]);
  await toLastStep(page);
  await turnOn(page, "생애최초 오피스텔 취득 감면 신청");
  // 면적 미입력은 ⑧이 막는다
  await calcButton(page).click();
  await expect(page.getByText(/생애최초 오피스텔 감면은 전용면적이 필요합니다/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("acq-officetel-area-sqm"), "40");
  const metro = page.getByRole("switch", { name: /^수도권 소재/ });
  await expect(metro).toHaveAttribute("aria-checked", "false");

  const { body, data } = await calculate(page);
  expect(body).toMatchObject({ isFirstHome: true, isOfficetelFirstHome: true, areaSqm: 40, isMetropolitanRegion: false });
  expect(data.reductionAmount).toBe(3_000_000);
  expect(data.totalTaxAfterReduction).toBe(6_500_000);
  await expectSummary(page, /생애최초 감면 — 취득세 \(-\)\s*3,000,000(?!\d)/);
  await expectSummary(page, /감면 후 최종 납부세액\s*6,500,000(?!\d)/);
});

test("[3] 창업중소기업 창업지·취득지 — 2027 법인 건물 10억 · 인구감소지역(삼척) 취득 · 감면 34,000,000 · 합계 6,900,000", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "법인", exact: true }).click();
  await pickProperty(page, "building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "1000000000");
  await fillFirstDate(page, ["2027", "02", "01"]);
  await toLastStep(page);

  await turnOn(page, SU);
  await page.getByTestId("startup-kind-sme").check();
  await fillCardDate(page, "startup-date", ["2022", "03", "01"]);
  await page.getByTestId("startup-youth-yes").check();
  await page.getByTestId("startup-outside-congestion-yes").check();
  await page.getByTestId("startup-industry-manufacturing").check();
  await page.getByTestId("startup-industry-excluded-no").check();
  await turnOn(page, "창업으로 보지 않는 경우(§58의3⑥)가 아님");
  await turnOn(page, "창업일 당시 업종의 사업을 계속 영위하기 위한 취득");
  await turnOn(page, "중소기업");
  await turnOn(page, "취득 부동산 전부를 직접 사용");

  // 창업지·취득지 미입력은 ⑧이 막는다
  await calcButton(page).click();
  await expect(page.getByText(/창업한 곳의 시·군·구를 고르세요/).first()).toBeVisible();

  const pickRegion = async (testId: string, query: string, name: RegExp) => {
    const field = page.getByTestId(testId);
    await field.locator("input").fill(query);
    await field.getByRole("button", { name }).click();
    await expect(field.locator("input")).toHaveValue(name);
  };
  await pickRegion("startup-founded-region", "강릉", /강릉시/);
  await pickRegion("startup-property-region", "삼척", /삼척시/);
  await fillAndVerify(page.getByTestId("startup-min-tax-prior"), "0");

  const { body, data } = await calculate(page);
  expect(body).toMatchObject({ startupFoundedRegionCode: "51150", startupPropertyRegionCode: "51230", minTaxSameOwnerPriorTax: 0 });
  expect(data.reductionAmount).toBe(34_000_000);
  expect(data.totalTaxAfterReduction).toBe(6_900_000);
  await expect(page.getByTestId("startup-detail")).toContainText("34,000,000원");
  await expectSummary(page, /감면 후 최종 납부세액\s*6,900,000(?!\d)/);
});

test("[4] 재개발 §74⑥ 협의·수용·매도청구 — 2027 법인 토지 5억 · 감면 17,000,000 · 합계 6,850,000", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "법인", exact: true }).click();
  await pickProperty(page, "land");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, ["2027", "03", "02"]);
  await toLastStep(page);

  await turnOn(page, REDEV);
  const card = page.getByTestId("urban-redev-card");
  await card.getByRole("radio", { name: /^재개발사업 \(⑤\)/ }).check();
  await card.getByRole("radio", { name: /^시행자 — 협의·수용·매도청구 취득 \(⑥\)/ }).check();
  await fillCardDate(page, "urban-redev-plan-date", ["2025", "05", "01"]);
  await fillCardDate(page, "urban-redev-mgmt-date", ["2026", "09", "01"]);
  await fillAndVerify(page.getByTestId("urban-redev-min-tax-prior"), "0");

  const { body, data } = await calculate(page);
  expect(body).toMatchObject({
    isUrbanRedevReduction: true, urbanRedevProject: "redevelopment", urbanRedevClause: "developer_compulsory",
    urbanRedevPlanApprovalDate: "2025-05-01", urbanRedevMgmtPlanDate: "2026-09-01", minTaxSameOwnerPriorTax: 0,
  });
  expect(data.reductionAmount).toBe(17_000_000);
  expect(data.totalTaxAfterReduction).toBe(6_850_000);
  await expect(page.getByTestId("urban-redev-reduction-detail")).toContainText("17,000,000원");
  await expectSummary(page, /감면 후 최종 납부세액\s*6,850,000(?!\d)/);
});

for (const decedent of [true, false]) {
  test(`[5] 외국 주소 피상속인 토글 ${decedent ? "켬 — 신고기한 2027-10-31" : "끔 — 신고기한 2027-07-31"}`, async ({ page }) => {
    await open(page);
    await page.locator("select").filter({ has: page.locator("option", { hasText: "공유수면" }) }).selectOption("inheritance");
    if (decedent) await turnOn(page, "외국에 주소를 둔 피상속인");
    await fillFirstDate(page, ["2027", "01", "15"]);
    await next(page);
    await fillAndVerify(page.getByTestId("acq-area-sqm"), "84");
    await fillAndVerify(page.getByRole("textbox", { name: "금액 입력" }), "500000000");
    await toLastStep(page);
    await pickCollectiveHousing(page);

    const { body, data } = await calculate(page);
    expect(body.hasOverseasDecedent ?? false).toBe(decedent);
    expect(data.filingDeadline).toBe(decedent ? "2027-10-31" : "2027-07-31");
    // 2027-10-31은 일요일, 2027-07-31은 토요일 — 화면은 다음 영업일을 함께 낼 수 있다
    await expect(page.getByText(decedent ? /2027[-.]\s?10[-.]\s?31/ : /2027[-.]\s?07[-.]\s?31/).first()).toBeVisible();
  });
}
