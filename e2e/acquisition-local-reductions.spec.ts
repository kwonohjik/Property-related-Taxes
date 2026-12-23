/**
 * 취득세 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 — 계획 acquisition-pop-decline-unsold-rural-vacant PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 감면 칸이 실린다. 감면액은 엔진 anchor(P-1·P-3·P-5·U-1·R-1·R-2·E-1)와 같아야 한다.
 * 소재지 시군구 코드는 주소검색 PNU 앞 5자리 — 주소 검색을 mock해 PNU를 고정한다(고성군 51820 · 경주시 47130).
 * 주소를 직접 입력하면(PNU 없음) 카드의 「소재지 시·군·구」에서 고른 코드가 실린다.
 *
 * 실행: E2E_PORT=3110 npx playwright test e2e/acquisition-local-reductions.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";
import { pickCollectiveHousing } from "./_helpers/nat-housing";

const PD = "인구감소지역 주택 감면 (지방세특례제한법 §75의5④)";
const UA = "지방 미분양 아파트 감면 (지방세특례제한법 §33의3④)";
const RH = "농어촌 주택개량 감면 (지방세특례제한법 §16)";
const VH = "빈집 정비 감면 (지방세특례제한법 §75의6)";

/** 주소 검색 mock — 고성군(수도권 밖 인구감소지역) · 경주시(수도권 밖) */
const ADDRESS = {
  goseong: { pnu: "5182025021100010000", title: "강원특별자치도 고성군 간성읍 1", road: "강원특별자치도 고성군 간성읍 테스트로 1", jibun: "강원특별자치도 고성군 간성읍 1-1", building: "", zipcode: "", lng: "", lat: "" },
  gyeongju: { pnu: "4713010100100010000", title: "경상북도 경주시 황남동 1", road: "경상북도 경주시 황남동 테스트로 1", jibun: "경상북도 경주시 황남동 1-1", building: "", zipcode: "", lng: "", lat: "" },
};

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

async function pickCause(page: Page, value: string) {
  await page.locator("select").filter({ has: page.locator("option", { hasText: "공유수면" }) }).selectOption(value);
}

async function selectHouseCountOne(page: Page, n = "1") {
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) }).selectOption(n);
}

/** 주소 검색(mock) — 결과를 골라 PNU가 폼에 실리게 한다 */
async function pickAddress(page: Page, hit: (typeof ADDRESS)[keyof typeof ADDRESS]) {
  await page.route("**/api/address/search*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [hit] }) }),
  );
  const input = page.getByPlaceholder("도로명 또는 지번 주소 입력").first();
  await input.fill(hit.road);
  await input.press("Enter");
  await page.getByRole("button", { name: new RegExp(hit.road) }).first().click();
  await expect(page.getByText(hit.road).first()).toBeVisible();
}

/** 주소 직접 입력 — 검색 결과 없음(mock) → 「입력한 주소 그대로 사용」. PNU가 없어 시군구 코드가 비어 있다 */
async function typeAddress(page: Page, text: string) {
  await page.route("**/api/address/search*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [] }) }),
  );
  const input = page.getByPlaceholder("도로명 또는 지번 주소 입력").first();
  await input.fill(text);
  await input.press("Enter");
  await page.getByRole("button", { name: /입력한 주소 .*를 그대로 사용/ }).first().click();
  await expect(page.getByText(text).first()).toBeVisible();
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

/** 주택 매매 → 5단계. 거래금액 price · 전용면적 area · 취득일 date · 소재지 address(선택) */
async function houseBuyToStep5(page: Page, opts: { price: string; area: string; date: [string, string, string]; address?: (typeof ADDRESS)[keyof typeof ADDRESS]; typedAddress?: string; houses?: string }) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), opts.price);
  await fillFirstDate(page, ...opts.date);
  if (opts.address) await pickAddress(page, opts.address);
  if (opts.typedAddress) await typeAddress(page, opts.typedAddress);
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), opts.area);
  await next(page); // 1 → 2
  await selectHouseCountOne(page, opts.houses);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  if (parseFloat(opts.area) <= 85) await pickCollectiveHousing(page);
}

/** 주택 신축 → 5단계. 공사비 cost · 연면적 area · 사용승인일 date */
async function houseBuildToStep5(page: Page, opts: { cost: string; area: string; date: [string, string, string]; cause?: "new_construction" | "extension" }) {
  await open(page);
  await pickCause(page, opts.cause ?? "new_construction");
  await fillAndVerify(page.getByPlaceholder("공사비 + 설계비 합계"), opts.cost);
  await fillFirstDate(page, ...opts.date);
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), opts.area);
  for (let i = 0; i < 4; i++) {
    await next(page);
    if (await page.getByText("취득 후 보유 주택 수").isVisible()) await selectHouseCountOne(page);
  }
  await expect(page.getByRole("button", { name: /취득세 계산/ })).toBeVisible();
  if (parseFloat(opts.area) <= 85) await pickCollectiveHousing(page);
}

test("[PD-1] 인구감소지역(고성) 2억 · 무주택 — 25% 경감 500,000 · 시군구 코드가 body에 실린다 · 합계 1,650,000", async ({ page }) => {
  await houseBuyToStep5(page, { price: "200000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.goseong });
  await turnOn(page, PD);
  await expect(page.getByTestId("pop-decline-area-line")).toContainText("인구감소지역(수도권 밖) · 가액 한도 12억원");
  // 주소 검색 코드가 있으면 직접 고르는 칸은 없다
  await expect(page.getByTestId("pop-decline-manual-region")).toHaveCount(0);
  // 세대 미선택은 ⑧이 막는다
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/세대 구분\(무주택 · 1가구 1주택 · 그 밖\)을 선택하세요/).first()).toBeVisible();
  await page.getByTestId("pop-decline-household-no_house").check();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isPopDeclineReduction: true, popDeclineHousehold: "no_house", regionCode: "51820", areaSqm: 84 });
  expect(body).not.toHaveProperty("popDeclineExistingSameSigungu");
  expect(body).not.toHaveProperty("popDeclineOrdinanceRate");
  expect(data.reductionType).toBe("population_decline");
  expect(data.reductionAmount).toBe(500_000);
  expect(data.totalTaxAfterReduction).toBe(1_650_000);
  await expect(page.getByTestId("pop-decline-detail")).toContainText("500,000원");
  await expect(page.getByTestId("pop-decline-detail")).toContainText("근거: 지방세특례제한법 §75의5④");
});

test("[PD-M] 주소 직접 입력 — 카드에서 시·군·구(고성군)를 고르면 판정 · body에 51820 · 감면 500,000", async ({ page }) => {
  await houseBuyToStep5(page, { price: "200000000", area: "84", date: ["2026", "06", "01"], typedAddress: "강원 고성군 간성읍 직접입력 1" });
  await turnOn(page, PD);
  await page.getByTestId("pop-decline-household-no_house").check();
  const field = page.getByTestId("pop-decline-manual-region");
  await expect(field).toBeVisible();
  await expect(page.getByTestId("pop-decline-area-line")).toContainText("주소를 검색하거나 위 「소재지 시·군·구」를 고르면 판정합니다");
  // 고르기 전에는 ⑧이 막는다
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/소재지 시·군·구를 정하세요/).first()).toBeVisible();

  await field.locator("input").fill("고성군");
  await field.getByRole("button", { name: /강원특별자치도 고성군/ }).click();
  await expect(field.locator("input")).toHaveValue("강원특별자치도 고성군");
  await expect(page.getByTestId("pop-decline-area-line")).toContainText("인구감소지역(수도권 밖) · 가액 한도 12억원 (시군구 코드 51820)");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isPopDeclineReduction: true, popDeclineHousehold: "no_house", regionCode: "51820" });
  expect(data.reductionType).toBe("population_decline");
  expect(data.reductionAmount).toBe(500_000);
  expect(data.totalTaxAfterReduction).toBe(1_650_000);
});

test("[PD-2] 5억 — 법률분 1,250,000이 75만원 한도에 걸림 · 조례 미반영 고지", async ({ page }) => {
  await houseBuyToStep5(page, { price: "500000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.goseong });
  await turnOn(page, PD);
  await page.getByTestId("pop-decline-household-no_house").check();
  const { data, body } = await calcWithBody(page);
  expect(body).not.toHaveProperty("popDeclineOrdinanceRate");
  expect(data.reductionType).toBe("population_decline");
  expect(data.reductionAmount).toBe(750_000);
  await expect(page.getByTestId("pop-decline-detail")).toContainText("법률분 25% 경감 (한도 적용 전)");
  await expect(page.getByTestId("pop-decline-detail")).toContainText("1,250,000원");
  await expect(page.getByTestId("pop-decline-detail")).toContainText("조례 추가 경감 미반영");
});

test("[PD-2b] 조례 25% — 율 미입력은 ⑧이 막고 · 입력하면 합산 150만원 한도 · body에 비율 0.25", async ({ page }) => {
  await houseBuyToStep5(page, { price: "500000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.goseong });
  await turnOn(page, PD);
  await page.getByTestId("pop-decline-household-no_house").check();
  await turnOn(page, "지자체 조례 추가 경감");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/조례 추가 경감율\(%\)을 0~25 사이로 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("pop-decline-ordinance-rate"), "25");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ popDeclineOrdinanceRate: 0.25 });
  expect(data.reductionAmount).toBe(1_500_000);
  await expect(page.getByTestId("pop-decline-detail")).toContainText("지자체 조례 추가 경감");
});

test("[PD-3] 취득 원인을 증여로 바꾸면 카드와 body 키(시군구 코드 포함)가 사라진다", async ({ page }) => {
  await houseBuyToStep5(page, { price: "200000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.goseong });
  await turnOn(page, PD);
  await page.getByTestId("pop-decline-household-no_house").check();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "이전 단계로 이동" }).first().click();
  await page.locator("select").filter({ has: page.locator("option", { hasText: "부담부증여" }) }).selectOption("gift");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByPlaceholder("없으면 시가표준액으로 과세"), "200000000");
  for (let i = 0; i < 4; i++) {
    await next(page);
    if (await page.getByText("취득 후 보유 주택 수").isVisible()) await selectHouseCountOne(page);
  }
  await expect(page.getByText("취득세 계산").first()).toBeVisible();
  await expect(toggleSwitch(page, PD)).toHaveCount(0);
  const { body } = await calcWithBody(page);
  expect(Object.keys(body).filter((k) => /^(isPopDecline|popDecline|isUnsoldApt|unsoldApt|isRuralHousing|ruralHousing|isVacantHouse|vacantHouse)/.test(k) || k === "regionCode")).toEqual([]);
});

test("[UA-1] 지방 미분양 아파트(경주) 분양 4억 84㎡ — 25% 경감 1,000,000 · 합계 3,300,000", async ({ page }) => {
  await houseBuyToStep5(page, { price: "400000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.gyeongju });
  await turnOn(page, UA);
  await expect(page.getByTestId("unsold-apt-check-lines")).toContainText("수도권 외");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/취득하는 주택이 아파트인지 확인하세요/).first()).toBeVisible();
  await turnOn(page, "취득하는 주택이 아파트");
  await turnOn(page, "사용검사·사용승인 후 분양되지 않은 아파트");
  await turnOn(page, "사업주체로부터 최초로 유상거래로 직접 취득");
  await turnOn(page, "실제 입주한 기간이 1년 미만");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isUnsoldAptReduction: true, unsoldAptIsApartment: true, unsoldAptConfirmed: true, unsoldAptFirstFromBuilder: true,
    unsoldAptOccupiedUnderYear: true, regionCode: "47130",
  });
  expect(data.reductionType).toBe("unsold_apt");
  expect(data.reductionAmount).toBe(1_000_000);
  expect(data.totalTaxAfterReduction).toBe(3_300_000);
  await expect(page.getByTestId("unsold-apt-detail")).toContainText("1,000,000원");
});

test("[UA-2] 지방 미분양 공동명의 지분 0.5 · 지분 가액 4억 — 대조 줄은 주택 전체 가액 8억 「초과」(엔진 판정과 같음 · AF-23)", async ({ page }) => {
  await houseBuyToStep5(page, { price: "400000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.gyeongju });
  await turnOn(page, "지분 취득 (공유지분)"); // 기본 0.5
  await turnOn(page, UA);
  await expect(page.getByTestId("unsold-apt-check-lines")).toContainText("주택 전체 가액 800,000,000원");
  await expect(page.getByTestId("unsold-apt-check-lines")).toContainText("6억원 이하 초과");
});

test("[RH-1] 농어촌 주택개량 신축 120㎡ 공사비 1억 — 280만원 이하 전액 면제 · 합계 0", async ({ page }) => {
  await houseBuildToStep5(page, { cost: "100000000", area: "120", date: ["2026", "06", "01"] });
  await turnOn(page, RH);
  await turnOn(page, "주택개량 대상자로 선정됨");
  await turnOn(page, "본인과 가족이 상시 거주할 목적");
  // 150㎡ 판정은 카드의 연면적 칸으로 한다(1단계 면적은 농특세용 주거전용면적)
  await expect(page.getByTestId("rural-housing-area-line")).toContainText("위 연면적 칸 입력 전");
  await page.getByTestId("rural-housing-overcrowded-no").check();
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/연면적\(㎡\)을 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("rural-housing-gross-area-input"), "120");
  await expect(page.getByTestId("rural-housing-area-line")).toContainText("120㎡ — 150㎡ 이하 충족");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isRuralHousingReduction: true, ruralHousingSelected: true, ruralHousingResideIntent: true, ruralHousingOvercrowded: false, areaSqm: 120, ruralHousingGrossArea: 120 });
  expect(body).not.toHaveProperty("regionCode");
  expect(body).not.toHaveProperty("ruralHousingExistingArea");
  expect(data.reductionType).toBe("rural_housing");
  expect(data.totalTaxAfterReduction).toBe(0);
  await expect(page.getByTestId("rural-housing-detail")).toContainText("전액 면제");
});

test("[RH-2] 신축 3억 — 280만원 공제 · 합계 6,400,000", async ({ page }) => {
  await houseBuildToStep5(page, { cost: "300000000", area: "120", date: ["2026", "06", "01"] });
  await turnOn(page, RH);
  await turnOn(page, "주택개량 대상자로 선정됨");
  await turnOn(page, "본인과 가족이 상시 거주할 목적");
  await fillAndVerify(page.getByTestId("rural-housing-gross-area-input"), "120");
  await page.getByTestId("rural-housing-overcrowded-no").check();

  const { data } = await calcWithBody(page);
  expect(data.reductionType).toBe("rural_housing");
  expect(data.reductionAmount).toBe(2_800_000);
  expect(data.totalTaxAfterReduction).toBe(6_400_000);
  await expect(page.getByTestId("rural-housing-detail")).toContainText("280만원 공제 = 5,600,000원 (감면액 2,800,000원)");
});

test("[RH-3] 증축 — 기존 60㎡ + 증축 50㎡ · 공사비 3억 · 6호 농특세는 증축 후 110㎡로 판정(Q-1) · 합계 6,400,000", async ({ page }) => {
  await houseBuildToStep5(page, { cost: "300000000", area: "50", date: ["2026", "06", "01"], cause: "extension" });
  await turnOn(page, RH);
  await turnOn(page, "주택개량 대상자로 선정됨");
  await turnOn(page, "본인과 가족이 상시 거주할 목적");
  await expect(page.getByTestId("rural-housing-existing-area")).toContainText("농어촌특별세 국민주택 규모");
  await fillAndVerify(page.getByTestId("rural-housing-gross-area-input"), "50");
  await fillAndVerify(page.getByTestId("rural-housing-existing-area-input"), "60");
  await expect(page.getByTestId("rural-housing-area-line")).toContainText("= 110㎡ — 150㎡ 이하 충족");
  await page.getByTestId("rural-housing-overcrowded-no").check();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isRuralHousingReduction: true, ruralHousingExistingArea: 60, ruralHousingGrossArea: 50, areaSqm: 50 });
  expect(data.reductionType).toBe("rural_housing");
  expect(data.ruralSpecialTax).toBe(600_000);
  expect(data.ruralSpecialTaxReduction).toBe(280_000);
  expect(data.totalTaxAfterReduction).toBe(6_400_000);
  expect((data.warnings as string[]).some((w) => w.includes("증축 후 연면적 110㎡") && w.includes("확인 필요"))).toBe(true);
});

test("[VH-1] 빈집 철거 2026-03-10 후 신축 2억 100㎡ · 2027-06-01 — 25% 경감 750,000 · 합계 5,565,000", async ({ page }) => {
  await houseBuildToStep5(page, { cost: "200000000", area: "100", date: ["2027", "06", "01"] });
  await turnOn(page, VH);
  await turnOn(page, "철거한 건물이 빈집");
  await fillDateAndVerify(page, { year: "2026", month: "03", day: "10" }, { scope: page.getByTestId("vacant-house-demolish-date") });
  await expect(page.getByTestId("vacant-house-preview")).toContainText("3년 이내(2029-03-10까지)");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/공동주택·오피스텔인지 선택하세요/).first()).toBeVisible();
  await page.getByTestId("vacant-house-multi-unit-no").check();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isVacantHouseReduction: true, vacantHouseConfirmed: true, vacantHouseDemolishDate: "2026-03-10", vacantHouseDemolishDateKind: "actual", vacantHouseMultiUnit: false });
  expect(body).not.toHaveProperty("vacantHouseAllUnitsVacant");
  expect(data.reductionType).toBe("vacant_house");
  expect(data.reductionAmount).toBe(750_000);
  expect(data.totalTaxAfterReduction).toBe(5_565_000);
  await expect(page.getByTestId("vacant-house-detail")).toContainText("750,000원");
});

test("[VH-2] 취득일이 일몰(2028.12.31.)·기간 밖 — 미리보기와 엔진 사유 · 감면 0", async ({ page }) => {
  await houseBuildToStep5(page, { cost: "200000000", area: "100", date: ["2029", "01", "02"] });
  await turnOn(page, VH);
  await turnOn(page, "철거한 건물이 빈집");
  await fillDateAndVerify(page, { year: "2026", month: "03", day: "10" }, { scope: page.getByTestId("vacant-house-demolish-date") });
  await expect(page.getByTestId("vacant-house-preview")).toContainText("감면 기한(2028.12.31.)");
  await page.getByTestId("vacant-house-multi-unit-no").check();

  const { data } = await calcWithBody(page);
  expect(data.reductionAmount).toBe(0);
  expect(data.reductionType).toBeUndefined();
  await expect(page.getByTestId("vacant-house-detail")).toContainText("기한 경과");
});

test("[S-180] 인구감소지역과 미분양이 함께 켜지면 큰 1건 배너 — 감면세액이 큰 1건만 적용", async ({ page }) => {
  await houseBuyToStep5(page, { price: "400000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.goseong });
  await turnOn(page, PD);
  await turnOn(page, UA);
  await expect(page.getByTestId("pop-decline-stack-banner")).toContainText("지방 미분양 아파트 감면도 함께 켜져 있습니다 — 감면세액이 큰 1건만 적용됩니다");
  await expect(page.getByTestId("unsold-apt-stack-banner")).toContainText("인구감소지역 주택 감면도 함께 켜져 있습니다");
});

test("[AF-04] 3주택(주거용 오피스텔 2 — 생애최초 무주택 유지) 경주 미분양 6억 84㎡ + 생애최초 · 조례 25% → 생애최초 적용 · 합계 4,600,000", async ({ page }) => {
  // 생애최초가 §13의2 중과(8%)를 걷은 1% 세액 위에 미분양 감면이 붙으면 어느 쪽도 아닌 3,300,000이 나왔다(후속 리뷰 X-01).
  // 미분양을 고르면 8% 세액 48,000,000 × 50% → 감면 뒤 24,000,000 · 생애최초는 6,000,000 − 2,000,000 = 4,000,000 → 생애최초
  await houseBuyToStep5(page, { price: "600000000", area: "84", date: ["2026", "06", "01"], address: ADDRESS.gyeongju, houses: "3" });
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  await turnOn(page, UA);
  await turnOn(page, "취득하는 주택이 아파트");
  await turnOn(page, "사용검사·사용승인 후 분양되지 않은 아파트");
  await turnOn(page, "사업주체로부터 최초로 유상거래로 직접 취득");
  await turnOn(page, "실제 입주한 기간이 1년 미만");
  await turnOn(page, "지자체 조례 추가 경감");
  await fillAndVerify(page.getByTestId("unsold-apt-ordinance-rate"), "25");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isFirstHome: true, houseCountAfter: 3, isUnsoldAptReduction: true, unsoldAptOrdinanceRate: 0.25, regionCode: "47130" });
  expect(data.appliedRate).toBe(0.01);
  expect(data.reductionType).toBe("first_home");
  expect(data.reductionAmount).toBe(2_000_000);
  expect(data.totalTaxAfterReduction).toBe(4_600_000);
  const unsold = page.getByTestId("unsold-apt-detail");
  await expect(unsold).toContainText("중복 감면 배제 — 감면 미적용");
  await expect(unsold).toContainText("제13조의2");
  await expect(page.getByText(/지방 미분양 아파트 감면은 「지방세법」 제13조의2의 중과세율\(8%\)/).first()).toBeVisible();
  await expect(page.getByText(/지방 미분양 아파트 감면 적용/)).toHaveCount(0);
});
