/**
 * 판정 메뉴 — 매매특약에 따른 잔금 전 주택 → 주택 외 용도 용도변경(집행기준 89-154-3).
 *
 * 폼(② 토글·매매계약일) → ④ 본문 → 판정 route → 결과 화면(적용 안 된 특례 사유 · 계산기 인계 안내)까지 한 흐름을 본다.
 * 경계·⑧·중과 메뉴는 vitest anchor `__tests__/calc/usage-changed-before-balance.anchor.test.ts`가 본다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { answerPhrp154_10NoIfUnanswered } from "./_helpers/judgment-seed";

/** 2002.9.5. 취득 · 1주택 · 양도 2023.6.15. · 9억 — 토글이 없으면 비과세인 시료(anchor UC-1과 같다). */
async function gotoTransferStep(page: Page) {
  await page.goto("/calc/one-house-exemption");
  await expect(page.getByTestId("one-house-household")).toBeVisible();
  await page.evaluate(
    (s) => sessionStorage.setItem("one-house-judgment-wizard", JSON.stringify(s)),
    {
      state: {
        formData: {
          transferDate: "2023-06-15",
          isOneHousehold: true,
          contractTotalPrice: "900000000",
          assets: [{ assetKind: "housing", acquisitionDate: "2002-09-05", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" }],
          houses: [],
        },
      },
      version: 0,
    },
  );
  await page.reload();
  await expect(page.getByTestId("one-house-household")).toBeVisible();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="one-house-household"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.getByRole("button", { name: "다음" }).click(); // ① → ②
  await expect(page.getByText("② 양도 대상 주택")).toBeVisible();
  await answerPhrp154_10NoIfUnanswered(page);
}

async function declareAndJudge(page: Page, contract: { year: string; month: string; day: string }) {
  const toggle = page.getByTestId("one-house-usage-changed").getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await fillDateAndVerify(page, contract, { scope: page.getByTestId("one-house-usage-changed-contract-date") });
  await page.getByRole("button", { name: "다음" }).click(); // ② → ③
  await expect(page.getByText("③ 보유 주택·권리")).toBeVisible();
  const cta = page.getByTestId("one-house-judge-cta");
  await cta.scrollIntoViewIfNeeded();
  await cta.click();
  await expect(page.getByTestId("one-house-judgment-result")).toBeVisible();
}

test("[UC-E2E-1] 2023.2.15. 계약 — 과세 판정 · 재산세제과-1322 사유 · 계산기 인계 안내", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoTransferStep(page);
  await declareAndJudge(page, { year: "2023", month: "02", day: "15" });
  await expect(page.getByTestId("one-house-verdict")).not.toHaveText(/비과세/);
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("재산세제과-1322");
  await expect(page.getByTestId("one-house-to-calculator-usage-changed-note")).toBeVisible();
});

test("[UC-E2E-2] 대조 — 2022.10.20. 계약은 매매계약일 현재 주택이라 비과세 · 안내 없음", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoTransferStep(page);
  await declareAndJudge(page, { year: "2022", month: "10", day: "20" });
  await expect(page.getByTestId("one-house-verdict")).toHaveText(/비과세/);
  await expect(page.getByTestId("one-house-to-calculator-usage-changed-note")).toHaveCount(0);
});
