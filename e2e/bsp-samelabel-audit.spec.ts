/**
 * E2E: 건물 기준시가 — 동명 행 점검(#3834)으로 대응표에 등재된 11행의 「취득전기 용도」 선택.
 * 표시명이 같아 이름 매칭을 통과하던 행이 이제 후보 선택을 요구한다.
 * 근거: docs/00-pm/building-std-usage-crosswalk-2026-12.md 「동명 행 점검」
 *
 *   2015 #11 (전년 #11 일반상점 100 · #12 기타 판매 및 영업시설 95)
 *   2002 #15 (전년 #15 100 · #27 근린생활 90) · 2016 #12 (전년 #12 80 · #11 100) · 2012 #7 (전년 #7 100 · #35 90)
 *   점검에서 제외한 동명 행(2015 #12) — 칸이 없다
 */
import { test, expect, type Page } from "@playwright/test";

const URL = "/tools/building-standard-price";

async function selectOption(page: Page, triggerText: string, optionName: string | RegExp) {
  await page.getByText(triggerText, { exact: false }).first().click();
  await page.getByRole("option", { name: optionName }).first().click();
}

async function openSameYearForm(page: Page, year: number, usageOption: RegExp) {
  await page.goto(URL);
  await page.getByPlaceholder("신축연도 (4자리)").fill("1999");
  await page.getByPlaceholder("건물 연면적").fill("100");
  await selectOption(page, "연도 선택", `${year}년`); // 취득연도
  await selectOption(page, "구조 선택", /철근콘크리트조/);
  await selectOption(page, "용도 선택", usageOption);
  await page.getByPlaceholder("원/㎡").first().fill("1000000");
  await selectOption(page, "연도 선택", `${year}년`); // 양도연도 = 취득연도 → §164⑧ 섹션
  await expect(page.getByText("동일조정기간 환산 (§164⑧)")).toBeVisible();
  await page.getByPlaceholder("원/㎡").nth(1).fill("1000000"); // 취득전기 공시지가
  await page.getByPlaceholder("보유월수").fill("6");
}

/** 후보 개수·번호를 확인하고, 안 고르면 차단·고르면 계산·후보마다 결과가 달라지는지 본다. */
async function expectChoiceFlow(page: Page, year: number, usage: RegExp, candidates: number[]) {
  await openSameYearForm(page, year, usage);
  const select = page.getByTestId("bsp-prev-usage-select");
  await expect(select).toBeVisible();
  await expect(page.getByText(`취득전기(${year - 1}년) 용도`, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-error")).toContainText(`취득전기(${year - 1}년) 용도를 선택하세요`);

  await select.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(candidates.length);
  await page.keyboard.press("Escape");

  const results: string[] = [];
  for (const c of candidates) {
    await select.click();
    await page.getByRole("option", { name: new RegExp(`^${c}\\.`) }).click();
    await page.getByRole("button", { name: "기준시가 계산하기" }).click();
    const result = page.getByTestId("bsp-result");
    await expect(result).toBeVisible();
    await expect(page.getByTestId("bsp-error")).toHaveCount(0);
    results.push(await result.innerText());
  }
  expect(new Set(results).size).toBe(candidates.length); // 후보를 바꾸면 결과가 달라진다 — 자동 선택이 아님
}

test("2015 #11 일반상점 — 이름이 같은데도 후보 #11·#12 중 고르게 한다", async ({ page }) => {
  await expectChoiceFlow(page, 2015, /^11\./, [11, 12]);
});

test("2002 #15 문화 및 집회시설 — 후보 #15·#27", async ({ page }) => {
  await expectChoiceFlow(page, 2002, /^15\./, [15, 27]);
});

test("2016 #12 도매시장 — 후보 #11·#12", async ({ page }) => {
  await expectChoiceFlow(page, 2016, /^12\./, [11, 12]);
});

test("2012 #7 고시원 — 후보 #7·#35", async ({ page }) => {
  await expectChoiceFlow(page, 2012, /^7\./, [7, 35]);
});

test("점검에서 제외한 동명 행(2015 #12)은 칸이 없고 바로 계산된다", async ({ page }) => {
  await openSameYearForm(page, 2015, /^12\./);
  await expect(page.getByTestId("bsp-prev-usage-select")).toHaveCount(0);
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-result")).toBeVisible();
  await expect(page.getByTestId("bsp-error")).toHaveCount(0);
});
