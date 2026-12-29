/**
 * E2E: 상속공제 남은 한계 5건 (docs/00-pm/inheritance-limits-fix.plan.md)
 *
 * IL-1 추가 가업의 규모·매출·특구 칸 — 비우면 막히고, 규모 초과·특구 미해당 기업만 결과에서 빠진다
 * IL-2 결과 화면 링크 → 사후관리 계산기 — 위반 기업을 골라야 계산되고, 그 기업의 공제분만 산입한다
 * IL-3 같은 사람(주민번호, 또는 생년월일+성명)을 상속인 카드 두 장에 넣으면 1단계에서 막고, 고치면 진행한다
 * IL-4 2016.1.1.~2.4. 영농 직접 입력 — 확인 칸을 켜야 공제한다
 * IL-5 「상속포기」 칸이 없는 4촌 — 안내대로 카드를 두고 배분을 옮기면 계산된다
 *
 * IL-1·2·4는 이력 「수정」 경로(sessionStorage)로 주 가업까지 채우고, 새 칸은 화면에서 입력한다.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addHeir,
  addLandAsset,
  calcAndWaitResult,
  closeHeirEditModal,
  fillDateAndVerify,
  nextSteps,
} from "./_helpers/tax-flow";

const E = 100_000_000;

/** E2E_SHOT_DIR를 주면 화면을 남긴다(육안 확인용) */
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
    if (!sessionStorage.getItem("ilSeeded")) {
      sessionStorage.setItem("ilSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(f));
    }
  }, form);
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByText("갑").first()).toBeVisible({ timeout: 15_000 });
}

async function openDeductionStep(page: Page): Promise<Locator> {
  const group = page.getByTestId("step4-group-deduction");
  await expect(group).toBeVisible();
  if ((await group.getAttribute("data-open")) !== "true") await group.locator("button[aria-expanded]").first().click();
  await expect(group).toHaveAttribute("data-open", "true");
  return group;
}

async function backToDeductionStep(page: Page) {
  await page.getByRole("button", { name: "바로 앞 단계로 돌아가기" }).first().click();
  return openDeductionStep(page);
}

async function calcResult(page: Page) {
  const response = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
  );
  await calcAndWaitResult(page);
  return (await (await response).json()).result;
}

/** 「상속공제 상세 내역」과 그 안의 공제 카드를 펼친다 — 접힌 채의 글자는 화면에 보이지 않는다 */
async function openDeductionDetail(page: Page, label: string) {
  await page.getByTestId("deduction-breakdown-toggle").click();
  const section = page.getByTestId("deduction-breakdown-section");
  await section.getByText(label, { exact: true }).locator("..").getByRole("button", { name: "펼치기" }).click();
  return section;
}

const child = { id: "갑", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" };
const plant = (id: string, value: number) => ({
  id,
  category: "real_estate_building",
  name: id,
  marketValue: value,
  areaSqm: 1000,
  familyBusinessCategory: "business_real_estate",
});

/** 주 가업(본점) — 중소·30년·기회발전특구. 현금 50억을 더해 상속재산 200억 */
function familyForm(familyBusiness: Record<string, unknown>) {
  return {
    deathDate: "2026-06-01",
    heirs: [child],
    estateItems: [plant("본점공장", 100 * E), plant("제2공장", 50 * E), { id: "현금", category: "cash", name: "현금", marketValue: 50 * E }],
    deductionChecklistOverrides: { familyBusiness: true },
    familyBusiness: {
      businessType: "individual",
      operatingYears: 30,
      enterpriseSize: "sme",
      totalAssets: 1000 * E,
      isEligibleIndustry: true,
      decedentCEORequirementMet: true,
      // 화면 기본값(false) — 상속인 요건 4종은 아래 날짜에서 도출한다
      heirIsAdult: false,
      heirTwoYearEngagement: false,
      heirOfficerByFilingDeadline: false,
      heirCEOWithinTwoYears: false,
      heirEngagementStartDate: "2020-01-01",
      heirOfficerAppointDate: "2026-07-01",
      unrelatedAssetsAcknowledged: true,
      postManagementAcknowledged: true,
      isInOpportunityDevelopmentZone: true,
      ofzWorkforceRatio50PlusMet: true,
      heirId: "갑",
      ...familyBusiness,
    },
  };
}

test("IL-1: 추가 가업은 규모·매출을 채워야 계산되고, 걸린 기업만 결과에서 빠진다", async ({ page }) => {
  test.setTimeout(150_000);
  // 대표이사 취임일 없음 = 2년 내 대표 아님. 주 가업만 특구라 면제된다
  await seed(page, familyForm({}));
  await page.getByTestId("step-circle-4").click();
  const group = await openDeductionStep(page);

  await group.getByRole("switch", { name: /복수가업 순차공제/ }).click();
  const size = group.getByTestId("fb-additional-size-0");
  await expect(size).toBeVisible();
  const row = group.getByTestId("fb-additional-assets-0").locator("..");
  await row.getByRole("textbox").nth(1).fill("12"); // 영위 연수 (첫 칸은 가업 이름)
  await group.getByTestId("fb-additional-assets-0").getByText("제2공장", { exact: true }).click();
  await expect(group.getByTestId("fb-additional-linked-value-0")).toContainText("5,000,000,000");

  // 요건 확인 칸은 기업마다 — 대표이사 취임만 끈 채 둔다
  const requirements = group.getByTestId("fb-additional-requirements-0");
  await requirements.getByRole("radio", { name: "개인사업" }).click();
  for (const name of [/별표 업종/, /대표자 재직/, /2년 이상 종사/, /임원 취임/]) {
    const toggle = requirements.getByRole("switch", { name });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  }

  // 규모를 안 고르면 막힌다
  await calculate(page);
  await expect(stepError(page)).toContainText("추가 가업 1 — 기업 규모(중소기업·중견기업)를 고르세요");
  await shot(page, "il1-blocked-size");

  await size.getByRole("radio", { name: "중소기업" }).click();
  await calculate(page);
  await expect(stepError(page)).toContainText("추가 가업 1 — 자산총액을 입력하세요");

  // 중견 매출 빈칸 → 막힘, 6,000억 → 규모 초과로 빠진다
  await size.getByRole("radio", { name: "중견기업" }).click();
  await calculate(page);
  await expect(stepError(page)).toContainText("추가 가업 1 — 직전 3년 평균 매출액을 입력하세요");
  await size.getByRole("textbox").first().fill(String(6000 * E));
  const excludedNote = group.getByTestId("fb-additional-excluded-0");
  await expect(excludedNote).toContainText("이 가업은 공제에서 빠집니다");
  // 순차공제 미리보기에도 빠진 가업이 없다
  const previewTotal = group.getByText("복수가업 공제 합계").locator("..");
  await expect(previewTotal).toContainText("10,000,000,000");
  await shot(row, "il1-row-medium-excluded");

  const over = await calcResult(page);
  expect(over.deductionDetail.familyBusinessDeduction).toBe(100 * E);
  expect(over.finalTax).toBe(4_158_875_000);
  const overSection = await openDeductionDetail(page, "가업상속 공제 (§18의2)");
  const excluded = page.getByTestId("fb-excluded-businesses");
  await expect(excluded).toBeVisible();
  await expect(excluded).toContainText("추가 가업");
  await expect(excluded).toContainText("매출");
  await shot(overSection, "il1-result-size-excluded");

  // 중소 1,000억 → 규모는 통과, 비특구라 대표이사 요건으로 빠진다
  await backToDeductionStep(page);
  await size.getByRole("radio", { name: "중소기업" }).click();
  await size.getByRole("textbox").first().fill(String(1000 * E));
  await expect(excludedNote).toContainText("대표이사");
  await shot(row, "il1-row-non-ofz-excluded");
  const nonOfz = await calcResult(page);
  expect(nonOfz.deductionDetail.familyBusinessDeduction).toBe(100 * E);
  expect(nonOfz.finalTax).toBe(4_158_875_000);
  const nonOfzSection = await openDeductionDetail(page, "가업상속 공제 (§18의2)");
  await expect(excluded).toBeVisible();
  await expect(excluded).toContainText("대표이사");
  await shot(nonOfzSection, "il1-result-ofz-main-only");

  // 추가 가업도 특구 → 둘 다 공제
  await backToDeductionStep(page);
  const ofz = group.getByTestId("fb-additional-ofz-0");
  for (const toggle of await ofz.getByRole("switch").all()) await toggle.click();
  await expect(excludedNote).toHaveCount(0);
  await expect(previewTotal).toContainText("15,000,000,000");
  await shot(row, "il1-row-both-ofz");
  await shot(previewTotal.locator("../.."), "il1-preview-both");
  const both = await calcResult(page);
  expect(both.deductionDetail.familyBusinessDeduction).toBe(150 * E);
  expect(both.finalTax).toBe(1_733_875_000);
});

test("IL-2: 결과 링크로 들어간 사후관리 계산기 — 위반 기업을 골라야 하고 그 기업 공제분만 산입한다", async ({ page }) => {
  test.setTimeout(150_000);
  await seed(
    page,
    familyForm({
      heirCEOAppointDate: "2027-06-01",
      additionalFamilyBusinesses: [
        {
          operatingYears: 12, businessValue: 0, estateItemIds: ["제2공장"], enterpriseSize: "sme", totalAssets: 1000 * E,
          businessType: "individual", isEligibleIndustry: true, decedentCEORequirementMet: true,
          heirTwoYearEngagement: true, heirOfficerByFilingDeadline: true, heirCEOWithinTwoYears: true,
        },
      ],
    }),
  );
  await page.getByTestId("step-circle-4").click();
  await openDeductionStep(page);
  const result = await calcResult(page);
  expect(result.deductionDetail.familyBusinessDeduction).toBe(150 * E);

  const link = page.getByRole("link", { name: /가업 사후관리 추징 시뮬레이터 진입/ });
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page).toHaveURL(/family-business-postmgmt.*biz=0:30:10000000000:1,1:12:5000000000:0/);

  const units = page.getByTestId("fb-postmgmt-units");
  await expect(units).toContainText("가업상속공제 적용액 합계 15,000,000,000원");
  await expect(units.getByRole("switch", { name: /^주 가업/ })).toBeChecked();
  await expect(units.getByRole("switch", { name: /^추가 가업/ })).not.toBeChecked();

  const violation = page.getByTestId("violation-0");
  // 링크는 새 문서를 연다 — hydration 전 클릭은 유실된다 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="violation-0"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await violation.getByRole("radio", { name: /^가업 미종사/ }).click();
  await fillDateAndVerify(page, { year: "2028", month: "6", day: "30" }, { scope: violation });
  await expect(violation.locator('input[name="violation-business-0"]:checked')).toHaveCount(0);
  await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("위반한 기업을 고르세요");
  await expect(page.getByRole("button", { name: "추징세액 계산" })).toBeDisabled();
  await shot(page, "il2-no-business");

  await violation.getByRole("radio", { name: /^추가 가업/ }).click();
  await page.getByRole("button", { name: "추징세액 계산" }).click();
  const out = page.getByTestId("fb-postmgmt-result");
  await expect(out).toContainText("2,500,000,000");
  await expect(out).toContainText("116,143,835");
  await expect(page.getByTestId("fb-postmgmt-confirm-needed")).toContainText("위반한 기업에서 공제받은 금액만 산입");
  await shot(page, "il2-result-additional");

  // 자산 처분 — 처분 비율의 분모는 고른 기업의 가업용자산이다 (40억 중 20억 = 50% → 50억의 절반을 산입)
  await violation.getByRole("radio", { name: /^가업용 자산/ }).click();
  await page.getByRole("textbox", { name: /^추가 가업 1 — 상속개시일 현재 가업용자산/ }).fill(String(40 * E));
  await violation.getByRole("textbox", { name: "이번에 처분한 자산의 가액" }).fill(String(20 * E));
  await page.getByRole("button", { name: "추징세액 계산" }).click();
  await expect(out).toContainText("1,250,000,000");
  await expect(out).toContainText("58,071,917");
  await expect(page.getByTestId("fb-postmgmt-disposal-summary")).toContainText("추가 가업 1 처분 누계 50.00%");
  await shot(page, "il2-disposal-additional");

  // 특구 기업(주 가업)의 대표이사 미종사는 면제
  await violation.getByRole("radio", { name: /^가업 미종사/ }).click();
  await violation.getByRole("radio", { name: /^주 가업/ }).click();
  await page.getByRole("button", { name: "추징세액 계산" }).click();
  await expect(page.getByTestId("fb-postmgmt-net")).toHaveText("0");
  await shot(page, "il2-result-main-ofz-exempt");
});

test("IL-3: 같은 주민번호의 상속인 카드 두 장은 1단계에서 막고, 고치면 진행한다", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  await addHeir(page, "heir", "child", { residentNumber: "700101-1000000" });
  await addHeir(page, "heir", "child", { residentNumber: "700101-1000000" });

  await next(page);
  await expect(stepError(page)).toContainText("주민등록번호가 같아 같은 사람으로 봅니다");
  await expect(page.getByRole("button", { name: /상속재산 추가/ })).toHaveCount(0);
  await shot(page, "il3-blocked");

  await page.locator('[data-testid^="heir-table-row-"]').nth(1).click();
  const dialog = page.getByRole("dialog", { name: "상속인 편집" });
  await dialog.getByPlaceholder("앞 6자리-뒤 7자리").fill("700101-1000001");
  await closeHeirEditModal(page);
  await next(page);
  await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible();
});

test("IL-3b: 번호 없이 생년월일·성명이 같은 두 장도 막고, 성명을 다르게 하면 진행한다", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  const dialog = page.getByRole("dialog", { name: "상속인 편집" });
  for (let i = 0; i < 2; i++) {
    await addHeir(page, "heir", "child", { residentNumber: "", keepModalOpen: true });
    await dialog.getByPlaceholder("예: 홍길동").fill("갑");
    await fillDateAndVerify(page, { year: "1980", month: "1", day: "1" }, { scope: dialog });
    await closeHeirEditModal(page);
  }

  await next(page);
  await expect(stepError(page)).toContainText("생년월일이 같고 성명이 같거나 비어 있어 같은 사람으로 봅니다");
  await shot(page, "il3b-blocked");

  await page.locator('[data-testid^="heir-table-row-"]').nth(1).click();
  await dialog.getByPlaceholder("예: 홍길동").fill("을");
  await closeHeirEditModal(page);
  await next(page);
  await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible();
});

test("IL-4: 2016.1.20. 영농 직접 입력 — 확인 칸을 끄면 0과 이유, 켜면 공제", async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page, {
    deathDate: "2016-01-20",
    heirs: [child],
    estateItems: [{ id: "현금", category: "cash", name: "현금", marketValue: 40 * E }],
    farmingAssetValue: String(10 * E),
  });
  await page.getByTestId("step-circle-4").click();
  const group = await openDeductionStep(page);
  const confirm = group.getByTestId("farming-whole-receipt-confirm").getByRole("switch");
  await expect(confirm).toHaveAttribute("aria-checked", "false");
  await shot(group, "il4-input");

  const off = await calcResult(page);
  expect(off.deductionDetail.farmingDeduction).toBe(0);
  // 미충족 사유는 섹션만 열면 보인다 — 영농 카드를 펼치지 않는다
  await page.getByTestId("deduction-breakdown-toggle").click();
  const section = page.getByTestId("deduction-breakdown-section");
  await expect(section.getByText(/자격 미충족으로 공제 적용 불가/)).toBeVisible();
  await expect(section.getByText("누가 받았는지 알 수 없습니다").first()).toBeVisible();
  await shot(section, "il4-result-off");

  await backToDeductionStep(page);
  await confirm.click();
  await expect(confirm).toHaveAttribute("aria-checked", "true");
  const on = await calcResult(page);
  expect(on.deductionDetail.farmingDeduction).toBe(10 * E);
  expect(on.finalTax).toBeLessThan(off.finalTax);
  await shot(page, "il4-result-on");
});

test("IL-5: 4촌이 상속을 포기한 경우 — 안내대로 카드를 두고 다른 상속인에게 배분하면 계산된다", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "4" });
  const heirDialog = page.getByRole("dialog", { name: "상속인 편집" });
  for (const [i, name] of ["갑", "을"].entries()) {
    await addHeir(page, "other", undefined, { keepModalOpen: true });
    await page.getByPlaceholder("예: 홍길동").first().fill(name);
    const isHeir = heirDialog.getByRole("switch", { name: /^상속인 여부/ });
    await isHeir.click();
    await expect(isHeir).toBeChecked();
    await expect(heirDialog.getByRole("switch", { name: /^상속포기/ })).toHaveCount(0);
    const guide = heirDialog.getByTestId(`heir-renounce-without-toggle-${i}`);
    await expect(guide).toContainText("카드를 지우지 말고");
    if (i === 1) {
      await guide.scrollIntoViewIfNeeded();
      await shot(heirDialog, "il5-guide");
    }
    await closeHeirEditModal(page);
  }

  await next(page);
  await addLandAsset(page, { area: "1000", unitPrice: "1000000", keepModalOpen: true });
  const estate = page.getByTestId("estate-edit-dialog");
  await estate.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  await estate.getByTestId("heir-allocation-rows").getByRole("button", { name: /갑/ }).click();
  await expect(estate.getByText(/합계 1,000,000,000 ✓/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(estate).toBeHidden();
  await next(page);

  // 3단계 — 채무·장례비를 항목으로 넣고 갑에게 배분
  await page.getByRole("switch", { name: /협의분할 입력/ }).click();
  for (const [button, amount] of [
    [/\+ 금융채무 추가/, "300000000"],
    [/\+ 장례비 추가/, "10000000"],
  ] as const) {
    await page.getByRole("button", { name: button }).click();
    const debt = page.getByTestId("debt-edit-dialog");
    await debt.getByPlaceholder("채권자·내용").fill("항목");
    await debt.getByPlaceholder("금액").first().fill(amount);
    await debt.getByTestId("heir-allocation-rows").getByRole("button", { name: /갑/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(debt).toBeHidden();
  }
  await shot(page, "il5-debts");
  await nextSteps(page, 2);

  const result = await calcResult(page);
  const perHeir = result.heirAllocationResult.perHeir as Record<string, { finalTax: number }>;
  const taxes = Object.values(perHeir).map((h) => h.finalTax);
  expect(result.finalTax).toBeGreaterThan(0);
  expect(taxes).toEqual([result.finalTax, 0]);
  await shot(page, "il5-result");
});
