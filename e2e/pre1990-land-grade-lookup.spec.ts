/**
 * E2E: §164④ 「토지등급 조회」 — 계획서 docs/02-design/features/pre1990-land-grade-lookup.plan.md §6 P3
 *
 * 서귀포시 호근동 628-2(전, 2,417㎡), 1988.12.3. 매매 취득. 등급 이력은 VWorld 실측(2026-12-20, 토지대장 등본과 일치)을
 * 라우트 응답 형태로 mock한다(e2e/CLAUDE.md §5 — 실호출 금지).
 * 기대값: 세 칸 135·130·130 → 47,460원/㎡ × 2,417㎡ = 취득시 기준시가 114,710,820원(2026-12-20 앱 결과 화면 실측).
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

const JIBUN = "제주특별자치도 서귀포시 호근동 628-2";
const HISTORY = [
  { changeDate: "1981-09-01", grade: 48 },
  { changeDate: "1984-07-01", grade: 112 },
  { changeDate: "1985-07-01", grade: 130 },
  { changeDate: "1990-01-01", grade: 135 },
  { changeDate: "1991-01-01", grade: 144 },
  { changeDate: "1992-01-01", grade: 152 },
  { changeDate: "1993-01-01", grade: 158 },
  { changeDate: "1994-01-01", grade: 164 },
  { changeDate: "1995-01-01", grade: 167 },
];

async function seed(page: Page, asset: Record<string, unknown>) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  await page.evaluate(
    (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
    {
      state: {
        formData: {
          assets: [asset], contractTotalPrice: "550000000", transferDate: "2026-02-16", filingDate: "2026-04-30",
          totalTransferExpense: "0", householdHousingCount: "1", isOneHousehold: true,
          isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false,
        },
        pendingMigration: false,
      },
      version: 0,
    },
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
}

const LAND = {
  ...makeDefaultAsset(1), assetKind: "land", inheritanceAssetKind: "land", landNature: "standalone", addressJibun: JIBUN,
  acquisitionArea: "2417", transferArea: "2417", areaScenario: "same", actualSalePrice: "550000000",
  acquisitionCause: "purchase", acquisitionDate: "1988-12-03", useEstimatedAcquisition: true, transferType: "regular",
  standardPricePerSqmAtTransfer: "222200", standardPriceAtTransfer: "537057400",
  pre1990Enabled: true, pre1990PricePerSqm_1990: "54000", pre1990GradeMode: "number",
  pre1990Grade_current: "", pre1990Grade_prev: "", pre1990Grade_atAcq: "",
};

test("LG-E1: 토지등급 조회 → 세 칸 135·130·130 → 취득시 기준시가 114,710,820", async ({ page }) => {
  test.setTimeout(240_000);
  await page.route("**/api/address/land-grade**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ pnu: "5013010400106280002", history: HISTORY, otherKinds: [] }) }),
  );
  await seed(page, LAND);
  await page.getByRole("button", { name: /3\s*취득/ }).first().click();

  const lookup = page.getByTestId("pre1990-grade-lookup");
  await lookup.getByRole("button", { name: "토지등급 조회" }).click();
  await expect(lookup).toContainText("1990.8.30. 현재 등급: 135등급 (1990-01-01 변동분)");

  const grade = (field: string) => page.locator(`[data-field="${field}"] input`).first();
  await expect(grade("pre1990Grade_current")).toHaveValue("135");
  await expect(grade("pre1990Grade_prev")).toHaveValue("130");
  await expect(grade("pre1990Grade_atAcq")).toHaveValue("130");
  // 취득시 기준시가 총액 칸(자동 환산 결과가 들어가는 입력칸)
  await expect(page.locator('[data-field="standardPriceAtAcq"]').getByRole("textbox", { name: "공시가격 총액 (원)" })).toHaveValue("114,710,820");
});
