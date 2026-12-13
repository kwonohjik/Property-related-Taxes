/**
 * 집행기준 104-0-9 — 「재개발/재건축 APT」 자산 종류의 상가 출자 원조합원 질문 E2E.
 *
 * 규칙·route 결론은 vitest anchor(`__tests__/calc/crisis-origin-shop-redev-route.anchor.test.ts` ·
 * `__tests__/components/redev-original-member-shop-toggle.anchor.test.tsx`)가 고정한다.
 * 여기서 보는 것은 **화면 → 요청 본문**이다 —
 *   · 토지만 출자한 원조합원 완공APT일 때만 토글이 뜬다(주택 출자는 안 뜬다)
 *   · 토글을 켜면 요청 본문의 양도 행(`houses[id=selling]`)에 `originalMemberNonHouse`와 재개발 카드의 인가일이 실린다
 *
 * worktree 실행: E2E_PORT=3xxx npx playwright test e2e/crisis-origin-shop-redev-apt.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { otherHouse } from "./_helpers/transfer-seed";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const TOGGLE = "재건축으로 출자한 토지가 상가였습니다 (원조합원)";

/** 토지만 출자한 원조합원 완공APT — 준공 2011-06-01(창 안) · 인가 2008-05-01 · 양도 2026-06-01 · 조정대상지역 · 명부 2채 */
async function gotoRedevHoldings(page: Page, assetOver: Record<string, unknown> = {}) {
  const seed = {
    state: {
      formData: {
        assets: [
          {
            ...makeDefaultAsset(1),
            ...DIRECT_RESIDENCE,
            assetKind: "redevelopment_apt",
            acquisitionCause: "purchase",
            acquisitionDate: "2005-01-01",
            fixedAcquisitionPrice: "",
            actualSalePrice: "900000000",
            addressJibun: "서울특별시 강남구 역삼동 1-1",
            redevSubject: "apt",
            redevApprovalDate: "2008-05-01",
            redevApprovalLawBasis: "urban_renovation_art_74",
            redevOriginalAssetType: "land",
            redevCompletionDate: "2011-06-01",
            redevSettlementDirection: "pay",
            redevSettlementAmount: "100000000",
            redevRightsValue: "900000000",
            redevIsSuccessorMember: "no",
            redevActualAcquisitionPrice: "400000000",
            ...assetOver,
          },
        ],
        transferDate: "2026-06-01",
        filingDate: "2026-08-31",
        contractTotalPrice: "900000000",
        householdHousingCount: "3",
        householdNoOtherHousesConfirmed: false,
        householdNoPresaleRightsConfirmed: true,
        isOneHousehold: true,
        isRegulatedArea: true,
        wasRegulatedAtAcquisition: false,
        houses: [otherHouse("a", "2003-01-01", { region: "capital" }), otherHouse("b", "2004-01-01", { region: "capital" })],
      },
      pendingMigration: false,
    },
    version: 0,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), seedWithDeclaredRoster(seed));
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.getByRole("button", { name: "보유 상황" }).first().click();
}

test.describe("104-0-9 × 재개발/재건축 APT — 상가 출자 원조합원 질문", () => {
  test("토지 출자 원조합원 완공APT — 토글이 뜨고 켜면 요청 본문 양도 행에 표지와 인가일이 실린다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoRedevHoldings(page);
    const toggle = page.getByRole("switch", { name: TOGGLE });
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("redev-shop-approval-note")).toContainText("2008-05-01");

    for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
    const req = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST", { timeout: 60_000 });
    await page.getByRole("button", { name: /계산하기/ }).click();
    const body = (await req).postDataJSON() as { houses?: Array<Record<string, unknown>> };
    const selling = body.houses?.find((h) => h.id === "selling");
    expect(selling?.originalMemberNonHouse).toBe(true);
    expect(selling?.originalMemberApprovalDate).toBe("2008-05-01");
  });

  test("대조군 — 토글을 켜지 않으면 요청 본문 양도 행에 표지가 없다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoRedevHoldings(page);
    await expect(page.getByRole("switch", { name: TOGGLE })).toHaveAttribute("aria-checked", "false");
    for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
    const req = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST", { timeout: 60_000 });
    await page.getByRole("button", { name: /계산하기/ }).click();
    const body = (await req).postDataJSON() as { houses?: Array<Record<string, unknown>> };
    const selling = body.houses?.find((h) => h.id === "selling");
    expect(selling).toBeDefined();
    expect(selling?.originalMemberNonHouse).toBeUndefined();
  });

  test("주택을 출자한 원조합원이면 토글이 뜨지 않는다", async ({ page }) => {
    await gotoRedevHoldings(page, { redevOriginalAssetType: "housing" });
    await expect(page.getByText("① 현재 보유 주택").or(page.getByText("보유 주택")).first()).toBeVisible();
    await expect(page.getByRole("switch", { name: TOGGLE })).toHaveCount(0);
  });
});
