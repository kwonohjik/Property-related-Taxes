/**
 * E2E — 2005.4.30. 전 상속 겸용주택: 두 시점 기준시가 합계가 같으면 §164⑧ 준용 가액을 직접 입력해 계산한다.
 * 계획서: docs/00-pm/mixed-163-9-direct-housing-price.plan.md · 짝 anchor: __tests__/calc/mixed-163-9-direct-housing-price.anchor.test.ts
 *
 * worktree 실행: E2E_PORT=3306 npx playwright test e2e/mixed-163-9-direct-housing-price.spec.ts
 */
import { test, expect } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const ASSET = {
  ...makeDefaultAsset(1), assetId: "mx1", assetKind: "housing", addressJibun: "서울특별시 용산구 보광동 1", isMixedUseHouse: true,
  acquisitionCause: "inheritance", acquisitionDate: "2005-04-09", inheritanceStartDate: "2005-04-09", decedentAcquisitionDate: "1990-01-01",
  actualSalePrice: "1500000000", residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
  mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedTransferHousingBuildingStdPrice: "100000000", mixedAcqLandPricePerSqm: "1400000", mixedAcqCommercialBuildingPrice: "50000000",
  mixedIsMetropolitanArea: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999",
  useEstimatedAcquisition: false, usePreHousingDisclosure: true, phdHousingType: "individual",
  phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
  phdLandPricePerSqmAtAcq: "1400000", phdLandPricePerSqmAtFirst: "1400000", phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "40000000",
  phdBuildingStdPriceAtTransfer: "100000000",
  // 취득일을 바꾸기 전에 넣은 공시가격이 남은 상태 — 준용 가액으로 쓰지 않고 빈 전용 칸으로 보낸다
  mixedAcqHousingPrice: "180000000",
};

test("오류 → 준용 가액 칸 → 입력 → 결과에 직접 입력 표시", async ({ page }) => {
  test.setTimeout(120_000);
  const formData = {
    ...createDefaultTransferFormData(), householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    assets: [ASSET], transferDate: "2024-03-01", filingDate: "2024-05-31", contractTotalPrice: "1500000000", householdHousingCount: "2",
    isOneHousehold: false, isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate(
    (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
    seedWithDeclaredRoster({ state: { formData, currentStep: 0, pendingMigration: false }, version: 0 }),
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });

  await page.getByRole("button", { name: "다음", exact: true }).click();
  await page.getByRole("button", { name: /§164⑧을 준용해야/ }).click();
  const input = page.getByLabel("취득당시 주택가액(§164⑧ 준용)");
  await expect(input).toBeFocused();

  await expect(input).toHaveValue("");

  // 절반보다 작은 값은 막는다
  await input.pressSequentially("99999999");
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await page.getByRole("button", { name: /최초공시 개별주택가격의 절반보다 작습니다/ }).click();
  await expect(input).toBeFocused();
  await input.press("ControlOrMeta+a");

  // 최초공시 가격을 그대로 넣으면 확인 안내가 뜬다
  await input.pressSequentially("200000000");
  await expect(page.getByTestId("mixed-phd-direct-same-as-first")).toBeVisible();
  await input.press("ControlOrMeta+a");
  await input.pressSequentially("197983501");
  await expect(page.getByTestId("mixed-phd-direct-same-as-first")).toBeHidden();
  await input.press("Tab");
  await expect(input).toHaveValue("197,983,501");

  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step, exact: true }).first().click();
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const r = await resp;
  expect(r.status(), await r.text()).toBe(200);
  const sent = r.request().postDataJSON().mixedUse;
  expect(sent.acquisitionStandardPrice.housingPrice).toBe(197_983_501);
  expect(sent.usePreHousingDisclosure).toBe(true);
  await expect(page.getByText("취득당시 주택가액 (§164⑧ 준용 · 직접 입력)").first()).toBeVisible();
  await expect(page.locator("body")).toContainText("289,942,851");
});
