/**
 * E2E: 연부연납 일정표 (상속세, 상증법 §71·§72)
 *
 * 검증:
 *   1. Step4(공제·세액공제) 끝 "연부연납 신청" 토글 노출
 *   2. 토글 ON + 계산 → 결과에 회차별 일정표(일자·원금·가산금·합계) 표시
 *   3. 회차 0 "즉납" 배지, 합계행, 가산금 > 0
 *   4. 토글 OFF → 적격 안내 카드만(표 없음)
 *   5. 2022.1.1. 전 상속개시 → 일반분 상한 5년(§71②) + 2020.2.11. 전 신청 가산율 안내·부칙 선택 토글(상증령 §69)
 *
 * 시나리오: 자녀 1명 — 토지 30억(공시지가 10,000,000원/㎡ × 300㎡)
 *   → 일괄공제 5억 → 과세표준 25억 → 결정세액 약 8.1억(>2천만 적격)
 *
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  addLandAsset as addLandAssetHelper,
  nextSteps,
  calcAndWaitResult,
  addHeir,
} from "./_helpers/tax-flow";

async function fillStep0WithChild(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
}

async function addLandAsset(page: Page) {
  await addLandAssetHelper(page, { area: "300", unitPrice: "10000000" });
}

/** Step1 → Step4(공제·세액공제)로 이동 (계산 전) */
async function gotoStep4(page: Page) {
  await nextSteps(page, 3); // → Step2 → Step3 → Step4
}

test.describe("연부연납 일정표 (§71·§72)", () => {
  test("INST-E2E-1: 토글 ON → 결과 일정표(회차·일자·가산금·합계) 표시", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    await fillStep0WithChild(page);
    await addLandAsset(page);
    await gotoStep4(page);

    // 그룹 D(납부 방법) 헤더 클릭 → 펼침 (디폴트 접힘 대응)
    await page.getByRole("button", { name: /납부 방법/ }).click();

    // Step4 — 연부연납 신청 토글 노출
    // role=switch (ToggleCard — getByText는 §71 법령 배지를 눌러 모달이 뜸)
    const toggle = page.getByRole("switch", { name: /연부연납 신청/ });
    await expect(toggle).toBeVisible();
    await toggle.click(); // ON → 펼침(희망기간·가업·미래율)

    // 희망 기간 Select 노출 확인
    await expect(page.getByText("희망 연부연납 기간")).toBeVisible();

    // 계산하기 → 결과
    await calcAndWaitResult(page);

    // 일정표 카드 — 기본 접힘, 헤더만 노출
    const card = page.getByTestId("installment-schedule-card");
    await expect(card).toBeVisible();
    await expect(page.getByText("연부연납 일정표 (상증법 §71·§72)")).toBeVisible();

    // 펼치기 → 본문(표) 노출 (다른 섹션과 통일된 접힘/펼침)
    await card.getByRole("button", { name: /펼치기/ }).click();

    const table = page.getByTestId("installment-schedule-table");
    await expect(table).toBeVisible();

    // 회차 0 "즉납" 배지 + 합계행
    await expect(table.getByText("즉납")).toBeVisible();
    await expect(table.getByText("합계", { exact: true })).toBeVisible();

    // 요약 — 허가 총세액·가산금 합계 라벨
    await expect(card.getByText("연부연납 허가 총세액")).toBeVisible();
    await expect(card.getByText("가산금 합계")).toBeVisible();

    // 회차 0~5 (희망 5년) → 표 데이터 행 6개 이상(합계행 제외)
    const rows = table.locator("tbody tr");
    expect(await rows.count()).toBeGreaterThanOrEqual(6);
  });

  test("INST-E2E-3: 비거주자 → 신고기한 9개월 안내(§67④) 노출", async ({ page }) => {
    test.setTimeout(90_000);

    // Step0: 비거주자 선택 + 자녀
    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
    await page.getByText("비거주자", { exact: true }).click(); // RadioCardGroup 옵션(steps.tsx)
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click(); // → Step1

    await addLandAsset(page);
    await gotoStep4(page);

    // 그룹 D(납부 방법) 헤더 클릭 → 펼침 (디폴트 접힘 대응)
    await page.getByRole("button", { name: /납부 방법/ }).click();
    await page.getByRole("switch", { name: /연부연납 신청/ }).click(); // ON (role=switch)
    await calcAndWaitResult(page);

    // 펼치기 → 본문(주석) 노출
    const card = page.getByTestId("installment-schedule-card");
    await card.getByRole("button", { name: /펼치기/ }).click();

    // 9개월 안내 노출
    await expect(card.getByText(/비거주자.*9개월/)).toBeVisible();
  });

  test("INST-E2E-2: 토글 OFF → 적격 안내 카드만(상세 표 없음)", async ({ page }) => {
    test.setTimeout(90_000);

    await fillStep0WithChild(page);
    await addLandAsset(page);
    await gotoStep4(page);

    // 토글 OFF 상태 그대로 계산
    await calcAndWaitResult(page);

    // 적격 안내 문구 노출, 상세 표는 없음
    await expect(page.getByText("연부연납 안내 (상증법 §71)")).toBeVisible();
    await expect(page.getByTestId("installment-schedule-table")).toHaveCount(0);
  });

  test("INST-E2E-4: 2019년 상속 → 상한 5년 · 신청일 가산율 안내 · 부칙 선택 토글", async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2019", month: "1", day: "15" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
    await addLandAsset(page);
    await gotoStep4(page);

    await page.getByRole("button", { name: /납부 방법/ }).click();
    await page.getByRole("switch", { name: /연부연납 신청/ }).click();

    // 상한 5년 안내 + 2020.2.11. 전 신청(신고기한 2019-07-31) 부칙 선택 토글
    await expect(page.getByText(/일반 상속재산 기준 1~5년/)).toBeVisible();
    await expect(page.getByRole("switch", { name: /2020\. 2\. 11\. 개정 가산율 적용 신청/ })).toBeVisible();
    // 2020 개정 미선택이면 §69② 선택 토글은 숨김
    await expect(page.getByRole("switch", { name: /§69② 적용 안 함/ })).toHaveCount(0);

    await calcAndWaitResult(page);
    const card = page.getByTestId("installment-schedule-card");
    await card.getByRole("button", { name: /펼치기/ }).click();
    await expect(card.getByText(/신청일 현재 가산율을 적용했습니다/)).toBeVisible();
    // 회차 0~5 → 데이터 6행 + 합계행
    await expect(page.getByTestId("installment-schedule-table").locator("tbody tr")).toHaveCount(7);
  });

  test("INST-E2E-5: 2019년 상속 + 2020 개정 적용 신청 ON → 결과 카드가 선택을 반영", async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2019", month: "1", day: "15" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
    await addLandAsset(page);
    await gotoStep4(page);

    await page.getByRole("button", { name: /납부 방법/ }).click();
    await page.getByRole("switch", { name: /연부연납 신청/ }).click();
    await page.getByRole("switch", { name: /2020\. 2\. 11\. 개정 가산율 적용 신청/ }).click();
    // 2020 개정 적용 → §69② 적용 안 함 선택지가 열린다
    await expect(page.getByRole("switch", { name: /§69② 적용 안 함/ })).toBeVisible();

    await calcAndWaitResult(page);
    const card = page.getByTestId("installment-schedule-card");
    await card.getByRole("button", { name: /펼치기/ }).click();
    await expect(card.getByText(/2020\. 2\. 11\. 개정규정 적용을 선택/)).toBeVisible();
  });

  test("INST-E2E-6: 허가일 입력 → 2회차부터 허가일 기준 납부기한(교재 9.(1) 2016.9.28. 허가)", async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto("/calc/inheritance-tax");
    await fillDateAndVerify(page, { year: "2016", month: "1", day: "20" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click(); // → Step1
    await addLandAsset(page);
    await gotoStep4(page);

    await page.getByRole("button", { name: /납부 방법/ }).click();
    await page.getByRole("switch", { name: /연부연납 신청/ }).click();
    await fillDateAndVerify(
      page,
      { year: "2016", month: "9", day: "28" },
      { scope: page.getByTestId("installment-permit-date") },
    );

    await calcAndWaitResult(page);
    const card = page.getByTestId("installment-schedule-card");
    await card.getByRole("button", { name: /펼치기/ }).click();
    const table = page.getByTestId("installment-schedule-table");
    await expect(table.getByText("2016-08-01")).toBeVisible(); // 회차0 신고기한(7.31. 일요일 → 다음 날)
    await expect(table.getByText("2017-09-28")).toBeVisible(); // 회차1 허가일 + 1년
    await expect(card.getByText(/2회차부터 납부기한은 허가일부터 매년/)).toBeVisible();
  });

  test("INST-E2E-7: 가업상속재산 포함 — 공제 없으면 일반분 + 이유, 상증령 §68③ 요건을 갖추면 20년", async ({ page }) => {
    test.setTimeout(120_000);

    await fillStep0WithChild(page);
    await addLandAsset(page);
    await gotoStep4(page);
    await page.getByRole("button", { name: /납부 방법/ }).click();
    await page.getByRole("switch", { name: /연부연납 신청/ }).click();
    await page.getByRole("switch", { name: /가업상속재산 포함/ }).click();

    // 근거 기본값 「가업상속공제를 받음」 — 공제가 없으므로 전액 일반분 + 적용하지 않은 이유
    await calcAndWaitResult(page);
    const card = page.getByTestId("installment-schedule-card");
    await card.getByRole("button", { name: /펼치기/ }).click();
    await expect(card.getByText(/가업상속공제를 받지 않아/)).toBeVisible();
    await expect(page.getByTestId("installment-schedule-table").locator("tbody tr")).toHaveCount(7);

    // 입력으로 돌아가 근거를 §68③ 요건으로 — 개인기업, 요건을 모두 입력
    await page.getByTestId("result-edit-steps").getByRole("button", { name: /공제·세액공제/ }).click();
    const fields = page.getByTestId("installment-fb-fields");
    if (!(await fields.isVisible())) await page.getByRole("button", { name: /납부 방법/ }).click();
    await page.getByTestId("installment-fb-basis-requirements").click();
    for (const name of [
      "중소기업 또는 중견기업",
      "상속개시일 현재 18세 이상",
      "상속세 신고기한까지 임원으로 취임",
      "신고기한부터 2년 이내에 대표이사로 취임",
    ]) {
      await fields.getByRole("switch", { name }).click();
    }
    for (const id of ["installment-fb-managed-since", "installment-fb-ceo-from"]) {
      await fillDateAndVerify(page, { year: "2015", month: "3", day: "2" }, { scope: page.getByTestId(id) });
    }
    await expect(page.getByTestId("installment-fb-requirements-status")).toContainText("요건을 모두 갖췄습니다");
    await fields.getByRole("textbox", { name: "기업상속재산가액" }).fill("2000000000");

    await calcAndWaitResult(page);
    await page.getByTestId("installment-schedule-card").getByRole("button", { name: /펼치기/ }).click();
    const table = page.getByTestId("installment-schedule-table");
    await expect(table.getByText("가업", { exact: true })).toHaveCount(21); // 0~20회
    await expect(page.getByText(/상증령 §68③ 요건을 모두 갖춘 것으로 보고/)).toBeVisible();
  });
});

