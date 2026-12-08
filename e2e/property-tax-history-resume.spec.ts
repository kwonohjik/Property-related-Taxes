/**
 * 재산세 이력 「편집」이 저장된 입력을 복원한다 (RO2612 history-restore-06)
 *
 * 종전 `resumeCalculationRecord`는 취득세·재산세·종부세에서 hydrate 없이 이동만 했다 —
 * 재산세 폼은 `useState(INITIAL_FORM)`이라 **빈 폼**이 열렸다. 이제 sessionStorage
 * (`propertyTaxResumeInput`)로 넘기고 폼이 마운트 때 1회 소비한다(증여·상속세와 같은 패턴).
 * vitest(`history-resume-acq-property-comprehensive.anchor.test.tsx`)가 세 세목을 다 보고,
 * 이 spec은 실제 브라우저에서 이력 카드 → 마법사 왕복을 본다.
 *
 * 셀렉터는 `property-tax-base-cap.spec.ts`(공시가격 textbox 이름)·
 * `one-house-judgment-history.spec.ts`(`resume-<id>` 카드 버튼·시드 방식)에서 검증된 것만 쓴다.
 */
import { test, expect } from "@playwright/test";
import { putCalculationRecord } from "./_helpers/history-seed";

test("[PTR-1] 재산세 이력 「편집」 → 재산세 마법사로 이동하며 공시가격·직전연도 공시가격 복원", async ({ page }) => {
  await page.goto("/history");
  await putCalculationRecord(page, propertyRecord());
  await page.reload();

  await page.getByTestId("resume-ptr-1").click();
  await expect(page).toHaveURL(/\/calc\/property-tax/);

  // 당해 공시가격(StandardPriceInput, name "금액 입력") · 직전연도 공시가격(CurrencyInput, "금액 입력 (원)" DOM 첫 번째)
  await expect(page.getByRole("textbox", { name: "금액 입력", exact: true })).toHaveValue("712,000,000");
  await expect(page.getByRole("textbox", { name: "금액 입력 (원)" }).first()).toHaveValue("512,000,000");
});

/** 재산세 이력 1건 — 저장 형태를 직접 세운다(폼 상태 그대로가 inputData다). 옛 이력처럼 일부 칸만 둔다. */
function propertyRecord() {
  return {
    id: "ptr-1",
    userId: "local-user",
    taxType: "property",
    title: "재산세 — 이력 복원 확인",
    inputData: {
      objectType: "housing",
      publishedPrice: "712000000",
      priorYearPublishedPrice: "512000000",
    },
    resultData: { totalTax: 1_234_560 },
    taxLawVersion: "2026-06-01",
    linkedCalculationId: null,
    clientId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}
