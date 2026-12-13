/**
 * E2E: 분양전환 임대기간 대안은 다·바목에만 있다 — 유형을 바꿔도 남는 「분양전환 해당」 값이 라·자목 기간요건을 면제하지 않는다
 * (소령 §167의3①2호 · #4279). 계산기 「보유 상황」 양도 주택 장기임대 선언.
 *
 * | # | 내용 |
 * |---|---|
 * | C-1 | 바목 + 분양전환 → 임대 1년이어도 3주택 중과배제(대조군) |
 * | C-2 | 같은 입력에서 화면으로 자목 선택 → 요청 body에 분양전환 값이 남아 가도 3주택 중과 |
 *
 * 실행: E2E_PORT=<워크트리 포트> npx playwright test e2e/surcharge-rental-converted-sale-da-ba-only.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";

const GANGNAM = "1168010100";

/** 바목(장기일반 건설임대 10년) · 2025-06-10 등록·임대 개시(임대 1년) · 분양전환 해당 체크 */
const RENTAL = {
  isLongTermRental: true,
  isApartment: false,
  isRegisteredRental: true,
  rentalType: "F",
  businessRegistrationDate: "2025-06-10",
  rentalRegistrationDate: "2025-06-10",
  rentalRegisteredDate: "2025-06-10",
  rentalStartDate: "2025-06-10",
  rentalStartOfficialPrice: "300000000",
  hasMinimum2Units: true,
  rentalLandArea: "100",
  rentalTotalFloorArea: "80",
  rentIncreaseUnder5Pct: true,
  isConvertedToSale: true,
  isExcluded918Rule: false,
  hasContractDepositProof: false,
};

const general = (id: string) => ({
  id,
  region: "capital",
  regionCode: GANGNAM,
  acquisitionOrigin: "general",
  acquisitionDate: "2014-01-01",
  officialPrice: "300000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
});

function seed(o: { houses: object[]; sellingRental?: object; count: string }) {
  return {
    state: {
      formData: {
        householdNoPresaleRightsConfirmed: true,
        assets: [
          {
            ...makeDefaultAsset(1),
            ...DIRECT_RESIDENCE,
            addressJibun: "서울 강남구 테스트동 1-1",
            assetKind: "housing",
            acquisitionCause: "purchase",
            acquisitionDate: "2014-06-01",
            fixedAcquisitionPrice: "500,000,000",
            regionCode: GANGNAM,
            residencePeriodMonthsAsset: "0",
          },
        ],
        transferDate: "2026-08-01",
        contractTotalPrice: "1,500,000,000",
        householdHousingCount: o.count,
        isOneHousehold: true,
        isRegulatedArea: true,
        wasRegulatedAtAcquisition: false,
        residencePeriodMonths: "0",
        houses: o.houses,
        ...(o.sellingRental ? { sellingHouseExclusion: { longTermRental: o.sellingRental } } : {}),
      },
      pendingMigration: false,
    },
    version: 0,
  };
}

async function open(page: Page, s: object) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((v) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(v)), s);
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.getByRole("button", { name: "보유 상황" }).first().click();
}

async function calculate(page: Page) {
  for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const rp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await rp;
  const errText = resp.ok() ? "" : (await resp.text()).slice(0, 600);
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()} ${errText}`).toBe(true);
  const sent = resp.request().postDataJSON() as { houses?: Record<string, unknown>[] };
  const body = (await resp.json()) as {
    data: { result: { totalTax: number; multiHouseSurchargeEvaluation: { surchargeType: string; warnings: string[] } } };
  };
  return {
    row: sent.houses?.find((h) => h.id === "h2"),
    selling: sent.houses?.find((h) => h.id === "selling"),
    result: body.data.result,
  };
}

const sellingSeed = () => seed({ houses: [general("h2"), general("h3")], sellingRental: RENTAL, count: "3" });

test.describe("분양전환 임대기간 대안 — 다·바목 한정", () => {
  test("[C-1] 바목 + 분양전환 → 임대 1년이어도 중과배제(대조군)", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, sellingSeed());
    const { selling, result } = await calculate(page);
    expect(selling).toMatchObject({ rentalType: "F", isConvertedToSale: true });
    expect(result.multiHouseSurchargeEvaluation.surchargeType).toBe("none");
  });

  test("[C-2] 화면에서 자목으로 바꾸면 남은 분양전환 값이 기간요건을 면제하지 않는다 → 3주택 중과", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, sellingSeed());
    await page.getByText("자. 단기건설임대(6년, 2025~)").first().click();
    const { selling, result } = await calculate(page);
    expect(selling).toMatchObject({ rentalType: "I", isConvertedToSale: true });
    expect(result.multiHouseSurchargeEvaluation.surchargeType).toBe("multi_house_3plus");
  });
});
