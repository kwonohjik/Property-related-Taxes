/**
 * E2E: 상속세 세액공제 리뷰(2026-12-25) 수정분의 화면 경로 — N-05 · N-01 · N-04
 *
 * CR-1 영리법인 주주(상증법 §3의2②): 2026년 개시로 배우자 주주를 넣은 뒤 상속개시일을 2022년으로 바꾸면 1단계에서 막히고,
 *      그 주주를 지우면 상속인 갑의 지분상당액만 계산된다.
 *      토지 5억 전부 유증: 과세표준 495,000,000 → 면제 89,000,000 · (89,000,000 − 50,000,000) × 40% = 15,600,000
 * CR-2 비거주자(상증법 §29): 외국납부세액공제 칩이 없고 이유를 적는다. 거주자로 바꾸면 칩이 나온다.
 *      같은 길에 3단계 사전증여 화면의 감면 농지 안내(조특법 §71)도 확인한다.
 * CR-3 과소신고(상증령 §65의2): 신고한 과세표준을 비우면 5단계에서 막히고, 넣으면 신고분에만 신고세액공제를 준다. 빠뜨린
 *      사전증여를 켜면 그 증여의 증여세액공제를 빼지 않는다.
 *      토지 20억 · 자녀 증여 2020-05-01 5억(증여세 8천만): 과세표준 1,995,000,000 · 산출 638,000,000 · 신고 1,495,000,000
 *      → 478,100,250 × 3% = 14,343,008 (증여를 신고했다고 두면 398,100,250 × 3% = 11,943,008)
 */
import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset,
  addHeir,
  closeHeirEditModal,
  closePriorGiftModal,
  nextSteps,
  calcAndWaitResult,
} from "./_helpers/tax-flow";

const heirDialog = (page: Page) => page.getByRole("dialog", { name: "상속인 편집" });

/** 토지 20억 · 자녀 증여 2020-05-01 5억 · 2024-03-15 개시 — 5단계 「신고 상태」를 펼친 곳까지 */
async function openUnderReportStep(page: Page): Promise<void> {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "3", day: "15" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "1000", unitPrice: "2000000" });
  await nextSteps(page, 2);
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const gift = page.getByTestId("prior-gift-edit-dialog");
  await fillDateAndVerify(page, { year: "2020", month: "5", day: "1" }, { scope: gift });
  await gift.getByTestId("gift-donee-select").selectOption({ index: 1 });
  await gift.getByRole("textbox", { name: "증여재산가액" }).first().fill("500000000");
  await expect(gift.getByRole("textbox", { name: /기납부 증여세/ })).toHaveValue("80,000,000"); // 자동 계산값
  await closePriorGiftModal(page);
  await nextSteps(page, 1);

  await page.getByRole("button", { name: /신고 상태·외국납부.*펼치기/ }).click();
}

test.describe("상속세 세액공제 리뷰 수정분", () => {
  test("CR-1: 배우자 주주는 2025.12.31. 이전 개시분에서 막히고, 지우면 상속인 지분만 계산한다", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2026", month: "6", day: "1" });
    await addHeir(page, "heir", "child", { keepModalOpen: true });
    await page.getByPlaceholder("예: 홍길동").first().fill("갑");
    await closeHeirEditModal(page);

    await addHeir(page, "corporate", undefined, { keepModalOpen: true });
    const dialog = heirDialog(page);
    const ratios = dialog.getByTestId("corp-shareholder-share-ratio");
    await dialog.getByRole("button", { name: /주주 추가/ }).click();
    await ratios.nth(0).fill("40");
    await dialog.getByRole("button", { name: /주주 추가/ }).click();
    const selects = dialog.locator('select:has(optgroup[label="입력된 상속인"])');
    await selects.nth(1).selectOption({ label: "상속인의 배우자" });
    await dialog.getByPlaceholder("주주 성명").nth(1).fill("을");
    await ratios.nth(1).fill("25");
    await closeHeirEditModal(page);

    // 상속개시일을 2022년으로 — 배우자는 2026.1.1. 이후 개시분부터 납부의무자
    await fillDateAndVerify(page, { year: "2022", month: "6", day: "1" });
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByText(/주주 「을」\(상속인의 배우자\).*이 주주를 지우세요/).first()).toBeVisible();

    // 상속인 편집에서 그 주주를 지운다
    await page.locator("table tr").filter({ hasText: "법인" }).first().click();
    await expect(dialog.getByText(/이 상속개시일에는 납부의무가 없는 관계입니다/)).toBeVisible();
    await dialog.getByRole("button", { name: "삭제", exact: true }).last().click(); // 앞의 「삭제」는 상속인 삭제·주주 갑
    await expect(ratios).toHaveCount(1);
    await expect(dialog.getByPlaceholder("주주 성명")).toHaveValue("갑");
    await closeHeirEditModal(page);
    await page.getByRole("button", { name: /^다음/ }).click();

    await addLandAsset(page, { area: "500", unitPrice: "1000000", keepModalOpen: true });
    const estateDialog = page.getByTestId("estate-edit-dialog");
    await estateDialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
    await estateDialog.getByTestId("heir-allocation-rows").getByRole("button", { name: /법인/ }).click();
    await expect(estateDialog.getByPlaceholder("분배 금액")).toHaveValue("500,000,000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
    await expect(estateDialog).toBeHidden();
    await nextSteps(page, 3);
    await calcAndWaitResult(page);

    const payable = page.getByText(/면제분 납부세액 — 영리법인 주주인 상속인·직계비속 별도 납부/);
    await expect(payable.locator("..")).toContainText("15,600,000");
  });

  test("CR-2: 비거주자면 외국납부세액공제 칩이 없고, 3단계에 감면 농지 안내가 있다", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2025", month: "7", day: "1" });
    await page.getByRole("radio", { name: "비거주자", exact: true }).click();
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();
    await addLandAsset(page, { area: "500", unitPrice: "1000000" });
    await nextSteps(page, 2);
    await expect(page.getByTestId("prior-gift-farmland-exclusion-note")).toBeVisible();

    await nextSteps(page, 1);
    const chip = page.getByRole("button", { name: /외국납부세액공제 §29/ });
    await expect(page.getByRole("button", { name: /단기재상속/ }).first()).toBeVisible();
    await expect(chip).toHaveCount(0);

    // 거주자로 바꾸면 칩이 나온다
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "이전", exact: true }).click();
    await page.getByRole("radio", { name: "거주자", exact: true }).click();
    await nextSteps(page, 4);
    await expect(chip).toBeVisible();
  });

  test("CR-3: 과소신고는 신고한 과세표준에만 신고세액공제를 주고, 빠뜨린 사전증여의 공제는 빼지 않는다", async ({ page }) => {
    test.setTimeout(150_000);
    await openUnderReportStep(page);
    await page.getByRole("switch", { name: /과소신고/ }).click();
    await page.getByRole("button", { name: /계산하기/ }).click();
    await expect(page.getByText(/신고한 과세표준을 입력하세요/).first()).toBeVisible();

    await page.getByTestId("reported-tax-base").fill("1495000000");
    await page.getByRole("textbox", { name: "당초 신고세액" }).fill("424860000");
    await page.getByTestId("unfiled-gift-0").getByRole("switch").click();
    const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
    const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
    await calcAndWaitResult(page, { timeout: 60_000 });
    const body = (await reqP).postDataJSON() as { creditInput: { reportedTaxBase?: number; priorGifts: { filedGiftTaxBase?: number }[] } };
    expect(body.creditInput.reportedTaxBase).toBe(1_495_000_000);
    expect(body.creditInput.priorGifts[0].filedGiftTaxBase).toBe(0);
    const { result } = (await (await respP).json()) as { result: { taxBase: number; finalTax: number; underreportPenalty: number; creditDetail: { filingCredit: number } } };
    expect(result.taxBase).toBe(1_995_000_000);
    expect(result.creditDetail.filingCredit).toBe(14_343_008);
    expect(result.finalTax).toBe(543_656_992);
    expect(result.underreportPenalty).toBe(11_879_699);
    // 배부표 ⑭ 고지
    await expect(page.getByText(/신고분을 상속인별로 나누는 방법을 정한 규정·해석례는 찾지 못했습니다/).first()).toBeAttached();
  });

  test("CR-4: 적용제외는 적은 금액에만, 수정신고 감면은 남은 과소신고가산세에만 붙는다", async ({ page }) => {
    test.setTimeout(150_000);
    await openUnderReportStep(page);
    await page.getByRole("switch", { name: /과소신고/ }).click();
    await page.getByTestId("reported-tax-base").fill("1495000000");
    await page.getByRole("textbox", { name: "당초 신고세액" }).fill("424860000");
    await page.getByTestId("unfiled-gift-0").getByRole("switch").click();
    await page.locator("select").filter({ hasText: "보충적 평가액" }).selectOption("supplementary_valuation");
    await page.getByTestId("under-report-exclusion-amount").fill("100000000");
    // 신고기한(2024-09-30) 뒤 1개월 이내 — 90% 감면
    await fillDateAndVerify(page, { year: "2024", month: "10", day: "20" }, { scope: page.locator('[data-field="amendedFilingDate"]') });

    const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
    const respP = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
    await calcAndWaitResult(page, { timeout: 60_000 });
    const body = (await reqP).postDataJSON() as { filingPenalty: Record<string, unknown> };
    expect(body.filingPenalty).toMatchObject({
      underReportExclusion: "supplementary_valuation",
      underReportExclusionAmount: 100_000_000,
      amendedFilingDate: "2024-10-20",
      statutoryDeadline: "2024-09-30",
    });
    const { result } = (await (await respP).json()) as { result: { finalTax: number; underreportPenalty: number } };
    // (543,656,992 − 424,860,000 − 100,000,000) × 10% = 1,879,699 → 90% 감면 1,691,729
    expect(result.finalTax).toBe(543_656_992);
    expect(result.underreportPenalty).toBe(187_970);
    await expect(page.getByTestId("filing-penalty-partial-exclusion").first()).toContainText("100,000,000");
    await expect(page.getByText(/수정신고 감면 \(\s*90%\)/).first()).toBeAttached();
  });
});
