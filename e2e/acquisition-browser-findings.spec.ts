/**
 * 취득세 브라우저 실측 결함 회귀 — F-1·F-2 (계획: docs/00-pm/acquisition-browser-findings-5.plan.md)
 *
 * - F-1: 고급주택이 아닌 상속 주택도 「다음」만으로 ⑤ 법인·특수에 도달해 세율특례 §15①2호가목
 *   (상속 1가구1주택 0.8%)을 켤 수 있다. 종전엔 ⑤를 건너뛰어 사이드바로만 들어갈 수 있었다.
 * - F-2: 6~9억 주택 선형보간 세율 근거 「지방세법 §11①8호 나목」이 결과 화면에 보인다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-browser-findings.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";
import { pickCollectiveHousing } from "./_helpers/nat-housing";

function toggleSwitch(page: Page, title: string) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.getByRole("switch", { name: new RegExp(`^${escaped}`) });
}

async function turnOn(page: Page, title: string) {
  const sw = toggleSwitch(page, title);
  await expect(sw).toBeVisible();
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
}

async function open(page: Page) {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).click();

async function fillFirstDate(page: Page, y: string, m: string, d: string) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
  await expect(page.getByPlaceholder("YYYY").first()).toHaveValue(y);
}

async function selectHouseCountOne(page: Page) {
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) })
    .selectOption("1");
}

async function calc(page: Page) {
  const respP = page.waitForResponse(
    (r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return (json.data ?? json) as Record<string, unknown>;
}

test("[F-1] 비고급 상속 주택 20억 — 「다음」으로 ⑤ 도달 · 상속 1가구1주택 0.8% = 16,000,000", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 상속" }) })
    .selectOption("inheritance");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page);
  await fillAndVerify(page.getByPlaceholder("금액 입력").first(), "2000000000");
  await next(page);
  await selectHouseCountOne(page);
  await next(page);
  await next(page); // ④ → ⑤ (종전엔 ⑥으로 건너뜀)

  await turnOn(page, "세율특례 §15 해당");
  await turnOn(page, "1가구 1주택 충족");
  await next(page);

  const data = await calc(page);
  expect(data.appliedRate).toBe(0.008);
  expect(data.acquisitionTax).toBe(16_000_000);
});

test("[F-2] 개인 1주택 7.5억 — 결과 화면에 「지방세법 §11①8호 나목」", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "750000000");
  await fillFirstDate(page, "2026", "11", "01");
  await next(page);
  await next(page);
  await selectHouseCountOne(page);
  await next(page);
  await next(page); // ④ → ⑤
  await next(page); // ⑤ → ⑥

  const data = await calc(page);
  expect(data.rateType).toBe("linear_interpolation");
  expect(data.legalBasis as string[]).toContain("지방세법 §11①8호 나목");
  // 「계산 과정」은 접혀 있어도 인쇄용으로 DOM에 남는다(print-wiring-02) — 보이는 사본만 본다
  await expect(page.getByText(/§11①8호 나목/).filter({ visible: true }).first()).toBeVisible();
});

test("[AQ-3] 지분 50% 3.5억 — 선형보간 그래프는 전체 주택 가액 7억 기준 1.67%", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "350000000");
  await fillFirstDate(page, "2026", "11", "01");
  await next(page);
  await next(page);
  await selectHouseCountOne(page);
  await next(page);
  await next(page); // ④ → ⑤
  await next(page); // ⑤ → ⑥ 감면 확인 (Step5 — 지분 토글)
  await turnOn(page, "지분 취득 (공유지분)"); // 기본 0.5

  const data = await calc(page);
  expect(data.appliedRate).toBe(0.0167);
  expect(data.housingShareRateBasis).toBe(700_000_000);
  await expect(page.getByText("전체 주택 가액 7억 원 적용 세율").first()).toBeVisible();
});

/**
 * V-1 · Q-1 (계획: docs/00-pm/acquisition-residual-values.plan.md) — 별장 중과 폐지는 §20 취득일 기준.
 * 등기접수일만 넣은 2024년 매매는 폐지 후라 4%이고, 날짜가 하나도 없으면 ⑧이 막는다.
 */
async function villaPurchase(page: Page) {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) })
    .selectOption("building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "300000000");
}

async function chooseVilla(page: Page) {
  await turnOn(page, "사치성 재산");
  await page.getByText("별장 (2023.3.14 이전 취득분에만 적용)").click();
}

test("[V-1] 별장 매매 · 등기접수일만 2024-01-01 → 폐지 후 4% 13,800,000", async ({ page }) => {
  await villaPurchase(page);
  await page.getByPlaceholder("YYYY").nth(1).fill("2024");
  await page.getByPlaceholder("MM").nth(1).fill("01");
  await page.getByPlaceholder("DD").nth(1).fill("01");
  await next(page);
  await fillAndVerify(page.getByPlaceholder("없으면 신고가액으로 과세"), "300000000");
  await chooseVilla(page);
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const data = await calc(page);
  expect(data.acquisitionDate).toBe("2024-01-01");
  expect(data.isSurcharged).toBe(false);
  expect(data.totalTax).toBe(13_800_000);
});

test("[Q-1] 별장 매매 · 날짜 없음 → 물건 상세에서 「다음」이 막힌다", async ({ page }) => {
  await villaPurchase(page);
  await next(page);
  await chooseVilla(page);
  await next(page);
  await expect(page.getByText(/별장은 취득일이 2023년 3월 14일 전인지/)).toBeVisible();
});

/**
 * V-2 (계획 PR-2) — 매매에서 부담부증여로 바꾸면 숨은 잔금일·등기일·거래금액이 계산 요청에 실리지 않는다.
 */
test("[V-2] 매매 입력 → 부담부증여 전환 — 요청 body에 숨은 날짜·거래금액 없음", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2024", "06", "01"); // 잔금일
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 상속" }) })
    .selectOption("burdened_gift");
  await fillAndVerify(page.getByPlaceholder("부담부증여 전체 시가"), "500000000");
  await fillAndVerify(page.getByPlaceholder("유상분 (채무 승계 금액)"), "200000000");
  await fillFirstDate(page, "2026", "11", "01"); // 증여계약일

  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 6 && !(await calcBtn.isVisible()); i++) await next(page);
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.balancePaymentDate).toBeUndefined();
  expect(body.registrationDate).toBeUndefined();
  expect(body.reportedPrice).toBe(0);
  expect(body.contractDate).toBe("2026-11-01");
  expect(data.acquisitionDate).toBe("2026-11-01");
});

/**
 * V-3 (계획 PR-3 · Q-3 (가)) — 부담부증여 결과 「과세 정보」는 부분별 세율을 보이고,
 * 세율 하나를 전제로 한 중과 흐름도는 나오지 않는다.
 */
test("[V-3] 부담부증여 결과 — 적용세율 부분별 표시 · 중과 흐름도 숨김", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 상속" }) })
    .selectOption("burdened_gift");
  await fillAndVerify(page.getByPlaceholder("부담부증여 전체 시가"), "500000000");
  await fillAndVerify(page.getByPlaceholder("유상분 (채무 승계 금액)"), "200000000");
  await fillFirstDate(page, "2026", "11", "01");

  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 6 && !(await calcBtn.isVisible()); i++) await next(page);
  const data = await calc(page);
  const bg = data.burdenedGiftBreakdown as Record<string, unknown>;
  expect(typeof bg.onerousRate).toBe("number");
  expect(typeof bg.gratuitousRate).toBe("number");
  await expect(page.getByText(/^유상분/).first()).toBeVisible();
  await expect(page.getByText("중과세율 결정 흐름")).toHaveCount(0);
});

/**
 * PR-1·PR-2 (계획: docs/00-pm/acquisition-pre-17473-era.plan.md) — 2020.8.12. 전 취득에는 §13의2가 없다
 * (법률 제17473호 부칙 제2조). 비조정 4주택 매매 2020-03-01은 현행 12% 대신 종전 §11④2호 4%이고,
 * 현행 §13의2 체계를 그리는 흐름도·주택 수별 세율표는 나오지 않는다.
 */
test("[PRE-17473] 비조정 4주택 매매 2020-03-01 → 종전 4% 23,000,000 · 현행 중과 카드 숨김", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2020", "03", "01");
  await next(page);
  await next(page);
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) })
    .selectOption("4");
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const data = await calc(page);
  expect(data.acquisitionDate).toBe("2020-03-01");
  expect(data.pre17473Regime).toBe("before_enforcement");
  expect(data.appliedRate).toBe(0.04);
  expect(data.totalTax).toBe(23_000_000);
  await expect(page.getByText(/2020\.8\.12\. 전입니다/).first()).toBeVisible();
  await expect(page.getByText("중과세율 결정 흐름")).toHaveCount(0);
  await expect(page.getByText("보유 주택 수별 세율 시뮬레이션")).toHaveCount(0);
});

/**
 * PR-3 (계획: docs/00-pm/acquisition-pre-17473-era.plan.md · Q-1 (나)) — 2020.1.1. 전 취득한 6억 초과
 * 9억 이하 주택은 종전 §11①8호 2%(법률 제16855호 부칙 제3조). 2019년 계약 + 공동주택 분양계약이면
 * 2022.12.31.까지 취득분도 2%(같은 법 부칙 제14조).
 */
test("[16855] 8억 매매 잔금 2019-06-01 → 종전 2% 본세 16,000,000", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "800000000");
  await fillFirstDate(page, "2019", "06", "01");
  await next(page);
  await next(page);
  await selectHouseCountOne(page);
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const data = await calc(page);
  expect(data.housingRateEra).toBe("pre_16855");
  expect(data.appliedRate).toBe(0.02);
  expect(data.acquisitionTax).toBe(16_000_000);
});

test("[16855] 2019-12-01 분양계약 · 잔금 2022-06-01 · 8억 → 「공동주택 분양계약」 켜면 2%", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "800000000");
  await fillFirstDate(page, "2022", "06", "01");
  const sale = page.getByTestId("acq-sale-contract-date");
  await sale.getByPlaceholder("YYYY").fill("2019");
  await sale.getByPlaceholder("MM").fill("12");
  await sale.getByPlaceholder("DD").fill("01");
  await turnOn(page, "공동주택 분양계약");
  await next(page);
  await next(page);
  await selectHouseCountOne(page);
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const data = await calc(page);
  expect(data.housingRateEra).toBe("addenda_14");
  expect(data.appliedRate).toBe(0.02);
});

/**
 * 생애최초 §36의3 연혁 (계획: docs/00-pm/acquisition-first-home-era.plan.md) — 2022.6.20. 이전 취득은
 * 종전 ①(부부 합산소득 7천만원 이하 · 3억(수도권 4억) 이하 · 1.5억 초과 50% 경감).
 */
test("[36의3] 수도권 3.5억 잔금 2021-03-01 · 생애최초 + 소득 7천만원 이하 → 감면 1,750,000", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "350000000");
  await fillFirstDate(page, "2021", "03", "01");
  await next(page);
  await next(page);
  await selectHouseCountOne(page);
  // 종전 3억/수도권 4억 판정 칸 — 「중과 분기」 단계의 「수도권 소재」
  for (let i = 0; i < 3 && !(await toggleSwitch(page, "수도권 소재").isVisible()); i++) await next(page);
  await turnOn(page, "수도권 소재");
  for (let i = 0; i < 5 && !(await toggleSwitch(page, "생애최초 주택 구매 감면 신청").isVisible()); i++) await next(page);
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  await expect(toggleSwitch(page, "소형주택 (감면 한도 300만원)")).toBeDisabled();
  await turnOn(page, "부부 합산소득 7천만원 이하");
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.firstHomeIncomeWithin70M).toBe(true);
  expect(body.isMetropolitanRegion).toBe(true);
  expect(data.acquisitionTax).toBe(3_500_000);
  expect(data.reductionAmount).toBe(1_750_000);
  expect(data.reductionType).toBe("first_home");
});

/**
 * 감면 부가세 (계획: docs/00-pm/acquisition-reduction-surtax.plan.md) — 지방교육세 감면(지방세법 §151①1호 다목1))
 * · 감면분 농특세(농특세법 §5①1호 · 국민주택 규모 초과라 비과세 아님).
 */
test("[감면부가세] 수도권 3.5억 100㎡ 잔금 2021-03-01 · 생애최초 50% → 교육세 감면·감면분 농특세 · 6호 감면 · 2,625,000", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "350000000");
  await fillFirstDate(page, "2021", "03", "01");
  await next(page);
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "100");
  await next(page);
  await selectHouseCountOne(page);
  for (let i = 0; i < 3 && !(await toggleSwitch(page, "수도권 소재").isVisible()); i++) await next(page);
  await turnOn(page, "수도권 소재");
  for (let i = 0; i < 5 && !(await toggleSwitch(page, "생애최초 주택 구매 감면 신청").isVisible()); i++) await next(page);
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  await turnOn(page, "부부 합산소득 7천만원 이하");
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const data = await calc(page);
  expect(data.reductionAmount).toBe(1_750_000);
  expect(data.localEducationTaxReduction).toBe(175_000);
  expect(data.ruralSpecialTaxOnReduction).toBe(350_000);
  expect(data.ruralSpecialTaxReduction).toBe(350_000); // §5①6호 2% 치환 세액 7,000,000 × 50% 재적용
  expect(data.totalTaxAfterReduction).toBe(2_625_000);
  await expect(page.getByText("지방교육세 감면 (-)").first()).toBeVisible();
  await expect(page.getByText("감면분 농어촌특별세 (+)").first()).toBeVisible();
  await expect(page.getByText("농어촌특별세 부과분 감면 (-)").first()).toBeVisible();
});

/**
 * 생애최초 소형주택 300만원 한도 요건 대조 (계획: docs/00-pm/acquisition-first-home-small-house-check.plan.md)
 * — §36의3①1호 가~다목(60㎡·3억/수도권 6억)은 ⑧이 막고, 라목(인구감소지역)은 2026.1.1. 이후 별도 토글.
 */
async function toFirstHomeStep(page: Page, price: string, y: string, area: string) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), price);
  await fillFirstDate(page, y, "06", "01");
  await next(page);
  await fillAndVerify(page.getByTestId("acq-area-sqm"), area);
  await next(page);
  await selectHouseCountOne(page);
  for (let i = 0; i < 6 && !(await toggleSwitch(page, "생애최초 주택 구매 감면 신청").isVisible()); i++) await next(page);
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  if (parseFloat(area) <= 85) await pickCollectiveHousing(page);
}

test("[소형주택] 2025 비수도권 2.5억 100㎡ · 소형주택 토글 → ⑧ 「전용면적 60㎡ 초과」로 계산 차단", async ({ page }) => {
  await toFirstHomeStep(page, "250000000", "2025", "100");
  await turnOn(page, "소형주택 (감면 한도 300만원)");
  await expect(toggleSwitch(page, "인구감소지역 주택 (감면 한도 300만원)")).toHaveAttribute("data-disabled", "");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/전용면적 60㎡ 초과/).first()).toBeVisible();
  await expect(page.getByText(/최종 납부세액/)).toHaveCount(0);
});

test("[인구감소지역] 2026 비수도권 5억 100㎡ · 라목 토글 → 300만 한도 · 3,800,000", async ({ page }) => {
  await toFirstHomeStep(page, "500000000", "2026", "100");
  await turnOn(page, "인구감소지역 주택 (감면 한도 300만원)");
  const data = await calc(page);
  expect(data.reductionAmount).toBe(3_000_000);
  expect(data.totalTaxAfterReduction).toBe(3_800_000);
  const steps = data.steps as { label: string }[];
  expect(steps.some((st) => st.label === "생애최초 감면 (인구감소지역 300만 한도)")).toBe(true);
  await expect(page.getByText("생애최초 감면 — 취득세 (-)").first()).toBeVisible();
});

/**
 * 출산·양육(지특법 §36의5) · 전세사기피해자(§36의4) 정액 공제형 감면
 * (계획: docs/00-pm/acquisition-birth-jeonse-reduction.plan.md) — 5억 100㎡ 잔금 2026-03-01 (신본문 · 산출세액 500만원).
 * 감면 후 합계 손계산: 6,500,000 − 5,000,000(본세) − 500,000(교육세) − 500,000(6호) + 1,000,000(감면분 농특세) = 1,500,000
 */
async function toBirthJeonseStep(page: Page) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2026", "03", "01");
  await next(page);
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "100");
  await next(page);
  await selectHouseCountOne(page);
  for (let i = 0; i < 6 && !(await toggleSwitch(page, "출산·양육 주택 취득 감면 신청").isVisible()); i++) await next(page);
}

test("[36의5] 출산·양육 ON · 출산일 · 1가구 1주택 → 취득세 면제 · 감면 후 1,500,000 · body 3필드", async ({ page }) => {
  await toBirthJeonseStep(page);
  await turnOn(page, "출산·양육 주택 취득 감면 신청");
  await expect(page.getByText("자녀 출산일")).toBeVisible();
  await fillFirstDate(page, "2026", "01", "10");
  await turnOn(page, "1가구 1주택 (영 §17의4①)");
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.isBirthChildcare).toBe(true);
  expect(body.childBirthDate).toBe("2026-01-10");
  expect(body.birthOneHomeHousehold).toBe(true);
  expect(data.reductionType).toBe("birth_childcare");
  expect(data.reductionAmount).toBe(5_000_000);
  expect(data.totalTaxAfterReduction).toBe(1_500_000);
  await expect(page.getByText("출산·양육 감면 — 취득세 (-)").first()).toBeVisible();
});

test("[36의5] 출산·양육 ON · 출산일 비움 → ⑧ 계산 차단", async ({ page }) => {
  await toBirthJeonseStep(page);
  await turnOn(page, "출산·양육 주택 취득 감면 신청");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/자녀 출산일이 필요합니다/).first()).toBeVisible();
  await expect(page.getByText(/최종 납부세액/)).toHaveCount(0);
});

test("[36의4] 전세사기피해자 ON → 산출세액 500만 → 200만원 공제 · body", async ({ page }) => {
  await toBirthJeonseStep(page);
  await turnOn(page, "전세사기피해자 주택 취득 감면 신청");
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.isJeonseFraudVictim).toBe(true);
  expect(data.reductionType).toBe("jeonse_fraud");
  expect(data.reductionAmount).toBe(2_000_000);
  await expect(page.getByText("전세사기피해자 감면 — 취득세 (-)").first()).toBeVisible();
});

/**
 * 취득세 감면 법령 갭 2026-12-16 — 자경농지 지특령 §3 요건(R3~R5) · 생애최초 §36의3② 공동취득 한도(R6)
 */
test("[감면갭 R3~R5] 농지 2억 매매 2026-06-01 · 자경농지 새 요건 → 면적 비우면 막힘 · 채우면 50% 3,000,000", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 (전·답·과수원·축산용 목장용지)" }) })
    .selectOption("land_farmland");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, "2026", "06", "01");
  for (let i = 0; i < 6 && !(await toggleSwitch(page, "자경농지 50% 감면 신청").isVisible()); i++) await next(page);
  await turnOn(page, "자경농지 50% 감면 신청");
  await turnOn(page, "직전 연도 농업 외 종합소득금액이 기준 금액 미만");
  await turnOn(page, "농지가 도시지역 밖에 있음");
  await fillAndVerify(page.getByPlaceholder("영농 종사 연수"), "5");
  await fillAndVerify(page.getByPlaceholder("소재지에서 거주지까지 거리"), "10");
  await fillAndVerify(page.getByPlaceholder("취득 면적"), "3000");
  // 기존 소유 면적 비움 → ⑧ 차단
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);
  await calcBtn.click();
  await expect(page.getByText(/이미 소유한 논·밭·과수원 면적을 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByPlaceholder("이미 소유한 면적"), "0");

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body).toMatchObject({
    isSelfCultivatedFarmer: true, nonFarmIncomeBelowLimit: true, farmlandOutsideUrbanArea: true,
    existingFarmlandArea: 0, farmlandArea: 3000, farmlandLocationDistance: 10, farmingYears: 5,
    selfCultivationLandKind: "field",
  });
  expect(data.acquisitionTax).toBe(6_000_000);
  expect(data.reductionType).toBe("self_cultivation");
  expect(data.reductionAmount).toBe(3_000_000);
});

/** 지특령 §3②3호 지목별 한도(목장용지 25만·임야 30만㎡) · 지특법 §6① 농지 조성용 임야(물건 유형 「토지」) */
test("[감면갭 지목] 토지 2억 2026-06-01 · 농지 조성용 임야 290,000㎡ 보유 + 20,000㎡ → 경감대상 10,000㎡ · 감면 2,000,000", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "토지 (주택 외)" }) })
    .selectOption("land");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, "2026", "06", "01");
  const title = "자경농민의 농지 조성용 임야 50% 감면 신청";
  for (let i = 0; i < 6 && !(await toggleSwitch(page, title).isVisible()); i++) await next(page);
  await turnOn(page, title);
  await expect(page.getByText("취득 농지 지목")).toHaveCount(0);
  await expect(page.getByText("농업진흥지역 안의 논·밭·과수원")).toHaveCount(0);
  await turnOn(page, "직전 연도 농업 외 종합소득금액이 기준 금액 미만");
  await turnOn(page, "임야가 도시지역 밖에 있음");
  await fillAndVerify(page.getByPlaceholder("영농 종사 연수"), "5");
  await fillAndVerify(page.getByPlaceholder("소재지에서 거주지까지 거리"), "10");
  await fillAndVerify(page.getByPlaceholder("취득 면적"), "20000");
  await expect(page.getByText(/본인·배우자가 이미 소유한 임야 면적/)).toBeVisible();
  await fillAndVerify(page.getByPlaceholder("이미 소유한 면적"), "290000");

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body).toMatchObject({ propertyType: "land", isSelfCultivatedFarmer: true, selfCultivationLandKind: "forest", farmlandArea: 20000, existingFarmlandArea: 290000 });
  expect(data.acquisitionTax).toBe(8_000_000);
  expect(data.reductionType).toBe("self_cultivation");
  expect(data.reductionAmount).toBe(2_000_000);
  expect(data.ruralSpecialTax).toBe(0);
});

test("[감면갭 지목] 농지 2억 2026-06-01 · 목장용지 30,000㎡ 보유 + 3,000㎡ → 한도 25만 이내 · 감면 3,000,000", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 (전·답·과수원·축산용 목장용지)" }) })
    .selectOption("land_farmland");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, "2026", "06", "01");
  for (let i = 0; i < 6 && !(await toggleSwitch(page, "자경농지 50% 감면 신청").isVisible()); i++) await next(page);
  await turnOn(page, "자경농지 50% 감면 신청");
  await page.getByRole("radio", { name: /목장용지/ }).check();
  await expect(page.getByText("농업진흥지역 안의 논·밭·과수원")).toHaveCount(0);
  await turnOn(page, "직전 연도 농업 외 종합소득금액이 기준 금액 미만");
  await turnOn(page, "농지가 도시지역 밖에 있음");
  await fillAndVerify(page.getByPlaceholder("영농 종사 연수"), "5");
  await fillAndVerify(page.getByPlaceholder("소재지에서 거주지까지 거리"), "10");
  await fillAndVerify(page.getByPlaceholder("취득 면적"), "3000");
  await fillAndVerify(page.getByPlaceholder("이미 소유한 면적"), "30000");

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body).toMatchObject({ selfCultivationLandKind: "pasture", existingFarmlandArea: 30000 });
  expect(data.reductionAmount).toBe(3_000_000);
});

test("[감면갭 R6] 5억 주택 지분 50% 2026-03-01 · 생애최초 → 한도 200만 × 1/2 = 감면 1,000,000 (조심 2025지2487)", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "250000000");
  await fillFirstDate(page, "2026", "03", "01");
  await next(page);
  await next(page);
  await selectHouseCountOne(page);
  for (let i = 0; i < 5 && !(await toggleSwitch(page, "생애최초 주택 구매 감면 신청").isVisible()); i++) await next(page);
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  await turnOn(page, "지분 취득 (공유지분)");
  const calcBtn = page.getByRole("button", { name: /취득세 계산/ });
  for (let i = 0; i < 5 && !(await calcBtn.isVisible()); i++) await next(page);
  // 다른 공동취득자 감면액 칸은 없다 — 한도는 지분으로만 정한다
  await expect(page.getByPlaceholder("다른 공동취득자 감면액")).toHaveCount(0);

  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/acquisition") && r.method() === "POST");
  const data = await calc(page);
  const body = (await reqP).postDataJSON() as Record<string, unknown>;
  expect(body.acquisitionOwnershipShare).toBe(0.5);
  expect(body).not.toHaveProperty("firstHomeCoAcquirersReduction");
  expect(data.acquisitionTax).toBe(2_500_000);
  expect(data.reductionType).toBe("first_home");
  expect(data.reductionAmount).toBe(1_000_000);
});

/**
 * 민간임대사업자 감면(지특법 §31·§31의3·§177의2) — 계획 acquisition-private-rental-31-3 PR-B.
 * 카드는 5단계(감면 확인)에 있고, 계산 요청 body에 임대 칸이 실린다.
 */
async function goToStep5(page: Page, isHousing: boolean) {
  if (isHousing) {
    await next(page); // 0 → 1
    await next(page); // 1 → 2
    await selectHouseCountOne(page);
    await next(page); // 2 → 3
  } else {
    await next(page); // 0 → 1
    await next(page); // 1 → 3 (비주택은 주택 현황 건너뜀)
  }
  await next(page); // 3 → 4
  await next(page); // 4 → 5
}

async function calcWithBody(page: Page) {
  const respP = page.waitForResponse(
    (r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return { data: (json.data ?? json) as Record<string, unknown>, body: resp.request().postDataJSON() as Record<string, unknown> };
}

test("[RENTAL-a] 2025 분양 오피스텔 50㎡ 2억 — 감면 85% 6,800,000 · 요청 body에 임대 칸", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) })
    .selectOption("building");
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "200000000");
  await fillFirstDate(page, "2025", "06", "10");
  await goToStep5(page, false);

  await turnOn(page, "민간임대사업자 취득세 감면 신청");
  await page.getByRole("radio", { name: /장기일반민간임대주택/ }).check();
  await fillFirstDate(page, "2025", "06", "20");
  await page.getByRole("radio", { name: /^오피스텔/ }).check();
  await fillAndVerify(page.getByPlaceholder("숫자 입력").first(), "50");
  await turnOn(page, "건축주로부터 실제 입주한 사실이 없는");
  await fillAndVerify(page.getByPlaceholder("금액 입력"), "0");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isPrivateRentalReduction: true, rentalRegistrationType: "long_general", rentalRegistrationDate: "2025-06-20",
    rentalUnitKind: "officetel", rentalFirstFromBuilder: true, areaSqm: 50, minTaxSameOwnerPriorTax: 0,
  });
  expect(data.reductionType).toBe("private_rental");
  expect(data.reductionAmount).toBe(6_800_000);
  await expect(page.getByTestId("rental-reduction-detail")).toContainText("6,800,000원");
});

test("[RENTAL-b] 2025 분양 아파트 외 공동주택 70㎡ 20호 3억 — 50% 경감 1,500,000", async ({ page }) => {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "300000000");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "70");
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await pickCollectiveHousing(page);

  await turnOn(page, "민간임대사업자 취득세 감면 신청");
  await page.getByRole("radio", { name: /장기일반민간임대주택/ }).check();
  await fillFirstDate(page, "2025", "06", "20");
  await page.getByRole("radio", { name: /^아파트 외 공동주택/ }).check();
  await turnOn(page, "건축주로부터 실제 입주한 사실이 없는");
  await turnOn(page, "장기임대주택 20호 이상 취득·보유");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({
    isPrivateRentalReduction: true, rentalUnitKind: "other_multi_unit", rentalLongTerm20Units: true, areaSqm: 70,
  });
  expect(data.reductionType).toBe("private_rental");
  expect(data.reductionAmount).toBe(1_500_000);
});

test("[RENTAL-c] 증여 선택 — 민간임대사업자 카드 미노출", async ({ page }) => {
  await open(page);
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "건물 (비주거용)" }) })
    .selectOption("building");
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "농지 상속" }) })
    .selectOption("gift");
  await fillFirstDate(page, "2025", "06", "10");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByPlaceholder("없으면 신고가액으로 과세"), "300000000");
  await next(page); // 1 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await expect(page.getByRole("button", { name: /취득세 계산/ })).toBeVisible(); // 마지막 단계(감면 확인)까지 도달했다
  await expect(page.getByText("민간임대사업자 취득세 감면 신청")).toHaveCount(0);
});
