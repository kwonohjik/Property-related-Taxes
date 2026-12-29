/**
 * E2E: 상속·증여 입력 경로 회귀 (2026-12-28)
 *
 * SI-1 상속인을 동거가족에 똑같이 넣으면 1단계에서 막고, 동거가족을 지우면 진행한다
 * SI-2 형제자매 카드의 「상속포기」 — 상속인일 때만 칸이 있고, 켠 뒤 계산까지 간다
 * SI-3 영농 «개인» + 법인 영농 주식 + 직접 입력 > 자동 합계 — §22② 답을 고를 때까지 막는다
 * SI-4 가업 공제액 직접 입력 — 연수만 있는 추가 가업 행으로 계산한다
 * SI-5 영농 소득 기준 — 2026.2.27. 전 상속에는 총수입금액 칸이 없고 「구 §16④ 단서」
 * SI-6 증여 비상장 정식평가 — 법인명만 넣어도 1단계를 통과하고 결과에 법인명이 보인다
 *
 * SI-3~5는 이력 「수정」 경로(sessionStorage)로 폼을 채운다.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addHeir,
  addLandAsset,
  calcAndWaitResult,
  closeHeirEditModal,
  closeStockModal,
  fillDateAndVerify,
  nextSteps,
} from "./_helpers/tax-flow";

const E = 100_000_000;

/** E2E_SHOT_DIR를 주면 화면을 남긴다(육안 확인용) — 주지 않으면 아무것도 하지 않는다 */
async function shot(target: Page | Locator, name: string) {
  const dir = process.env.E2E_SHOT_DIR;
  if (!dir) return;
  const path = `${dir}/${name}.png`;
  if ("goto" in target) await target.screenshot({ path, fullPage: true, animations: "disabled" });
  else await target.screenshot({ path, animations: "disabled" });
}

const stepError = (page: Page) => page.getByTestId("inheritance-step-error");
const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();
const calculate = (page: Page) => page.getByRole("button", { name: "계산하기", exact: true }).click();

async function seed(page: Page, form: unknown) {
  await page.addInitScript((f) => {
    if (!sessionStorage.getItem("siSeeded")) {
      sessionStorage.setItem("siSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, form);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 });
}

async function openDeductionStep(page: Page): Promise<Locator> {
  await page.getByTestId("step-circle-4").click();
  const group = page.getByTestId("step4-group-deduction");
  await expect(group).toBeVisible();
  if ((await group.getAttribute("data-open")) !== "true") await group.locator("button[aria-expanded]").first().click();
  await expect(group).toHaveAttribute("data-open", "true");
  return group;
}

async function calcResult(page: Page) {
  const response = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
  await calcAndWaitResult(page);
  return (await (await response).json()).result;
}

async function addNamed(page: Page, relation: "child" | "sibling", name: string) {
  await addHeir(page, "heir", relation, { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill(name);
  await closeHeirEditModal(page);
}

const heirRow = (page: Page, name: string) => page.locator('[data-testid^="heir-table-row-"]').filter({ hasText: name });
const heirDialog = (page: Page) => page.getByRole("dialog", { name: "상속인 편집" });

test("SI-1: 상속인을 동거가족에 똑같이 넣으면 1단계에서 막고, 지우면 진행한다", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  await addHeir(page, "heir", "child"); // 주민번호 700101-1000000 → 생년월일 1970-01-01
  await page.getByRole("button", { name: /동거가족 추가/ }).click();
  const dependent = page.getByTestId("cohabitant-editor-0");
  await fillDateAndVerify(page, { year: "1970", month: "1", day: "1" }, { scope: dependent });
  await page.getByRole("button", { name: "닫기" }).click();
  await expect(dependent).toBeHidden();

  await next(page);
  await expect(stepError(page)).toContainText("생년월일이 같고 성명이 같거나 비어 있어 같은 사람으로 봅니다");
  await expect(page.getByRole("button", { name: /상속재산 추가/ })).toHaveCount(0);
  await shot(page, "si1-blocked");

  // 요약 행을 눌러 편집 모달을 다시 열고 지운다
  await page.locator('[data-testid^="cohabitant-table-row-"]').first().click();
  await dependent.getByText(/삭제/).click();
  await expect(dependent).toHaveCount(0);
  await next(page);
  await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible();
});

test("SI-2a: 자녀가 있는 형제자매 카드에는 「상속포기」 칸이 없다", async ({ page }) => {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  await addNamed(page, "child", "갑");
  await addNamed(page, "sibling", "병");
  await heirRow(page, "병").click();
  await expect(heirDialog(page)).toBeVisible();
  await expect(heirDialog(page).getByRole("switch", { name: /^상속포기/ })).toHaveCount(0);
  await shot(heirDialog(page), "si2a-sibling-with-child");
});

test("SI-2b: 상속인인 형제자매가 「상속포기」를 켜면 남은 형제자매가 상속하는 결과가 나온다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  await addNamed(page, "sibling", "갑");
  await addNamed(page, "sibling", "을");

  await heirRow(page, "을").click();
  const toggle = heirDialog(page).getByRole("switch", { name: /^상속포기/ });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await shot(heirDialog(page), "si2b-sibling-renounce-toggle");
  await closeHeirEditModal(page);
  await expect(heirRow(page, "을")).toContainText("상속포기");

  await next(page);
  await addLandAsset(page, { area: "1000", unitPrice: "1000000" });
  await nextSteps(page, 3);
  const result = await calcResult(page);
  const taxes = Object.values(result.heirAllocationResult.perHeir as Record<string, { finalTax: number }>).map((h) => h.finalTax);
  expect(result.finalTax).toBe(86_330_000);
  expect(taxes).toEqual([86_330_000, 0]);
  await shot(page, "si2b-result");
});

const child = { id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" };
const farmland = { id: "field", category: "real_estate_land", name: "농지", marketValue: 5 * E, farmingCategory: "farmland" };
const personalFarming = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};

test("SI-3: 직접 입력한 영농상속재산가액에 법인 주식이 들면 §22② 답을 고를 때까지 막는다", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, {
    deathDate: "2026-06-01",
    heirs: [child],
    estateItems: [{ id: "site", category: "real_estate_land", name: "대지", marketValue: 30 * E }, farmland],
    stockItems: [
      { id: "s", category: "listed_stock", name: "시험영농", farmingCategory: "corporate_stock", listedStockAvgPrice: 100_000, listedStockShares: 10_000 },
    ],
    farming: personalFarming,
    farmingAssetValue: String(15 * E),
  });

  await openDeductionStep(page);
  await calculate(page);
  await expect(stepError(page)).toContainText("영농상속공제에서 최대주주 주식으로 다루는데 금융재산공제에도 들어 있습니다");
  await shot(page, "si3-blocked");

  await page.getByTestId("step-circle-1").click();
  await page.getByTestId("stock-card").click();
  const question = page.getByTestId("section22-question-s");
  await question.scrollIntoViewIfNeeded();
  await shot(page.getByRole("dialog"), "si3-question");
  await question.getByRole("radio", { name: /^해당 금융재산/ }).click();
  await expect(question).toHaveCount(0);
  await closeStockModal(page);

  await page.getByTestId("step-circle-4").click();
  const result = await calcResult(page);
  expect(result.finalTax).toBe(812_860_000);
});

test("SI-4: 공제액 직접 입력 — 연수만 넣은 추가 가업 행이 있어도 계산한다", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, {
    deathDate: "2026-06-01",
    heirs: [child],
    estateItems: [
      { id: "plant", category: "real_estate_building", name: "공장", marketValue: 100 * E, areaSqm: 1000, familyBusinessCategory: "business_real_estate" },
    ],
    familyBusiness: {
      businessType: "individual",
      operatingYears: 15,
      enterpriseSize: "sme",
      totalAssets: 1000 * E,
      isEligibleIndustry: true,
      decedentCEORequirementMet: true,
      heirIsAdult: true,
      heirTwoYearEngagement: true,
      heirOfficerByFilingDeadline: true,
      heirCEOWithinTwoYears: true,
      unrelatedAssetsAcknowledged: true,
      postManagementAcknowledged: true,
      heirId: "갑",
    },
    familyBusinessDirectAmount: String(50 * E),
  });

  const group = await openDeductionStep(page);
  const multiple = group.getByRole("switch", { name: /복수가업 순차공제/ });
  await multiple.click();
  await expect(multiple).toHaveAttribute("aria-checked", "true");
  const row = group.getByTestId("fb-additional-assets-0").locator("..");
  await row.getByRole("textbox").nth(1).fill("20"); // 영위 연수 (첫 칸은 가업 이름)
  await expect(group.getByText(/가장 오래 경영한 가업 20년 적용/)).toBeVisible();
  await shot(row, "si4-additional-row");

  const result = await calcResult(page);
  // 주 가업 15년 한도 300억 → 추가 가업 20년이 있어 400억 한도 안에서 직접 입력 50억 전액
  expect(result.deductionDetail.familyBusinessDeduction).toBe(50 * E);
  await shot(page, "si4-result");
});

for (const { deathDate, current } of [
  { deathDate: "2026-02-26", current: false },
  { deathDate: "2026-02-27", current: true },
]) {
  test(`SI-5: ${deathDate} 상속 — 영농 소득 기준 조문과 총수입금액 칸`, async ({ page }) => {
    await seed(page, {
      deathDate,
      heirs: [child],
      estateItems: [farmland],
      farming: { ...personalFarming, heirAssessments: [{ heirId: "갑", isAdult: true, hasTwoYearFarming: true, residenceMet: true }] },
    });
    const group = await openDeductionStep(page);
    const income = group.getByRole("switch", { name: /3,700만원 이상 과세기간/ });
    const gross = group.getByRole("switch", { name: /총수입금액 기준 이상 과세기간/ });
    // 일괄(피상속인) 칸 + 상속인별 카드
    await expect(income).toHaveCount(2);
    await expect(gross).toHaveCount(current ? 2 : 0);
    await expect(group.getByRole("switch", { name: current ? /§16⑭1호/ : /구 §16④ 단서/ })).toHaveCount(2);
    if (!current) await expect(group.getByText(/§16⑭/)).toHaveCount(0);
    await shot(group, `si5-${deathDate}`);
  });
}

async function fillFieldCardDate(page: Page, label: string, y: string, m: string, d: string) {
  const card = page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) });
  await fillDateAndVerify(page, { year: y, month: m, day: d }, { scope: card });
}

test("SI-6: 비상장 정식평가 — 법인명만 넣어도 1단계를 통과하고 결과에 법인명이 보인다", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2023", month: "3", day: "31" });
  await page.locator("select").first().selectOption("father");
  await next(page);

  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();
  await page.getByPlaceholder("법인명 입력").fill("시험정밀");
  await fillFieldCardDate(page, "사업개시일", "2000", "1", "1");
  await fillFieldCardDate(page, "평가기준일", "2023", "3", "31");
  await page.getByLabel("1주당 액면가액", { exact: true }).fill("5000");
  await page.getByPlaceholder("발행주식총수").fill("10000");
  await page.getByPlaceholder("보유 주식수").fill("5000");
  const labels = page.getByPlaceholder("사업연도 라벨");
  for (const [i, year] of ["2022", "2021", "2020"].entries()) {
    await labels.nth(i).fill(year);
    const column = labels.nth(i).locator(".."); // 개시일 0 · 종료일 1
    await column.getByLabel("연도").nth(1).fill(year);
    await column.getByLabel("월").nth(1).fill("12");
    await column.getByLabel("일").nth(1).fill("31");
  }
  await shot(page.getByTestId("stock-edit-dialog"), "si6-formal-dialog");
  await closeStockModal(page);
  await shot(page, "si6-step1");

  await next(page);
  // 2단계(비과세)로 넘어갔다 — 1단계의 추가 버튼이 사라진다
  await expect(page.getByRole("button", { name: /주식·지분 추가/ })).toHaveCount(0);
  await next(page);

  const request = page.waitForRequest((r) => r.url().includes("/api/calc/gift") && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift" });
  expect((await request).postData()).toContain('"name":"시험정밀"');
  await expect(page.getByText("시험정밀").filter({ visible: true }).first()).toBeVisible();
  await shot(page, "si6-result");
});
