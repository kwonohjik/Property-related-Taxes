/**
 * E2E: 교재(회계사 21 · 문제 15 «증여예시 (2)») 화면 출력 대조 — 「상증법」§42의3 · 「상증령」§32의3
 *
 * 사례: 자력 취득 불가 갑이 부친 재산 담보 차입 자금으로 비상장주식 취득(100,000,000) → 한국금융투자협회 등록(K-OTC) 1개월 전
 *   450,000,000원에 전부 양도. 등록일 현재 가액 500,000,000 · 통상적인 가치상승분 80,000,000 · 기여분 없음.
 * 해답: 사유발생 전 양도 → 양도일이 사유발생일(§42의3② 후단) → 재산가액 450,000,000 (등록일 500,000,000 아님)
 *   이익 450M − 100M − 80M = 270,000,000 · 기준금액 Min[(100M + 80M) × 30%, 3억] = 54,000,000 → 증여재산가액 270,000,000
 * 입력: «사유발생일 현재 재산가액» 칸에 양도가액(450,000,000), «사유발생일»에 양도일을 넣는다.
 * 날짜는 문제에 없어 예시값(취득 2023.3.15. · 양도 2026.2.15. · 증여일 = 양도일).
 * 엔진 anchor: __tests__/tax-engine/gift-deemed/value-increase-textbook-q15.anchor.test.ts
 */
import { test, expect } from "@playwright/test";

test("교재 문제15 — 사유 발생 전 양도: 양도일 가액 450,000,000 → 이익 270,000,000 · 기준금액 54,000,000 · 증여재산가액 270,000,000", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-value_increase").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await expect(dialog).toBeVisible();

  // 날짜 칸 순서: 증여일(0) · 취득일(1) · 사유발생일(2)
  const fillDate = async (idx: number, y: string, m: string, d: string) => {
    await dialog.getByPlaceholder("YYYY").nth(idx).fill(y);
    await dialog.getByPlaceholder("MM").nth(idx).fill(m);
    await dialog.getByPlaceholder("DD").nth(idx).fill(d);
  };
  await fillDate(0, "2026", "2", "15");
  await dialog.getByText("차입·담보차입 자금으로 취득").click(); // §42의3①3호
  await dialog.getByText("한국금융투자협회 등록 K-OTC").click(); // 시행령 §32의3①2호
  await dialog.getByRole("textbox", { name: "사유발생일 현재 재산가액" }).fill("450000000");
  await dialog.getByRole("textbox", { name: "취득가액" }).fill("100000000");
  await dialog.getByRole("textbox", { name: "통상적인 가치상승분" }).fill("80000000");
  await fillDate(1, "2023", "3", "15");
  await fillDate(2, "2026", "2", "15");

  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();

  await expect(page.getByTestId("deemed-result-value")).toContainText("270,000,000", { timeout: 15_000 });
  await expect(page.getByRole("row", { name: /사유발생일 현재 재산가액.*450,000,000/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /이익 \(재산가액.*270,000,000/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /기준금액.*54,000,000/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /증여재산가액\(§42의3.*270,000,000/ })).toBeVisible();

  const detail = page.getByTestId("deemed-vi-detail");
  await expect(detail).toContainText("차입·담보차입 자금 취득");
  await expect(detail).toContainText("한국금융투자협회 등록");
  await expect(detail).toContainText("2년 — 5년 이내");
});
