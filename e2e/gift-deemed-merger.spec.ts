import { test, expect, type Page } from "@playwright/test";
import { clickAndExpectUrl } from "./_helpers/navigation";
import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";

/** E2E: 합병 §38 보완 — 단순평균액 자동(§28⑤) + 주주 매트릭스 자기증여 차감(재삼46014-950 등). */

async function openDetail(page: Page, type: string) {
  await page.getByTestId(`deemed-type-${type}`).click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await dialog.getByLabel("연도").fill("2025");
  await dialog.getByLabel("월").fill("3");
  await dialog.getByLabel("일", { exact: true }).fill("15");
}
const closeDetail = (page: Page) => page.getByTestId("deemed-detail-confirm").click();

/** 사례2 주주 매트릭스 입력(모드 ON · 과대평가 갑·병 · 과소평가 갑·을·소액) — 상세 모달이 열린 상태에서 */
async function fillMatrixCase2(page: Page) {
  await page.getByText("다수 대주주·동일인 자기증여 입력").click(); // 매트릭스 모드 ON
  await page.getByTestId("mrg-over-price").fill("10000");
  await page.getByTestId("mrg-under-price").fill("50000");
  await page.getByTestId("mrg-post-total").fill("300000");
  await page.getByTestId("mrg-ex-numer").fill("1");
  await page.getByTestId("mrg-ex-denom").fill("2");
  // 과대평가(이익측) 주주 2명
  await page.getByTestId("mrg-over-add").click();
  await page.getByTestId("mrg-over-name-0").fill("갑");
  await page.getByTestId("mrg-over-shares-0").fill("140000");
  await page.getByTestId("mrg-over-add").click();
  await page.getByTestId("mrg-over-name-1").fill("병");
  await page.getByTestId("mrg-over-shares-1").fill("60000");
  // 과소평가(증여자측) 주주 3명
  await page.getByTestId("mrg-under-add").click();
  await page.getByTestId("mrg-under-name-0").fill("갑");
  await page.getByTestId("mrg-under-shares-0").fill("100000");
  await page.getByTestId("mrg-under-add").click();
  await page.getByTestId("mrg-under-name-1").fill("을");
  await page.getByTestId("mrg-under-shares-1").fill("60000");
  await page.getByTestId("mrg-under-add").click();
  await page.getByTestId("mrg-under-name-2").fill("소액");
  await page.getByTestId("mrg-under-shares-2").fill("40000");
}

test.describe("합병 §38 — 평가 보조·주주 매트릭스", () => {
  test("Phase A direct (사례1, 회귀) → 병 466,620,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await page.getByTestId("mrg-over-price").fill("30000"); // 과대평가(B) 1주평가
    await page.getByPlaceholder("합병 전 주식수").fill("100000");
    await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000");
    await page.getByLabel("합병 후 1주당 평가가액", { exact: true }).fill("36666"); // 단순평균액(직접입력)
    await page.getByPlaceholder("대주주등 교부 주식수").fill("70000"); // 병
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("466,620,000");
  });

  test("Phase B 주주 매트릭스 자기증여 차감 (사례2) → 갑 400,000,000·병 600,000,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillMatrixCase2(page);
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    // 교재 사례2 해답 전수 — 합계·갑 차감전·자기증여(14억 × 50%/70%)까지
    await expect(page.getByTestId("deemed-result-value")).toContainText("1,000,000,000");
    const matrix = page.getByTestId("merger-matrix");
    await expect(matrix).toContainText("1,400,000,000"); // 갑 차감전
    await expect(matrix).toContainText("1,000,000,000"); // 갑 자기증여
    await expect(matrix).toContainText("400,000,000"); // 갑 순이익
    await expect(matrix).toContainText("600,000,000"); // 병 순이익
    await expect(matrix).toContainText("240,000,000"); // 갑 ← 을
    await expect(matrix).toContainText("300,000,000"); // 병 ← 갑
    await expect(matrix).toContainText("재삼46014-950"); // 산식 원문 예규 표기
    await expectNoPageHScroll(page);
  });

  test("Phase B + 갑이 영리법인(§4의2①·③) → 갑만 제외 · 과세 600,000,000 · 표에 사유", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillMatrixCase2(page);
    await page.getByTestId("mrg-over-corp-0").click(); // 과대평가(수증자) 갑 = 영리법인
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("600,000,000");
    const matrix = page.getByTestId("merger-matrix");
    await expect(matrix).toContainText("제외 — 영리법인 수증자");
    await expect(matrix).toContainText("400,000,000"); // 갑의 이익 자체는 표에 남는다
  });

  test("Phase B 수증자 선택 → 병 1인분(600,000,000)만 이관 — 합계 1,000,000,000이 아니다 (§4의2①·§68①)", async ({ page }) => {
    // 매트릭스 수증자는 각자 독립 납세의무자다. 종전에는 과세 수증자 전원 합계가 한 항목으로 넘어갔다.
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillMatrixCase2(page);
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    const selector = page.getByTestId("mrg-donee-selector");
    await expect(selector.locator("option")).toHaveCount(2);
    await selector.selectOption("1"); // 병
    // 화면이 고른 값을 유지해야 한다 — 표시 인덱스와 이관 인덱스가 다른 필드를 읽으면 선택기는 갑으로
    // 되돌아가 보이는데 이관은 병이 된다(DeemedGiftCalculator의 두 삼항이 짝으로 맞아야 한다)
    await expect(selector).toHaveValue("1");

    await clickAndExpectUrl(page, page.getByTestId("deemed-to-wizard"), /\/calc\/gift-tax/);
    await page.getByTestId("gift-donor-select").selectOption("other_relative");
    await page.getByRole("button", { name: "다음" }).click();
    await expect(page.getByText("합병에 따른 이익 증여이익 (병)")).toBeVisible();
    await expect(page.getByText("합병에 따른 이익 증여이익 (갑)")).toHaveCount(0);
    await expect(page.getByText("600,000,000").first()).toBeVisible();
    await expect(page.getByText("1,000,000,000")).toHaveCount(0);
  });

  test("Phase A 단일 + 대주주등이 영리법인(§4의2①·③) → 증여세 미적용 · 이관 없음 · 산출 이익 보존", async ({ page }) => {
    // 7-15 — 단일 모드는 수증자(대주주등)가 한 묶음이라 계산 단위 토글이 맞다. 매트릭스는 행 토글(7-13)이다.
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await page.getByTestId("mrg-over-price").fill("30000");
    await page.getByPlaceholder("합병 전 주식수").fill("100000");
    await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000");
    await page.getByLabel("합병 후 1주당 평가가액", { exact: true }).fill("36666");
    await page.getByPlaceholder("대주주등 교부 주식수").fill("70000");
    await page.getByRole("switch", { name: /수증자가 영리법인/ }).click();
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-exclusion")).toContainText("영리법인 수증자");
    await expect(page.getByTestId("deemed-to-wizard")).toHaveCount(0);
    await expect(page.getByText("제외 전 산출 이익").first()).toBeVisible();
    // 매트릭스 모드의 공통 토글 비노출은 단위 anchor SFW-1이 모드 조합별로 고정한다
  });

  test("Phase C 분할합병 순자산비율(§28⑦) → 과대평가 안분 → 350,000,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    // 분할합병 토글 ON (Switch aria-label) + 순자산비율 모드
    await page.getByRole("switch", { name: "분할합병 (§28⑦)" }).click();
    await page.getByTestId("mrg-split-ratio").click();
    await page.getByTestId("mrg-split-pre").fill("50000");
    await page.getByTestId("mrg-split-bna").fill("3000000000");
    await page.getByTestId("mrg-split-cna").fill("10000000000");
    await page.getByPlaceholder("합병 전 주식수").fill("100000");
    await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000");
    await page.getByLabel("합병 후 1주당 평가가액", { exact: true }).fill("20000");
    await page.getByPlaceholder("대주주등 교부 주식수").fill("70000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("350,000,000");
  });

  // 집행기준 38-28-2 — 합병등기일 · 교부받은 주식수 · 의제배당 차감(§4의2③) · 특수관계 요건(§28①)
  async function fillSingleCase1(page: Page) {
    await page.getByTestId("mrg-over-price").fill("30000");
    await page.getByPlaceholder("합병 전 주식수").fill("100000");
    await page.getByPlaceholder("주주 전체 교부 주식수").fill("100000");
    await page.getByLabel("합병 후 1주당 평가가액", { exact: true }).fill("36666");
    await page.getByPlaceholder("대주주등 교부 주식수").fill("70000");
  }

  test("38-28-2 단일 — 합병등기일 라벨 · 의제배당 1억 차감 → 366,620,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await expect(page.getByText("증여일 — 합병등기일 (§38①)")).toBeVisible();
    await fillSingleCase1(page);
    await page.getByTestId("mrg-dividend").fill("100000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("366,620,000");
    await expect(page.getByText("의제배당 과세분 (차감)").first()).toBeVisible();
  });

  test("38-28-2 특수관계 토글 OFF → 과세대상 아님(§28①)", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillSingleCase1(page);
    await page.getByRole("switch", { name: "특수관계 법인 간 합병 (§28①)" }).click();
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-exclusion")).toContainText("특수관계에 있는 법인 간의 합병이 아님");
    await expect(page.getByTestId("deemed-to-wizard")).toHaveCount(0);
  });

  test("38-28-2 매트릭스 — 갑 의제배당 1억 → 합계 900,000,000 · 의제배당 열", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillMatrixCase2(page);
    await page.getByTestId("mrg-over-dividend-0").fill("100000000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    const matrix = page.getByTestId("merger-matrix");
    await expect(matrix.getByRole("columnheader", { name: "의제배당" })).toBeVisible();
    await expect(matrix.getByRole("row").filter({ hasText: "갑" }).first()).toContainText("300,000,000");
    await expectNoPageHScroll(page);
  });

  test("매트릭스를 켠 뒤 주식 외 교부로 바꾸면 단일 모드 토글·의제배당 칸이 보인다", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await page.getByText("다수 대주주·동일인 자기증여 입력").click();
    await page.getByTestId("mrg-case-non_stock").click();
    await expect(page.getByTestId("deemed-donee-for-profit-corp")).toBeVisible();
    await expect(page.getByTestId("deemed-donee-income-taxed")).toBeVisible();
    await expect(page.getByTestId("deemed-donee-income-taxed-roster-notice")).toHaveCount(0);
    await expect(page.getByTestId("mrg-dividend")).toBeVisible();
  });

  // 교재 문제06(불공정자본거래 — 합병) 물음1: 갑(1주 50만·2,000주)이 을(1주 10만·1,500주·액면 5만)을 3주당 1주로 흡수합병.
  // 을 주주 X 1,125주 · Y 363주 · Z 12주(0.8% · 액면 합계 60만 → 「상증령」§28② 대주주등 아님).
  async function fillQ06(page: Page, overFace: string) {
    await page.getByText("다수 대주주·동일인 자기증여 입력").click();
    await page.getByTestId("mrg-over-price").fill("100000");
    await page.getByTestId("mrg-under-price").fill("500000");
    await page.getByTestId("mrg-post-total").fill("2500");
    await page.getByTestId("mrg-ex-numer").fill("1");
    await page.getByTestId("mrg-ex-denom").fill("3");
    if (overFace) await page.getByTestId("mrg-over-face").fill(overFace);
    for (const [i, [n, s]] of [["X", "1125"], ["Y", "363"], ["Z", "12"]].entries()) {
      await page.getByTestId("mrg-over-add").click();
      await page.getByTestId(`mrg-over-name-${i}`).fill(n);
      await page.getByTestId(`mrg-over-shares-${i}`).fill(s);
    }
    for (const [i, [n, s]] of [["A", "1400"], ["B", "600"]].entries()) {
      await page.getByTestId("mrg-under-add").click();
      await page.getByTestId(`mrg-under-name-${i}`).fill(n);
      await page.getByTestId(`mrg-under-shares-${i}`).fill(s);
    }
  }

  test("교재 문제06 — Z(0.8%·액면 60만)는 대주주등 아님 → X 6천만 · Y 1,936만 · 합계 79,360,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillQ06(page, "50000");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("79,360,000");
    const matrix = page.getByTestId("merger-matrix");
    await expect(matrix.getByRole("row").filter({ hasText: "X" })).toContainText("60,000,000");
    await expect(matrix.getByRole("row").filter({ hasText: "Y" })).toContainText("19,360,000");
    await expect(matrix.getByRole("row").filter({ hasText: "Z" })).toContainText("제외 — 대주주등 아님");
    await expect(matrix).toContainText("B 5,808,000"); // Y ← B (물음2 부당행위 분여이익과 같은 값)
  });

  test("교재 문제06 — 1% 미만 수증자가 있는데 액면가를 비우면 계산을 막는다 (§28②)", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillQ06(page, "");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-error")).toContainText("Z는 특수관계인 포함 지분이 1% 미만");
    await expect(page.getByTestId("deemed-result")).toHaveCount(0);
  });

  // 같은 숫자를 신설합병으로 — 신설법인 2,500주 중 Z 합병 후 4주 + 특수관계인 21주 = 25주(1%) → 대주주등(§38①·§28②)
  test("신설합병 — Z가 신설법인 합병 후 1%(4주+특수관계인 21주)면 대주주등 → 합계 80,000,000", async ({ page }) => {
    await page.goto("/calc/gift-deemed");
    await openDetail(page, "merger");
    await fillQ06(page, "50000");
    await page.getByRole("switch", { name: "신설합병 — 신설법인 대주주등도 판정 (§38① · §28②)" }).click();
    await page.getByTestId("mrg-under-ex-numer").fill("1");
    await page.getByTestId("mrg-under-ex-denom").fill("1");
    await page.getByTestId("mrg-newco-face").fill("50000");
    await page.getByTestId("mrg-over-newco-related-2").fill("21");
    await closeDetail(page);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("80,000,000");
    await expect(page.getByTestId("merger-matrix").getByRole("row").filter({ hasText: "Z" })).toContainText("과세");
  });
});
