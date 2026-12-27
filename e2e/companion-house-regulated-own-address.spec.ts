/**
 * 함께 양도 컴패니언 주택 — 자기 소재지로 조정대상지역을 판정해 보낸다(주 자산 값 복사 금지).
 * 계획서 `docs/00-pm/regulated-companion-house-address.plan.md` (Q-1 b). 유닛: `__tests__/calc/companion-house-regulated-own-address.anchor.test.ts`.
 *
 * 비1세대 · 주 자산 포항(비규제) + 컴패니언 마포(규제) — 같은 날 양도 차단이 막지 못하던 경우. 종전에는 컴패니언도 일반 누진(175,740,000)이었다.
 * SR1225-79(Q-40) — 이제 묶인 주택 중 하나라도 조정대상지역이면 ⑧이 막는다. 자기 소재지 값 전송(④)은 유닛 B-5가 본다.
 */
import { test, expect } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

const house = (n: number, addr: string) => ({
  ...makeDefaultAsset(n),
  assetKind: "housing",
  acquisitionCause: "purchase",
  acquisitionDate: "2018-06-01",
  fixedAcquisitionPrice: "300000000",
  actualSalePrice: "900000000",
  standardPriceAtTransfer: "500000000",
  addressJibun: addr,
  regionCode: "",
  residenceInputMode: "direct",
  residencePeriodMonthsAsset: "0",
  buildingFootprintArea: "100",
  appurtenantLandZone: "metropolitan_residential",
  isUrbanArea: true,
});

test("[RC-1] ★ SR1225-79 비1세대 · 주 자산 포항 + 컴패니언 마포 → 같은 날 함께 양도 차단(계산 요청을 보내지 않는다)", async ({ page }) => {
  test.setTimeout(150_000);
  const seed = {
    state: {
      formData: {
        assets: [house(1, "경상북도 포항시 북구 테스트동 1"), house(2, "서울특별시 마포구 테스트동 1-1")],
        transferDate: "2026-06-01",
        contractTotalPrice: "1800000000",
        isOneHousehold: false,
        householdHousingCount: "2",
        householdNoOtherHousesConfirmed: true,
        householdNoPresaleRightsConfirmed: true,
        residencePeriodMonths: "0",
        houses: [],
        presaleRights: [],
      },
      pendingMigration: false,
    },
    version: 0,
  };
  let posted = false;
  page.on("request", (r) => {
    if (r.url().includes("/api/calc/transfer") && r.method() === "POST") posted = true;
  });
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), seedWithDeclaredRoster(seed));
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  await page.getByRole("button", { name: /계산하기/ }).last().click();
  await expect(page.getByText(/같은 날 양도하는 주택이 2채 함께양도로 묶여 있습니다/).first()).toBeVisible({ timeout: 20_000 });
  expect(posted).toBe(false);
});
