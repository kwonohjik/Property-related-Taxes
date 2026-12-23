/**
 * 취득세 국가유공자 대부금(§29①)·천재지변 피해(§92①⑤) 감면 — 계획 acquisition-veteran-calamity-29-92 PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 감면 칸이 실린다. 감면액은 엔진 anchor(V-1·V-2·C-2·C-4·C-7·C-10a)와 같아야 한다.
 *
 * 실행: E2E_PORT=3110 npx playwright test e2e/acquisition-veteran-calamity.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import { pickCollectiveHousing } from "./_helpers/nat-housing";

const VET = "국가유공자 등 대부금 감면 (지방세특례제한법 §29①)";
const CAL = "천재지변 등 피해 감면 (지방세특례제한법 §92)";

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

async function pickProperty(page: Page, optionText: string, value: string) {
  await page.locator("select").filter({ has: page.locator("option", { hasText: optionText }) }).selectOption(value);
}

async function pickCause(page: Page, value: string) {
  await page.locator("select").filter({ has: page.locator("option", { hasText: "공유수면" }) }).selectOption(value);
}

async function selectHouseCountOne(page: Page) {
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) }).selectOption("1");
}

async function calcWithBody(page: Page) {
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return { data: (json.data ?? json) as Record<string, unknown>, body: resp.request().postDataJSON() as Record<string, unknown> };
}

/** 주택 매매 → 5단계. 전용면적 area · 거래금액 price · 취득일 date */
async function houseToStep5(page: Page, opts: { price: string; area: string; date: [string, string, string] }) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), opts.price);
  await fillFirstDate(page, ...opts.date);
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), opts.area);
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  if (parseFloat(opts.area) <= 85) await pickCollectiveHousing(page);
}

/** 비주택(건물) → 카드가 보일 때까지 「다음」 */
async function toStep5(page: Page, cardTitle: string) {
  for (let i = 0; i < 6 && !(await toggleSwitch(page, cardTitle).isVisible()); i++) await next(page);
}

/** 건물 신축 공사비 2억 · 사용승인 2026-06-01 */
async function buildingBuildToStep5(page: Page) {
  await open(page);
  await pickProperty(page, "건물 (비주거용)", "building");
  await pickCause(page, "new_construction");
  await fillAndVerify(page.getByPlaceholder("공사비 + 설계비 합계"), "200000000");
  await fillFirstDate(page, "2026", "06", "01");
  await toStep5(page, CAL);
}

/** 건물 매매 2억 · 잔금 2026-06-01 */
async function buildingBuyToStep5(page: Page) {
  await open(page);
  await pickProperty(page, "건물 (비주거용)", "building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, "2026", "06", "01");
  await toStep5(page, CAL);
}

async function fillCalamityBuilding(page: Page, newArea: string) {
  await turnOn(page, CAL);
  await fillDateAndVerify(page, { year: "2025", month: "03", day: "01" }, { scope: page.getByTestId("calamity-loss-date") });
  await expect(page.getByTestId("calamity-loss-preview")).toContainText("2년 이내(2027-03-01까지)");
  await fillAndVerify(page.getByTestId("calamity-old-area-input"), "100");
  await fillAndVerify(page.getByTestId("calamity-new-area-input"), newArea);
}

test("[ML-1] 주택 59㎡ 3억 — 85㎡ 이하 전액 면제 · 대부금 칸 없음 · 합계 0", async ({ page }) => {
  await houseToStep5(page, { price: "300000000", area: "59", date: ["2026", "06", "01"] });
  await turnOn(page, VET);
  await expect(page.getByTestId("veteran-loan-area-line")).toContainText("1호");
  await expect(page.getByTestId("veteran-loan-amount")).toHaveCount(0);
  await fillDateAndVerify(page, { year: "2026", month: "05", day: "20" }, { scope: page.getByTestId("veteran-loan-receipt-date") });
  await expect(page.getByTestId("veteran-loan-receipt-preview")).toContainText("취득일 전 수령");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isVeteranLoanReduction: true, veteranLoanReceiptDate: "2026-05-20", areaSqm: 59 });
  expect(body).not.toHaveProperty("veteranLoanAmount");
  expect(data.acquisitionTax).toBe(3_000_000);
  expect(data.reductionType).toBe("veteran_loan");
  expect(data.reductionAmount).toBe(3_000_000);
  expect(data.totalTaxAfterReduction).toBe(0);
  await expect(page.getByTestId("veteran-loan-detail")).toContainText("3,000,000원");
  await expect(page.getByTestId("veteran-loan-detail")).toContainText("근거: 지방세특례제한법 §29①");
});

test("[ML-2] 주택 100㎡ 5억 · 대부금 2억 — 대부금 칸 · 미입력은 ⑧이 막고 · 초과분 과세 합계 3,900,000", async ({ page }) => {
  await houseToStep5(page, { price: "500000000", area: "100", date: ["2026", "06", "01"] });
  await turnOn(page, VET);
  await fillDateAndVerify(page, { year: "2026", month: "05", day: "20" }, { scope: page.getByTestId("veteran-loan-receipt-date") });
  await expect(page.getByTestId("veteran-loan-amount")).toBeVisible();
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/대부금\(원\)을 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("veteran-loan-amount"), "200000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isVeteranLoanReduction: true, veteranLoanAmount: 200_000_000, veteranLoanReceiptDate: "2026-05-20", areaSqm: 100 });
  expect(data.acquisitionTax).toBe(5_000_000);
  expect(data.reductionType).toBe("veteran_loan");
  expect(data.reductionAmount).toBe(2_000_000);
  expect(data.totalTaxAfterReduction).toBe(3_900_000);
  await expect(page.getByTestId("veteran-loan-detail")).toContainText("초과분 과세표준");
  await expect(page.getByTestId("veteran-loan-detail")).toContainText("300,000,000원");
});

test("[ML-3] 증여(2026)로 바꾸면 §29①·§92 카드와 body 키가 사라진다", async ({ page }) => {
  await houseToStep5(page, { price: "300000000", area: "59", date: ["2026", "06", "01"] });
  await turnOn(page, VET);
  await fillDateAndVerify(page, { year: "2026", month: "05", day: "20" }, { scope: page.getByTestId("veteran-loan-receipt-date") });
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "이전 단계로 이동" }).first().click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("gift");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByPlaceholder("없으면 시가표준액으로 과세"), "300000000");
  for (let i = 0; i < 4; i++) {
    await next(page);
    if (await page.getByText("취득 후 보유 주택 수").isVisible()) await selectHouseCountOne(page);
  }
  await expect(page.getByText("취득세 계산").first()).toBeVisible();
  await expect(toggleSwitch(page, VET)).toHaveCount(0);
  await expect(toggleSwitch(page, CAL)).toHaveCount(0);
  const { body } = await calcWithBody(page);
  expect(Object.keys(body).filter((k) => k.startsWith("veteranLoan") || k.startsWith("calamity") || k === "isVeteranLoanReduction" || k === "isCalamityReduction")).toEqual([]);
});

test("[DS-1] 건물 신축 2억 · 연면적 100→120 — 건축물분 칸 없음 · 초과분 과세 · 합계 1,053,332", async ({ page }) => {
  await buildingBuildToStep5(page);
  await fillCalamityBuilding(page, "120");
  await expect(page.getByTestId("calamity-building-value")).toHaveCount(0);
  await expect(page.getByTestId("calamity-build-cause-note")).toBeVisible();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: 100, calamityNewFloorArea: 120 });
  expect(body).not.toHaveProperty("calamityBuildingValue");
  expect(data.reductionType).toBe("calamity");
  expect(data.totalTaxAfterReduction).toBe(1_053_332);
  for (const n of ["120㎡", "100㎡", "20㎡"]) await expect(page.getByTestId("calamity-detail")).toContainText(n);
  await expect(page.getByTestId("calamity-detail")).toContainText("근거: 지방세특례제한법 §92①");
});

test("[DS-2] 건물 매매 2억 — 건축물분 미입력은 ⑧이 막고 · 입력하면 합계 1,533,332", async ({ page }) => {
  await buildingBuyToStep5(page);
  await fillCalamityBuilding(page, "120");
  await expect(page.getByTestId("calamity-building-value")).toBeVisible();
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/과세표준 중 건축물분\(원\)을 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("calamity-building-value"), "200000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isCalamityReduction: true, calamityBuildingValue: 200_000_000 });
  expect(data.reductionType).toBe("calamity");
  expect(data.totalTaxAfterReduction).toBe(1_533_332);
});

test("[DS-3] 건물 상속 3억 — ⑤ 관계·확인 미입력은 ⑧이 막고 · 자녀 확인 시 전액 면제 합계 0", async ({ page }) => {
  await open(page);
  await pickProperty(page, "건물 (비주거용)", "building");
  await pickCause(page, "inheritance");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByPlaceholder("없으면 신고가액으로 과세"), "300000000");
  await toStep5(page, CAL);
  await turnOn(page, CAL);
  await expect(page.getByTestId("calamity-loss-date")).toHaveCount(0);
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/사망자와 상속인의 관계/).first()).toBeVisible();
  await page.getByTestId("calamity-relation").getByRole("radio", { name: /^자녀/ }).check();
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/사망한 사람 소유 부동산을 상속으로 취득하는지 확인하세요/).first()).toBeVisible();
  await turnOn(page, "특별재난지역 선포 재난으로 사망한 사람 소유 부동산을 상속");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isCalamityReduction: true, calamityBereavedRelation: "child", calamityDeathConfirmed: true });
  expect(body).not.toHaveProperty("calamityLossDate");
  expect(data.reductionType).toBe("calamity");
  expect(data.reductionAmount).toBe(data.acquisitionTax);
  expect(data.totalTaxAfterReduction).toBe(0);
  await expect(page.getByTestId("calamity-detail")).toContainText("근거: 지방세특례제한법 §92⑤");
});

test("[DS-4] §73 대체취득 + §92 동시 ON — 큰 1건 배너 · §73 3,000,000 적용 · §92 불성립 사유", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5

  await turnOn(page, "토지수용 등 대체취득 취득세 면제 신청");
  const card = page.getByTestId("replacement-card");
  await card.getByRole("radio", { name: /^대체취득 \(§73①\)/ }).check();
  await card.getByRole("radio", { name: "사업인정고시일", exact: true }).check();
  await fillDateAndVerify(page, { year: "2024", month: "12", day: "01" }, { scope: page.getByTestId("replacement-start-date") });
  await fillAndVerify(page.getByTestId("replacement-compensation-total"), "300000000");
  await fillAndVerify(page.getByTestId("replacement-compensation-used"), "0");
  await fillDateAndVerify(page, { year: "2025", month: "01", day: "10" }, { scope: page.getByTestId("replacement-basis-date") });
  await fillDateAndVerify(page, { year: "2025", month: "05", day: "20" }, { scope: page.getByTestId("replacement-contract-date") });
  await card.getByRole("radio", { name: /^종전 부동산이 있는 시·도/ }).check();
  await card.getByRole("radio", { name: "아니오", exact: true }).check();

  await turnOn(page, CAL);
  await expect(page.getByTestId("calamity-replacement-banner")).toContainText("감면세액이 큰 1건만 적용됩니다");
  await fillDateAndVerify(page, { year: "2024", month: "08", day: "01" }, { scope: page.getByTestId("calamity-loss-date") });
  await fillAndVerify(page.getByTestId("calamity-old-area-input"), "100");
  await fillAndVerify(page.getByTestId("calamity-new-area-input"), "100");
  await fillAndVerify(page.getByTestId("calamity-building-value"), "100000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isReplacementReduction: true, isCalamityReduction: true, calamityBuildingValue: 100_000_000 });
  expect(data.reductionType).toBe("replacement");
  expect(data.reductionAmount).toBe(3_000_000);
  expect(data.stackedReduction).toBeUndefined();
  await expect(page.getByTestId("replacement-reduction-detail")).toContainText("3,000,000원");
  await expect(page.getByTestId("calamity-detail")).toContainText("큰 것 하나만 적용");
});
