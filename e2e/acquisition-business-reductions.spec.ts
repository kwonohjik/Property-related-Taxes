/**
 * 취득세 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 — 계획 acquisition-business-58-2-58-3-80 PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 감면 칸이 실린다. 감면액·합계는 엔진 anchor(B1·B2·B4·A·C1·C3)와 같아야 한다.
 * 지식산업센터 소재지는 카드에서 따로 고른다(Q-2) — 「취득 정보」 단계의 주소 검색 결과(PNU)는 읽지 않는다(KC-2에서 확인).
 *
 * 실행: E2E_PORT=3110 npx playwright test e2e/acquisition-business-reductions.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify } from "./_helpers/tax-flow";

const KC = "지식산업센터 감면 (지방세특례제한법 §58의2)";
const SU = "창업중소기업 감면 (지방세특례제한법 §58의3)";
const FR = "공장 지방 이전 감면 (지방세특례제한법 §80)";

/** 주소 검색 mock — 강릉시(수도권 밖) · 카드 소재지와 다르게 두어 Step0 주소를 읽지 않음을 확인한다 */
const ADDRESS_GANGNEUNG = {
  pnu: "5115010100100010000", title: "강원특별자치도 강릉시 교동 1", road: "강원특별자치도 강릉시 테스트로 1", jibun: "강원특별자치도 강릉시 교동 1-1",
  building: "", zipcode: "", lng: "", lat: "",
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

/** 「취득세 계산」 버튼이 보일 때까지(=마지막 단계) 다음을 누른다 — 주택이 아니면 「주택 현황」 단계가 빠져 단계 수가 다르다 */
async function toLastStep(page: Page) {
  for (let i = 0; i < 8; i++) {
    if (await page.getByRole("button", { name: /취득세 계산/ }).isVisible()) return;
    await next(page);
  }
  await expect(page.getByRole("button", { name: /취득세 계산/ })).toBeVisible();
}

async function fillFirstDate(page: Page, y: string, m: string, d: string) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
  await expect(page.getByPlaceholder("YYYY").first()).toHaveValue(y);
}

async function pickProperty(page: Page, value: string) {
  await page.locator("select").filter({ has: page.locator("option", { hasText: "토지 (주택 외)" }) }).selectOption(value);
}
async function pickCause(page: Page, value: string) {
  await page.locator("select").filter({ has: page.locator("option", { hasText: "공유수면" }) }).selectOption(value);
}
const pickBy = (page: Page, label: "개인" | "법인" | "비영리법인") => page.getByRole("radio", { name: label, exact: true }).click();

/** 주소 검색(mock) — 결과를 골라 PNU가 폼에 실리게 한다 */
async function pickAddress(page: Page, hit: typeof ADDRESS_GANGNEUNG) {
  await page.route("**/api/address/search*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [hit] }) }),
  );
  const input = page.getByPlaceholder("도로명 또는 지번 주소 입력").first();
  await input.fill(hit.road);
  await input.press("Enter");
  await page.getByRole("button", { name: new RegExp(hit.road) }).first().click();
  await expect(page.getByText(hit.road).first()).toBeVisible();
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

interface StartOpts {
  by: "개인" | "법인" | "비영리법인";
  property: "building" | "land";
  cause?: "new_construction" | "purchase";
  /** 신축이면 공사비 · 매매면 거래금액 */
  amount: string;
  date: [string, string, string];
  address?: typeof ADDRESS_GANGNEUNG;
}

/** 1~4단계를 채워 5단계(감면 확인)까지 간다. 건물·토지는 면적 칸이 필수가 아니다 */
async function toStep5(page: Page, o: StartOpts) {
  await open(page);
  await pickBy(page, o.by);
  await pickProperty(page, o.property);
  const cause = o.cause ?? "purchase";
  if (cause !== "purchase") await pickCause(page, cause);
  await fillAndVerify(page.getByPlaceholder(cause === "new_construction" ? "공사비 + 설계비 합계" : "계약서상 거래금액"), o.amount);
  await fillFirstDate(page, ...o.date);
  if (o.address) await pickAddress(page, o.address);
  await toLastStep(page);
}

/** 카드 안 날짜 칸 — 카드 testid로 스코프 */
const fillCardDate = (page: Page, testId: string, ymd: [string, string, string]) =>
  fillDateAndVerify(page, { year: ymd[0], month: ymd[1], day: ymd[2] }, { scope: page.getByTestId(testId) });

async function pickSigungu(page: Page, query: string, buttonName: RegExp) {
  const field = page.getByTestId("knowledge-center-region");
  await expect(field).toBeVisible();
  await field.locator("input").fill(query);
  await field.getByRole("button", { name: buttonName }).first().click();
}

/** 지식산업센터 설립자(직접 사용) 공통 입력 */
async function fillKcFounder(page: Page) {
  await turnOn(page, KC);
  await page.getByTestId("knowledge-center-purpose-direct").check();
  await turnOn(page, "사업시설용");
}

/** 창업중소기업(청년 · 창업일 2022-03-01) 공통 입력 — youth 「예」 */
async function fillStartup(page: Page, opts: { youth: "yes" | "no" }) {
  await turnOn(page, SU);
  await page.getByTestId("startup-kind-sme").check();
  await fillCardDate(page, "startup-date", ["2022", "03", "01"]);
  await page.getByTestId(`startup-youth-${opts.youth}`).check();
  await page.getByTestId("startup-outside-congestion-yes").check();
  await page.getByTestId("startup-industry-manufacturing").check();
  await page.getByTestId("startup-industry-excluded-no").check();
  await turnOn(page, "창업으로 보지 않는 경우(§58의3⑥)가 아님");
  await turnOn(page, "창업일 당시 업종의 사업을 계속 영위하기 위한 취득");
  await turnOn(page, "중소기업");
  await turnOn(page, "취득 부동산 전부를 직접 사용");
}

/** 공장 지방 이전 공통 입력 — 취득 2026-12-15 · 토지 · 조업 2015-03-01~2026-12-01 · 사업 시작 2027-01-10 · 철거 2027-03-31 · 토지만 취득(착공 2027-02-01) 또는 건축물과 동시 취득 · 건축물 취득(building)이면 토지 칸 없음 */
async function fillFactory(page: Page, opts: { opStart?: [string, string, string]; alreadyOn?: boolean; withBuilding?: boolean; building?: boolean } = {}) {
  if (!opts.alreadyOn) await turnOn(page, FR);
  await turnOn(page, "이전 전 공장이 대도시(과밀억제권역, 산업단지 제외)에 있었음");
  await turnOn(page, "2022.1.1. 이후 이전");
  await turnOn(page, "공장 업종·규모 요건 충족 (시행규칙 §8①)");
  await page.getByTestId("factory-reloc-to-outside-yes").check();
  await fillCardDate(page, "factory-reloc-old-operation-start", opts.opStart ?? ["2015", "03", "01"]);
  await fillCardDate(page, "factory-reloc-old-operation-stop", ["2026", "12", "01"]);
  await page.getByTestId("factory-reloc-old-leased-no").check();
  await fillCardDate(page, "factory-reloc-new-business-start", ["2027", "01", "10"]);
  await fillCardDate(page, "factory-reloc-old-closed", ["2027", "03", "31"]);
  if (opts.building) {
    await expect(page.getByTestId("factory-reloc-land-with-building")).toHaveCount(0);
    await expect(page.getByTestId("factory-reloc-construction-start")).toHaveCount(0);
  } else if (opts.withBuilding) {
    await page.getByTestId("factory-reloc-land-with-building-yes").check();
    await expect(page.getByTestId("factory-reloc-construction-start")).toHaveCount(0);
  } else {
    await page.getByTestId("factory-reloc-land-with-building-no").check();
    await fillCardDate(page, "factory-reloc-construction-start", ["2027", "02", "01"]);
  }
  await fillAndVerify(page.getByTestId("factory-reloc-min-tax-prior"), "0");
}

const BIZ_KEYS = /^(isKnowledgeCenterReduction|knowledgeCenter|isStartupReduction|startup|ventureConfirmDate|isFactoryRelocReduction|factoryReloc)/;

test("[KC-1] 설립자 · 법인 건물 신축 10억 · 강릉(수도권 밖) 35% — 9,800,000 · 합계 20,540,000 · 소재지 칸이 body에 실린다", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"] });
  await fillKcFounder(page);
  await expect(page.getByTestId("knowledge-center-path")).toContainText("설립자 경로");
  await expect(page.getByTestId("knowledge-center-path")).toContainText("§28의2에 따라 지식산업센터를 설립하는 자");
  // 소재지 미선택은 ⑧이 막는다
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/지식산업센터 소재지 시·군·구를 고르세요/).first()).toBeVisible();
  await pickSigungu(page, "강릉", /강릉시/);
  await expect(page.getByTestId("knowledge-center-area-line")).toContainText("수도권 밖");
  await expect(page.getByTestId("knowledge-center-approval-date")).toHaveCount(0);

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isKnowledgeCenterReduction: true, knowledgeCenterPurpose: "direct_use", knowledgeCenterBusinessFacility: true, knowledgeCenterRegionCode: "51150" });
  expect(body).not.toHaveProperty("knowledgeCenterApprovalDate");
  expect(body).not.toHaveProperty("regionCode");
  expect(data.reductionType).toBe("knowledge_center");
  expect(data.reductionAmount).toBe(9_800_000);
  expect(data.totalTaxAfterReduction).toBe(20_540_000);
  await expect(page.getByTestId("knowledge-center-detail")).toContainText("9,800,000원");
  await expect(page.getByTestId("knowledge-center-detail")).toContainText("근거: 지방세특례제한법 §58의2①");
  await expect(page.getByTestId("knowledge-center-detail")).toContainText("설립자(§58의2①) — 신축·증축 또는 건축할 토지 매매");
});

test("[KC-2] 수도권(수원시 장안구) 15% — 설립승인일 2026-03-01 · 4,200,000 · 합계 26,860,000 · 「취득 정보」 주소(강릉)는 읽지 않는다", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"], address: ADDRESS_GANGNEUNG });
  await fillKcFounder(page);
  await pickSigungu(page, "장안구", /수원시 장안구/);
  await expect(page.getByTestId("knowledge-center-area-line")).toContainText("수도권(인구감소지역 제외)");
  // 수도권이면 설립승인일 칸이 나오고, 비면 ⑧이 막는다
  await expect(page.getByTestId("knowledge-center-approval-date")).toBeVisible();
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/지식산업센터 설립승인일을 입력하세요/).first()).toBeVisible();
  await fillCardDate(page, "knowledge-center-approval-date", ["2026", "03", "01"]);

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ knowledgeCenterRegionCode: "41111", knowledgeCenterApprovalDate: "2026-03-01" });
  expect(body).not.toHaveProperty("regionCode");
  expect(data.reductionAmount).toBe(4_200_000);
  expect(data.totalTaxAfterReduction).toBe(26_860_000);
  await expect(page.getByTestId("knowledge-center-detail")).toContainText("15%");
});

test("[KC-3] 최초 분양 입주자 · 개인 건물 분양 2억 35% — 2,800,000 · 합계 5,980,000 · 소재지·용도 키 없음", async ({ page }) => {
  await toStep5(page, { by: "개인", property: "building", amount: "200000000", date: ["2026", "12", "15"] });
  await turnOn(page, KC);
  await expect(page.getByTestId("knowledge-center-path")).toContainText("최초 분양 입주자");
  await expect(page.getByTestId("knowledge-center-region")).toHaveCount(0);
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/최초로 분양받았는지 확인하세요/).first()).toBeVisible();
  await turnOn(page, "설립자로부터 최초 분양");
  await turnOn(page, "중소기업 영위");
  await turnOn(page, "사업시설용 직접 사용");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true, knowledgeCenterSme: true, knowledgeCenterBusinessFacility: true });
  for (const k of ["knowledgeCenterRegionCode", "knowledgeCenterPurpose", "knowledgeCenterApprovalDate"]) expect(body).not.toHaveProperty(k);
  expect(data.reductionAmount).toBe(2_800_000);
  expect(data.totalTaxAfterReduction).toBe(5_980_000);
});

test("[SU-1] 창업중소기업 · 법인 건물 신축 10억 · 청년 5년 이내 75% — 21,000,000 · 합계 7,900,000", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"] });
  await turnOn(page, SU);
  // 구분 미선택은 ⑧이 막는다
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/창업중소기업 \/ 창업벤처중소기업 구분을 선택하세요/).first()).toBeVisible();
  await page.getByTestId("startup-kind-sme").check();
  await expect(page.getByTestId("startup-venture-confirm-date")).toHaveCount(0);
  await fillCardDate(page, "startup-date", ["2022", "03", "01"]);
  await page.getByTestId("startup-youth-yes").check();
  await expect(page.getByTestId("startup-period-preview")).toContainText("5년 이내(2027-03-01까지)");
  await page.getByTestId("startup-outside-congestion-yes").check();
  await page.getByTestId("startup-industry-manufacturing").check();
  await page.getByTestId("startup-industry-excluded-no").check();
  await turnOn(page, "창업으로 보지 않는 경우(§58의3⑥)가 아님");
  await turnOn(page, "창업일 당시 업종의 사업을 계속 영위하기 위한 취득");
  await turnOn(page, "중소기업");
  await turnOn(page, "취득 부동산 전부를 직접 사용");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isStartupReduction: true, startupKind: "startup_sme", startupDate: "2022-03-01", startupYouth: true, startupOutsideCongestion: "yes",
    startupIndustry: "manufacturing", startupIndustryExcluded: false, startupNotExcludedCase: true, startupSameBusiness: true, startupSme: true, startupDirectUseWhole: true,
  });
  expect(body).not.toHaveProperty("ventureConfirmDate");
  expect(data.reductionType).toBe("startup");
  expect(data.reductionAmount).toBe(21_000_000);
  expect(data.totalTaxAfterReduction).toBe(7_900_000);
  await expect(page.getByTestId("startup-detail")).toContainText("21,000,000원");
  await expect(page.getByTestId("startup-detail")).toContainText("2027-03-01");
});

test("[SU-2] 청년 아님 — 창업일 2022-03-01부터 4년(2026-03-01) 지나 불성립 · 미리보기에 기간 밖 · 감면 0", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"] });
  await fillStartup(page, { youth: "no" });
  await expect(page.getByTestId("startup-period-preview")).toContainText("기간 밖");

  const { data } = await calcWithBody(page);
  expect(data.reductionAmount).toBe(0);
  await expect(page.getByTestId("startup-detail")).toContainText("2026-03-01");
  await expect(page.getByTestId("startup-detail")).toContainText("넘었습니다");
});

test("[SU-3] 창업벤처중소기업은 창업 장소(과밀억제권역) 질문이 없다 — 확인일 2023-06-01 · 75% 21,000,000 · 합계 7,900,000 · body에 창업 장소 키 없음 (AF-01)", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"] });
  await turnOn(page, SU);
  await page.getByTestId("startup-kind-sme").check();
  await page.getByTestId("startup-outside-congestion-no").check();
  await page.getByTestId("startup-kind-venture").check();
  await expect(page.getByTestId("startup-outside-congestion")).toHaveCount(0);
  await fillCardDate(page, "startup-date", ["2022", "03", "01"]);
  await fillCardDate(page, "startup-venture-confirm-date", ["2023", "06", "01"]);
  await page.getByTestId("startup-youth-no").check();
  await page.getByTestId("startup-industry-manufacturing").check();
  await page.getByTestId("startup-industry-excluded-no").check();
  await turnOn(page, "창업으로 보지 않는 경우(§58의3⑥)가 아님");
  await turnOn(page, "창업일 당시 업종의 사업을 계속 영위하기 위한 취득");
  await turnOn(page, "중소기업");
  await turnOn(page, "창업벤처 대상 기업(시행령 §29의2④)");
  await turnOn(page, "취득 부동산 전부를 직접 사용");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ startupKind: "startup_venture", ventureConfirmDate: "2023-06-01", startupVentureQualified: true });
  expect(body).not.toHaveProperty("startupOutsideCongestion");
  expect(data.reductionType).toBe("startup");
  expect(data.reductionAmount).toBe(21_000_000);
  expect(data.totalTaxAfterReduction).toBe(7_900_000);
});

test("[FR-1] 공장 지방 이전 · 법인 토지 매매 12억 · 초과액 없음 — 85% 40,800,000 · 합계 8,280,000 · 초과액 네 칸은 body에 없다", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "land", amount: "1200000000", date: ["2026", "12", "15"] });
  await turnOn(page, FR);
  // 초과액 질문 미응답 이전에, 켜기만 한 상태는 ⑧이 막는다
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/이전 전 공장이 대도시/).first()).toBeVisible();
  await fillFactory(page, { alreadyOn: true });
  await expect(page.getByTestId("factory-reloc-date-preview")).toContainText("철거·폐쇄 기한 2027-07-10까지");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/이전 후 공장용 부동산 가액이 이전 전보다 큰지 선택하세요/).first()).toBeVisible();
  await page.getByTestId("factory-reloc-exceeds-no").check();
  await expect(page.getByTestId("factory-reloc-excess-block")).toHaveCount(0);

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isFactoryRelocReduction: true, factoryRelocFromMajorCity: true, factoryRelocToOutsideCongestion: "yes", factoryRelocMovedAfter2022: true, factoryRelocIndustryScale: true,
    factoryRelocOldOperationStartDate: "2015-03-01", factoryRelocOldOperationStopDate: "2026-12-01", factoryRelocOldLeased: "no",
    factoryRelocNewBusinessStartDate: "2027-01-10", factoryRelocOldClosedDate: "2027-03-31", factoryRelocConstructionStartDate: "2027-02-01", minTaxSameOwnerPriorTax: 0,
  });
  for (const k of ["factoryRelocExceeds", "factoryRelocValueBasis", "factoryRelocOldTotal", "factoryRelocNewLandTotal", "factoryRelocNewBuildingTotal"]) expect(body).not.toHaveProperty(k);
  expect(data.reductionType).toBe("factory_relocation");
  expect(data.reductionAmount).toBe(40_800_000);
  expect(data.totalTaxAfterReduction).toBe(8_280_000);
  await expect(page.getByTestId("factory-reloc-detail")).toContainText("40,800,000원");
  await expect(page.getByTestId("factory-reloc-detail")).toContainText("85%");
});

test("[FR-2] 초과액 있음 — 이전 전 18억 · 이전 후 토지 12억 + 건축물 8억 → 초과 1.2억 · 감면 36,720,000 · 합계 12,972,000", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "land", amount: "1200000000", date: ["2026", "12", "15"] });
  await fillFactory(page);
  await page.getByTestId("factory-reloc-exceeds-yes").check();
  await expect(page.getByTestId("factory-reloc-excess-block")).toBeVisible();
  await expect(page.getByTestId("factory-reloc-this-acquisition")).toContainText("1,200,000,000원");
  // 네 칸 모두 필수 — 비면 ⑧이 막는다
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/가액 기준\(사실상 취득가격 · 시가표준액\)을 선택하세요/).first()).toBeVisible();
  await page.getByTestId("factory-reloc-basis-actual").check();
  await fillAndVerify(page.getByTestId("factory-reloc-old-total"), "1800000000");
  await fillAndVerify(page.getByTestId("factory-reloc-new-land-total"), "1200000000");
  await fillAndVerify(page.getByTestId("factory-reloc-new-building-total"), "800000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ factoryRelocValueBasis: "actual_price", factoryRelocOldTotal: 1_800_000_000, factoryRelocNewLandTotal: 1_200_000_000, factoryRelocNewBuildingTotal: 800_000_000 });
  expect(body).not.toHaveProperty("factoryRelocExceeds");
  expect(data.reductionAmount).toBe(36_720_000);
  expect(data.totalTaxAfterReduction).toBe(12_972_000);
  await expect(page.getByTestId("factory-reloc-detail")).toContainText("120,000,000원");
  await expect(page.getByTestId("factory-reloc-detail")).toContainText("4,800,000원");
});

test("[FR-3] 날짜 요건 미충족 — 조업 3개월(6개월 미만) → 불성립 사유 표시 · 감면 0 · 미리보기에 미충족", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "land", amount: "1200000000", date: ["2026", "12", "15"] });
  await fillFactory(page, { opStart: ["2026", "09", "01"] });
  await page.getByTestId("factory-reloc-exceeds-no").check();
  await expect(page.getByTestId("factory-reloc-date-preview")).toContainText("미충족");

  const { data } = await calcWithBody(page);
  expect(data.reductionAmount).toBe(0);
  await expect(page.getByTestId("factory-reloc-detail")).toContainText("계속 조업하지 않았습니다");
});

test("[FR-4] 토지·건축물 동시 취득(규칙 §8②4호) — 토지 10억 · 착공 없이 사업 시작 2027-01-10 → 34,000,000 · 합계 6,900,000 · 착공일 키 없음", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "land", amount: "1000000000", date: ["2026", "12", "15"] });
  await fillFactory(page, { withBuilding: true });
  await expect(page.getByTestId("factory-reloc-date-preview")).toContainText("사업 시작 기한 2027-06-15까지");
  await page.getByTestId("factory-reloc-exceeds-no").check();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ factoryRelocLandWithBuilding: "yes" });
  expect(body).not.toHaveProperty("factoryRelocConstructionStartDate");
  expect(data.reductionAmount).toBe(34_000_000);
  expect(data.totalTaxAfterReduction).toBe(6_900_000);
});

test("[FR-5] 건축물 취득에도 정당한 사유 칸(규칙 §8②4호 단서) — 착공·동시 취득 칸은 없다 · 켜면 body에 실린다 · 매매 8억 2026-06-01 · 사업 시작 2027-01-10(기한 2026-12-01 넘음) → 27,200,000 · 합계 5,520,000", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", amount: "800000000", date: ["2026", "06", "01"] });
  await fillFactory(page, { building: true });
  await expect(page.getByTestId("factory-reloc-just-cause")).toContainText("사업을 시작하지 못한 정당한 사유");
  await turnOn(page, "6개월 안에 사업을 시작하지 못한 정당한 사유가 있음");
  await page.getByTestId("factory-reloc-exceeds-no").check();

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ isFactoryRelocReduction: true, factoryRelocJustCause: true });
  expect(body).not.toHaveProperty("factoryRelocLandWithBuilding");
  expect(body).not.toHaveProperty("factoryRelocConstructionStartDate");
  expect(data.reductionAmount).toBe(27_200_000);
  expect(data.totalTaxAfterReduction).toBe(5_520_000);
});

test("[공통-1] 두 감면이 함께 켜지면 §180 큰 1건 배너 · 큰 쪽(창업 75%)만 적용하고 진 감면은 사유 표시", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"] });
  await fillKcFounder(page);
  await pickSigungu(page, "강릉", /강릉시/);
  await fillStartup(page, { youth: "yes" });
  await expect(page.getByTestId("knowledge-center-stack-banner")).toContainText("창업중소기업");
  await expect(page.getByTestId("startup-stack-banner")).toContainText("지식산업센터");

  const { data } = await calcWithBody(page);
  expect(data.reductionType).toBe("startup");
  expect(data.reductionAmount).toBe(21_000_000);
  await expect(page.getByTestId("knowledge-center-detail")).toContainText("감면되는 세액이");
});

test("[공통-2] 기존 감면 카드의 §180 배너도 새 감면 이름을 안다 (빈집 정비 ↔ 지식산업센터)", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "building", cause: "new_construction", amount: "1000000000", date: ["2026", "12", "15"] });
  await turnOn(page, "빈집 정비 감면 (지방세특례제한법 §75의6)");
  await turnOn(page, KC);
  await expect(page.getByTestId("vacant-house-stack-banner")).toContainText("지식산업센터");
});

test("[공통-4] 비영리법인 건물 신축 — 빈집 정비(§75의6) 카드가 보이고 body에 실린다 · 75만원 한도 (AF-24 · 취득자 제한 문언 없음)", async ({ page }) => {
  await toStep5(page, { by: "비영리법인", property: "building", cause: "new_construction", amount: "200000000", date: ["2027", "06", "01"] });
  await turnOn(page, "빈집 정비 감면 (지방세특례제한법 §75의6)");
  await turnOn(page, "철거한 건물이 빈집");
  await fillCardDate(page, "vacant-house-demolish-date", ["2026", "03", "10"]);
  await page.getByTestId("vacant-house-multi-unit-no").check();
  const { body } = await calcWithBody(page);
  expect(body).toMatchObject({ acquiredBy: "nonprofit", isVacantHouseReduction: true, vacantHouseDemolishDate: "2026-03-10" });
  await expect(page.getByTestId("vacant-house-detail")).toContainText("750,000원");
});

test("[공통-3] 취득자를 비영리법인으로 바꾸면 세 카드가 사라지고 body 키가 빠진다", async ({ page }) => {
  await toStep5(page, { by: "법인", property: "land", amount: "1200000000", date: ["2026", "12", "15"] });
  await turnOn(page, KC);
  await turnOn(page, SU);
  await turnOn(page, FR);
  while (!(await page.getByPlaceholder("계약서상 거래금액").isVisible())) await page.getByRole("button", { name: "이전 단계로 이동" }).first().click();
  await page.getByRole("radio", { name: "비영리법인", exact: true }).click();
  await toLastStep(page);
  for (const t of [KC, SU, FR]) await expect(toggleSwitch(page, t)).toHaveCount(0);
  const { body } = await calcWithBody(page);
  expect(Object.keys(body).filter((k) => BIZ_KEYS.test(k))).toEqual([]);
});

test("[AF-09] 초과액이 이번 취득 과세표준 전부 — 이전 전 1억 · 이전 후 토지 12억 + 건축물 8억 · 토지 1억 → 감면액 0원 — 감면 미적용 · 적용·추징 고지 없음", async ({ page }) => {
  // 초과액 19억 × 12/20 = 11.4억 ≥ 이번 토지 1억 → 면제 대상 세액 0원. 종전에는 「성립 · 0원」과 「공장의 지방 이전 감면 적용 — … 추징」이 남았다(후속 리뷰 G4-02)
  await toStep5(page, { by: "법인", property: "land", amount: "100000000", date: ["2026", "12", "15"] });
  await fillFactory(page);
  await page.getByTestId("factory-reloc-exceeds-yes").check();
  await page.getByTestId("factory-reloc-basis-actual").check();
  await fillAndVerify(page.getByTestId("factory-reloc-old-total"), "100000000");
  await fillAndVerify(page.getByTestId("factory-reloc-new-land-total"), "1200000000");
  await fillAndVerify(page.getByTestId("factory-reloc-new-building-total"), "800000000");

  const { data } = await calcWithBody(page);
  expect(data.reductionAmount).toBe(0);
  const detail = page.getByTestId("factory-reloc-detail");
  await expect(detail).toContainText("감면액 0원 — 감면 미적용");
  await expect(detail).not.toContainText("85%만 감면했습니다");
  await expect(page.getByText(/공장의 지방 이전 감면 적용/)).toHaveCount(0);
});
