/**
 * 계획서 docs/02-design/features/owner-split-phd-gate-and-lthd-table1-display.plan.md — 교재 길음동 21-15 사례.
 *
 *   E1 (D-1) 건물만 본인 소유 + §164⑦ 3시점 환산 — 화면에 없는 「취득 당시 ㎡당 공시지가·기준시가 총액」 없이 1단계를 넘어 계산된다.
 *   E2 (D-2) 결과 명세서 — 2주택(표1 30%)인데 거주 26년이라 「표2 적용」으로 보유분·거주분을 반씩 나누던 줄이 표1 문구·거주분 0이다.
 *
 * worktree 실행: E2E_PORT=3119 npx playwright test e2e/owner-split-phd-lthd-table1.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

const asset = {
  ...makeDefaultAsset(1),
  assetKind: "housing",
  addressJibun: "서울특별시 성북구 길음동 21-15",
  acquisitionCause: "purchase",
  acquisitionDate: "1999-05-20",
  selfOwns: "building_only",
  hasSeperateLandAcquisitionDate: true,
  landAcquisitionDate: "1999-05-20",
  useEstimatedAcquisition: true,
  isAppraisalAcquisition: false,
  actualSalePrice: "1500000000",
  acquisitionArea: "350",
  transferArea: "350",
  standardPricePerSqmAtTransfer: "2548000",
  buildingStandardPriceAtTransfer: "10235000",
  usePreHousingDisclosure: true,
  phdHousingType: "individual",
  phdFirstDisclosureDate: "2005-04-30",
  phdFirstDisclosureHousingPrice: "430000000",
  phdLandPriceYearAtAcq: "1998",
  phdLandPricePerSqmAtAcq: "930000",
  phdBuildingStdPriceAtAcq: "6044400",
  phdLandPriceYearAtFirst: "2004",
  phdLandPricePerSqmAtFirst: "1470000",
  phdBuildingStdPriceAtFirst: "3220000",
  phdTransferHousingPrice: "690000000",
  phdLandPriceYearAtTransfer: "2025",
  phdLandPricePerSqmAtTransfer: "2548000",
  phdBuildingStdPriceAtTransfer: "10235000",
  residenceInputMode: "interval",
  residencePeriods: [{ moveInDate: "1999-05-20", moveOutDate: "2026-02-16" }],
};
const formData = {
  ...createDefaultTransferFormData(),
  assets: [asset],
  transferDate: "2026-02-16",
  filingDate: "2026-04-30",
  contractTotalPrice: "1500000000",
  isOneHousehold: true,
  householdHousingCount: "2",
  householdNoPresaleRightsConfirmed: true,
  houses: [{
    id: "house_apt_1", region: "capital", acquisitionOrigin: "general", acquisitionDate: "2021-02-16", officialPrice: "300000000",
    isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, acquisitionPrice: "",
    exclusiveArea: "", isUnsoldNewHouse: false, completionDate: "", isSpouseOwned: false, isCoInherited: false,
    decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true, isRankingDisqualifiedInheritedHouse: false,
  }],
};

async function open(page: Page) {
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [] }) }));
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), {
    state: { formData, currentStep: 0, pendingMigration: false },
    version: 0,
  });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  // hydration 전 클릭은 조용히 유실된다(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

test("E1·E2 길음동 — 건물만 본인 + 3시점 환산이 1단계를 넘어 계산되고, 명세서가 표1(거주분 0)이다", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const next = page.getByRole("button", { name: "다음", exact: true });

  // E1 — 1단계에서 숨은 칸 오류 없이 넘어간다
  await next.click();
  await expect(page.getByText("보유 상황 입력")).toBeVisible();
  await expect(page.getByText(/본인 소유분만 과세하므로 취득가액을 토지·건물로 나눠야/)).toHaveCount(0);
  await next.click();
  await next.click();

  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const body = resp.request().postDataJSON() as Record<string, unknown>;
  expect(body.selfOwns).toBe("building_only");
  expect(body.preHousingDisclosure).toBeTruthy();
  const result = ((await resp.json()) as { data: { result: { totalTax: number; longTermHoldingDeduction: number } } }).data.result;
  expect(result.totalTax).toBe(110_149);
  expect(result.longTermHoldingDeduction).toBe(1_786_686);

  // E2 — 명세서의 보유·거주 기간분 줄이 표1 문구다
  await expect(page.getByText("표1 적용 — 거주분 0 (거주 미충족 또는 일반 자산)").first()).toBeAttached();
  // 표2 문구는 2026-12-24 「1세대1주택 표2 적용」으로 바뀌었다 — 옛 문자열로 `toHaveCount(0)`을 두면 조용히 헛통과한다.
  await expect(page.getByText(/1세대1주택 (고가주택 )?표2 적용/)).toHaveCount(0);
});
