import { test, expect, type Page } from "@playwright/test";
import { openHouseModal, closeHouseModal } from "./_helpers/tax-flow";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";

/**
 * 종합부동산세 — 주택 세부담상한 경과조치(2024~2028 귀속) 「직전 연도 재산세(본세)」 입력 E2E
 *
 * 2025 귀속 · 비1주택 단일 16억(직전 본세 2,250,000 가정):
 *   빈칸 → 경과조치 미적용 + 결과 경고 · 입력 → ⓐ 3,210,000 → 2,925,000(상한 130%) + 산식 행 · 0 → 미적용·경고 없음.
 * 귀속 2022에서는 칸이 보이지 않고, 재산세 부과세액(직접입력)을 넣으면 칸이 숨는다.
 *
 * worktree: E2E_PORT=3178 npx playwright test e2e/comprehensive-housing-transitional-cap.spec.ts
 */

const PAGE = "/calc/comprehensive-tax";
const FIELD = '[data-testid="comprehensive-transitional-cap-input"]';
const WARNING = /직전 연도 고지서의 재산세\(본세\)를 입력하지 않은 주택 1채/;

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function calcAndWait(page: Page): Promise<Record<string, unknown>> {
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/comprehensive") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 ${resp.status()}`).toBe(true);
  return JSON.parse(resp.request().postData() ?? "{}");
}

/** Step1(연도) → Step2 주택 1채 공시 16억 입력 후 모달을 열어 둔 채로 반환하지 않고 닫는다 */
async function toStep2(page: Page, year: string, opts: { corporate?: boolean } = {}): Promise<void> {
  await page.goto(PAGE);
  // hydration 대기 — React 키가 붙기 전 클릭·fill은 조용히 유실된다(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[role="switch"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await selectAssessmentYear(page, year);
  if (opts.corporate) await page.getByRole("radio", { name: "법인" }).check(); // 세부유형 기본 general_corp → §9②3호
  await clickNext(page); // → Step2
  await openHouseModal(page, 0);
  await page.getByPlaceholder("금액 입력").first().fill("1600000000");
  await page.getByPlaceholder("0.00").first().fill("168");
  await closeHouseModal(page);
}

/** 사람처럼 입력 — 클릭(포커스)·전체 선택·타이핑. fill()은 값이 있는 금액 칸에서 포커스 시 표기 전환(콤마 제거)과 겹쳐 이어 붙는 경합이 있다 */
async function typeAmount(page: Page, selector: string, value: string): Promise<void> {
  const input = page.locator(selector);
  await input.click();
  await expect(input).toBeFocused();
  await input.selectText();
  await input.pressSequentially(value);
  await expect(input).toHaveValue(value); // 이어 붙지 않았는지 그 자리에서 확인(포커스 중에는 콤마 없는 원문 표시)
}

async function setTransitional(page: Page, value: string): Promise<void> {
  await openHouseModal(page, 0);
  await typeAmount(page, FIELD, value);
  await closeHouseModal(page);
}

/** 결과 → 「수정하기」(토지 단계) → 이전 ×2 → 주택 목록 단계 */
async function backToStep2(page: Page): Promise<void> {
  await page.getByRole("button", { name: /수정하기/ }).click();
  await page.getByRole("button", { name: /^이전/ }).last().click(); // Step4 → Step3
  await page.getByRole("button", { name: /^이전/ }).last().click(); // Step3 → Step2
  await expect(page.getByTestId("transitional-cap-notice")).toBeVisible();
}

async function runToResult(page: Page): Promise<Record<string, unknown>> {
  await clickNext(page); // → Step3
  await clickNext(page); // → Step4
  const body = await calcAndWait(page);
  const card = page.getByTestId("housing-payable-calc");
  await card.scrollIntoViewIfNeeded();
  await card.getByRole("button", { name: /종합부동산세 납부할 세액 산출 근거/ }).click();
  return body;
}

test.describe("종합부동산세 — 주택 세부담상한 경과조치 (직전 연도 재산세 입력)", () => {
  test("2025 귀속 · 안내 카드 · 빈칸 → 경고, 입력 → 상한 산식, 0 → 경고 없음", async ({ page }) => {
    test.setTimeout(180_000);
    const consoleErrors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));

    await toStep2(page, "2025");
    await expect(page.getByTestId("transitional-cap-notice")).toBeVisible(); // 직전연도 자동계산 모드(none)에서도 보인다

    // 1) 빈칸 — 칸은 보이고 값 없이 계산 → 미전송 · 경고
    await openHouseModal(page, 0);
    await expect(page.locator(FIELD)).toBeVisible();
    await closeHouseModal(page);
    let body = await runToResult(page);
    expect((body.properties as Array<Record<string, unknown>>)[0]).not.toHaveProperty("previousYearHousingBaseTax");
    await expect(page.getByText(WARNING).first()).toBeVisible();
    await expect(page.getByTestId("housing-payable-calc")).not.toContainText("세부담 상한액(종전 지방세법 제122조, 경과조치)");
    await expect(page.getByTestId("payable-step2-a")).toContainText("3,210,000원");

    // 2) 입력 — 2,250,000 → ⓐ 2,925,000(130%) · 경고 사라짐
    await backToStep2(page);
    await setTransitional(page, "2250000");
    body = await runToResult(page);
    expect((body.properties as Array<Record<string, unknown>>)[0].previousYearHousingBaseTax).toBe(2_250_000);
    const card = page.getByTestId("housing-payable-calc");
    await expect(card).toContainText("직전연도 재산세(고지서 본세) : 2,250,000원");
    await expect(card).toContainText("세부담 상한액(종전 지방세법 제122조, 경과조치) : 2,250,000원 × 130% = 2,925,000원");
    await expect(page.getByTestId("payable-step2-a")).toContainText("2,925,000원");
    await expect(page.getByText(WARNING)).toHaveCount(0);

    // 3) 0 — 직전 과세 없음(신축 등): 전송은 0, 미적용, 경고 없음
    await backToStep2(page);
    await setTransitional(page, "0");
    body = await runToResult(page);
    expect((body.properties as Array<Record<string, unknown>>)[0].previousYearHousingBaseTax).toBe(0);
    await expect(page.getByText(WARNING)).toHaveCount(0);
    await expect(page.getByTestId("payable-step2-a")).toContainText("3,210,000원");
    await expect(page.getByTestId("housing-payable-calc")).not.toContainText("경과조치");

    expect(consoleErrors, `콘솔 에러: ${consoleErrors.join("\n")}`).toEqual([]);
  });

  test("재산세 부과세액(직접입력)을 넣으면 칸이 숨고, 귀속 2022에서는 칸·안내 카드가 없다", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page, "2025");
    await openHouseModal(page, 0);
    await expect(page.locator(FIELD)).toBeVisible();
    await typeAmount(page, '[data-testid="comprehensive-property-tax-amount-input"]', "3000000");
    await expect(page.locator(FIELD)).toHaveCount(0);
    await closeHouseModal(page);

    await toStep2(page, "2022");
    await expect(page.getByTestId("transitional-cap-notice")).toHaveCount(0);
    await openHouseModal(page, 0);
    await expect(page.getByTestId("comprehensive-transitional-cap-field")).toHaveCount(0);
  });

  // 법령 근거: 종전 지방세법 §122 단서가 「주택[법인 소유의 주택은 제외한다]」 — 법인 주택은 본문 150%(§9②3호 법인 포함)
  test("법인(§9②3호) 2025 → 입력칸·안내(법인 150%) 노출, 입력 시 전송 · 카드 ×150%", async ({ page }) => {
    test.setTimeout(120_000);
    await toStep2(page, "2025", { corporate: true });
    await expect(page.getByTestId("transitional-cap-notice")).toContainText("법인 소유 주택은 직전 연도 재산세액 상당액의 150%");
    await setTransitional(page, "2000000");
    const body = await runToResult(page);
    expect((body.properties as Array<Record<string, unknown>>)[0].previousYearHousingBaseTax).toBe(2_000_000);
    await expect(page.getByTestId("housing-payable-calc")).toContainText(
      "세부담 상한액(종전 지방세법 제122조, 경과조치) : 2,000,000원 × 150% = 3,000,000원",
    );
    await expect(page.getByText(WARNING)).toHaveCount(0);
  });
});
