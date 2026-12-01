/**
 * E2E: 양도소득세 — 교재(회계사 10) 문제 01 물음 2 「이월과세」 화면 경로
 *
 * 사례: 2026.6.2. 배우자로부터 증여받은 토지(증여세 산출세액 10,000,000)를 2026.12.20. 900,000,000원에 양도.
 *   배우자는 2021.12.1. 250,000,000원에 취득 · 양도비 20,000,000 · 2026.11.30. 이혼 · 등기됨 · 자본적지출 없음.
 * 해답: 납세의무자 거주자 갑 — §97의2① 괄호가 «양도 당시 혼인관계가 소멸된 경우를 포함(사망 제외)»하므로 이혼해도 이월과세
 *   양도차익 900M − 250M − 20M − 증여세 10M = 620,000,000
 *   양도소득금액 620M − 장기보유특별공제 10%(증여자 취득일 기산 5년) 62M = 558,000,000
 *   양도소득과세표준 558M − 기본공제 2.5M = 555,500,000
 *   §97의2②3호 비교: 이월과세 적용 결정세액 197,370,000 > 미적용 88,750,000 → 이월과세 유지(시나리오 A 채택)
 *
 * 입력 경로: 양도세 마법사는 폼이 크므로 기존 이월과세 spec처럼 sessionStorage에 폼을 시드한 뒤
 *   단계 이동 → 계산하기 → 결과 화면(신고서 양식 표)을 검증한다. 엔진 anchor는
 *   __tests__/tax-engine/transfer-tax/carryover-spouse-divorce-textbook-q01.test.ts.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

const seed = {
  state: {
    formData: {
      assets: [
        {
          ...makeDefaultAsset(1),
          addressJibun: "서울 강남구 테스트동 1-1",
          assetKind: "land",
          acquisitionCause: "carryover_gift",
          acquisitionDate: "2026-06-02",
          transferExpense: "20000000", // 양도비 (자산 단위)
          carryover: {
            giftRegistryDate: "2026-06-02",
            donorAcquisitionDate: "2021-12-01",
            donorAcquisitionCause: "purchase",
            donorAcquisitionPrice: "250000000",
            useEstimatedAcquisition: false,
            estimationMode: "",
            giftTaxAmount: "10000000", // 증여세 산출세액 — 물음 1의 6/2 회차
            giftTaxCalculated: "",
            giftTaxBase: "",
            donorCapitalExpenditure: "0",
            giftDateValuation: "700000000",
            donorRelation: "spouse",
            donorDeceased: false,
            exclusionDeclared: {},
          },
        },
      ],
      transferDate: "2026-12-20",
      filingDate: "2027-02-28",
      contractTotalPrice: "900000000",
      householdHousingCount: "0",
      isOneHousehold: false,
      isRegulatedArea: false,
      wasRegulatedAtAcquisition: false,
      isUnregistered: false,
    },
    pendingMigration: false,
  },
  version: 0,
};

async function calc(page: Page) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  await page.evaluate(
    (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
    seed,
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  const res = page.waitForResponse(
    (r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST",
    { timeout: 60_000 },
  );
  for (const step of ["보유 상황", "감면·공제", "가산세"]) {
    await page.getByRole("button", { name: step }).first().click();
  }
  await page.getByRole("button", { name: /계산하기/ }).last().click();
  const r = await res;
  expect(r.status(), await r.text()).toBe(200);
}

/** 신고서 양식 본표(채택 시나리오 열)의 행 — 라벨로 시작하는 첫 행. */
const filingRow = (page: Page, label: string) =>
  page
    .locator('[data-print-id="form-table"] tr')
    .filter({ hasText: new RegExp(`^\\s*${label}\\s*[0-9-]`) })
    .first();

test("교재 회계사10 문제01 물음2 — 이혼한 배우자 증여 토지: 이월과세 → 양도차익 620M · 소득금액 558M · 과세표준 555.5M", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await calc(page);

  await expect(page.getByText("채택 시나리오: A (이월과세 적용)").first()).toBeVisible();

  await expect(filingRow(page, "양도가액")).toContainText("900,000,000");
  await expect(filingRow(page, "취득가액")).toContainText("250,000,000"); // 증여자 취득가액 승계
  await expect(filingRow(page, "필요경비")).toContainText("30,000,000"); // 양도비 20M + 증여세 상당액 10M
  await expect(filingRow(page, "전체 양도차익")).toContainText("620,000,000");
  await expect(filingRow(page, "장기보유특별공제")).toContainText("62,000,000"); // 증여자 취득일부터 5년 10%
  await expect(filingRow(page, "양도소득금액")).toContainText("558,000,000");
  await expect(filingRow(page, "기본공제")).toContainText("2,500,000");
  await expect(filingRow(page, "과세표준")).toContainText("555,500,000");
});
