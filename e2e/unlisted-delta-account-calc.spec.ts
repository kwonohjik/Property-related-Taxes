/**
 * E2E: 비상장주식 평가차액 행 「평가액 계산」 (계획서 docs/00-pm/unlisted-eval-delta-account-methods.plan.md §6)
 *   DC-E1 교재 매출채권(+100,000)·사채(+350,000) → 요청 본문 calc · 200 · 서버 평가액 · 별지 제4쪽 평가액
 *   DC-E2 토지 — 주소 조회 mock으로 공시지가를 채우고 장부가액 하한을 적용 · 건물 — 기준시가 모달이 모달 위에 열린다
 */
import { expect, test, type Page } from "@playwright/test";
import { addHeir, calcAndWaitResult, closeStockModal, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

async function openRowMode(page: Page) {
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
  const toggle = page.locator('[data-variant="card"]').filter({ hasText: "행 단위 입력 모드" }).getByRole("switch");
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();
  await expect(page.getByPlaceholder("계정과목")).toHaveCount(2);
}

/** 행 하나의 계정과목·장부 금액을 넣고 계산 모달에서 계정을 고른다 */
async function openCalc(page: Page, index: number, name: string, book: string, kind: string) {
  await page.getByPlaceholder("계정과목").nth(index).fill(name);
  const bookInput = page.getByLabel("장부", { exact: true }).nth(index);
  await bookInput.fill(book);
  await bookInput.press("Tab");
  const launcher = page.locator('[data-testid^="delta-calc-open-"]').nth(index);
  const rowId = (await launcher.getAttribute("data-testid"))!.replace("delta-calc-open-", "");
  await launcher.click();
  const dialog = page.getByTestId(`delta-calc-dialog-${rowId}`);
  await dialog.getByTestId(`delta-calc-kind-${rowId}`).selectOption(kind);
  return { dialog, rowId };
}

test("DC-E1 매출채권·사채 → 요청 본문·서버 평가액·별지 제4쪽", async ({ page }) => {
  test.setTimeout(180_000);
  await openRowMode(page);
  const fillCurrency = async (label: string, value: string) => {
    const input = page.getByLabel(label, { exact: true }).first();
    await input.fill(value);
    await input.press("Tab");
  };
  await page.getByTestId("unlisted-v2-corp-name").fill("교재법인");
  const start = page.locator('[data-slot="field-card"]').filter({ has: page.getByText("사업개시일", { exact: true }) }).first();
  await start.getByLabel("연도").fill("2010");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency("보유 주식수", "10000");
  await fillCurrency("1주당 액면가액", "5000");
  await fillCurrency("발행주식총수", "10000");
  await fillCurrency("재무상태표상 자산가액", "400000000");
  await fillCurrency("재무상태표상 부채액", "100000000");

  const asset = await openCalc(page, 0, "매출채권", "9900000", "receivable");
  await asset.dialog.getByTestId("delta-calc-principal").fill("10000000");
  await expect(asset.dialog.getByTestId(`delta-calc-value-${asset.rowId}`)).toHaveText("10,000,000원");
  await page.keyboard.press("Escape");
  await expect(asset.dialog).toBeHidden();
  await expect(page.getByTestId("valuation-delta-asset-total")).toHaveText("100,000");

  const bond = await openCalc(page, 1, "사채", "4650000", "bond");
  await bond.dialog.getByTestId("delta-calc-principal").fill("5000000");
  await page.keyboard.press("Escape");
  await expect(bond.dialog).toBeHidden();
  await expect(page.getByTestId("valuation-delta-liability-total")).toHaveText("350,000");

  await closeStockModal(page);
  await nextSteps(page, 3);
  const isCalc = (url: string, method: string) => url.includes("/api/calc/inheritance") && method === "POST";
  const reqPromise = page.waitForRequest((r) => isCalc(r.url(), r.method()), { timeout: 30_000 });
  const respPromise = page.waitForResponse((r) => isCalc(r.url(), r.request().method()), { timeout: 30_000 });
  await calcAndWaitResult(page);
  const body = JSON.stringify((await reqPromise).postDataJSON());
  expect(body).toContain('"calc":{"kind":"receivable","principal":10000000}');
  expect(body).toContain('"calc":{"kind":"bond","principal":5000000}');
  const resp = await respPromise;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as { result: { valuationResults: { valuatedAmount: number }[] } };
  // 순손익 0 → 순자산 80% 하한: (400,000,000 + 100,000 − 100,000,000 − 350,000) = 299,750,000 × 80%
  expect(json.result.valuationResults[0].valuatedAmount).toBe(239_800_000);

  await page.getByRole("button", { name: /별지 제4호 부표3 비상장주식 평가서/ }).click();
  await expect(page.getByRole("row").filter({ hasText: "매출채권" }).first()).toContainText("10,000,000");
  await expect(page.getByRole("row").filter({ hasText: "사채" }).first()).toContainText("5,000,000");
});

test("DC-E2 토지 공시지가 조회 + 장부가액 하한 · 건물 기준시가 모달", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/address/search**", (route) =>
    route.fulfill({
      json: { results: [{ road: "테스트로 1", jibun: "서울특별시 강남구 역삼동 1", building: "", lng: "127", lat: "37", pnu: "1168010100100010000" }] },
    }),
  );
  await page.route("**/api/address/standard-price**", (route) =>
    route.fulfill({ json: { price: 1_000_000, year: "2022", announcedDate: "2022-04-29", area: 100 } }),
  );
  await openRowMode(page);
  const { dialog, rowId } = await openCalc(page, 0, "토지", "150000000", "land");
  await dialog.getByPlaceholder(/주소/).first().fill("역삼동 1");
  await dialog.getByText("서울특별시 강남구 역삼동 1").first().click();
  await dialog.getByTestId("delta-calc-area").pressSequentially("100.5");
  await dialog.getByRole("button", { name: /조회/ }).last().click();
  await expect(dialog.getByTestId(`delta-calc-value-${rowId}`)).toHaveText("100,500,000원");
  // 조회 버튼은 조회 중 비활성이 되어 초점이 빠진다 — 그 상태의 Escape도 안쪽 모달만 닫아야 한다
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByTestId(`delta-floor-copy-book-${rowId}`).click();
  await page.getByTestId(`delta-floor-reason-${rowId}-not_justified`).check({ force: true });
  await expect(page.getByTestId(`delta-floor-applied-${rowId}`)).toContainText("150,000,000");
  await expect(page.getByTestId(`valuation-delta-row-delta-${rowId}`)).toHaveText("0");

  await page.getByTestId(`delta-calc-open-${rowId}`).click();
  await dialog.getByTestId(`delta-calc-kind-${rowId}`).selectOption("building");
  await dialog.getByRole("button", { name: "건물 기준시가 계산" }).click();
  await expect(page.getByRole("heading", { name: /건물 기준시가/ }).first()).toBeVisible();
  // 안쪽부터 하나씩 닫힌다 — 바깥 주식 모달까지 함께 닫히지 않는다
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
});
