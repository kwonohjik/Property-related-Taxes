/**
 * 2026.12.22. 공포 개정세법 「개정 미반영」 고지 — 양도일 배너 · 입력 카드 · 결과 · 이력 배지 (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * 조정대상지역 2주택. 2027-06-01 양도에는 뜨고, 대조군(2026-03-02 양도 — 중과 유예 기간)에는 뜨지 않는다.
 */
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { gotoTransferHoldingsStep } from "./_helpers/transfer-seed";
import { otherHouse } from "./_helpers/transfer-seed";

const BANNER = "2026.12.22. 공포 개정세법 중 다음 항목은 아직 계산에 반영되지 않았습니다";
const RELIEF = /^\[확인 필요\] .*2027년 양도분의 다주택 중과 가산율이 2주택 5%p·3주택 이상 10%p/;
const BADGE = "개정 전 기준 계산";

async function seed(page: Page, transferDate: string) {
  await gotoTransferHoldingsStep(page, {
    houses: [otherHouse("h2", "2016-03-01", { region: "capital", regionCode: "1168010100", officialPrice: "900000000", addressJibun: "서울특별시 강남구 역삼동 2" })],
    assetOver: { addressJibun: "서울특별시 강남구 역삼동 1", regionCode: "1168010100", acquisitionDate: "2014-01-01", actualSalePrice: "1000000000", fixedAcquisitionPrice: "500000000" },
    formOver: { transferDate, filingDate: transferDate, contractTotalPrice: "1000000000", isRegulatedArea: true },
  });
}

async function calculate(page: Page) {
  for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const response = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST");
  await page.getByRole("button", { name: /계산하기/ }).click();
  const res = await response;
  expect(res.ok()).toBe(true);
  return (await res.json()).data;
}

test("2027년 양도 — 배너·중과 카드·결과에 고지하고, 표지 없는 옛 이력에만 재계산 배지를 붙인다", async ({ page }) => {
  await seed(page, "2027-06-01");
  await expect(page.getByTestId(/^surcharge-relief-/)).toHaveCount(1);
  await page.getByRole("button", { name: "자산 목록" }).first().click();
  // 완화는 반영됐다 — 배너에는 매입임대아파트 특례(조특법 §97의11)만 남고 완화는 질문 안내가 뜬다
  await expect(page.getByText(`⚠️ ${BANNER}: 조정대상지역 매입임대아파트 특례`, { exact: true })).toBeVisible();
  await expect(page.getByText(/가산율 완화 대상일 수 있습니다/)).toBeVisible();
  await page.getByRole("button", { name: "보유 상황" }).first().click();

  const data = await calculate(page);
  expect(data.lawRevisionLevel).toBeGreaterThan(0);
  expect(data.result.calculatedTax).toBe(272_560_000);
  await expect(page.getByRole("listitem").filter({ hasText: RELIEF })).toHaveCount(1);
  expect(data.result.surchargeReliefReference.determinedTax).toBe(197_935_000);

  await page.goto("/history");
  await expect(page.getByText("양도소득세").first()).toBeVisible();
  await expect(page.getByText(BADGE)).toHaveCount(0);
  // 고지가 없던 때 저장한 이력을 흉내 낸다 — 표지만 지운다.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("KoreanTaxCalcLocal");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("calculations", "readwrite");
          const cursor = tx.objectStore("calculations").openCursor();
          cursor.onsuccess = () => {
            const c = cursor.result;
            if (!c) return;
            delete c.value.resultData.lawRevisionLevel;
            c.update(c.value);
            c.continue();
          };
          tx.oncomplete = () => { open.result.close(); resolve(); };
        };
      }),
  );
  await page.reload();
  await expect(page.getByText(BADGE).first()).toBeVisible();
});

test("완화 대상으로 답하면 국세·지방소득세 모두 완화 가산율로 계산한다", async ({ page }) => {
  await seed(page, "2027-06-01");
  await page.getByTestId(/^surcharge-relief-/).getByText("완화 대상입니다").click();
  const data = await calculate(page);
  expect(data.result.calculatedTax).toBe(197_935_000);
  expect(data.result.localIncomeTax).toBe(19_793_500); // 지방세법 §103의3⑪ — 2027년 +0.5%p
  await expect(page.getByRole("listitem").filter({ hasText: /완화 대상 주택이라고 답해/ })).toHaveCount(1);
});

test("2026-11-30 양도 — 완화 대상이고 2027년 이후 신고한다고 답해야 완화 가산율이다", async ({ page }) => {
  await seed(page, "2026-11-30");
  await page.getByTestId(/^surcharge-relief-/).getByText("완화 대상입니다").click();
  await page.getByTestId("filed-from-2027-form").getByText("예", { exact: true }).click();
  const data = await calculate(page);
  expect(data.result.calculatedTax).toBe(197_935_000);
  expect(data.result.localIncomeTax).toBe(19_793_500); // 지방세법 §103의3⑪ — 2027년 +0.5%p
  await expect(page.getByRole("listitem").filter({ hasText: /두 요건에 모두 해당한다고 답해/ })).toHaveCount(1);
});

test("대조군 — 2026-03-02 양도에는 고지가 없다", async ({ page }) => {
  await seed(page, "2026-03-02");
  await expect(page.getByTestId(/^surcharge-relief-/)).toHaveCount(0);
  const data = await calculate(page);
  expect(data.result.lawChangeNotices).toBeUndefined();
  await expect(page.getByText(/\[개정 미반영\]/)).toHaveCount(0);
});
