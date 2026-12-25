/**
 * E2E: §27 세대생략 할증 × 수증자를 고르지 않은 사전증여 행 (사용자 결정 2026-12-16)
 *
 * 정책: feedback_browser_verify_with_playwright — 이 spec 통과로 브라우저 확인을 갈음한다.
 *
 *  S27-1(D1): 세대생략 수유자 카드에 사전증여(카드로 고름) + 다른 사람(며느리) 수동 비상속인 행 → 응답 §27 분모에서 며느리 증여를 빼고
 *             (excludedGifts 100,000,000), 결과 화면 §27 산식에 분모 차감 행이, 「주의 사항」에 「서면4팀-1447 확인 필요」가 있다.
 *  S27-2(D2): 수동 행 이름이 세대생략 수유자 카드 이름과 같으면 amber 문구가 계산 불가로 바뀌고 사전증여 단계 「다음」이 막힌다.
 */
import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset,
  fillAndVerify,
  nextSteps,
  calcAndWaitResult,
  addHeir,
  closeHeirEditModal,
} from "./_helpers/tax-flow";
import { allocateCohabitHouseToHeir } from "./_helpers/cohabit-allocation";

const heirDialog = (page: Page) => page.getByRole("dialog", { name: "상속인 편집" });
const GRAND_NAME = "손자 김민준";

/** 0단계: 상속개시일 + 자녀 + 세대생략 수유자(이름 GRAND_NAME). landToGrandson이면 토지 3억을 손자가 받는다(상속받은 재산이 없으면 할증이 없다) */
async function step0(page: Page, opts: { landToGrandson?: boolean } = {}) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "5", day: "21" });
  await addHeir(page, "heir", "child");
  await addHeir(page, "legatee", undefined, { residentNumber: "000101-3000000", keepModalOpen: true });
  const dialog = heirDialog(page);
  await expect(dialog).toBeVisible();
  const name = dialog.getByPlaceholder("예: 홍길동");
  await name.fill(GRAND_NAME);
  await expect(name).toHaveValue(GRAND_NAME);
  const sw = dialog.getByRole("switch", { name: /§27 세대생략 할증 대상/ });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await closeHeirEditModal(page);
  await nextSteps(page, 1);
  await addLandAsset(page, { area: "300", unitPrice: "1000000", keepModalOpen: opts.landToGrandson });
  if (opts.landToGrandson) {
    const asset = page.getByTestId("estate-edit-dialog");
    await allocateCohabitHouseToHeir(asset, 1, "300,000,000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(asset).toBeHidden();
  }
  await nextSteps(page, 2);
}

async function openNewGift(page: Page, date: { year: string; month: string; day: string }, amount: string) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const gift = page.getByTestId("prior-gift-edit-dialog");
  await expect(gift).toBeVisible({ timeout: 5_000 });
  await fillDateAndVerify(page, date, { scope: gift });
  const amt = gift.getByLabel("증여재산가액");
  await fillAndVerify(amt, amount);
  await amt.press("Tab");
  return gift;
}

async function closeGift(page: Page) {
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("prior-gift-edit-dialog")).toHaveCount(0);
}

/** 수증자 미선택 · 「상속인에게 증여」 끔 · 관계 · (직계비속이면 성년) · 이름 */
async function fillManual(gift: ReturnType<Page["getByTestId"]>, name: string, relation: string) {
  const nameInput = gift.getByTestId("gift-manual-donee-name-input");
  await nameInput.fill(name);
  await expect(nameInput).toHaveValue(name);
  const heirSwitch = gift.getByRole("switch", { name: "상속인에게 증여" });
  if ((await heirSwitch.getAttribute("aria-checked")) === "true") await heirSwitch.click();
  await expect(heirSwitch).toHaveAttribute("aria-checked", "false");
  await gift.locator("select").nth(1).selectOption(relation);
  if (relation === "lineal_descendant") {
    await gift.getByTestId("prior-gift-minor-at-gift-adult").click();
    await expect(gift.locator('input[name^="doneeWasMinorAtGift-"][value="adult"]')).toBeChecked();
  }
}

test.describe("§27 × 수증자 미선택 사전증여", () => {
  test("S27-1: 분모에서 비상속인 수동 행 차감 · 결과 산식 표기", async ({ page }) => {
    test.setTimeout(150_000);
    await step0(page, { landToGrandson: true });

    // 손자(카드) 2억 — 수증자 칸에서 세대생략 수유자 카드를 고른다
    const g1 = await openNewGift(page, { year: "2023", month: "3", day: "1" }, "200000000");
    const doneeSelect = g1.getByTestId("gift-donee-select");
    const grandValue = await doneeSelect.locator("option", { hasText: GRAND_NAME }).first().getAttribute("value");
    expect(grandValue).toBeTruthy();
    await doneeSelect.selectOption(grandValue!);
    await closeGift(page);

    // 며느리 1억 — 수증자 미선택 비상속인(기타 친족)
    const g2 = await openNewGift(page, { year: "2024", month: "3", day: "1" }, "100000000");
    await fillManual(g2, "며느리", "other_relative");
    await closeGift(page);
    await nextSteps(page, 1);

    const res = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
    await calcAndWaitResult(page);
    const json = await (await res).json();
    const d = json.result.generationSkipDetail;
    expect(d.excludedGifts).toBe(100_000_000);
    expect(d.denominator).toBe(json.result.taxableEstateValue - 100_000_000);
    expect(d.rows[0].priorGiftPart).toBe(200_000_000);

    await expect(page.getByTestId("generation-skip-denominator-excluded").first()).toContainText("100,000,000");
    // 손자가 받은 5억이 할증 기준 과세가액 4.95억보다 크다 — 할증은 산출세액의 30%까지. 사전증여 고지는 「주의 사항」에 있다
    expect(d.cappedDenominator).toBe(500_000_000);
    expect(json.result.generationSkipSurcharge).toBe(Math.floor(json.result.computedTax * 0.3));
    await expect(page.getByTestId("generation-skip-ratio-capped").first()).toContainText("500,000,000");
    await expect(page.getByTestId("inheritance-warnings")).toContainText("서면4팀-1447");
  });

  test("S27-2: 세대생략 수유자 카드와 같은 이름의 수동 행 → 계산 불가 안내 · 단계 막힘", async ({ page }) => {
    test.setTimeout(120_000);
    await step0(page);
    const g = await openNewGift(page, { year: "2023", month: "3", day: "1" }, "200000000");
    await fillManual(g, "손자김민준", "lineal_descendant");
    await expect(g.getByTestId("gift-manual-donee-name-heir-match")).toContainText("계산할 수 없습니다");
    await closeGift(page);
    await nextSteps(page, 1);
    await expect(page.getByText(/세대생략 할증 대상 수유자 카드와 같습니다/).first()).toBeVisible({ timeout: 10_000 });
  });
});
