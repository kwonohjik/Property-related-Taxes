/**
 * 판정 메뉴 — 보유 중 주택 외 용도(점포 등) 사용 기간 통산(집행기준 89-154-24).
 *
 * 폼(② 토글·두 날짜) → ④ 본문 → 판정 route → 결과 화면(결론 · 확인 필요)까지 한 흐름을 본다.
 * 경계·⑧·route 400은 vitest anchor `__tests__/calc/non-housing-use-period.anchor.test.ts`가 본다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { answerPhrp154_10NoIfUnanswered } from "./_helpers/judgment-seed";

/** 2015.1.1. 취득 · 1주택 · 양도 2024.6.1. · 9억 — 취득 2017.8.3. 이전이라 보유 2년만 요건(anchor NH-6과 같은 계열). */
async function gotoTransferStep(page: Page, transferDate: string) {
  await page.goto("/calc/one-house-exemption");
  await expect(page.getByTestId("one-house-household")).toBeVisible();
  await page.evaluate(
    (s) => sessionStorage.setItem("one-house-judgment-wizard", JSON.stringify(s)),
    {
      state: {
        formData: {
          transferDate,
          isOneHousehold: true,
          contractTotalPrice: "900000000",
          assets: [{ assetKind: "housing", acquisitionDate: "2015-01-01", residenceInputMode: "direct", residencePeriodMonthsAsset: "0" }],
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

async function declareAndJudge(page: Page, start: { year: string; month: string; day: string }, end: { year: string; month: string; day: string }) {
  const toggle = page.getByTestId("one-house-non-housing-use").getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await fillDateAndVerify(page, start, { scope: page.getByTestId("one-house-non-housing-use-start") });
  await fillDateAndVerify(page, end, { scope: page.getByTestId("one-house-non-housing-use-end") });
  await page.getByRole("button", { name: "다음" }).click(); // ② → ③
  await expect(page.getByText("③ 보유 주택·권리")).toBeVisible();
  const cta = page.getByTestId("one-house-judge-cta");
  await cta.scrollIntoViewIfNeeded();
  await cta.click();
  await expect(page.getByTestId("one-house-judgment-result")).toBeVisible();
}

test("[NHU-E2E-1] 점포 2015.6.~2023.1.(7.6년) — 통산 1.5년이라 과세(종전 취득일부터 센 9년은 비과세)", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoTransferStep(page, "2024-02-01");
  await declareAndJudge(page, { year: "2015", month: "06", day: "01" }, { year: "2023", month: "01", day: "01" });
  await expect(page.getByTestId("one-house-verdict")).not.toHaveText(/비과세/);
});

test("[NHU-E2E-2] 통산 비과세인데 2024.2.29. 이후 양도 — 확인 필요 고지", async ({ page }) => {
  test.setTimeout(90_000);
  await gotoTransferStep(page, "2025-01-01");
  await declareAndJudge(page, { year: "2020", month: "01", day: "01" }, { year: "2024", month: "01", day: "15" });
  await expect(page.getByTestId("one-house-verdict")).toHaveText(/비과세/);
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("집행기준 89-154-24");
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("확인이 필요합니다");
});
