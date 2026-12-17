/**
 * E2E: 수증자를 고르지 않은 사전증여 행의 「수증자 이름」 (사용자 결정 2026-12-16)
 *
 * 정책: feedback_browser_verify_with_playwright — 이 spec 통과로 브라우저 확인을 갈음한다.
 *
 *  MN-1: 같은 사람(상속인 목록에 없는 손자)에게 2회 증여 — 두 행 모두 수증자 미선택·관계 직계비속·성년·같은 이름
 *        → 둘째 행 자동 기납부 15,000,000(1억 × 2회, 앞 회차 5천만 공제 소진) · 요청 body에 manualDoneeName이 실리고 계산 완료.
 *  MN-2: 이름 없이 두 행이면 사전증여 단계에서 「다음」이 이름 누락 문구로 막힌다.
 *  MN-3: 세대생략 카드가 없는 사건에서 「상속인에게 증여」를 끈 수동 행 이름이 자녀 카드 이름과 같으면 amber 문구가 계산 불가로 바뀌고
 *        사전증여 단계 「다음」이 막힌다(사용자 결정 2026-12-17 — 종전에는 안내만 해 5년 기간으로 합산에서 빠질 수 있었다).
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addLandAsset, fillAndVerify, nextSteps, calcAndWaitResult, addHeir, closeHeirEditModal } from "./_helpers/tax-flow";

async function toPriorGiftStep(page: Page, childName?: string) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "5", day: "21" });
  await addHeir(page, "heir", "child", { keepModalOpen: Boolean(childName) });
  if (childName) {
    const dialog = page.getByRole("dialog", { name: "상속인 편집" });
    const name = dialog.getByPlaceholder("예: 홍길동");
    await name.fill(childName);
    await expect(name).toHaveValue(childName);
    await closeHeirEditModal(page);
  }
  await nextSteps(page, 1);
  await addLandAsset(page, { area: "300", unitPrice: "1000000" });
  await nextSteps(page, 2);
}

/** 수동 행 1건 — 수증자 미선택 · 비상속인 · 직계비속 · 성년 · 이름(있으면) */
async function addManualGift(page: Page, date: { year: string; month: string; day: string }, name?: string) {
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const gift = page.getByTestId("prior-gift-edit-dialog");
  await expect(gift).toBeVisible({ timeout: 5_000 });
  await fillDateAndVerify(page, date, { scope: gift });
  if (name) {
    const nameInput = gift.getByTestId("gift-manual-donee-name-input");
    await nameInput.fill(name);
    await expect(nameInput).toHaveValue(name);
  }
  const heirSwitch = gift.getByRole("switch", { name: "상속인에게 증여" });
  await heirSwitch.click();
  await expect(heirSwitch).toHaveAttribute("aria-checked", "false");
  await gift.locator("select").nth(1).selectOption("lineal_descendant");
  await gift.getByTestId("prior-gift-minor-at-gift-adult").click();
  await expect(gift.locator('input[name^="doneeWasMinorAtGift-"][value="adult"]')).toBeChecked();
  await fillAndVerify(gift.getByLabel("증여재산가액"), "100000000");
  return gift;
}

async function closeGift(page: Page) {
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("prior-gift-edit-dialog")).toHaveCount(0);
}

test.describe("사전증여 수증자 이름 — 같은 수증자 §53 통산", () => {
  test("MN-1: 같은 이름 2회 → 둘째 행 자동 기납부 15,000,000 · body에 이름 · 계산 완료", async ({ page }) => {
    test.setTimeout(120_000);
    await toPriorGiftStep(page);
    await addManualGift(page, { year: "2023", month: "3", day: "1" }, "손자 김민준");
    await closeGift(page);
    const second = await addManualGift(page, { year: "2024", month: "3", day: "1" }, "손자김민준");
    await expect(second.getByTestId("gift-manual-donee-name-count")).toContainText("같은 이름 행 2건");
    await expect(second.getByLabel(/기납부 증여세/).first()).toHaveValue(/15,000,000/);
    await closeGift(page);
    await nextSteps(page, 1);

    const req = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
    await calcAndWaitResult(page);
    const body = (await req).postDataJSON();
    expect(body.preGiftsWithin10Years.map((g: { manualDoneeName?: string }) => g.manualDoneeName)).toEqual(["손자 김민준", "손자김민준"]);
    expect(body.preGiftsWithin10Years[1].giftTaxPaid).toBe(15_000_000);
  });

  test("MN-2: 이름 없이 수동 행 2개 → 사전증여 단계 「다음」이 이름 누락으로 막힌다", async ({ page }) => {
    test.setTimeout(120_000);
    await toPriorGiftStep(page);
    await addManualGift(page, { year: "2023", month: "3", day: "1" });
    await closeGift(page);
    await addManualGift(page, { year: "2024", month: "3", day: "1" });
    await closeGift(page);
    await nextSteps(page, 1);
    await expect(page.getByText(/「수증자 이름」을 적으세요/).first()).toBeVisible({ timeout: 10_000 });
  });

  test("MN-3: 자녀 카드와 같은 이름 · 「상속인에게 증여」 끔 → 계산 불가 안내 · 단계 막힘", async ({ page }) => {
    test.setTimeout(120_000);
    await toPriorGiftStep(page, "김장남");
    const gift = await addManualGift(page, { year: "2019", month: "3", day: "1" }, "김 장남");
    await expect(gift.getByTestId("gift-manual-donee-name-heir-match")).toContainText("계산할 수 없습니다");
    await closeGift(page);
    await nextSteps(page, 1);
    await expect(page.getByText(/1단계 카드와 같습니다/).first()).toBeVisible({ timeout: 10_000 });
  });
});
