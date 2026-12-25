/**
 * E2E: 상속세 §23의2 동거주택 상속공제 시기구분 한도 (Phase 1 = G1)
 *
 * 검증:
 *   - 2018 상속 + 동거주택 8억 → 80% 적용, 한도 5억 → 결과 카드 "5억 최고한도" + 공제 5억
 *   - 2024 상속 + 동거주택 8억 → 100% 적용, 한도 6억 → 결과 카드 "6억 최고한도" + 공제 6억 (회귀)
 *
 * 엔진 설계: docs/02-design/features/inheritance-cohabit-deduction.engine.design.md
 * UI 설계:  docs/02-design/features/inheritance-cohabit-deduction.ui.design.md
 */
import { test, expect, type Page } from "@playwright/test";
import { allocateCohabitHouseToHeir } from "./_helpers/cohabit-allocation";
import {
  fillDateAndVerify,
  nextSteps,
  calcAndWaitResult,
  addHeir,
  closeHeirEditModal,
} from "./_helpers/tax-flow";

/** Step0: 상속개시일(year) + 동거 자녀 1명 → Step1: 아파트 8억 + 동거주택 체크 → 계산 → 공제 상세 펼침 */
async function calcWithCohabitHouse(page: Page, year: string) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year, month: "6", day: "1" });

  await addHeir(page, "heir", "child", { keepModalOpen: true });
  // 자녀 동거(isCohabitant) — §23의2 게이팅 충족 (모달 안 토글, role=switch)
  await page.getByRole("switch", { name: /동거주택 상속공제 해당/ }).click();
  await closeHeirEditModal(page);

  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1

  // 상속재산: 주택, 기준시가 총액 8억
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: /주택/ }).click();
  // 보충적 평가(주택 기준시가) 토글 ON — 금액 입력 펼침 (2026-06-09 토글 전환)
  await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
  await page.getByPlaceholder("금액 입력").first().fill("800000000");

  // 담보·임대 섹션 토글 ON → 동거주택 공제 대상 체크 (2026-06-09 토글 전환)
  await page.getByRole("switch", { name: /담보·임대/ }).click();
  // role=switch (getByText는 §23의2 법령 배지 클릭→모달). 이후 자산 "주택 편집" 모달 닫기.
  await page.getByRole("switch", { name: /동거주택 공제 대상/ }).click();
  const assetDialog = page.getByRole("dialog");
  // §23의2 공제는 요건 충족 상속인의 지분 상당액 — 동거 자녀에게 전액 분배(없으면 ⑧ 차단)
  await allocateCohabitHouseToHeir(assetDialog, 0, "800,000,000");
  await assetDialog.getByRole("button", { name: "닫기" }).click();
  await expect(assetDialog).toBeHidden();

  // Step1 → 2 → 3 → 4
  await nextSteps(page, 3);

  await calcAndWaitResult(page);

  // 결과 — 상속공제 상세 내역 펼침 → 동거주택 공제 카드 펼침
  await page.getByRole("button", { name: /상속공제 상세 내역/ }).click();
  await page
    .getByText("동거주택 공제 (§23의2)")
    .locator("..")
    .getByRole("button", { name: "펼치기" })
    .click();
}

test.describe("§23의2 동거주택공제 시기구분 한도", () => {
  test("E2E-1: 2018 상속 8억 → 80%·한도 5억 → '5억 최고한도' + 공제 5억", async ({
    page,
  }) => {
    await calcWithCohabitHouse(page, "2018");

    await expect(page.getByText("5억 최고한도")).toBeVisible();
    await expect(page.getByText("공제율 80%", { exact: true })).toBeVisible();
    // 별지 제6호의2 ⑩에는 율을 곱한 금액이 들어간다 — 서식 밖 항목 주석이 알린다
    await expect(page.getByTestId("b6-2-notes")).toContainText("공제율 80%를 곱한 금액");
    // 트리거 값 = 공제액 5억
    await expect(
      page.getByText("동거주택 공제 (§23의2)").locator("..").getByText("500,000,000"),
    ).toBeVisible();
  });

  test("E2E-2: 2024 상속 8억 → 100%·한도 6억 → '6억 최고한도' + 공제 6억 (회귀)", async ({
    page,
  }) => {
    await calcWithCohabitHouse(page, "2024");

    await expect(page.getByText("6억 최고한도")).toBeVisible();
    await expect(page.getByText("공제율 100%")).toBeVisible();
    await expect(
      page.getByText("동거주택 공제 (§23의2)").locator("..").getByText("600,000,000"),
    ).toBeVisible();
  });
});
