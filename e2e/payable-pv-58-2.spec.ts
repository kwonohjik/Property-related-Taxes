/**
 * E2E: 입회금·보증금 등 채무가액 현가할인 (상증령 §58② 2010.2.18.~ · 상증칙 §18의2②1호·§18의3)
 * 계획서: docs/02-design/features/liability-present-value-58-2.plan.md §7
 *
 *   G4-E1 부채 행 「현재가치 할인」 → 장기 현가할인 3억 2031-12-20 → 평가액 칸 150,074,690 읽기 전용
 *   G4-E2 시설물이용권 5년 간주 1억(장부 1억) → 68,058,320 · 부채 차액 △31,941,680 · 산출근거 카드
 *   G4-E3 증여일 2009-12-31 → 두 현가 옵션 비활성 + 시행 전 안내 (상속세 계산은 2016.1.1. 이후만이라 증여 마법사)
 *   G4-E4 상속 마법사 계산 — `/api/calc/inheritance` 요청 본문에 신규 키(valuationMethod·payablePrincipal)가 실리고
 *         응답 200 · 서버 평가액 690,670,000(신규 키가 엔진까지 도달) · 결과 별지 제4쪽 부채 행 평가액 68,058,320
 *         입력은 교재 영업권 사례(inheritance-unlisted-goodwill-textbook.spec.ts)와 같은 최소 정식평가.
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir, calcAndWaitResult, closeStockModal, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

async function openLiabilityRow(
  page: Page,
  date: { year: string; month: string; day: string },
  wizard: "inheritance" | "gift" = "inheritance",
) {
  await page.goto(`/calc/${wizard}-tax`);
  await fillDateAndVerify(page, date);
  if (wizard === "inheritance") await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();
  const toggle = page.locator('[data-variant="card"]').filter({ hasText: "행 단위 입력 모드" }).getByRole("switch");
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  await expect(page.getByPlaceholder("계정과목")).toHaveCount(2); // 자산 1 · 부채 1
  await page.getByPlaceholder("계정과목").nth(1).fill("회원입회금");
  const book = page.getByLabel("장부", { exact: true }).nth(1);
  await book.fill("100000000");
  await book.press("Tab");
  const launcher = page.locator('[data-testid^="payable-pv-open-"]').first();
  const rowId = (await launcher.getAttribute("data-testid"))!.replace("payable-pv-open-", "");
  await launcher.click();
  const dialog = page.getByTestId(`payable-pv-dialog-${rowId}`);
  await expect(dialog).toBeVisible();
  return { dialog, rowId };
}

test.describe("채무 현가할인 §58②", () => {
  test("G4-E1 장기 현가할인 3억 n=9 → 150,074,690 읽기 전용", async ({ page }) => {
    test.setTimeout(120_000);
    const { dialog, rowId } = await openLiabilityRow(page, { year: "2022", month: "12", day: "20" });
    await dialog.getByTestId(`payable-method-${rowId}-pv_schedule`).check({ force: true });
    await dialog.getByTestId("payable-row-add").click();
    const row = dialog.getByTestId("payable-row-0");
    await row.getByLabel("연도").first().fill("2031");
    await row.getByLabel("월").first().fill("12");
    await row.getByLabel("일").first().fill("20");
    await dialog.getByTestId("payable-row-0-amount").fill("300000000");
    await expect(dialog.getByTestId(`payable-value-${rowId}`)).toContainText("150,074,690");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId(`payable-derived-${rowId}`)).toHaveText("150,074,690");
  });

  test("G4-E2 시설물이용권 5년 간주 1억 → 68,058,320 · 차액 △31,941,680", async ({ page }) => {
    test.setTimeout(120_000);
    const { dialog, rowId } = await openLiabilityRow(page, { year: "2022", month: "12", day: "20" });
    await dialog.getByTestId(`payable-method-${rowId}-deemed_5y`).check({ force: true });
    await dialog.getByTestId(`payable-principal-${rowId}`).fill("100000000");
    await expect(dialog.getByTestId(`payable-value-${rowId}`)).toContainText("68,058,320");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId(`payable-derived-${rowId}`)).toHaveText("68,058,320");
    await expect(page.getByTestId("payable-pv-breakdown-card")).toContainText("상환기간을 5년으로 봅니다");
    await expect(page.getByText("△31,941,680").first()).toBeVisible();
    // ② 부채 합계도 행 차액과 같은 △ 표기
    await expect(page.getByTestId("valuation-delta-liability-total")).toHaveText("△31,941,680");
  });

  test("G4-E3 2009-12-31 증여 → 현가 옵션 비활성", async ({ page }) => {
    test.setTimeout(120_000);
    const { dialog, rowId } = await openLiabilityRow(page, { year: "2009", month: "12", day: "31" }, "gift");
    await expect(dialog.getByTestId(`payable-method-${rowId}-pv_schedule`)).toBeDisabled();
    await expect(dialog.getByTestId(`payable-method-${rowId}-deemed_5y`)).toBeDisabled();
    await expect(dialog.getByText(/2010\.2\.17\. 이전 상속·증여분/).first()).toBeVisible();
  });

  test("G4-E4 상속 마법사 계산 — 요청 본문 신규 키 · 200 · 별지 4쪽 68,058,320", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/calc/inheritance-tax");
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });
    await fillDateAndVerify(page, { year: "2023", month: "2", day: "20" });
    await addHeir(page, "heir", "child");
    await nextSteps(page, 1);
    await page.getByRole("button", { name: /주식·지분 추가/ }).click();
    await page.getByRole("button", { name: /비상장주식/ }).click();
    await page.getByText("정식평가", { exact: true }).click();

    const fieldCard = (label: string) =>
      page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) }).first();
    const fillCurrency = async (label: string, value: string) => {
      const input = page.getByLabel(label, { exact: true }).first();
      await input.fill(value);
      await input.press("Tab");
    };
    await page.getByTestId("unlisted-v2-corp-name").fill("골프장법인");
    const start = fieldCard("사업개시일");
    await start.getByLabel("연도").fill("2010");
    await start.getByLabel("월").fill("1");
    await start.getByLabel("일", { exact: true }).fill("1");
    await fillCurrency("보유 주식수", "10000");
    await fillCurrency("1주당 액면가액", "5000");
    await fillCurrency("발행주식총수", "10000");
    for (const [col, v] of [[0, "50000000"], [1, "150000000"], [2, "90000000"]] as const) {
      const input = page.locator(`[data-fy-col="${col}"][data-fy-row="0"] input`);
      await input.fill(v);
      await input.press("Tab");
    }
    await fillCurrency("재무상태표상 자산가액", "400000000");
    await fillCurrency("재무상태표상 부채액", "100000000");

    // 평가차액 행 단위 — 자동 생성된 빈 자산 행은 지우고(계정과목 필수) 부채 행 하나만 둔다
    const toggle = page.locator('[data-variant="card"]').filter({ hasText: "행 단위 입력 모드" }).getByRole("switch");
    await toggle.scrollIntoViewIfNeeded();
    await toggle.click();
    await expect(page.getByPlaceholder("계정과목")).toHaveCount(2);
    await page.getByRole("button", { name: "행 삭제" }).first().click();
    await expect(page.getByPlaceholder("계정과목")).toHaveCount(1);
    await page.getByPlaceholder("계정과목").fill("회원입회금");
    const book = page.getByLabel("장부", { exact: true }).first();
    await book.fill("100000000");
    await book.press("Tab");
    const launcher = page.locator('[data-testid^="payable-pv-open-"]').first();
    const rowId = (await launcher.getAttribute("data-testid"))!.replace("payable-pv-open-", "");
    await launcher.click();
    const pvDialog = page.getByTestId(`payable-pv-dialog-${rowId}`);
    await pvDialog.getByTestId(`payable-method-${rowId}-deemed_5y`).check({ force: true });
    await pvDialog.getByTestId(`payable-principal-${rowId}`).fill("100000000");
    await expect(pvDialog.getByTestId(`payable-value-${rowId}`)).toContainText("68,058,320");
    await page.keyboard.press("Escape");
    await expect(pvDialog).toBeHidden();
    await expect(page.getByTestId(`payable-derived-${rowId}`)).toHaveText("68,058,320");

    await closeStockModal(page);
    await nextSteps(page, 3);
    const reqPromise = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
      { timeout: 30_000 },
    );
    const respPromise = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await calcAndWaitResult(page);
    const body = (await reqPromise).postDataJSON() as {
      estateItems?: Array<{ unlistedStockValuationV2?: { netAssetValueRaw?: { evaluationDeltaRows?: Record<string, unknown>[] } } }>;
    };
    const rows = (body.estateItems ?? []).flatMap(
      (it) => it.unlistedStockValuationV2?.netAssetValueRaw?.evaluationDeltaRows ?? [],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      category: "liability",
      accountName: "회원입회금",
      bookAmount: 100_000_000,
      valuationMethod: "deemed_5y",
      payablePrincipal: 100_000_000,
    });
    // 서버 계산값 — ⑫가 신규 키를 지우면 엔진이 수기 평가액(0원)으로 계산해 값이 달라진다(요청 본문 검사는 Zod 이전이라 못 잡는다)
    const resp = await respPromise;
    expect(resp.status()).toBe(200);
    const json = (await resp.json()) as { result: { grossEstateValue: number; valuationResults: { valuatedAmount: number }[] } };
    expect(json.result.valuationResults[0].valuatedAmount).toBe(690_670_000);
    expect(json.result.grossEstateValue).toBe(690_670_000);

    // 결과 — 별지 제4쪽 부채 행 평가액이 엔진 도출값
    await page.getByRole("button", { name: /별지 제4호 부표3 비상장주식 평가서/ }).click();
    const liabRow = page.getByRole("row").filter({ hasText: "회원입회금" }).first();
    await expect(liabRow).toContainText("68,058,320");
    await expect(liabRow).toContainText("100,000,000");
  });
});
