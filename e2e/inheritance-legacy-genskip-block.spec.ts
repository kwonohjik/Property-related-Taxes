/**
 * E2E: 옛 이력의 세대생략 할증(§27) 전역 입력 — 복원 시 안내·차단·지우기 (사용자 결정 2026-12-18 A안)
 *
 * 정책: feedback_browser_verify_with_playwright — 이 spec 통과로 브라우저 확인을 갈음한다.
 *
 *  LG-1: 2026-06-01 전 저장 이력(전역 isGenerationSkip·세대생략 상속재산 5억)을 「수정」 복원 경로(sessionStorage
 *        inheritanceTaxResumeInput)로 넣으면 1단계에 rose 카드와 옛 입력값이 보이고 「다음」이 막힌다.
 *        「옛 입력 지우기」를 누르면 카드가 사라지고 「다음」으로 넘어간다.
 */
import { test, expect } from "@playwright/test";

const OLD_RECORD = {
  deathDate: "2026-05-21",
  heirs: [
    { id: "c", name: "자녀", relation: "child", birthDate: "1975-01-01", residentNumber: "750101-1000000" },
    { id: "g", name: "손자", relation: "legatee", birthDate: "2000-01-01", residentNumber: "000101-3000000" },
  ],
  isGenerationSkip: true,
  isMinorHeir: false,
  generationSkipAssetAmount: "500,000,000",
};

test("LG-1: 옛 이력 전역 세대생략 입력 → 1단계 카드·단계 막힘 · 지우면 진행", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript((rec) => {
    if (!sessionStorage.getItem("legacyGenSkipSeeded")) {
      sessionStorage.setItem("legacyGenSkipSeeded", "1");
      sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(rec));
    }
  }, OLD_RECORD);
  await page.goto("/calc/inheritance-tax");

  const card = page.getByTestId("legacy-global-genskip-card");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("legacy-global-genskip-values")).toContainText("세대생략 상속재산 500,000,000원");

  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByText(/옛 이력의 세대생략 할증\(상증법 §27\) 전역 입력이 남아 있습니다/).first()).toBeVisible({
    timeout: 10_000,
  });
  await expect(card).toBeVisible();

  await page.getByTestId("legacy-global-genskip-clear").click();
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible({ timeout: 10_000 });
});
