/**
 * 취득세 농업용 시설(§6②)·귀농인(§6④)·서민주택(§33②) 감면 — 계획 acquisition-agri-seomin-6-33 PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 감면 칸이 실린다. 감면액은 엔진 anchor(F-1·R-1·S-1)와 같아야 한다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-agri-seomin-6-33.spec.ts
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

async function pickProperty(page: Page, optionText: string, value: string) {
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: optionText }) })
    .selectOption(value);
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

/** 비주택(건물·농지) → 5단계까지 「다음」 */
async function toStep5(page: Page, cardTitle: string) {
  for (let i = 0; i < 6 && !(await toggleSwitch(page, cardTitle).isVisible()); i++) await next(page);
}

/** F-1 시료 — 2026-06-01 건물 매매 1억 */
async function buildingToStep5(page: Page) {
  await open(page);
  await pickProperty(page, "건물 (비주거용)", "building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "100000000");
  await fillFirstDate(page, "2026", "06", "01");
  await toStep5(page, "농업용 시설 50% 감면 신청");
}

/** R-1 시료 — 2026-06-01 농지 매매 2억 */
async function farmlandToStep5(page: Page) {
  await open(page);
  await pickProperty(page, "농지 (전·답·과수원·축산용 목장용지)", "land_farmland");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, "2026", "06", "01");
  await toStep5(page, "귀농인 취득세 50% 감면 신청");
}

/** S-1 시료 — 2026-06-01 주택 매매 9천만 · 전용 35㎡ · 1주택 */
async function houseToStep5(page: Page) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "90000000");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "35");
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await pickCollectiveHousing(page);
}

async function fillQualification(page: Page) {
  await turnOn(page, "직전 연도 농업 외 종합소득금액이 기준 금액 미만");
  await fillAndVerify(page.getByPlaceholder("영농 종사 연수"), "5");
}

test("[AG-1] 온실 1억 · 자경농민 — 거리 칸 없음 · body에 거리 키 없음 · 감면 2,000,000 · 합계 2,300,000", async ({ page }) => {
  await buildingToStep5(page);
  await turnOn(page, "농업용 시설 50% 감면 신청");
  await page.getByRole("radio", { name: /^고정식 온실/ }).check();
  await fillQualification(page);
  await turnOn(page, "본인이 경작하는 농지 소재 시·군·구(연접) 또는 30km 이내에 거주");
  await turnOn(page, "시설이 도시지역 밖에 있음");
  // 온실 — 주소지 거리 칸(영 §3④2호 단서)은 묻지 않는다 · 도시지역 밖 칸은 묻는다
  await expect(page.getByPlaceholder("소재지에서 거주지까지 거리")).toHaveCount(0);
  await expect(page.getByTestId("agri-facility-residence-exempt")).toContainText("주소지 거리는 묻지 않습니다");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isAgriFacilityReduction: true, agriFacilityKind: "greenhouse", farmingYears: 5, nonFarmIncomeBelowLimit: true,
    farmerResidesNearOwnFarmland: true, farmlandOutsideUrbanArea: true,
  });
  expect(body).not.toHaveProperty("farmlandLocationDistance");
  expect(body).not.toHaveProperty("residesInSameOrAdjacentJurisdiction");
  expect(data.acquisitionTax).toBe(4_000_000);
  expect(data.reductionType).toBe("agri_facility");
  expect(data.reductionAmount).toBe(2_000_000);
  expect(data.totalTaxAfterReduction).toBe(2_300_000);
  await expect(page.getByTestId("agri-facility-detail")).toContainText("2,000,000원");
});

test("[AG-2] 창고 — 거리 미입력은 ⑧이 막고 · 35km는 불성립 · 10km는 감면 2,000,000", async ({ page }) => {
  await buildingToStep5(page);
  await turnOn(page, "농업용 시설 50% 감면 신청");
  await page.getByRole("radio", { name: /^창고/ }).check();
  await fillQualification(page);
  await turnOn(page, "본인이 경작하는 농지 소재 시·군·구(연접) 또는 30km 이내에 거주");
  await turnOn(page, "시설이 도시지역 밖에 있음");
  await expect(page.getByPlaceholder("소재지에서 거주지까지 거리")).toBeVisible();
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/시설까지 거리\(km\)를 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByPlaceholder("소재지에서 거주지까지 거리"), "10");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ agriFacilityKind: "warehouse", farmlandLocationDistance: 10 });
  expect(data.reductionType).toBe("agri_facility");
  expect(data.reductionAmount).toBe(2_000_000);
});

test("[RF-1] 귀농인 농지 2억 — §6① OFF여도 위치·면적이 body에 실려 감면 3,000,000 · 합계 3,400,000", async ({ page }) => {
  await farmlandToStep5(page);
  await turnOn(page, "귀농인 취득세 50% 감면 신청");
  await fillDateAndVerify(page, { year: "2024", month: "06", day: "01" }, { scope: page.getByTestId("return-farm-date") });
  await expect(page.getByTestId("return-farm-period")).toContainText("3년 이내");
  await turnOn(page, "농촌 외 지역에서 귀농일 1년 이전부터 전입신고하고 계속 실제 거주");
  await turnOn(page, "귀농일 전까지 계속하여 1년 이상 농업에 종사하지 않음");
  await turnOn(page, "농촌에 전입신고를 하고 실제 거주");
  // 귀농인에게 자경농민 자격 칸은 묻지 않는다
  await expect(page.getByPlaceholder("영농 종사 연수")).toHaveCount(0);
  await turnOn(page, "농지가 도시지역 밖에 있음");
  await turnOn(page, "농지 소재 시·군·구 또는 인접 시·군·구 거주");
  await fillAndVerify(page.getByPlaceholder("취득 면적"), "3000");
  await fillAndVerify(page.getByPlaceholder("이미 소유한 면적"), "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isReturnFarmerReduction: true, returnFarmDate: "2024-06-01", returnFarmerPriorResidence: true, returnFarmerNoFarming1yr: true,
    returnFarmerRuralResidence: true, farmlandOutsideUrbanArea: true, residesInSameOrAdjacentJurisdiction: true,
    farmlandArea: 3000, existingFarmlandArea: 0, selfCultivationLandKind: "field",
  });
  expect(body).not.toHaveProperty("isSelfCultivatedFarmer");
  expect(data.acquisitionTax).toBe(6_000_000);
  expect(data.reductionType).toBe("return_farmer");
  expect(data.reductionAmount).toBe(3_000_000);
  expect(data.totalTaxAfterReduction).toBe(3_400_000);
  await expect(page.getByTestId("return-farmer-detail")).toContainText("3,000,000원");
});

test("[RF-2] §6①+§6④ 동시 ON — §180 배너 · 감면 1건(자경농지 표시) · 귀농인 성립 고지", async ({ page }) => {
  await farmlandToStep5(page);
  await turnOn(page, "귀농인 취득세 50% 감면 신청");
  await fillDateAndVerify(page, { year: "2024", month: "06", day: "01" }, { scope: page.getByTestId("return-farm-date") });
  await turnOn(page, "농촌 외 지역에서 귀농일 1년 이전부터 전입신고하고 계속 실제 거주");
  await turnOn(page, "귀농일 전까지 계속하여 1년 이상 농업에 종사하지 않음");
  await turnOn(page, "농촌에 전입신고를 하고 실제 거주");
  await expect(page.getByTestId("agri-6-1-6-4-banner")).toHaveCount(0);
  await turnOn(page, "자경농지 50% 감면 신청");
  await expect(page.getByTestId("agri-6-1-6-4-banner")).toContainText("지방세특례제한법 §180");
  await fillQualification(page);
  await turnOn(page, "농지가 도시지역 밖에 있음");
  await turnOn(page, "농지 소재 시·군·구 또는 인접 시·군·구 거주");
  await fillAndVerify(page.getByPlaceholder("취득 면적"), "3000");
  await fillAndVerify(page.getByPlaceholder("이미 소유한 면적"), "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isSelfCultivatedFarmer: true, isReturnFarmerReduction: true });
  expect(data.reductionType).toBe("self_cultivation");
  expect(data.reductionAmount).toBe(3_000_000);
  await expect(page.getByTestId("return-farmer-detail")).toBeVisible();
  await expect(page.getByText(/귀농인 감면도 요건을 충족해 감면세액이/).first()).toBeVisible();
});

test("[SM-1] 서민주택 35㎡ 9천만 — 전액 면제 · 합계 0 · body에 서민주택 칸", async ({ page }) => {
  await houseToStep5(page);
  await turnOn(page, "서민주택 취득세 면제 신청");
  await page.getByRole("radio", { name: /^취득일 현재 1주택/ }).check();
  await turnOn(page, "상시 거주할 목적으로 취득");
  await expect(page.getByTestId("seomin-area-price-line")).toContainText("1단계 면적 35㎡");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true, areaSqm: 35 });
  expect(body).not.toHaveProperty("seominPriorSaleDate");
  expect(data.acquisitionTax).toBe(900_000);
  expect(data.reductionType).toBe("seomin_house");
  expect(data.reductionAmount).toBe(900_000);
  expect(data.totalTaxAfterReduction).toBe(0);
  await expect(page.getByTestId("seomin-house-detail")).toContainText("900,000원");
});

test("[SM-2] 1가구 1주택 미선택은 ⑧이 막는다 · 60일 매각을 고르면 매각일 칸이 열린다", async ({ page }) => {
  await houseToStep5(page);
  await turnOn(page, "서민주택 취득세 면제 신청");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/1가구 1주택 여부.*선택하세요/).first()).toBeVisible();
  await expect(page.getByTestId("seomin-prior-sale-date")).toHaveCount(0);
  await page.getByRole("radio", { name: /^60일 이내 종전 주택 매각/ }).check();
  await expect(page.getByTestId("seomin-prior-sale-date")).toBeVisible();
});

test("[SM-3] 증여(2026)로 바꾸면 서민주택 카드와 body 키가 사라진다", async ({ page }) => {
  await houseToStep5(page);
  await turnOn(page, "서민주택 취득세 면제 신청");
  await page.getByRole("radio", { name: /^취득일 현재 1주택/ }).check();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "이전 단계로 이동" }).first().click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("gift");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByPlaceholder("없으면 시가표준액으로 과세"), "90000000");
  for (let i = 0; i < 4; i++) {
    await next(page);
    if (await page.getByText("취득 후 보유 주택 수").isVisible()) await selectHouseCountOne(page);
  }
  await expect(page.getByText("취득세 계산").first()).toBeVisible();
  await expect(toggleSwitch(page, "서민주택 취득세 면제 신청")).toHaveCount(0);
  const { body } = await calcWithBody(page);
  expect(Object.keys(body).filter((k) => k.startsWith("seomin") || k === "isSeominHouseReduction")).toEqual([]);
});
