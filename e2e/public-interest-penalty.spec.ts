/**
 * E2E: 공익법인 사후관리 **가산세** 계산기 (상증법 §48②5호·7호 → §78⑨)
 *
 * 🔑 **엔진 anchor로는 이 층을 못 잡는다** — anchor는 입력 객체를 직접 만들어 넣으므로
 *    토글·입력 UI가 없어도 통과한다([[feedback_api_trigger_without_input_path_is_noop]]).
 *    특히 **200% 토글**과 **1호·3호 택일**은 화면에서 도달 가능해야 의미가 있다.
 */
import { test, expect, type Page } from "@playwright/test";

import { fillDateAndVerify } from "./_helpers/tax-flow";

async function open(page: Page) {
  await page.goto("/calc/public-interest-penalty");
  await page.getByRole("heading", { name: /공익법인 사후관리 가산세/ }).waitFor();
}

/** ① 사업연도 개시일 — prefix: "pn-op"(해당) · "pn-op-prior-1"… */
async function fillStart(page: Page, prefix: string, year: string, month = "1", day = "1") {
  const testId = prefix === "pn-md" ? "pn-md-start" : `${prefix}-start-date`;
  await fillDateAndVerify(page, { year, month, day }, { scope: page.getByTestId(testId) });
}

async function openOperating(page: Page, year: string, income: string, used: string) {
  await page.getByRole("switch", { name: /운용소득 기준금액 미달/ }).click();
  await fillStart(page, "pn-op", year);
  await page.getByTestId("pn-operating-income").fill(income);
  await page.getByTestId("pn-operating-used").fill(used);
}

/** 5년 평균: 해당 2025(1억·6천만) + 직전 2024~2021(각 1억, 사용실적은 인자) */
async function fillFiveYears(page: Page, priorUsed: string[]) {
  await openOperating(page, "2025", "100000000", "60000000");
  await page.getByRole("switch", { name: /5년 평균으로 계산/ }).click();
  for (const [i, used] of priorUsed.entries()) {
    await fillStart(page, `pn-op-prior-${i + 1}`, String(2024 - i));
    await page.getByTestId(`pn-op-prior-${i + 1}-income`).fill("100000000");
    await page.getByTestId(`pn-op-prior-${i + 1}-used`).fill(used);
  }
}

const calculate = (page: Page) => page.getByRole("button", { name: "가산세 계산" }).click();

/** ③ 의무지출: 출연재산가액 100억 · 사용액 4천만 (기본 2024 사업연도) */
async function fillMandatory(page: Page, year = "2024") {
  await page.getByRole("switch", { name: /의무지출 기준금액 미달/ }).click();
  await fillStart(page, "pn-md", year);
  await fillDateAndVerify(page, { year, month: "12", day: "31" }, { scope: page.getByTestId("pn-md-end") });
  await page.getByTestId("pn-asset-base").fill("10000000000");
  await page.getByTestId("pn-mandatory-used").fill("40000000");
}

test.describe("공익법인 사후관리 가산세 (§78⑨)", () => {
  test("PN-E2E-13: 3호 5년 평균 — 평균 5,600만이 당해 4천만보다 커 가산세 440만", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page);
    await page.getByRole("switch", { name: /5년 평균으로도 계산/ }).click();
    await expect(page.getByTestId("pn-missing")).toContainText("1년 전 사업연도 사용액");
    for (const i of [1, 2, 3, 4]) await page.getByTestId(`pn-md-prior-${i}`).fill("60000000");
    await calculate(page);

    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/4,400,000/);
    await expect(page.getByTestId("pn-result")).toContainText("3호 5년 평균 사용실적");
  });

  test("PN-E2E-14: 2023 개시 사업연도에는 5년 평균 선택지가 없다", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page, "2023");
    await expect(page.getByTestId("pn-md-five-year-unavailable")).toBeVisible();
    await expect(page.getByRole("switch", { name: /5년 평균으로도 계산/ })).toHaveCount(0);
  });

  test("PN-E2E-15: 3호 §38⑨ 차감 — 가액 100억 − 20억 → 기준 8천만, 가산세 400만", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page);
    await page.getByRole("switch", { name: /출연재산 가액에서 §38⑨ 차감/ }).click();
    await expect(page.getByTestId("pn-missing")).toContainText("§38⑨ 차감액을 입력하세요");
    await page.getByTestId("pn-md-excluded").fill("20000000000");
    await expect(page.getByTestId("pn-missing")).toContainText("클 수 없습니다");
    await page.getByTestId("pn-md-excluded").fill("2000000000");
    await calculate(page);

    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/4,000,000/);
    await expect(page.getByTestId("pn-result")).toContainText("§38⑨ 차감 후");
  });

  test("PN-E2E-1: 3호 — 100억 × 1% = 1억 기준, 사용 4천만 → 6천만 × 10%", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page);
    await page.getByRole("button", { name: "가산세 계산" }).click();

    await expect(page.getByTestId("pn-result")).toBeVisible();
    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/6,000,000/);
  });

  test("PN-E2E-2: ⭐ 가목 토글 → 200% (나목 10%의 20배)", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page);
    await page.getByRole("switch", { name: /가목의 공익법인등/ }).click();
    await page.getByRole("button", { name: "가산세 계산" }).click();

    // 6천만 × 200% = 120,000,000 (10%였다면 6,000,000)
    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/120,000,000/);
    await expect(
      page.getByTestId("pn-result").getByText(/200%/).first(),
    ).toBeVisible();
  });

  test("PN-E2E-3: ⭐ 1호·3호 동시 → 더 큰 금액만 (합산 아님)", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page); // 3호 = 6,000,000

    await openOperating(page, "2023", "100000000", "60000000"); // 80% → 1호 = 2,000,000

    await page.getByRole("button", { name: "가산세 계산" }).click();

    // max(2,000,000, 6,000,000) = 6,000,000 — 합산(8,000,000)이 아니다
    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/6,000,000/);
    await expect(page.getByTestId("pn-total-penalty")).not.toHaveText(/8,000,000/);
    await expect(page.getByTestId("pn-clause-choice")).toContainText("3호(의무지출)");
  });

  test("PN-E2E-4: 2호 — 1년 30%·2년 60% 각각 부과되고 합산된다", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await page.getByRole("switch", { name: /매각대금 1년 30%/ }).click();
    await page.getByTestId("pn-sale-proceeds").fill("1000000000");
    await page.getByTestId("pn-sale-used-1y").fill("200000000"); // 기준 3억 → 미달 1억
    await page.getByTestId("pn-sale-used-2y").fill("500000000"); // 기준 6억 → 미달 1억
    await page.getByRole("button", { name: "가산세 계산" }).click();

    // (1억 + 1억) × 10% = 20,000,000
    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/20,000,000/);
    // 부과 시기가 다르다는 안내가 화면에 도달한다
    await expect(
      page.getByTestId("pn-result").getByText(/부과 시기가 다릅니다/).first(),
    ).toBeVisible();
    // 3년 90%는 증여세라는 구분 안내도 함께
    await expect(
      page.getByTestId("pn-result").getByText(/§48②4호 증여세/).first(),
    ).toBeVisible();
  });

  test("PN-E2E-5: 기준금액을 채우면 부과 대상이 아니다 (양성 대조군)", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await openOperating(page, "2023", "100000000", "80000000"); // 정확히 80%
    await page.getByRole("button", { name: "가산세 계산" }).click();

    const box = page.getByTestId("pn-result");
    await expect(box).toBeVisible();
    await expect(box.getByText(/가산세 부과 대상 아님/)).toBeVisible();
    await expect(page.getByTestId("pn-total-penalty")).toHaveText(/^0/);
    // 택일 표시가 나타나지 않는다(해당 호가 없다)
    await expect(page.getByTestId("pn-clause-choice")).toHaveCount(0);
  });

  test("PN-E2E-6: 개시일 2021-12-31은 70%, 2022-01-01은 80%", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await openOperating(page, "2023", "100000000", "60000000");
    await fillStart(page, "pn-op", "2021", "12", "31");
    await expect(page.getByTestId("pn-op-ratio")).toContainText("70%");
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("1,000,000");

    await fillStart(page, "pn-op", "2022", "1", "1");
    await expect(page.getByTestId("pn-op-ratio")).toContainText("80%");
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("2,000,000");
  });

  test("PN-E2E-7: 5년 평균이 작은 쪽 — 가산세 40만·이월 360만, 끄면 당해 200만", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await fillFiveYears(page, ["80000000", "80000000", "80000000", "70000000"]);
    await calculate(page);

    await expect(page.getByTestId("pn-total-penalty")).toHaveText("400,000");
    await expect(page.getByTestId("pn-op-applied")).toContainText("5년 평균 미달액");
    await expect(page.getByTestId("pn-op-carry")).toContainText("3,600,000");
    await expect(page.getByTestId("pn-op-cell-avg-diff")).toHaveText("부족 4,000,000");
    await expect(page.getByTestId("pn-op-cell-prior4-threshold")).toHaveText("70,000,000"); // 2021 = 70%

    await page.getByRole("switch", { name: /5년 평균으로 계산/ }).click();
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("2,000,000");
    await expect(page.getByTestId("pn-op-cell-prior1-income")).toHaveCount(0);
  });

  test("PN-E2E-8: 5년 평균이 기준을 채우면 위반이 아니다", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await fillFiveYears(page, ["100000000", "100000000", "100000000", "100000000"]);
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("0");
    await expect(page.getByTestId("pn-op-applied")).toContainText("5년 평균 미달액이 없습니다");
  });

  test("PN-E2E-9: 5년 평균 칸 하나라도 비면 계산 불가 — 0은 유효", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await fillFiveYears(page, ["0", "0", "", "0"]);
    const button = page.getByRole("button", { name: "가산세 계산" });
    await expect(button).toBeDisabled();
    await expect(page.getByTestId("pn-missing")).toContainText("3년 전: 사용실적을 입력하세요");
    await page.getByTestId("pn-op-prior-3-used").fill("0");
    await expect(button).toBeEnabled();
  });

  test("PN-E2E-10: 결손(음수 운용소득)은 부호가 유지되고 0으로 계산한다", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await openOperating(page, "2023", "-50000000", "0");
    await page.getByTestId("pn-operating-used").click(); // blur
    await expect(page.getByTestId("pn-operating-income")).toHaveValue("-50,000,000");
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("0");
  });

  test("PN-E2E-11: 2023 사업연도는 가목 구분이 없고 10% — 2024는 200%를 고를 수 있다", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page, "2023");
    await expect(page.getByTestId("pn-md-era")).toContainText("종전 규정");
    await expect(page.getByRole("switch", { name: /가목의 공익법인등/ })).toHaveCount(0);
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("6,000,000");

    await fillStart(page, "pn-md", "2024");
    await fillDateAndVerify(page, { year: "2024", month: "12", day: "31" }, { scope: page.getByTestId("pn-md-end") });
    await page.getByRole("switch", { name: /가목의 공익법인등/ }).click();
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("120,000,000");

    // 가목을 켠 채 2023으로 되돌려도 10%
    await fillStart(page, "pn-md", "2023");
    await fillDateAndVerify(page, { year: "2023", month: "12", day: "31" }, { scope: page.getByTestId("pn-md-end") });
    await calculate(page);
    await expect(page.getByTestId("pn-total-penalty")).toHaveText("6,000,000");
    await expect(page.getByTestId("pn-result").getByText(/종전 규정\(10%\)을 적용했습니다/).first()).toBeVisible();
  });

  test("PN-E2E-12: 안내 문구의 강조는 별표가 아니라 굵은 글씨로 보인다", async ({ page }) => {
    test.setTimeout(90_000);
    await open(page);
    await fillMandatory(page);
    await calculate(page);

    const resultBox = page.getByTestId("pn-result");
    await expect(resultBox.locator("strong", { hasText: "증여세" }).first()).toBeVisible();
    await expect(resultBox).not.toContainText("**");
  });
});
