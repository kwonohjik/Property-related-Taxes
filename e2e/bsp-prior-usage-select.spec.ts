/**
 * E2E: 건물 기준시가 — §164⑧ 제1산식 「취득전기 용도」 선택(연도 간 대응표에서 하나로 정해지지 않는 용도).
 * 설계: lib/calc/building-std-prior-usage.ts · 근거: docs/00-pm/building-std-usage-crosswalk-2026-12.md
 *
 *   2011 #11 (전년 #11 도매시장 100 · #12 일반상점 90 통합) — 후보 둘 중 고르게 하고, 고르지 않으면 차단
 *   2018 #43 동물화장시설(신설) — 전년 표 전체에서 고르게 함
 *   2012 #42 (전년 #40 으로 정해짐) — 칸이 없다
 */
import { test, expect, type Page } from "@playwright/test";

const URL = "/tools/building-standard-price";

async function selectOption(page: Page, triggerText: string, optionName: string | RegExp) {
  await page.getByText(triggerText, { exact: false }).first().click();
  await page.getByRole("option", { name: optionName }).first().click();
}

/** 같은 연도 §164⑧ 제1산식 화면까지 — 철근콘크리트 100㎡, 취득당시 공시지가 1,000,000 */
async function openSameYearForm(page: Page, year: number, usageOption: RegExp) {
  await page.goto(URL);
  await page.getByPlaceholder("신축연도 (4자리)").fill("2000");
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

test("2011 #11: 후보 둘 중 고르게 한다 — 안 고르면 차단, 고르면 계산·선택에 따라 결과가 갈린다", async ({ page }) => {
  await openSameYearForm(page, 2011, /^11\./);

  const select = page.getByTestId("bsp-prev-usage-select");
  await expect(select).toBeVisible();
  await expect(page.getByText("취득전기(2010년) 용도", { exact: true })).toBeVisible();

  // 고르지 않으면 차단
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-error")).toContainText("취득전기(2010년) 용도를 선택하세요");

  // 후보는 고시상 두 용도뿐(전년 표 전체가 아니다)
  await select.click();
  await expect(page.getByRole("option")).toHaveCount(2);
  await page.getByRole("option", { name: /^11\./ }).click();
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  const result = page.getByTestId("bsp-result");
  await expect(result).toBeVisible();
  const withEleven = await result.innerText();

  // 다른 후보를 고르면 결과가 달라진다 — 자동 선택이 아님
  await select.click();
  await page.getByRole("option", { name: /^12\./ }).click();
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(result).toBeVisible();
  const withTwelve = await result.innerText();
  expect(withTwelve).not.toBe(withEleven);
  await expect(page.getByTestId("bsp-error")).toHaveCount(0);
});

test("2018 #43 동물화장시설(신설): 전년 표 전체에서 고른다", async ({ page }) => {
  await openSameYearForm(page, 2018, /^43\./);
  const select = page.getByTestId("bsp-prev-usage-select");
  await expect(select).toBeVisible();
  await select.click();
  await expect(page.getByRole("option").first()).toBeVisible(); // 열림 대기 후 센다
  expect(await page.getByRole("option").count()).toBeGreaterThan(40);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-error")).toContainText("취득전기(2017년) 용도를 선택하세요");
});

test("2012 #42: 전년 대응이 정해져 있어 칸이 없다", async ({ page }) => {
  await openSameYearForm(page, 2012, /^42\./);
  await expect(page.getByTestId("bsp-prev-usage-select")).toHaveCount(0);
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-result")).toBeVisible();
  await expect(page.getByTestId("bsp-error")).toHaveCount(0);
});

test("정해진 용도로 바꾸면 칸이 사라지고 낡은 선택이 계산에 새지 않는다 — 2011 #11 에서 #12 를 고른 뒤 2011 #5 로", async ({ page }) => {
  await openSameYearForm(page, 2011, /^11\./);
  await page.getByTestId("bsp-prev-usage-select").click();
  await page.getByRole("option", { name: /^12\./ }).click();
  // 취득당시 용도를 정해진 행(2011 #5, 라벨 동일)으로 바꾼다
  await selectOption(page, "도매시장", /^5\./);
  await expect(page.getByTestId("bsp-prev-usage-select")).toHaveCount(0);
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-result")).toBeVisible();
});

test("후보가 겹치는 용도로 바꿔도 전년 용도를 다시 고른다 — 2014 #25 에서 #22 를 고른 뒤 #26 으로 바꾸면 미선택", async ({ page }) => {
  // 2014 #25·#26 은 둘 다 전년 #22·#23 이 후보라 선택값이 새 선택지에서도 유효하다 — 그래도 이어가지 않는다.
  await openSameYearForm(page, 2014, /^25\./);
  const select = page.getByTestId("bsp-prev-usage-select");
  await select.click();
  await page.getByRole("option", { name: /^22\./ }).click();
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-result")).toBeVisible();

  await selectOption(page, "골프장·스키장", /^26\./); // 취득당시 용도 #25 → #26
  await expect(select).toContainText("취득전기 용도 선택"); // 선택이 비워져 자리표시자
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  await expect(page.getByTestId("bsp-error")).toContainText("취득전기(2013년) 용도를 선택하세요");
});
