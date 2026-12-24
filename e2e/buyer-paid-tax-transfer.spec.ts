/**
 * E2E: 매수자 부담 양도소득세 합산 — 화면 입력 → 요청 본문 → 결과 → 이력 → 다시 열기
 * 계획서 `docs/00-pm/transfer-buyer-paid-tax.plan.md` · 교재: 분양권 5억 양도(2026.2.16.) · 2.3억 납입.
 *
 * ④⑬⑫⑭는 TypeScript가 못 잡는다 — 한 곳만 빠져도 매매대금만으로 계산되어 세액이 크게 적게 나온다.
 * 이력을 다시 열었을 때 양도가액 칸이 매매대금 그대로여야 한다(합산액이 들어가면 두 번 더해진다).
 *
 * 실행: E2E_PORT=3317 npx playwright test e2e/buyer-paid-tax-transfer.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";

const SEED = {
  state: {
    formData: {
      assets: [
        {
          ...makeDefaultAsset(1),
          addressJibun: "서울 강동구 테스트동 1-1",
          regionCode: "1174010100",
          assetKind: "presale_right",
          acquisitionCause: "purchase",
          acquisitionDate: "2025-08-07",
          actualSalePrice: "500000000",
          fixedAcquisitionPrice: "230000000",
        },
      ],
      transferDate: "2026-02-16",
      filingDate: "2026-04-30",
      contractTotalPrice: "500000000",
      totalTransferExpense: "0",
      householdHousingCount: "0",
      isOneHousehold: false,
      householdNoOtherHousesConfirmed: true,
      householdNoPresaleRightsConfirmed: true,
      isRegulatedArea: false,
      wasRegulatedAtAcquisition: false,
      isUnregistered: false,
    },
    pendingMigration: false,
  },
  version: 0,
};

async function waitHydrated(page: Page) {
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('input[aria-label="연도"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

/** 다음 계산의 요청 본문·응답 */
async function calculate(page: Page) {
  const isCalc = (url: string) => url.endsWith("/api/calc/transfer");
  const reqP = page.waitForRequest((r) => isCalc(r.url()) && r.method() === "POST", { timeout: 60_000 });
  const resP = page.waitForResponse((r) => isCalc(r.url()) && r.request().method() === "POST", { timeout: 60_000 });
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  await page.getByRole("button", { name: /계산하기/ }).last().click();
  const [req, res] = [await reqP, await resP];
  expect(res.status(), await res.text()).toBe(200);
  const json = (await res.json()) as { data: { result: Record<string, unknown> } };
  return { body: req.postDataJSON() as Record<string, unknown>, result: json.data.result };
}

test("교재 — 켜고 계산하면 부담세액 895,543,478 · 이력에서 다시 열어도 매매대금 5억", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), SEED);
  await page.reload();
  await waitHydrated(page);
  await expandAssetSection(page, 2);

  const section = page.getByTestId("buyer-paid-tax-section");
  await section.getByRole("switch").click();
  // 미응답이면 다음 단계로 못 간다
  await expect(section.getByTestId("buyer-paid-tax-scope")).toBeVisible();
  await section.getByRole("radio", { name: /딸린 세금 전부/ }).click();

  const { body, result } = await calculate(page);
  expect(body).toMatchObject({ transferPrice: 500_000_000, buyerPaysTransferTax: true, buyerPaidTaxScope: "with_surtaxes" });
  expect(result).toMatchObject({ determinedTax: 814_130_434, localIncomeTax: 81_413_043, totalTax: 895_543_477 });

  await expect(page.getByTestId("buyer-paid-tax-formula")).toHaveText("양도가액 1,395,543,478 = 매매대금 500,000,000 + 매수자 부담세액 895,543,478");
  const row = (label: string) =>
    page.locator('[data-print-id="form-table"] tr').filter({ hasText: new RegExp(`^\\s*${label}\\s*[0-9-]`) }).first();
  await expect(row("양도가액")).toContainText("1,395,543,478");
  await expect(row("취득가액")).toContainText("230,000,000");
  await expect(page.getByRole("button", { name: "동일연도 다른 양도건" })).toHaveCount(0);
  await expect(page.getByTestId("buyer-paid-tax-multi-note")).toBeVisible();

  // 이력 → 다시 열기: 토글·선택이 남고 양도가액 칸은 매매대금이다
  await page.goto("/history");
  const resume = page.locator('[data-testid^="resume-"]').first();
  await expect(resume).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-testid^="aggregate-"]')).toHaveCount(0);
  await resume.click();
  await page.waitForURL(/\/calc\/transfer-tax/);
  await waitHydrated(page);
  await expandAssetSection(page, 2);
  await expect(section.getByRole("switch")).toBeChecked();
  await expect(section.getByRole("radio", { name: /딸린 세금 전부/ })).toBeChecked();
  const again = await calculate(page);
  expect(again.body.transferPrice).toBe(500_000_000);
  expect(again.result.totalTax).toBe(895_543_477);
});
