/**
 * E2E: 영리법인 유증 §3의2② 면제·면제분 납부세액 — 화면 경로 (PR #3790 브라우저 확인)
 *
 * 계획서: docs/00-pm/inheritance-corporate-bequest-exemption.plan.md
 * 정책: [[feedback_browser_verify_with_playwright]] — spec 통과로 브라우저 확인 충족
 *
 * 교재 사례: 2026-06-01 사망 · 토지 5억 전부 (주)대한 유증 · 주주 갑(자녀) 40% · 을(갑의 딸) 30%
 *   → 면제 89,000,000 · 결정세액 0 · 면제분 납부세액 갑 15,600,000 + 을 11,700,000 = 27,300,000
 */
import { test, expect, type Page, type Request } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset,
  addHeir,
  closeHeirEditModal,
  nextSteps,
  calcAndWaitResult,
} from "./_helpers/tax-flow";

async function setupHeirs(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "1" });

  await addHeir(page, "heir", "child", { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill("갑");
  await closeHeirEditModal(page);

  await addHeir(page, "corporate", undefined, { keepModalOpen: true });
  const dialog = page.getByRole("dialog", { name: "상속인 편집" });
  await expect(dialog.getByText("부표 5 — 영리법인 면제 명세")).toBeVisible();

  // 주주 1: 첫 자연인 상속인(갑) 자동 연결 → 지분 40%
  await dialog.getByRole("button", { name: /주주 추가/ }).click();
  const ratios = dialog.getByTestId("corp-shareholder-share-ratio");
  await expect(ratios).toHaveCount(1);
  await ratios.nth(0).fill("40");
  await expect(dialog.getByPlaceholder("주주 성명").nth(0)).toHaveValue("갑");

  // 주주 2: 상속인의 직계비속 을 30%
  await dialog.getByRole("button", { name: /주주 추가/ }).click();
  await expect(ratios).toHaveCount(2);
  const selects = dialog.locator('select:has(optgroup[label="입력된 상속인"])');
  await selects.nth(1).selectOption({ label: "상속인의 직계비속" });
  await dialog.getByPlaceholder("주주 성명").nth(1).fill("을");
  await ratios.nth(1).fill("30");
  await closeHeirEditModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
}

async function addBequestLand(page: Page) {
  // 토지 500㎡ × 1,000,000원 = 5억 → 전액 영리법인 배분
  await addLandAsset(page, { area: "500", unitPrice: "1000000", keepModalOpen: true });
  const estateDialog = page.getByTestId("estate-edit-dialog");
  // 협의분할 칩 → 인라인 패널 ON (빈 배분)
  await estateDialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  const allocRows = estateDialog.getByTestId("heir-allocation-rows");
  await expect(allocRows).toBeVisible();
  // 법인 칩 선택 → 잔여(평가액 전액 5억) 자동 입력
  await allocRows.getByRole("button", { name: /법인/ }).click();
  await expect(estateDialog.getByPlaceholder("분배 금액")).toHaveValue("500,000,000");
  await expect(estateDialog.getByText(/합계 500,000,000 ✓/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(estateDialog).toBeHidden();
}

async function calcCapturing(page: Page) {
  const reqP = page.waitForRequest(
    (r: Request) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
  );
  const resP = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
  );
  await calcAndWaitResult(page);
  const body = (await reqP).postDataJSON();
  const json = await (await resP).json();
  return { body, result: json.result };
}

test.describe("영리법인 유증 §3의2② — 화면 경로", () => {
  test("BQ-1: 상속외자 유증 칩 ON → 면제 89,000,000 · 결정세액 0 · 면제분 납부세액 27,300,000", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await setupHeirs(page);
    await addBequestLand(page);
    await nextSteps(page, 3); // Step1 → Step4(공제)

    await page.getByRole("button", { name: /상속외자 유증 §19·§24/ }).click();
    await expect(page.getByText("상속외자 유증 금액 (§19·§24 분자 차감)")).toBeVisible();

    const { body, result } = await calcCapturing(page);
    // Network body — 영리법인 배분·주주 명세가 요청에 실린다. §24 유증액은 빈칸이면 보내지 않고 엔진이 배분에서 정한다
    const corp = body.heirs.find((h: { relation: string }) => h.relation === "corporate");
    expect(corp.shareholders.map((s: { shareRatio: number }) => s.shareRatio)).toEqual([0.4, 0.3]);
    expect(body.estateItems[0].heirAllocations).toEqual([
      { heirId: corp.id, amount: 500_000_000 },
    ]);
    expect(body.deductionInput.legateeAmountNonHeir).toBeUndefined();
    expect(result.deductionDetail.deductionLimitDetail.legateeAmountNonHeir).toBe(500_000_000);

    expect(result.computedTax).toBe(89_000_000);
    expect(result.corporateExemption.amount).toBe(89_000_000);
    expect(result.finalTax).toBe(0);

    // 결과 요약 — 면제분 납부세액(별도 납부) 행
    const payableLabel = page.getByText(/면제분 납부세액 — 영리법인 주주인 상속인·직계비속과 그 배우자 별도 납부/);
    await expect(payableLabel).toBeVisible();
    await expect(payableLabel.locator("..")).toContainText("27,300,000");
  });

  test("BQ-2: 상속외자 유증 칩 OFF 그대로 → §24①1호 자동 반영 · 면제 89,000,000", async ({ page }) => {
    test.setTimeout(150_000);
    await setupHeirs(page);
    await addBequestLand(page);
    await nextSteps(page, 3); // Step1 → Step4(공제)

    // 칩은 켜지 않는다 — 강행규정이라 협의분할 도출액이 자동 반영됨을 표시
    await expect(page.getByTestId("manual-chip-auto-legatee")).toHaveText("자동 반영 500,000,000원");

    const { body, result } = await calcCapturing(page);
    expect(body.deductionInput.legateeAmountNonHeir).toBeUndefined(); // 화면은 보내지 않고 엔진이 도출
    expect(result.taxBase).toBe(495_000_000);
    expect(result.computedTax).toBe(89_000_000);
    expect(result.corporateExemption.amount).toBe(89_000_000);
    expect(result.finalTax).toBe(0);
  });
});
