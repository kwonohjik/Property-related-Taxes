/**
 * E2E: 다필지 상속 토지 — 필지 방식 고정(평가액) · 1990.8.30. 전 필지의 「평가액 vs 영 §164④ 가액」 카드.
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md(V-7) · docs/00-pm/multi-parcel-inherit-estimated-method.plan.md
 *
 *   MPE-1. 상속 1988 · 「환산」으로 저장된 필지(새 필지 기본값) — 선택지 대신 고정 문구 · 라벨 「상속개시일 평가액」 · 카드 · 빈칸 안내.
 *          §164④ 4,777,600 입력 → 200 · 필지 취득가액 4,777,600(§164④ 채택) · 결과 필지 내역에 「← 큰 금액」
 *   MPE-2. 매매 — 선택지(「취득가액 산정 방식」) 그대로 · 고정 문구·카드 없음
 *   MPE-3. 다필지 — 자산 카드 「④ 자본적 지출, 필요경비」 칸 대신 「필지 카드마다 입력」 안내(계획서 parcel-asset-expense-hidden.plan.md)
 *   MPE-4. 이월과세(증여) + 다필지 — 토글 안 안내 · 다음 단계로 가면 ⑧ 차단 문구(계획서 parcel-carryover-gift.plan.md Q-1 a)
 *   MPE-5. 부담부증여 + 다필지 — 토글 안 안내 · 「다음」이면 ⑧ 차단 문구(계획서 companion-multi-parcel-support.plan.md Q-2 a)
 *   MPE-6. 가업상속공제(§97의2④) + 다필지 — 토글 안 안내 · 「다음」이면 ⑧ 차단 문구(계획서 companion-multi-parcel-support.plan.md §9)
 * 세액은 DB 세율에 따라 달라 단언하지 않는다(vitest anchor가 mock 세율로 고정 — 111,722,272).
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { rosterForDeclaredCount } from "./_helpers/roster-for-declared-count";

const PARCEL = {
  id: "p1", acquisitionDate: "1988-06-01", acquisitionMethod: "estimated", acquisitionPrice: "1000000", acquisitionArea: "100", transferArea: "100",
  standardPricePerSqmAtAcq: "50000", standardPricePerSqmAtTransfer: "2000000", expenses: "0", capitalExpenditure: "0", transferExpense: "0",
  useDayAfterReplotting: false, replottingConfirmDate: "", useExchangeLandReduction: false, entitlementArea: "", allocatedArea: "", priorLandArea: "",
  compensationPerSqm: "", compensationBasisStdPrice: "", areaScenario: "same",
};
const land = (over: Record<string, unknown> = {}) => ({
  ...makeDefaultAsset(1), assetId: "a", addressJibun: "서울 강남구 테스트동 1-1", assetKind: "land", acquisitionCause: "inheritance",
  acquisitionDate: "1988-06-01", inheritanceStartDate: "1988-06-01", decedentAcquisitionDate: "1980-01-01", actualSalePrice: "500,000,000",
  inheritanceValuationMethod: "supplementary", standardPriceAtTransfer: "400,000,000", acquisitionArea: "100", transferArea: "100",
  parcelMode: true, parcels: [PARCEL], ...over,
});

async function seed(page: Page, a: unknown) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  const formData = rosterForDeclaredCount({
    assets: [a], transferDate: "2023-02-16", filingDate: "2023-04-30", totalTransferExpense: "0", householdHousingCount: "0", isOneHousehold: false,
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    isUnregistered: false, contractTotalPrice: "500000000",
  });
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), { state: { formData, pendingMigration: false }, version: 0 });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  for (const n of [1, 2, 3] as const) await expandAssetSection(page, n);
}
const card = (page: Page) => page.locator('[data-asset-card-index="0"]');

test.describe("다필지 상속 토지 — 평가액 고정 · §163⑨ 단서 1호 카드", () => {
  test.setTimeout(240_000);

  test("MPE-1: 상속 1988 · 「환산」 저장 필지 — 고정 문구 · 카드 · §164④ 채택", async ({ page }) => {
    await seed(page, land());
    const c = card(page);
    await expect(c.getByTestId("parcel-0-method-fixed")).toBeVisible();
    await expect(c.getByText("취득가액 산정 방식", { exact: true })).toHaveCount(0);
    await expect(c.getByText("상속개시일 평가액 (원)")).toBeVisible();
    await expect(c.getByTestId("parcel-0-sec163-9")).toBeVisible();
    await expect(c.getByTestId("parcel-0-sec164-blank")).toBeVisible();
    await c.getByTestId("parcel-0-sec164-value").fill("4777600");
    await expect(c.getByTestId("parcel-0-sec164-blank")).toHaveCount(0);
    await c.getByTestId("parcel-0-sec163-9").screenshot({ path: "test-results/mpe-1-card.png" });

    const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
    for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
    await page.getByRole("button", { name: /계산하기/ }).last().click();
    const r = await res;
    const body = await r.text();
    expect(r.status(), body).toBe(200);
    const j = JSON.parse(body);
    const pd = (j.data?.result ?? j.data)?.parcelDetails?.[0];
    expect([pd?.acquisitionPrice, pd?.sec163_9Proviso1?.selected], body.slice(0, 400)).toEqual([4_777_600, "sec164"]);
    const sent = JSON.parse(r.request().postData() ?? "{}");
    expect([sent.parcels?.[0]?.acquisitionMethod, sent.parcels?.[0]?.inheritedSec164Value]).toEqual(["actual", 4_777_600]);

    await page.getByRole("button", { name: /필지 1/ }).first().click();
    await expect(page.locator("body")).toContainText("② 영 §164④ 가액 ← 큰 금액");
    await page.getByText("② 영 §164④ 가액 ← 큰 금액").locator("xpath=ancestor::table[1]").screenshot({ path: "test-results/mpe-1-result.png" });
  });

  test("MPE-2: 매매 — 선택지 그대로 · 고정 문구·카드 없음", async ({ page }) => {
    await seed(page, land({ acquisitionCause: "purchase", inheritanceStartDate: "", decedentAcquisitionDate: "" }));
    const c = card(page);
    // 자산 단위 「취득가액 산정 방식」(매매 블록)과 이름이 같다 — 필지 카드의 라벨(data-slot="label")로 한정한다.
    await expect(c.locator('label[data-slot="label"]', { hasText: /^취득가액 산정 방식$/ })).toHaveCount(1);
    await expect(c.getByText("환산취득가 (기준시가 비율)").first()).toBeVisible();
    await expect(c.getByTestId("parcel-0-method-fixed")).toHaveCount(0);
    await expect(c.getByTestId("parcel-0-sec163-9")).toHaveCount(0);
  });

  test("MPE-3: 다필지 — 자산 카드 ④ 필요경비 칸 대신 안내", async ({ page }) => {
    await seed(page, land({ acquisitionCause: "purchase", inheritanceStartDate: "", decedentAcquisitionDate: "", capitalExpenditure: "10,000,000" }));
    await expandAssetSection(page, 4);
    const sec4 = card(page).locator('[data-asset-section="4"]');
    await expect(sec4.getByTestId("parcel-asset-expense-notice")).toBeVisible();
    await expect(sec4.locator('[data-field="capitalExpenditure"]')).toHaveCount(0);
    await expect(sec4).toContainText("필지 카드에서 입력");
  });

  test("MPE-4: 이월과세 + 다필지 — 안내 · ⑧ 차단", async ({ page }) => {
    await seed(page, land({ acquisitionCause: "carryover_gift", acquisitionDate: "2015-01-01", inheritanceStartDate: "", decedentAcquisitionDate: "", parcels: [{ ...PARCEL, acquisitionDate: "2015-01-01", acquisitionMethod: "actual" }] }));
    const c = card(page);
    await expect(c.getByTestId("parcel-carryover-unsupported")).toBeVisible();
    await c.getByTestId("parcel-carryover-unsupported").screenshot({ path: "test-results/mpe-4-notice.png" });
    // 단계 목록 버튼은 막지 않고 「!」 표시만 한다 — 첫 단계의 「다음」이 ⑧ 오류를 띄운다.
    await page.getByRole("main").getByRole("button", { name: "다음" }).click();
    await expect(page.getByText("여러 필지로 나눠 계산하는 토지는 이월과세(증여) 취득을 지원하지 않습니다", { exact: false }).first()).toBeVisible();
  });

  test("MPE-5: 부담부증여 + 다필지 — 안내 · ⑧ 차단", async ({ page }) => {
    await seed(page, land({ acquisitionCause: "purchase", transferType: "burdened_gift", acquisitionDate: "2015-01-01", inheritanceStartDate: "", decedentAcquisitionDate: "", parcels: [{ ...PARCEL, acquisitionDate: "2015-01-01", acquisitionMethod: "actual" }] }));
    const notice = card(page).getByTestId("parcel-burdened-gift-unsupported");
    await expect(notice).toBeVisible();
    await notice.screenshot({ path: "test-results/mpe-5-notice.png" });
    const message = page.getByText("여러 필지로 나눠 계산하는 토지는 부담부증여를 지원하지 않습니다", { exact: false });
    await expect(message).toHaveCount(1);
    await page.getByRole("main").getByRole("button", { name: "다음" }).click();
    await expect(message.nth(1)).toBeVisible(); // 안내 카드 말고 ⑧ 오류가 하나 더
  });

  test("MPE-6: 가업상속공제 + 다필지 — 안내 · ⑧ 차단", async ({ page }) => {
    await seed(page, land({
      acquisitionDate: "2015-01-01", inheritanceStartDate: "2015-01-01", decedentAcquisitionDate: "2000-01-01", parcels: [{ ...PARCEL, acquisitionDate: "2015-01-01", acquisitionMethod: "actual" }],
      familyBusinessInheritance: { decedentAcquisitionPrice: 100_000_000, inheritanceMarketValue: 300_000_000, fbDeductionAppliedRate: 0.5, inheritanceDate: "2015-01-01" },
    }));
    const notice = card(page).getByTestId("parcel-family-business-unsupported");
    await expect(notice).toBeVisible();
    await notice.screenshot({ path: "test-results/mpe-6-notice.png" });
    const message = page.getByText("여러 필지로 나눠 계산하는 토지는 가업상속공제 의제 취득가액", { exact: false });
    await expect(message).toHaveCount(1);
    await page.getByRole("main").getByRole("button", { name: "다음" }).click();
    await expect(message.nth(1)).toBeVisible(); // 안내 카드 말고 ⑧ 오류가 하나 더
  });
});
