/**
 * 집행기준 104-0-9 — 「주택」 자산 종류의 상가·토지 출자 원조합원 질문 E2E (재개발/재건축 APT 경로는 `crisis-origin-shop-redev-apt.spec.ts`).
 *
 * 규칙·route 결론은 vitest anchor(`__tests__/calc/crisis-origin-*`)가 고정한다. 여기서 보는 것은 **화면 → 요청 본문**이다 —
 *   · 계산기: 「취득 경위」 라디오의 세 번째 선택지를 고르면 인가일 칸이 열리고, 요청 본문 양도 행에 `originalMemberNonHouse`와 인가일이 실린다
 *   · 일반 취득(대조군): 양도 행에 표지가 없다
 *   · 1주택 판정 메뉴: 위기 취득 특례가 판정에 닿지 않아 이 선택지를 열지 않는다(다른 갈래는 그대로)
 *
 * worktree 실행: E2E_PORT=3xxx npx playwright test e2e/crisis-origin-shop-housing.spec.ts
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { gotoJudgmentHoldingsStep } from "./_helpers/judgment-seed";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { gotoTransferHoldingsStep, otherHouse } from "./_helpers/transfer-seed";
import { fillDateAndVerify } from "./_helpers/tax-flow";

/** 위기 취득 창 안(2011-06-01) 취득 · 서울 조정대상지역 · 명부 2채 · 양도 2026-06-01 */
function gotoCalcHoldings(page: Parameters<typeof gotoTransferHoldingsStep>[0]) {
  return gotoTransferHoldingsStep(page, {
    houses: [otherHouse("a", "2003-01-01", { region: "capital" }), otherHouse("b", "2004-01-01", { region: "capital" })],
    assetOver: {
      addressJibun: "서울특별시 강남구 역삼동 1-1",
      regionCode: "1168010100",
      acquisitionDate: "2011-06-01",
      actualSalePrice: "900000000",
      fixedAcquisitionPrice: "300000000",
    },
    formOver: { transferDate: "2026-06-01", filingDate: "2026-08-31", contractTotalPrice: "900000000", isRegulatedArea: true },
  });
}

async function calcAndReadSellingRow(page: Parameters<typeof gotoTransferHoldingsStep>[0]) {
  for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const req = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const body = (await req).postDataJSON() as { houses?: Array<Record<string, unknown>> };
  return body.houses?.find((h) => h.id === "selling");
}

test.describe("104-0-9 × 주택 — 상가·토지 출자 원조합원 취득 경위", () => {
  test("계산기 — 세 번째 선택지를 고르고 인가일을 넣으면 요청 본문 양도 행에 표지와 인가일이 실린다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoCalcHoldings(page);
    const group = page.getByTestId("selling-house-origin");
    await expect(group).toBeVisible();
    await group.getByTestId("selling-house-origin-original_member_non_house").click();
    const dateField = page.getByTestId("selling-house-approval-date");
    await expect(dateField).toBeVisible();
    await fillDateAndVerify(page, { year: "2008", month: "5", day: "1" }, { scope: dateField });

    const selling = await calcAndReadSellingRow(page);
    expect(selling?.originalMemberNonHouse).toBe(true);
    expect(selling?.originalMemberApprovalDate).toBe("2008-05-01");
  });

  test("계산기 — 인가일을 비워 두어도(모름) 표지는 실리고 인가일은 없다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoCalcHoldings(page);
    await page.getByTestId("selling-house-origin").getByTestId("selling-house-origin-original_member_non_house").click();
    await expect(page.getByTestId("selling-house-approval-date")).toBeVisible();

    const selling = await calcAndReadSellingRow(page);
    expect(selling?.originalMemberNonHouse).toBe(true);
    expect(selling?.originalMemberApprovalDate).toBeUndefined();
  });

  test("대조군 — 일반 취득이면 양도 행에 표지가 없다", async ({ page }) => {
    test.setTimeout(120_000);
    await gotoCalcHoldings(page);
    await expect(page.getByTestId("selling-house-origin")).toBeVisible();
    const selling = await calcAndReadSellingRow(page);
    expect(selling).toBeDefined();
    expect(selling?.originalMemberNonHouse).toBeUndefined();
  });

  test("1주택 판정 메뉴 — 다른 갈래는 열리고 상가·토지 출자 선택지는 열리지 않는다", async ({ page }) => {
    const sellingAsset = {
      ...makeDefaultAsset(1),
      ...DIRECT_RESIDENCE,
      addressJibun: "서울 강남구 테스트동 1-1",
      assetKind: "housing",
      acquisitionCause: "purchase",
      acquisitionDate: "2023-03-15",
      fixedAcquisitionPrice: "300000000",
      transferPrice: "800000000",
    };
    await gotoJudgmentHoldingsStep(page, {
      transferDate: "2025-06-15",
      isOneHousehold: true,
      contractTotalPrice: "800000000",
      temporaryTwoHouseSpecial: true,
      newHouseAcquisitionDate: "2024-06-15",
      assets: [sellingAsset],
    });
    const group = page.getByTestId("selling-house-origin");
    await expect(group).toBeVisible();
    await expect(group.getByTestId("selling-house-origin-original_member_house")).toBeVisible();
    await expect(group.getByTestId("selling-house-origin-original_member_non_house")).toHaveCount(0);
  });
});
