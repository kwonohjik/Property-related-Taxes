/**
 * E2E: 공익법인 출연재산 사후관리 시뮬레이터 (상증법 §48②1호 · 상증령 §40①1호)
 *
 * 🔑 **엔진 anchor로는 이 층을 못 잡는다** — anchor는 입력 객체를 직접 만들어 넣으므로
 *    입력 UI가 없어도 통과한다([[feedback_api_trigger_without_input_path_is_noop]]).
 *    여기서는 **화면에서 값을 넣어 세액이 나오는지**를 본다.
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";

/** 20억 출연 · 2021-03-01 출연 · 2025-06-30 판정 · 8억 미사용 */
async function fillBase(page: Page) {
  await page.goto("/calc/public-interest-postmgmt");
  await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();

  await page.getByTestId("pi-donated-value").fill("2000000000");
  await fillDateAndVerify(page, { year: "2021", month: "3", day: "1" }, {
    scope: page.getByTestId("pi-donation-date"),
  });
  await fillDateAndVerify(page, { year: "2025", month: "6", day: "30" }, {
    scope: page.getByTestId("pi-assessment-date"),
  });
  await page.getByTestId("pi-violated-value").fill("800000000");
}

test.describe("공익법인 사후관리 (§48②1호)", () => {
  test("PI-E2E-1: 입력 → 추징 증여세가 계산된다", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page);
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    await expect(page.getByTestId("pi-postmgmt-result")).toBeVisible();
    await expect(page.getByText("추징 대상입니다")).toBeVisible();
    // 8억 → §56 누진(30% − 6천만 누진공제) = 180,000,000
    await expect(page.getByTestId("pi-gift-tax")).toHaveText(/180,000,000/);
    // 3년 경계·조문 근거가 함께 보인다
    await expect(page.getByText(/2024-03-01/)).toBeVisible();
    await expect(page.getByText(/상증령 §40①1호/).first()).toBeVisible();
  });

  test("PI-E2E-2: 단서 3요건 충족 → 「추징 제외」로 뒤집힌다", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page);

    // 부득이한 사유 ON → 보고 ON → 사유 소멸일·사용일(1년 이내)
    await page.getByRole("switch", { name: /부득이한 사유/ }).click();
    await page.getByRole("switch", { name: /관할세무서장에게 보고함/ }).click();
    await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" }, {
      scope: page.getByTestId("pi-reason-end-date"),
    });
    await fillDateAndVerify(page, { year: "2025", month: "5", day: "31" }, {
      scope: page.getByTestId("pi-used-date"),
    });

    await page.getByRole("button", { name: "추징세액 계산" }).click();

    // ⚠️ 「추징 제외」는 결과 배너·단서 step·토글 설명에 모두 나온다 → 결과 영역으로 스코프한다
    //    (e2e/CLAUDE.md §3 — 라벨 중복은 strict mode 위반).
    const resultBox = page.getByTestId("pi-postmgmt-result");
    await expect(resultBox).toBeVisible();
    await expect(resultBox.getByText(/추징 제외/).first()).toBeVisible();
    // 세액 표시 자체가 사라진다(부재 단언은 toHaveCount(0) — strict 무관).
    await expect(page.getByTestId("pi-gift-tax")).toHaveCount(0);
  });

  test("PI-E2E-3: querystring이 출연가액을 사전 채운다 (결과화면 링크 경로)", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/calc/public-interest-postmgmt?donatedValue=2000000000");
    await expect(page.getByText(/사전 입력되었습니다/)).toBeVisible();
    await expect(page.getByTestId("pi-donated-value")).toHaveValue(/2,000,000,000/);
  });

  test("PI-E2E-4: 잘못된 querystring은 무시된다 (양성 대조군)", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/calc/public-interest-postmgmt?donatedValue=abc");
    await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();
    await expect(page.getByText(/사전 입력되었습니다/)).toHaveCount(0);
  });
});

/**
 * §48②4호 — 매각대금 3년.
 *
 * 🔑 **엔진 anchor가 고정한 「기산점이 과세기간 종료일」이 화면까지 도달하는지**가 이 블록의
 *    존재 이유다. 결산일 입력이 없으면 엔진은 맞아도 사용자는 그 값을 넣을 길이 없다
 *    ([[feedback_api_trigger_without_input_path_is_noop]]).
 */
async function openClause4(page: Page) {
  await page.goto("/calc/public-interest-postmgmt");
  await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();
  await page.getByRole("radio", { name: /매각대금 \(§48②4호\)/ }).check();
}

/** 매각대금 10억(기본) · 2021-05-20 매각 · 12월 결산 · 2026-06-30 판정 */
async function fillClause4Base(page: Page, proceeds = "1000000000") {
  await page.getByTestId("pi4-sale-proceeds").fill(proceeds);
  await fillDateAndVerify(page, { year: "2021", month: "5", day: "20" }, {
    scope: page.getByTestId("pi4-sale-date"),
  });
  await fillDateAndVerify(page, { year: "2021", month: "12", day: "31" }, {
    scope: page.getByTestId("pi4-fiscal-year-end"),
  });
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "30" }, {
    scope: page.getByTestId("pi4-assessment-date"),
  });
}

test.describe("공익법인 매각대금 사후관리 (§48②4호)", () => {
  test("PI4-E2E-1: 사용실적 8억·목적 외 0 → 미달 1억 → 추징세액 1천만원", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause4(page);
    await fillClause4Base(page);
    await page.getByTestId("pi4-direct-use").fill("800000000");
    await page.getByTestId("pi4-outside-use").fill("0");
    await page.getByTestId("pi4-paid-penalty").fill("0");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const resultBox = page.getByTestId("pi4-result");
    await expect(resultBox).toBeVisible();
    // 사용기준금액 9억 − 사용실적 8억 = 1억 → 1억 × 10% = 10,000,000
    await expect(page.getByTestId("pi4-gift-tax")).toHaveText(/10,000,000/);
    await expect(resultBox.getByText(/상증령 §40①3호 나목/).first()).toBeVisible();
  });

  test("PI4-E2E-2: ⭐ 기한이 매각일이 아니라 과세기간 종료일에서 나온다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause4(page);
    await fillClause4Base(page);
    await page.getByTestId("pi4-direct-use").fill("800000000");
    await page.getByTestId("pi4-outside-use").fill("0");
    await page.getByTestId("pi4-paid-penalty").fill("0");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const resultBox = page.getByTestId("pi4-result");
    await expect(resultBox).toBeVisible();
    // 2021-12-31 + 3년
    await expect(resultBox.getByText(/2024-12-31/).first()).toBeVisible();
    // ❌ 매각일(2021-05-20) 기산이면 2024-05-20이 나온다 — 부재를 함께 단언한다.
    await expect(resultBox.getByText(/2024-05-20/)).toHaveCount(0);
    // 안내 문구의 **강조**는 별표가 아니라 굵은 글씨로 보인다.
    await expect(resultBox.locator("strong", { hasText: "매각한 날이 속하는" })).toBeVisible();
    await expect(resultBox).not.toContainText("**");
  });

  test("PI4-E2E-3: ⭐ 교재 사례 — 목적 외 사용분(가목) + 미달사용분(나목)을 함께 과세", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openClause4(page);
    await fillClause4Base(page, "9000000");
    await page.getByTestId("pi4-direct-use").fill("5000000");
    // 한 칸만 채우면 계산할 수 없다 (빈칸 → 0 간주 금지)
    await expect(page.getByRole("button", { name: "추징세액 계산" })).toBeDisabled();
    await page.getByTestId("pi4-outside-use").fill("2000000");
    await page.getByTestId("pi4-paid-penalty").fill("0");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    // 가 810만×200만/900만=180만 · 나 810만−500만−180만=130만 → 310만 × 10%
    await expect(page.getByTestId("pi4-gift-tax")).toHaveText(/310,000/);
    const box = page.getByTestId("pi4-result");
    await expect(box.getByText("1,800,000", { exact: true })).toBeVisible();
    await expect(box.getByText("1,300,000", { exact: true })).toBeVisible();
    await expect(box.getByText("3,100,000", { exact: true })).toBeVisible();

    // 합계가 매각대금을 넘으면 차단한다
    // 이미 값이 있는 금액 칸은 포커스를 먼저 줘야 fill이 덧붙지 않는다 (포커스 시 콤마 해제 재렌더)
    const outside = page.getByTestId("pi4-outside-use");
    await outside.focus();
    await outside.fill("5000000");
    await expect(outside).toHaveValue("5000000");
    await expect(page.getByTestId("pi4-use-exceeds")).toBeVisible();
    await expect(page.getByRole("button", { name: "추징세액 계산" })).toBeDisabled();
  });

  test("PI4-E2E-4: 90%를 채우면 추징 대상이 아니다 (양성 대조군)", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause4(page);
    await fillClause4Base(page);
    await page.getByTestId("pi4-direct-use").fill("900000000");
    await page.getByTestId("pi4-outside-use").fill("0");
    await page.getByTestId("pi4-paid-penalty").fill("0");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const resultBox = page.getByTestId("pi4-result");
    await expect(resultBox).toBeVisible();
    await expect(resultBox.getByText(/추징 대상 아님/)).toBeVisible();
    await expect(page.getByTestId("pi4-gift-tax")).toHaveText(/^0/);
  });

  test("PI4-E2E-5: ⭐ 교재 사례 ② — 납부한 가산세를 미달사용분에서 뺀다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause4(page);
    await fillClause4Base(page, "9000000");
    await page.getByTestId("pi4-direct-use").fill("6000000");
    await page.getByTestId("pi4-outside-use").fill("1000000");
    // 가산세 칸이 비어 있으면 계산할 수 없다
    await expect(page.getByRole("button", { name: "추징세액 계산" })).toBeDisabled();
    await page.getByTestId("pi4-paid-penalty").fill("40000");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    // 가 90만 + 나(810만−600만−90만−4만=116만) = 206만 × 10%
    await expect(page.getByTestId("pi4-gift-tax")).toHaveText(/206,000/);
    await expect(page.getByTestId("pi4-result").getByText("1,160,000", { exact: true })).toBeVisible();
  });

  test("PI4-E2E-6: §55② 과세최저한은 판정 기준일별 — 2003년 20만원 · 2004년 50만원", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause4(page);
    await page.getByTestId("pi4-sale-proceeds").fill("10000000");
    await fillDateAndVerify(page, { year: "1999", month: "5", day: "20" }, {
      scope: page.getByTestId("pi4-sale-date"),
    });
    await fillDateAndVerify(page, { year: "1999", month: "12", day: "31" }, {
      scope: page.getByTestId("pi4-fiscal-year-end"),
    });
    await fillDateAndVerify(page, { year: "2003", month: "12", day: "31" }, {
      scope: page.getByTestId("pi4-assessment-date"),
    });
    await page.getByTestId("pi4-direct-use").fill("8700000");
    await page.getByTestId("pi4-outside-use").fill("0");
    await page.getByTestId("pi4-paid-penalty").fill("0");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    // 사용기준금액 900만 − 870만 = 30만 → 2003년 사유는 20만원 기준이라 과세: 30만 × 10%
    await expect(page.getByTestId("pi4-gift-tax")).toHaveText(/30,000/);

    await fillDateAndVerify(page, { year: "2004", month: "1", day: "1" }, {
      scope: page.getByTestId("pi4-assessment-date"),
    });
    await page.getByRole("button", { name: "추징세액 계산" }).click();
    await expect(page.getByTestId("pi4-gift-tax")).toHaveText("0");
    await expect(
      page.getByTestId("pi4-result").getByText("과세표준이 50만원 미만이라 증여세를 부과하지 않습니다 (상증법 §55②).", { exact: true }),
    ).toBeVisible();
  });
});

/**
 * §48②3호 — 운용소득 목적 외 사용.
 *
 * 🔑 이 블록이 지키는 것은 **평가가액 결정 경로가 화면에 전부 있는가**다. 상증칙 §13②
 *    단서(제4장 평가액 70%)와 §13③(1년 이상 보유 주식등 = 액면가액)은 입력 칸이 없으면
 *    엔진이 맞아도 사용자가 도달할 수 없다([[feedback_ui_gate_removes_sole_input_path]]).
 */
async function openClause3(page: Page) {
  await page.goto("/calc/public-interest-postmgmt");
  await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();
  await page.getByRole("radio", { name: /운용소득 목적 외 사용/ }).check();
}

/** 운용소득 2억 중 5천만 목적 외 사용 · 제4장 평가액 50억 */
async function fillClause3Base(page: Page) {
  await page.getByTestId("pi3-operating-income").fill("200000000");
  await page.getByTestId("pi3-outside-use").fill("50000000");
  await page.getByTestId("pi3-chapter4-value").fill("5000000000");
}

test.describe("공익법인 운용소득 목적 외 사용 (§48②3호)", () => {
  test("PI3-E2E-1: 평가가액 × (외부사용액 ÷ 운용소득) → 증여세", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause3(page);
    await fillClause3Base(page);
    await page.getByTestId("pi3-book-value").fill("4000000000"); // 50억×70%=35억 초과 → 단서 미적용

    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi3-result");
    await expect(box).toBeVisible();
    // 40억 × (5천만 ÷ 2억) = 10억 → 10억 × 30% − 6천만 = 240,000,000
    await expect(page.getByTestId("pi3-gift-tax")).toHaveText(/240,000,000/);
    await expect(box.getByText(/상증령 §40①2의2호/).first()).toBeVisible();
    // 단서 배지는 나타나지 않는다
    await expect(page.getByTestId("pi3-chapter4-applied")).toHaveCount(0);
  });

  test("PI3-E2E-2: ⭐ 70% 단서 → 제4장 평가액으로 대체된다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause3(page);
    await fillClause3Base(page);
    await page.getByTestId("pi3-book-value").fill("3000000000"); // 35억 이하 → 단서 발동

    await page.getByRole("button", { name: "추징세액 계산" }).click();

    await expect(page.getByTestId("pi3-chapter4-applied")).toBeVisible();
    // 50억 × 0.25 = 12.5억 → 12.5억 × 40% − 1.6억 = 340,000,000
    await expect(page.getByTestId("pi3-gift-tax")).toHaveText(/340,000,000/);
  });

  test("PI3-E2E-3: ⭐ 1년 이상 보유 주식등 액면가액이 평가가액에 더해진다 (상증칙 §13③)", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openClause3(page);
    await fillClause3Base(page);
    await page.getByTestId("pi3-book-value").fill("4000000000");
    await page.getByTestId("pi3-stock-par-value").fill("1000000000");

    await page.getByRole("button", { name: "추징세액 계산" }).click();

    // (40억 + 10억) × 0.25 = 12.5억 → 340,000,000 (주식을 빠뜨리면 240,000,000)
    await expect(page.getByTestId("pi3-gift-tax")).toHaveText(/340,000,000/);
  });

  test("PI3-E2E-4: 제4장 평가액을 비우면 단서를 적용하지 않고 안내한다 (양성 대조군)", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openClause3(page);
    await page.getByTestId("pi3-operating-income").fill("200000000");
    await page.getByTestId("pi3-outside-use").fill("50000000");
    await page.getByTestId("pi3-book-value").fill("3000000000");

    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi3-result");
    await expect(box).toBeVisible();
    // 단서 미적용 → 30억 × 0.25 = 7.5억 → 7.5억 × 30% − 6천만 = 165,000,000
    await expect(page.getByTestId("pi3-gift-tax")).toHaveText(/165,000,000/);
    await expect(page.getByTestId("pi3-chapter4-applied")).toHaveCount(0);
    await expect(box.getByText(/제4장 평가액/).first()).toBeVisible();
  });
});

/**
 * §48②6호 — 출연받은 주식등의 의결권 행사.
 *
 * 🔑 이 블록의 핵심은 **「한도 20% ↔ 과세 기준선 10%」가 화면 값으로 드러나는가**다.
 *    엔진 anchor만으로는 사용자가 20% 한도를 근거로 「과세 없음」이라 오판하는 것을 못 막는다.
 *
 * ⚠️ 주식 수는 `IntegerInput`이라 `data-testid`가 DOM에 흐르지 않는다
 *    ([[feedback_shared_card_testid_not_forwarded]]) — `getByLabel`로 접근한다.
 */
async function openClause6(page: Page) {
  await page.goto("/calc/public-interest-postmgmt");
  await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();
  await page.getByRole("radio", { name: /출연주식 의결권 행사/ }).check();
}

/** 발행 100만주 · 주당 1만원 · 2025-03-28 의결권 행사 */
async function fillClause6Base(page: Page, heldShares: string) {
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "28" }, {
    scope: page.getByTestId("pi6-exercise-date"),
  });
  await page.getByLabel("발행주식총수등").fill("1000000");
  await page.getByLabel("보유한 주식등").fill(heldShares);
  await page.getByTestId("pi6-price-per-share").fill("10000");
}

test.describe("공익법인 출연주식 의결권 행사 (§48②6호)", () => {
  test("PI6-E2E-1: ⭐ 15% 보유 → 20% 한도 이내인데도 10% 초과분이 과세된다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause6(page);
    await fillClause6Base(page, "150000"); // 15%
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi6-result");
    await expect(box).toBeVisible();
    // 초과 5만주 × 1만원 = 5억 → 5억 × 20% − 1천만 = 90,000,000
    await expect(page.getByTestId("pi6-gift-tax")).toHaveText(/90,000,000/);
    await expect(box.getByText(/상증령 §40①3의2호/).first()).toBeVisible();
    // 「20% 한도 이내라 과세 0」이 아니다
    await expect(page.getByTestId("pi6-gift-tax")).not.toHaveText(/^0/);
  });

  test("PI6-E2E-2: 경계 — 정확히 10% 보유면 추징 대상이 아니다 (양성 대조군)", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause6(page);
    await fillClause6Base(page, "100000"); // 10%
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi6-result");
    await expect(box).toBeVisible();
    await expect(box.getByText(/10% 초과 보유분 없음/)).toBeVisible();
    await expect(page.getByTestId("pi6-gift-tax")).toHaveText(/^0/);
  });

  test("PI6-E2E-3: ⭐ 나목·다목 공익법인등은 §48②6호 대상이 아니다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause6(page);
    await fillClause6Base(page, "150000");
    await page.getByRole("switch", { name: /나목·다목에 해당/ }).click();
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi6-result");
    await expect(box).toBeVisible();
    await expect(box.getByText(/§48②6호 대상이 아닙니다/)).toBeVisible();
    await expect(page.getByTestId("pi6-non-applicable")).toContainText("나목");
    await expect(box).not.toContainText("**");
    // 세액 표시 자체가 사라진다
    await expect(page.getByTestId("pi6-gift-tax")).toHaveCount(0);
  });

  test("PI6-E2E-4: 의결권을 행사하지 않았으면 대상이 아니다 (사유가 구분된다)", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause6(page);
    await fillClause6Base(page, "150000");
    await page.getByRole("switch", { name: /의결권을 행사했다/ }).click(); // ON → OFF
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    await expect(page.getByTestId("pi6-non-applicable")).toContainText("의결권을 행사하지 않았");
    // 나목·다목 사유와 다른 문구여야 한다
    await expect(page.getByTestId("pi6-non-applicable")).not.toContainText("나목");
  });
});

/**
 * §48②8호 — 운용 의무 위반 (상증령 §38⑧1호 잔여재산 · 2호 일부 혜택).
 *
 * 🔑 **단서 입력 블록이 2호에서만 나타나는가**가 이 블록의 핵심이다. 1호에 단서 UI가 있으면
 *    근거 없이 유리하게 적용할 경로를 열어 준다(§40①5호는 「제38조제8항제2호 **본문**」이다).
 */
async function openClause8(page: Page) {
  await page.goto("/calc/public-interest-postmgmt");
  await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();
  await page.getByRole("radio", { name: /운용 의무 위반/ }).check();
}

test.describe("공익법인 운용 의무 위반 (§48②8호)", () => {
  test("PI8-E2E-1: 1호 — 귀속시키지 아니한 잔여재산가액이 과세가액", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause8(page);
    await page.getByTestId("pi8-residual-value").fill("500000000");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi8-result");
    await expect(box).toBeVisible();
    // 5억 × 20% − 1천만 = 90,000,000
    await expect(page.getByTestId("pi8-gift-tax")).toHaveText(/90,000,000/);
    await expect(box.getByText(/상증령 §40①4호/).first()).toBeVisible();
  });

  test("PI8-E2E-2: ⭐ 단서 입력은 1호에 없고 2호에만 나타난다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause8(page);
    // 1호 상태 — 단서 토글이 없다
    await expect(page.getByRole("switch", { name: /수혜자 범위를 따로 정한 경우/ })).toHaveCount(0);

    await page.getByRole("radio", { name: /일부에게만 혜택 제공/ }).check();
    // 2호로 바꾸면 나타난다 (양성 대조군 — 부재 단언이 다른 이유로 통과하지 않게)
    await expect(page.getByRole("switch", { name: /수혜자 범위를 따로 정한 경우/ })).toBeVisible();
    // 입력 필드도 바뀐다
    await expect(page.getByTestId("pi8-residual-value")).toHaveCount(0);
    await expect(page.getByTestId("pi8-benefit-value")).toBeVisible();
  });

  test("PI8-E2E-3: 2호 — 3요건을 모두 갖추면 「추징 제외」로 뒤집힌다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause8(page);
    await page.getByRole("radio", { name: /일부에게만 혜택 제공/ }).check();
    await page.getByTestId("pi8-benefit-value").fill("300000000");

    // 먼저 단서 없이 — 3억 × 20% − 1천만 = 50,000,000
    await page.getByRole("button", { name: "추징세액 계산" }).click();
    await expect(page.getByTestId("pi8-gift-tax")).toHaveText(/50,000,000/);

    // 단서 3요건 충족
    await page.getByRole("switch", { name: /수혜자 범위를 따로 정한 경우/ }).click();
    await page.getByRole("switch", { name: /재정경제부장관과 협의함/ }).click();
    await page.getByRole("switch", { name: /따로 수혜자의 범위를 정함/ }).click();
    await page.getByRole("radio", { name: /가목 — 설립허가의 조건/ }).check();
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi8-result");
    await expect(box.getByText(/추징 제외/).first()).toBeVisible();
    await expect(page.getByTestId("pi8-exempt-reason")).toContainText("가목");
    await expect(page.getByTestId("pi8-gift-tax")).toHaveCount(0);
  });

  test("PI8-E2E-4: 2호 — 협의를 빠뜨리면 제외되지 않는다 (3요건 중 하나만 빠져도)", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openClause8(page);
    await page.getByRole("radio", { name: /일부에게만 혜택 제공/ }).check();
    await page.getByTestId("pi8-benefit-value").fill("300000000");

    await page.getByRole("switch", { name: /수혜자 범위를 따로 정한 경우/ }).click();
    // 협의 토글은 켜지 않는다
    await page.getByRole("switch", { name: /따로 수혜자의 범위를 정함/ }).click();
    await page.getByRole("radio", { name: /가목 — 설립허가의 조건/ }).check();
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    await expect(page.getByTestId("pi8-gift-tax")).toHaveText(/50,000,000/);
    await expect(page.getByTestId("pi8-exempt-reason")).toHaveCount(0);
  });
});

/**
 * §48②2호 — 주식등 취득 보유비율 초과.
 *
 * 🔑 이 블록이 지키는 두 축:
 *   ① **과세가액이 평가액이 아니라 취득자금**이라는 것 — 취득가액을 바꾸면 세액이 바뀐다.
 *   ② **과세 단위가 「추가로 취득한 주식」**이라는 것 — 합산분만으로 한도를 넘어도 취득분을 넘어
 *      과세하지 않는다(계획서 §5.1 근거 4건).
 *
 * ⚠️ 주식 수는 `IntegerInput`이라 testid가 DOM에 흐르지 않는다 → `getByLabel`.
 */
async function openClause2(page: Page) {
  await page.goto("/calc/public-interest-postmgmt");
  await page.getByRole("heading", { name: /공익법인 출연재산 사후관리/ }).waitFor();
  await page.getByRole("radio", { name: /주식등 취득 보유비율 초과/ }).check();
}

/** 발행 100만주 · 2025-04-10 취득 */
async function fillClause2Base(
  page: Page,
  opts: { acquired: string; held: string; cost: string },
) {
  await fillDateAndVerify(page, { year: "2025", month: "4", day: "10" }, {
    scope: page.getByTestId("pi2-assessment-date"),
  });
  await page.getByLabel("발행주식총수등").fill("1000000");
  await page.getByLabel("이번에 취득한 주식등").fill(opts.acquired);
  await page.getByLabel("가목 취득 당시 보유").fill(opts.held);
  await page.getByLabel("나목 다른 공익법인 출연분").fill("0");
  await page.getByLabel("다목 다른 공익법인 보유분").fill("0");
  await page.getByTestId("pi2-acquisition-cost").fill(opts.cost);
}

test.describe("공익법인 주식등 취득 보유비율 초과 (§48②2호)", () => {
  test("PI2-E2E-1: 한도 10만·합산 13만 → 초과 3만 → 취득가액 중 3/5이 과세가액", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause2(page);
    await fillClause2Base(page, { acquired: "50000", held: "80000", cost: "1000000000" });
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi2-result");
    await expect(box).toBeVisible();
    // 10억 × 3만/5만 = 6억 → 6억 × 30% − 6천만 = 120,000,000
    await expect(page.getByTestId("pi2-gift-tax")).toHaveText(/120,000,000/);
    await expect(box.getByText(/상증령 §40①2호/).first()).toBeVisible();
    // 캡 배지는 나타나지 않는다
    await expect(page.getByTestId("pi2-capped")).toHaveCount(0);
  });

  test("PI2-E2E-2: ⭐ 합산분만으로 한도 초과 → 과세 대상이 취득분으로 제한된다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause2(page);
    // 가목 12만주(12%) 보유 상태에서 1만주 취득(2억)
    await fillClause2Base(page, { acquired: "10000", held: "120000", cost: "200000000" });
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    await expect(page.getByTestId("pi2-capped")).toBeVisible();
    // 취득분 전부 = 2억 → 2억 × 20% − 1천만 = 30,000,000
    await expect(page.getByTestId("pi2-gift-tax")).toHaveText(/30,000,000/);
    // ❌ 초과 3만주 × 주당 2만원 = 6억 기준(120,000,000)이 되면 안 된다
    await expect(page.getByTestId("pi2-gift-tax")).not.toHaveText(/120,000,000/);
  });

  test("PI2-E2E-3: ⭐ 나목이 가목을 이긴다 — 가목 요건을 다 켜도 5%", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause2(page);
    await fillClause2Base(page, { acquired: "50000", held: "80000", cost: "1000000000" });

    // 가목 두 요건 ON → 20%면 한도 20만 > 합산 13만이라 과세 0이어야 한다
    await page.getByRole("switch", { name: /의결권을 행사하지 아니할 것/ }).click();
    await page.getByRole("switch", { name: /자선ㆍ장학 또는 사회복지를 목적/ }).click();
    // 그런데 나목도 ON → 5%로 떨어진다
    // ⚠️ §16③1호 토글의 설명문에도 「상호출자제한기업집단과 특수관계」가 나온다(「…없는」).
    //    「나목 —」으로 앵커해 strict mode 위반을 피한다(e2e/CLAUDE.md §3).
    await page.getByRole("switch", { name: /^나목 — 상호출자제한기업집단/ }).click();
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi2-result");
    await expect(box.getByText(/나목/).first()).toBeVisible();
    // 한도 5만 · 합산 13만 → 초과 8만이나 취득 5만이 캡 → 취득가액 전액 10억
    await expect(page.getByTestId("pi2-gift-tax")).toHaveText(/240,000,000/);
  });

  test("PI2-E2E-4: 가목 20% — 한도 이내면 추징 대상이 아니다 (양성 대조군)", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause2(page);
    await fillClause2Base(page, { acquired: "50000", held: "80000", cost: "1000000000" });
    await page.getByRole("switch", { name: /의결권을 행사하지 아니할 것/ }).click();
    await page.getByRole("switch", { name: /자선ㆍ장학 또는 사회복지를 목적/ }).click();
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi2-result");
    await expect(box.getByText(/추징 대상 아님 \(20% 이내\)/)).toBeVisible();
    await expect(page.getByTestId("pi2-gift-tax")).toHaveText(/^0/);
  });

  test("PI2-E2E-5: 단서 — §16③1호를 켜면 「제외」로 뒤집힌다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause2(page);
    await fillClause2Base(page, { acquired: "50000", held: "80000", cost: "1000000000" });
    await page.getByRole("switch", { name: /주무관청이 목적사업 수행에 필요하다고 인정/ }).click();
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    const box = page.getByTestId("pi2-result");
    await expect(box.getByText(/§48②2호 대상이 아닙니다/)).toBeVisible();
    await expect(page.getByTestId("pi2-non-applicable")).toContainText("제1호");
    await expect(box).not.toContainText("**");
    await expect(page.getByTestId("pi2-gift-tax")).toHaveCount(0);
  });

  test("PI2-E2E-6: 상증칙 §13① — 취득가액 산정 곤란 시 평가액 입력으로 전환된다", async ({ page }) => {
    test.setTimeout(90_000);
    await openClause2(page);
    await fillClause2Base(page, { acquired: "50000", held: "80000", cost: "1000000000" });

    await page.getByRole("switch", { name: /취득가액 산정이 곤란함/ }).click();
    // 취득가액 입력이 사라지고 평가액 입력이 나타난다 (양성 대조군 쌍)
    await expect(page.getByTestId("pi2-acquisition-cost")).toHaveCount(0);
    await page.getByTestId("pi2-chapter4-value").fill("750000000");
    await page.getByRole("button", { name: "추징세액 계산" }).click();

    // 7.5억 × 30% − 6천만 = 165,000,000 (취득가액 경로였다면 120,000,000)
    await expect(page.getByTestId("pi2-gift-tax")).toHaveText(/165,000,000/);
  });
});
