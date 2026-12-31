/**
 * 드문 특례 조합 — 판정 메뉴 화면 → 본문 → 결과 (2026-12-30 · 보고서 `one-house-exemption-2026-12-22` §6.3).
 *
 * 결론 규칙은 `one-house-rare-overlaps-2026-12-30.anchor.test.ts`가 고정한다. 여기서는 화면에서 고른 값으로 그 결론·사유가 보이는지만 본다.
 */
import { test, expect, type Page } from "@playwright/test";
import { gotoJudgmentHoldingsStep } from "./_helpers/judgment-seed";

const house = (id: string, acquisitionDate: string, over: Record<string, unknown> = {}) => ({
  id, region: "non_capital", acquisitionDate, officialPrice: "150000000", isInherited: false, isCoInherited: false, isLongTermRental: false,
  isApartment: false, isOfficetel: false, isUnsoldHousing: false, acquisitionOrigin: "general", ...over,
});
const right = (id: string, acquisitionDate: string, managementDisposalApprovalDate: string, memberOrigin: string, over: Record<string, unknown> = {}) => ({
  id, type: "redevelopment_right", region: "capital", acquisitionDate, managementDisposalApprovalDate, memberOrigin, ...over,
});

async function seed(page: Page, form: Record<string, unknown>, acquisitionDate: string) {
  await gotoJudgmentHoldingsStep(page, {
    contractTotalPrice: "800000000",
    wasRegulatedAtAcquisition: false,
    isRegulatedArea: false,
    assets: [{ assetKind: "housing", acquisitionDate, residenceInputMode: "direct", residencePeriodMonthsAsset: "36" }],
    ...form,
  });
}

async function judge(page: Page) {
  const response = page.waitForResponse((r) => r.url().includes("/api/calc/one-house-exemption") && r.request().method() === "POST");
  await page.getByTestId("one-house-judge-cta").click();
  expect((await response).ok()).toBe(true);
  await expect(page.getByTestId("one-house-judgment-result")).toBeVisible();
}

test("[RO-1] 대체주택 + 이농주택 + 완성된 재건축 주택 → 비과세 · 겹친 특례 표시(재산세제과-1470)", async ({ page }) => {
  await seed(page, {
    transferDate: "2024-06-15",
    houses: [
      house("A", "1999-04-15", { oneHouseRuralHouse: true, ruralHouseKind: "farm_exit", ruralOutsideCapitalEupMyeon: true, ruralOwnerResidenceYears: "10", ruralReturnedToFarmExitHouse: false }),
      house("B", "2001-08-15"),
    ],
    replacementHouseSpecial: true, replBusinessApprovalDate: "2016-07-15", replCompletionDate: "2021-11-15", replResidenceMonths: "36", replWillResideNewHouse: true,
  }, "2016-10-15");
  await judge(page);
  await expect(page.getByTestId("one-house-verdict")).toHaveText("비과세");
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("재개발·재건축 대체주택 특례");
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("농어촌주택 (2호 이농)");
});

test("[RO-2] 혼인 뒤 취득한 입주권 — 화면에서 「주택 1채만」을 골라도 과세 + 사유(0678)", async ({ page }) => {
  await seed(page, {
    transferDate: "2025-11-15", marriageDate: "2021-02-15", isFirstTransferredInMerge: true, houses: [],
    presaleRights: [right("B", "2021-08-15", "2020-08-15", "successor")],
  }, "2014-11-15");
  await expect(page.getByText("뒤에 취득한", { exact: true })).toBeVisible();
  await page.getByText("주택 1채만 갖고 있었다", { exact: true }).click();
  await judge(page);
  await expect(page.getByTestId("one-house-verdict")).toHaveText("과세");
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("사전-2018-법령해석재산-0678");
});

test("[RO-3] 상속받은 주택이 입주권으로 바뀐 세대 — 화면에서 「피상속인이 주택을 보유」를 켜도 비과세(1723)", async ({ page }) => {
  await seed(page, {
    transferDate: "2026-06-15", houses: [],
    presaleRights: [right("B", "2018-07-15", "2021-08-15", "original_house", {
      isInherited: true, inheritedDate: "2018-07-15", decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true,
    })],
  }, "2012-05-15");
  await page.getByText("피상속인이 상속개시 당시 주택을 보유").click();
  await expect(page.getByText(/상속받은 주택이 나중에 입주권으로 바뀐 경우에도 켜세요/)).toBeVisible();
  await judge(page);
  await expect(page.getByTestId("one-house-verdict")).toHaveText("비과세");
});

test("[RO-4] 일시적 2주택자와 입주권 보유자의 혼인 — 「주택 2채(일시적 2주택)」를 고르면 비과세(5519)", async ({ page }) => {
  await seed(page, {
    transferDate: "2024-06-15", marriageDate: "2023-03-15", isFirstTransferredInMerge: true,
    houses: [house("B", "2021-12-15", { mergeOrigin: "seller_side" })],
    presaleRights: [right("C", "2020-08-15", "2019-08-15", "successor")],
  }, "2017-04-15");
  await page.getByText("주택 2채(일시적 2주택)를 갖고 있었다", { exact: false }).first().click();
  await judge(page);
  await expect(page.getByTestId("one-house-verdict")).toHaveText("비과세");
  await expect(page.getByTestId("one-house-judgment-result")).toContainText("일시적 2주택");
});
