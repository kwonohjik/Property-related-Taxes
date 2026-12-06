/**
 * E2E: 비상장주식 V2 자기주식 보유 토글 — 목적별 펼침(일시보유/소각·감자)
 *
 * Plan/Design: docs/02-design/features/inheritance-unlisted-stock-treasury-stock.*
 *
 * 시나리오:
 *   T-TS-1: 토글 OFF(기본) → 자기주식 펼침(자기주식수·목적 라디오) 미표시
 *   T-TS-2: 토글 ON → 펼침에 자기주식수 입력 + 일시보유/소각·감자 라디오 표시
 *   T-TS-3: 토글 OFF로 복귀 → 펼침 다시 숨김
 *
 *   T-TS-4: 교재 사례(2020.1.20. 일시보유 · 손익가치 0) — 57,142원 · ⑥ 설명 · 별지 ④⑥ 각주
 *   T-TS-5: 교재 사례(소각 목적) — ④ 75,000원 · 72,000원 · 별지 ① 24,000주
 *
 * 진입 헬퍼: inheritance-unlisted-section22-toggle.spec.ts 동일 패턴 재사용
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";

async function gotoStep0AndFillDeathDate(page: Page, year: string, month: string, day: string) {
  await page.goto("/calc/inheritance-tax");
  await page.getByLabel("연도").first().fill(year);
  await page.getByLabel("월").first().fill(month);
  await page.getByLabel("일").first().fill(day);
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function openV2FormalCard(page: Page) {
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();
}

test.describe("비상장주식 V2 자기주식 보유 토글", () => {
  test("T-TS-1: 토글 OFF 기본 — 자기주식 펼침 미표시", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep0AndFillDeathDate(page, "2026", "5", "15");
    await openV2FormalCard(page);

    await expect(page.getByText("자기주식 보유", { exact: true })).toBeVisible();
    // 펼침 영역(목적 라디오) 미표시
    await expect(page.getByText("일시보유목적", { exact: true })).toHaveCount(0);
    await expect(page.getByText("소각·감자목적", { exact: true })).toHaveCount(0);
  });

  test("T-TS-2: 토글 ON — 자기주식수 입력 + 목적 라디오 펼침", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep0AndFillDeathDate(page, "2026", "5", "15");
    await openV2FormalCard(page);

    await page.getByText("자기주식 보유", { exact: true }).click();

    // 펼침 헤더 + 자기주식수 입력 + 두 목적 라디오 표시
    await expect(
      page.getByText(/자기주식 보유 — 목적별 평가/),
    ).toBeVisible();
    await expect(page.getByText("일시보유목적", { exact: true })).toBeVisible();
    await expect(page.getByText("소각·감자목적", { exact: true })).toBeVisible();
  });

  test("T-TS-3: 토글 OFF 복귀 — 펼침 다시 숨김", async ({ page }) => {
    test.setTimeout(60_000);
    await gotoStep0AndFillDeathDate(page, "2026", "5", "15");
    await openV2FormalCard(page);

    const toggle = page.getByText("자기주식 보유", { exact: true });
    await toggle.click();
    await expect(page.getByText("일시보유목적", { exact: true })).toBeVisible();

    await toggle.click();
    await expect(page.getByText("일시보유목적", { exact: true })).toHaveCount(0);
  });
});

/** 교재 「자기주식의 평가사례」 — 자산 20억 · 부채 2억 · 발행 30,000주 · 자기주식 6,000주 */
async function fillTextbookCase(
  page: Page,
  opts: { purpose: "일시보유목적" | "소각·감자목적"; fiscalIncome: string },
) {
  await gotoStep0AndFillDeathDate(page, "2020", "1", "20");
  await openV2FormalCard(page);
  await page.getByTestId("unlisted-v2-corp-name").fill("㈜하늘");
  const start = page
    .locator('[data-slot="field-card"]')
    .filter({ has: page.getByText("사업개시일", { exact: true }) })
    .first();
  await start.getByLabel("연도").fill("2010");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  const fill = async (label: string, value: string) => {
    const input = page.getByLabel(label, { exact: true }).first();
    await input.fill(value);
    await input.press("Tab");
  };
  await fill("보유 주식수", "10000");
  await fill("1주당 액면가액", "10000");
  await fill("발행주식총수", "30000");
  await page.getByText("자기주식 보유", { exact: true }).click();
  await fill("자기주식수", "6000");
  await page.getByText(opts.purpose, { exact: true }).click();
  for (let col = 0; col < 3; col++) {
    const input = page.locator(`[data-fy-col="${col}"][data-fy-row="0"] input`);
    await input.fill(opts.fiscalIncome);
    await input.press("Tab");
  }
  await fill("재무상태표상 자산가액", "2000000000");
  await fill("재무상태표상 부채액", "200000000");
}

test.describe("비상장주식 V2 자기주식 — 교재 사례", () => {
  test("T-TS-4: 일시보유 · 손익가치 0 — 57,142원 · 재계산 설명 · 별지 각주", async ({ page }) => {
    test.setTimeout(90_000);
    await fillTextbookCase(page, { purpose: "일시보유목적", fiscalIncome: "0" });
    await expect(page.getByText("57,142원", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/재계산한 순자산가치 71,428원의 80%$/)).toBeVisible();
    await expect(page.getByTestId("p1-treasury-notes").first()).toContainText(
      "④ 65,217원 = (③ 1,800,000,000원 + 일시보유 자기주식 6,000주 × 1주당 재평가액 26,086원)을 ① 30,000주로 나눈 값",
    );
    await expect(page.getByTestId("p1-treasury-notes").first()).toContainText("⑥ 57,142원 = 재계산한 순자산가치 71,428원의 80%");
  });

  test("T-TS-5: 소각 목적 — ④ 75,000원 · 72,000원 · 별지 ① 24,000주", async ({ page }) => {
    test.setTimeout(90_000);
    await fillTextbookCase(page, { purpose: "소각·감자목적", fiscalIncome: "168000000" });
    await expect(page.getByText("75,000원", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("72,000원", { exact: true }).first()).toBeVisible();
    await expect(page.getByTestId("p1-①").first()).toContainText("24,000주");
    await expect(page.getByTestId("p1-treasury-notes").first()).toContainText(
      "① 발행주식총수 24,000주 = 발행주식총수 30,000주 − 소각·감자 목적 자기주식 6,000주",
    );
  });
});
