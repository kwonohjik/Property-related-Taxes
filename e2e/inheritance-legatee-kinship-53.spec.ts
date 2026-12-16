/**
 * E2E: 수유자 「피상속인과의 관계」 칸 — 사전증여 증여재산공제(상증법 §53) (사용자 결정 2026-12-16)
 *
 * 정책: feedback_browser_verify_with_playwright — 이 spec 통과로 브라우저 확인을 갈음한다.
 *
 *  LK-1: 수유자에서 「기타 친족」을 고르고 그 수유자를 사전증여 수증자로 → 계산 요청 body의 heirs[]·deductionInput.heirs[]에
 *        legateeKinship "other_relative"가 실리고, 행 doneeRelation도 "other_relative"이며 계산이 끝난다.
 *  LK-2: 관계를 고르지 않은 수유자를 수증자로 고르면 수증자 칸에 amber 안내가 뜬다.
 *  LK-3: 세대생략 토글을 켜면 관계 라디오 대신 「직계비속 — §53 2호」 고정 안내가 보인다.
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

const heirDialog = (page: Page) => page.getByRole("dialog", { name: "상속인 편집" });

/** 0단계: 상속개시일 + 자녀 + 수유자(모달 열어 둔 채) */
async function step0WithLegatee(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child");
  await addHeir(page, "legatee", undefined, { residentNumber: "750101-1000000", keepModalOpen: true });
  await expect(heirDialog(page)).toBeVisible();
}

/** 1~3단계: 토지 3억 → 비과세 → 사전증여 1건(2022-03-01 · 1억) + 수증자 = 수유자 */
async function priorGiftToLegatee(page: Page) {
  await nextSteps(page, 1);
  await addLandAsset(page, { area: "300", unitPrice: "1000000" });
  await nextSteps(page, 2);
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const giftCard = page.getByTestId("prior-gift-edit-dialog");
  await expect(giftCard).toBeVisible({ timeout: 5_000 });
  await fillDateAndVerify(page, { year: "2022", month: "3", day: "1" }, { scope: giftCard });
  const amount = giftCard.getByPlaceholder("금액 입력").first();
  await fillAndVerify(amount, "100000000");
  await amount.press("Tab");
  const doneeSelect = giftCard.getByTestId("gift-donee-select");
  const legateeValue = await doneeSelect.locator("option", { hasText: "비상속인" }).first().getAttribute("value");
  expect(legateeValue).toBeTruthy();
  await doneeSelect.selectOption(legateeValue!);
  return giftCard;
}

test.describe("수유자 피상속인과의 관계 — §53", () => {
  test("LK-1: 기타 친족 → 요청 body에 legateeKinship·doneeRelation, 계산 완료", async ({ page }) => {
    test.setTimeout(120_000);
    await step0WithLegatee(page);
    const kin = heirDialog(page).locator('[data-testid^="legatee-kinship-other_relative-"]');
    await kin.click();
    await expect(heirDialog(page).locator('input[name^="legateeKinship-"][value="other_relative"]')).toBeChecked();
    await closeHeirEditModal(page);

    const giftCard = await priorGiftToLegatee(page);
    await expect(giftCard.getByTestId("gift-donee-legatee-kinship-missing")).toHaveCount(0);
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(giftCard).toHaveCount(0);
    await nextSteps(page, 1);

    const req = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
    await calcAndWaitResult(page);
    const body = (await req).postDataJSON();
    const legatee = body.heirs.find((h: { relation: string }) => h.relation === "legatee");
    expect(legatee.legateeKinship).toBe("other_relative");
    expect(body.deductionInput.heirs.find((h: { relation: string }) => h.relation === "legatee").legateeKinship).toBe("other_relative");
    expect(body.preGiftsWithin10Years[0].doneeRelation).toBe("other_relative");
  });

  test("LK-2: 관계 미입력 수유자를 수증자로 고르면 amber 안내", async ({ page }) => {
    test.setTimeout(120_000);
    await step0WithLegatee(page);
    await closeHeirEditModal(page);
    const giftCard = await priorGiftToLegatee(page);
    await expect(giftCard.getByTestId("gift-donee-legatee-kinship-missing")).toContainText("피상속인과의 관계");
  });

  test("LK-3: 세대생략 토글 ON → 관계 라디오 대신 고정 안내", async ({ page }) => {
    test.setTimeout(60_000);
    await step0WithLegatee(page);
    const dialog = heirDialog(page);
    await expect(dialog.locator('input[name^="legateeKinship-"]')).toHaveCount(5);
    const sw = dialog.getByRole("switch", { name: /§27 세대생략 할증 대상/ });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(dialog.locator('[data-testid^="legatee-kinship-fixed-"]')).toContainText("직계비속 (§53 2호)");
    await expect(dialog.locator('input[name^="legateeKinship-"]')).toHaveCount(0);
  });
});
