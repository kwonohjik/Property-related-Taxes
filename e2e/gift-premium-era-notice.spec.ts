/**
 * E2E: §63③ 최대주주 할증 고지 — 증여세 결과 「주의 사항」 카드 (상장주식)
 *
 * 증여 경로도 `evaluateAllEstateItems` → `evaluateStockAsPropertyResult`로 상장주식을 평가한다. 이 함수가
 * 엔진 고지(`computeStockValuationDetail().notices`)를 넘기지 않으면 평가액은 맞는데 고지만 조용히 사라진다
 * (PR #4001 전 실측: 「주의 사항」 카드 자체가 없음). 증여는 재산별 고지를 결과 「주의 사항」 카드에 모은다
 * (상속은 「재산 평가 내역」 접힘 칸 — e2e/inheritance-premium-era-rates.spec.ts).
 *
 * 증여일 2010-06-01 · 대기업 · 50% 초과 → 100분의 30 가산. 평균가 8,452 × 100주:
 *   1주당 floor(8,452 × 130%) = 10,987 → 평가액 1,098,700
 * 증여일 2000.1.1. 전은 증여세 계산 자체가 막혀 있어 1997~1999 「평가기준일 전 3개월」 고지는 증여에 없다.
 */
import { test, expect } from "@playwright/test";
import { fillDateAndVerify, calcAndWaitResult, nextSteps, closeStockModal } from "./_helpers/tax-flow";

test.describe("§63③ 최대주주 할증 고지 — 증여 결과 「주의 사항」 (상장 2010-06-01)", () => {
  test("대기업 50% 초과 → 「할증 30% 적용」·연혁 고지가 결과 주의 사항에 남는다", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/gift-tax");
    // hydration 대기 — 클릭·fill 유실 방지(e2e/CLAUDE.md §6)
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });
    await fillDateAndVerify(page, { year: "2010", month: "6", day: "1" });
    await page.locator("select").first().selectOption({ index: 1 });
    await page.getByRole("button", { name: /^다음/ }).click();

    await page.getByRole("button", { name: /주식·지분 추가/ }).click();
    await page.getByRole("button", { name: /상장주식/ }).first().click();
    await page.getByPlaceholder(/종목명 검색 또는 자동조회 시 자동 입력/).fill("향기전자");
    await page.getByTestId("ls-security-info-shares").fill("100");
    await page.getByTestId("ls-avg-price").fill("8452");
    const toggle = page.getByRole("switch", { name: /§63③ 최대주주/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    // 2010 증여일: 중소기업이면 조특법 제외라 50% 칸이 없다 → 대기업
    await page.getByText("대기업", { exact: true }).click();
    await page.getByTestId("max-shareholder-over50-over").check();
    await expect(page.getByTestId("ls-preview-per-share-formula")).toContainText("10,987");

    await closeStockModal(page);
    await nextSteps(page, 2);
    await calcAndWaitResult(page, { taxType: "gift" });

    const warnings = page.locator("h4", { hasText: "주의 사항" }).locator("..");
    await expect(warnings).toBeVisible({ timeout: 15_000 });
    await expect(warnings).toContainText("최대주주 등 할증 30% 적용 (대기업)");
    await expect(warnings).toContainText("2019.12.31. 이전");
    await expect(warnings).toContainText("100분의 30을 가산했습니다");
    await expect(page.getByText(/1,098,700/).first()).toBeVisible();
  });
});
