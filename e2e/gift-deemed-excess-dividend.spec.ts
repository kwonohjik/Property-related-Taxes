import { test, expect, type Page } from "@playwright/test";
import { calcAndWaitResult } from "./_helpers/tax-flow";

/**
 * E2E: §41의2 초과배당 증여 — 주주 테이블 자동산정·소득세 모드·결과 검증
 *
 * anchor 케이스:
 *  주주 3명: 최대주주(60%, 0원), 특수관계인(30%, 1억), 기타(10%, 5백만)
 *  소득세모드 = exempt → 소득세 0원
 *  → 초과배당금액 = 63,000,000
 *  → 증여재산가액 = 63,000,000
 *
 * 산정 근거:
 *  총배당 = 0 + 100,000,000 + 5,000,000 = 105,000,000
 *  특관인 비례배당 = 105,000,000 × 30% = 31,500,000
 *  ① = 100,000,000 - 31,500,000 = 68,500,000
 *  최대주주 과소 = 63,000,000 (비례배당 105M×60% - 0)
 *  기타 과소 = 5,500,000 (비례배당 105M×10% - 5M)
 *  총과소 = 68,500,000
 *  ② = 63,000,000 / 68,500,000
 *  초과배당금액 = 68,500,000 × ② = 63,000,000
 */

/**
 * 공통 증여일(= 배당지급일, §41의2①) 입력 헬퍼.
 * excess_dividend 모달의 DateInput은 공통 증여일 1개뿐 (edDividendDate 폐지).
 * DateInput placeholder="YYYY"/"MM"/"DD" 기반 접근.
 */
async function fillGiftDate(
  dialog: ReturnType<Page["getByTestId"]>,
  yyyy: string,
  mm: string,
  dd: string,
) {
  await dialog.getByPlaceholder("YYYY").fill(yyyy);
  await dialog.getByPlaceholder("MM").fill(mm);
  await dialog.getByPlaceholder("DD").fill(dd);
}

/** 주주 행 추가 후 이름·역할·배당·지분율 입력 */
async function addShareholder(
  dialog: ReturnType<Page["getByTestId"]>,
  opts: {
    name: string;
    role: "major_shareholder" | "related_party" | "other";
    dividend: string;
    ratio: string;
  },
) {
  // 주주 추가 버튼 클릭
  await dialog.getByRole("button", { name: "+ 주주 추가" }).click();

  // 마지막 행을 타겟으로 사용
  const rows = dialog.locator("table tbody tr");
  const row = rows.last();

  // 이름 입력 (placeholder="주주명")
  await row.getByPlaceholder("주주명").fill(opts.name);

  // 역할 설정 — 기본값이 "other". 원하는 role까지 클릭
  // ROLE_CYCLE: major_shareholder → related_party → other → major_shareholder ...
  // 기본값 "other"부터 시작해 목표 role까지 순환
  const roleMap: Record<string, number> = {
    major_shareholder: 1, // other → major (1번)
    related_party: 2,    // other → major → related (2번)
    other: 0,            // already "other"
  };
  const clickCount = roleMap[opts.role];
  const roleBtn = row.getByRole("button", { name: /최대주주등|특수관계인|기타/ });
  for (let i = 0; i < clickCount; i++) {
    await roleBtn.click();
  }

  // 배당금 입력 (placeholder="실수령 배당금")
  await row.getByPlaceholder("실수령 배당금").fill(opts.dividend);

  // 지분율 입력 (placeholder="지분율")
  await row.getByPlaceholder("지분율").fill(opts.ratio);
}

test.describe("§41의2 초과배당 — E2E spec", () => {
  test("2015.12.31. 배당: §41의2 시행 전이라 계산 차단", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2015", "12", "31");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "800000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByText("법률 제13557호 부칙 §2", { exact: false }).first()).toBeVisible();
    await expect(page.getByTestId("deemed-result-value")).toHaveCount(0);
  });

  test("구법(2019 배당): 증여세 < 소득세 상당액 → 과세 제외, 관계 미선택은 차단", async ({ page }) => {
    // 초과배당 4억 · 소득세 상당액 134,600,000 > 증여세 60,000,000 (개정 전 §41의2③)
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2019", "6", "1");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "800000000", ratio: "50" });
    await expect(dialog.getByText("증여자와의 관계 (필수", { exact: false })).toBeVisible();

    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByText("과세 여부 판정에 증여자와의 관계 선택이 필요합니다").first()).toBeVisible();

    if (!(await dialog.isVisible())) await page.getByTestId("deemed-type-excess_dividend").click();
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByTestId("deemed-exclusion")).toContainText("소득세 상당액보다 적어", { timeout: 15_000 });
    await expect(page.getByTestId("ed-legacy-credit")).toContainText("60,000,000");
    await expect(page.getByTestId("ed-legacy-credit")).toContainText("134,600,000");
    await expect(page.getByTestId("ed-aggregation-excluded")).toBeVisible();
  });

  test("구법(2016.2.1. 배당): 4구간 율표 소득세 상당액 3,780,600,000 + 시행규칙 시행 전 확인 필요 고지", async ({ page }) => {
    // 초과배당 100억 · 3,760만 + (100억 − 1.5억) × 38% = 3,780,600,000 (2018년 6구간이면 4,164,600,000)
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2016", "2", "1");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "20000000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByTestId("ed-legacy-credit")).toContainText("3,780,600,000", { timeout: 15_000 });
    await expect(page.getByText("4구간 율표 (2016년 배당)")).toBeVisible();
    await expect(page.getByTestId("ed-rate-before-rule-notice")).toContainText("2016.3.21.");
  });

  test("2022 배당 20억: 2021.3.16.자 7구간 율표(10억 초과 45%) → 소득세 상당액 834,600,000", async ({ page }) => {
    // 3억8,460만 + (20억 − 10억) × 45% = 834,600,000 → 증여재산가액 1,165,400,000
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2022", "6", "1");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "4000000000", ratio: "50" });
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByTestId("deemed-result-value")).toContainText("1,165,400,000", { timeout: 15_000 });
    await expect(page.getByText("7구간 율표 (2021.3.16.~2024.3.21. 배당)")).toBeVisible();
    await expect(page.getByText("834,600,000").first()).toBeVisible();
  });

  test("구법(2019 배당) 과세분 → 증여세 계산기: 소득세 상당액이 산출세액에서 공제된다", async ({ page }) => {
    // 초과배당 100억 · 산출 4,515,000,000 − 소득세 상당액 4,164,600,000 → 신고세액공제 3% → 339,888,000
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2019", "6", "1");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "20000000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("10,000,000,000", { timeout: 15_000 });

    await page.getByText("이 금액으로 증여세 계산하기").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await page.locator("select").first().selectOption("father");
    await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
    await expect(page.getByText("초과배당에 따른 이익 증여이익").first()).toBeVisible();
    await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
    await calcAndWaitResult(page, { taxType: "gift" });

    await expect(page.getByTestId("besshi10-0-㉜")).toContainText("4,515,000,000");
    await expect(page.getByTestId("besshi10-0-㊵")).toContainText("10,512,000");
    await expect(page.getByTestId("besshi10-0-㊶")).toContainText("4,164,600,000");
    await expect(page.getByText("초과배당 소득세 상당액 공제").first()).toBeVisible();
    await expect(page.getByText("339,888,000").first()).toBeVisible();
  });

  test("구법(2019 배당) 기적용 공제만 입력 → 증여세 계산기: 증여자·기사용 공제가 넘어가 공제를 다시 주지 않는다", async ({ page }) => {
    // ED-1(2026-12-06) — 사전증여 행 없이 기적용 공제 5천만 · 산출 4,540,000,000 − 4,164,600,000 → 3% → 364,138,000
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2019", "6", "1");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "20000000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await dialog.getByLabel("10년 내 기적용 공제 누계 (선택)").fill("50000000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("10,000,000,000", { timeout: 15_000 });

    await page.getByText("이 금액으로 증여세 계산하기").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    // 증여자를 다시 고르지 않는다 — 증여의제 화면의 관계가 넘어온다
    await expect(page.locator("select").first()).toHaveValue("father");
    await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
    await calcAndWaitResult(page, { taxType: "gift" });

    await expect(page.getByTestId("besshi10-0-㉜")).toContainText("4,540,000,000");
    await expect(page.getByTestId("besshi10-0-㊶")).toContainText("4,164,600,000");
    await expect(page.getByText("364,138,000").first()).toBeVisible();
  });

  test("2017 손자녀 배당: 소득세 상당액은 §56 산출세액까지만 — 화면·계산기 모두 할증액이 남는다", async ({ page }) => {
    // 초과배당 30억 · §56 1,020,000,000 · §57 306,000,000 · 소득세 상당액 1,170,600,000 (2017.12.19. 개정 전 §41의2②)
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2017", "6", "1");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "6000000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await dialog.getByTestId("ed-generation-skip-toggle").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const credit = page.getByTestId("ed-legacy-credit");
    await expect(credit).toContainText("할증 제외 산출세액 한도", { timeout: 15_000 });
    await expect(credit).toContainText("1,020,000,000");
    await expect(page.getByTestId("ed-legacy-surcharge-notice")).toContainText("306,000,000");
    await expect(page.getByTestId("ed-legacy-surcharge-check")).toContainText("확인 필요");
    await expect(page.getByTestId("ed-legacy-surcharge-check")).toContainText("306,000,000");

    await page.getByText("이 금액으로 증여세 계산하기").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await page.locator("select").first().selectOption("grandparent");
    await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
    await calcAndWaitResult(page, { taxType: "gift" });

    await expect(page.getByTestId("besshi10-0-㊶")).toContainText("1,020,000,000");
    await expect(page.getByText("284,580,000").first()).toBeVisible();
    await expect(page.getByText("§56 산출세액(기납부세액공제 후)", { exact: false }).first()).toBeVisible();
    await expect(page.getByText("확인 필요 — 2017.12.31. 이전 배당의 세대생략 할증", { exact: false }).first()).toBeVisible();
  });

  test("구법 + 10년 사전증여(§47②): 합산 비교세액 4,200,000 ≥ 소득세 2,940,000 → 과세·이관 1,222,200", async ({ page }) => {
    // 서면-2017-상속증여-2493 사실관계 — 합산하지 않으면 과세 제외가 되는 구간
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2019", "3", "25");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "42000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await dialog.getByTestId("ed-prior-add").click();
    await fillGiftDate(dialog.getByTestId("ed-prior-date-0"), "2015", "5", "1");
    await dialog.getByTestId("ed-prior-amount-0").fill("230000000");
    await dialog.getByTestId("ed-prior-base-0").fill("180000000");
    await dialog.getByTestId("ed-prior-tax-0").fill("26000000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const legacy = page.getByTestId("ed-legacy-credit");
    await expect(legacy).toContainText("30,200,000", { timeout: 15_000 });
    await expect(legacy).toContainText("26,000,000");
    await expect(legacy).toContainText("4,200,000");
    await expect(legacy).toContainText("1,260,000");

    await page.getByText("이 금액으로 증여세 계산하기").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await expect(page.locator("select").first()).toHaveValue("father");
    await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
    await calcAndWaitResult(page, { taxType: "gift" });
    await expect(page.getByTestId("besshi10-0-㊶")).toContainText("2,940,000");
    await expect(page.getByText("1,222,200").first()).toBeVisible();
  });

  test("현행(2025) 정산 + 10년 사전증여: 당초 27,924,360 → 정산 환급 2,704,360 · 이관 결정세액 일치", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2025", "6", "30");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "400000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await expect(dialog.getByTestId("ed-prior-gifts")).toHaveCount(0); // 정산을 켜기 전
    await dialog.getByTestId("ed-settlement-toggle").click();
    await dialog.getByLabel("실제 소득세납부세액 (§31의2④)").fill("70000000");
    await dialog.getByTestId("ed-prior-add").click();
    await fillGiftDate(dialog.getByTestId("ed-prior-date-0"), "2020", "5", "1");
    await dialog.getByTestId("ed-prior-amount-0").fill("150000000");
    await dialog.getByTestId("ed-prior-base-0").fill("100000000");
    await dialog.getByTestId("ed-prior-tax-0").fill("10000000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    const settlement = page.getByTestId("ed-settlement");
    await expect(settlement).toContainText("27,924,360", { timeout: 15_000 });
    await expect(settlement).toContainText("25,220,000");
    await expect(settlement).toContainText("2,704,360");

    await page.getByText("이 금액으로 증여세 계산하기").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await expect(page.locator("select").first()).toHaveValue("father");
    await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
    await calcAndWaitResult(page, { taxType: "gift" });
    await expect(page.getByText("27,924,360").first()).toBeVisible();
  });

  test("주 케이스: 주주 3명 + 소득세 비과세 → 증여재산가액 63,000,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");

    // 1. 유형 선택 → 모달 오픈
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await expect(dialog).toBeVisible();

    // 2. 공통 증여일(=배당지급일, §41의2①) 입력 (2025-03-15)
    await fillGiftDate(dialog, "2025", "3", "15");

    // 3. 주주 3명 추가
    // 3-1. 최대주주 (60%, 0원)
    await addShareholder(dialog, {
      name: "최대주주A",
      role: "major_shareholder",
      dividend: "0",
      ratio: "60",
    });

    // 4-2. 특수관계인 (30%, 1억)
    await addShareholder(dialog, {
      name: "특수관계인B",
      role: "related_party",
      dividend: "100000000",
      ratio: "30",
    });

    // 4-3. 기타 (10%, 5백만)
    await addShareholder(dialog, {
      name: "기타C",
      role: "other",
      dividend: "5000000",
      ratio: "10",
    });

    // 5. 소득세 모드 = 비과세 (exempt)
    await dialog.getByTestId("ed-mode-exempt").click();

    // 6. 모달 확인
    await page.getByTestId("deemed-detail-confirm").click();

    // 7. 계산 버튼
    await page.getByTestId("deemed-calc-btn").click();

    // 8. 결과 검증 — 증여재산가액 63,000,000
    const resultValue = page.getByTestId("deemed-result-value");
    await expect(resultValue).toContainText("63,000,000", { timeout: 15_000 });

    // 9. 초과배당금액 자동산정 내역 섹션 표시 확인
    await expect(page.getByTestId("ed-calc-detail")).toBeVisible();

    // 10. 소득세 상당액 상세 섹션 표시 확인
    await expect(page.getByTestId("ed-income-tax-detail")).toBeVisible();
  });

  test("보조 케이스: 동일 주주 + 소득세 율표(undetermined) → 증여재산가액 53,644,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");

    // 유형 선택
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await expect(dialog).toBeVisible();

    // 공통 증여일(=배당지급일)
    await fillGiftDate(dialog, "2025", "3", "15");

    // 주주 3명 추가 (동일 구성)
    await addShareholder(dialog, {
      name: "최대주주A",
      role: "major_shareholder",
      dividend: "0",
      ratio: "60",
    });
    await addShareholder(dialog, {
      name: "특수관계인B",
      role: "related_party",
      dividend: "100000000",
      ratio: "30",
    });
    await addShareholder(dialog, {
      name: "기타C",
      role: "other",
      dividend: "5000000",
      ratio: "10",
    });

    // 소득세 모드 = 율표 자동 (undetermined) — INITIAL_DEEMED 기본값이라 별도 클릭 불요.
    // (버그 수정: store default "undetermined" = display = api = validate 4자 일치 — 우회 제거)

    // 모달 확인
    await page.getByTestId("deemed-detail-confirm").click();

    // 계산
    await page.getByTestId("deemed-calc-btn").click();

    // 결과 확인
    // 초과배당금액 63,000,000
    // 소득세 상당액(율표 undetermined, 2025 = 7구간)
    // 63,000,000에서 소득세 상당액(8,060,000 + (63,000,000-57,600,000)×24% = 9,356,000) 차감
    // 증여재산가액 = 63,000,000 - 9,356,000 = 53,644,000
    const resultValue = page.getByTestId("deemed-result-value");
    await expect(resultValue).toContainText("53,644,000", { timeout: 15_000 });

    // 율표 적용 라벨 확인 (7구간 rate table)
    await expect(page.getByTestId("ed-income-tax-detail")).toBeVisible();
  });

  test("특수관계인 2명 — 병을 계산 대상으로 고르면 병 1인분 43,000,000 (종전 합산 325,940,000)", async ({ page }) => {
    // 법 §41의2① 「본인이」 · 별지 제10호의5서식(수증자 1명) — 초과배당은 특수관계인 1인 단위다.
    // 총배당 10억: 갑 50% 0 · 을 25% 7억(4.5억 초과) · 병 25% 3억(5천만 초과) → 병 5천만 − 소득세 상당액 7백만
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2025", "6", "30");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "700000000", ratio: "25" });
    await addShareholder(dialog, { name: "병", role: "related_party", dividend: "300000000", ratio: "25" });
    await dialog.getByTestId("ed-target-donee").selectOption({ label: "병" });
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();

    await expect(page.getByTestId("deemed-result-value")).toContainText("43,000,000", { timeout: 15_000 });
    const donees = page.getByTestId("ed-donee-table");
    await expect(donees).toContainText("450,000,000"); // 을
    await expect(donees.locator("tr", { hasText: "병" })).toContainText("계산 대상");
  });

  test("2020 배당 + 1년 이내 과세된 초과배당(§43②): 합산 소득세 상당액 → 이번 회차 2,100,000,000", async ({ page }) => {
    // 1차 100억(공제 4,164,600,000) + 2차 50억 → 합산 150억 율표 6,264,600,000 − 4,164,600,000
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2020", "8", "28");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "10000000000", ratio: "50" });
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await dialog.getByTestId("ed-prior-add").click();
    await fillGiftDate(dialog.getByTestId("ed-prior-date-0"), "2020", "3", "27");
    await dialog.getByTestId("ed-prior-amount-0").fill("10000000000");
    await dialog.getByTestId("ed-prior-base-0").fill("9950000000");
    await dialog.getByTestId("ed-prior-tax-0").fill("4515000000");
    await dialog.getByTestId("ed-prior-excess-0").click();
    await dialog.getByTestId("ed-prior-credited-0").fill("4164600000");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("5,000,000,000", { timeout: 15_000 });
    await expect(page.getByTestId("ed-annual-aggregation-row")).toHaveCount(4);
    await expect(page.getByTestId("ed-income-tax-detail")).toContainText("2,100,000,000");
    await expect(page.getByTestId("ed-legacy-credit")).toContainText("400,000,000");
    await expect(page.getByTestId("ed-annual-aggregation-notice")).toContainText("과세되지 않은 초과배당");

    await page.getByText("이 금액으로 증여세 계산하기").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산
    await expect(page.getByText("초과배당에 따른 이익 증여이익").first()).toBeVisible();
    await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
    await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제
    await calcAndWaitResult(page, { taxType: "gift" });
    await expect(page.getByTestId("besshi10-0-㊶")).toContainText("2,100,000,000");
  });

  test("비과세를 고른 뒤 2019 배당으로 바꾸면 선택지가 사라지고 율표로 계산한다", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/calc/gift-deemed");
    await page.getByTestId("deemed-type-excess_dividend").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await fillGiftDate(dialog, "2025", "3", "15");
    await addShareholder(dialog, { name: "갑", role: "major_shareholder", dividend: "0", ratio: "50" });
    await addShareholder(dialog, { name: "을", role: "related_party", dividend: "20000000000", ratio: "50" });
    await dialog.getByTestId("ed-mode-exempt").click();
    await fillGiftDate(dialog, "2019", "6", "1");
    await expect(dialog.getByTestId("ed-legacy-mode-notice")).toBeVisible();
    await expect(dialog.getByTestId("ed-mode-exempt")).toHaveCount(0);
    await dialog.getByTestId("ed-rel-lineal-adult").click();
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("10,000,000,000", { timeout: 15_000 });
    await expect(page.getByTestId("ed-income-tax-detail")).toContainText("율표 (개정 전 §41의2)");
    await expect(page.getByTestId("ed-income-tax-detail")).toContainText("4,164,600,000");
    await expect(page.getByTestId("ed-legacy-rate-only-notice")).toContainText("2024누20536");
  });
});
