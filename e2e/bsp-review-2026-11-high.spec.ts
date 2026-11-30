/**
 * E2E: 건물 기준시가 리뷰(2026-11-30) high 4건 화면 확인 — #3788
 * 리뷰 문서: docs/00-pm/building-std-price-review-2026-11.plan.md
 *
 *   F-0 조정률 Ⅳ 25번 주택간이부속건물 = 60 → 24번(60)과 같은 결과
 *   F-1 기계식주차 2005년 단가 4,500,000원 → 50대 225,000,000
 *   F-2 기계식주차 대수선 Rn 산식 → 신축 1990·대수선 2010·30대 18,000,000
 *   F-4 조정률 모달 VI·VII 비율 칸 한 글자씩 소수 입력
 */
import { test, expect, type Page } from "@playwright/test";

const URL = "/tools/building-standard-price";

async function selectOption(page: Page, triggerText: string, optionName: string | RegExp) {
  await page.getByText(triggerText, { exact: false }).first().click();
  await page.getByRole("option", { name: optionName }).first().click();
}

async function fillEventDate(page: Page, iso: string) {
  const [y, m, d] = iso.split("-");
  await page.getByLabel("연도", { exact: true }).fill(y);
  await page.getByLabel("월", { exact: true }).fill(m);
  await page.getByLabel("일", { exact: true }).fill(d);
}

/** 상증 2026 · 철근콘크리트조 · 용도 2 · 30㎡ · 공시지가 152,000 — 조정률 모달에서 Ⅳ 부속 번호만 고른다 */
async function ancillaryResult(page: Page, option: RegExp) {
  await page.goto(URL);
  await page.getByText("상속·증여(1시점)").click();
  await page.getByPlaceholder("신축연도 (4자리)").fill("2020");
  await page.getByPlaceholder("건물 연면적").fill("30");
  await fillEventDate(page, "2026-03-15");
  await selectOption(page, "구조 선택", /철근콘크리트조/);
  await selectOption(page, "용도 선택", /^2\./);
  await page.getByPlaceholder("원/㎡").fill("152000");

  await page.getByText("건물 특성으로 계산", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("개별건물 특성 조정률")).toBeVisible();
  // 주택간이부속건물 사례 — 용도 2(주거)는 엔진처럼 용도번호로 주거 판정돼 「주거용 건물」이 켜진 채 잠긴다
  //   (F-6 묶음 B: 모달 미리보기 ctx = 엔진 ctx) ⇒ Ⅱ 연면적(비주거 전용)이 함께 곱해지지 않는다
  await expect(dialog.getByRole("switch", { name: "주거용 건물" })).toBeChecked();
  await expect(dialog.getByRole("switch", { name: "주거용 건물" })).toBeDisabled();
  await dialog.getByText("IV 부속·주차").locator("..").locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: option }).click();
  await expect(dialog.getByText("예상 조정률: 60.0%")).toBeVisible();
  await dialog.getByRole("button", { name: "적용" }).click();

  await page.getByRole("button", { name: "기준시가 계산하기" }).click();
  const result = page.getByTestId("bsp-result");
  await expect(result).toBeVisible();
  return result;
}

test("F-0 Ⅳ 25번 주택간이부속건물 = 60 — 24번과 같은 12,420,000", async ({ page }) => {
  const r25 = await ancillaryResult(page, /주택 간이부속\(창고 등\) \(60\)/);
  await expect(r25).toContainText("12,420,000");
  const r24 = await ancillaryResult(page, /주차장·기계실·옥탑 등 \(60\)/);
  await expect(r24).toContainText("12,420,000");
});

test("F-1 기계식주차 2005년 단가 4,500,000원 — 50대 225,000,000", async ({ page }) => {
  await page.goto(URL);
  await page.getByText("상속·증여(1시점)").click();
  await page.getByText("기계식주차전용빌딩").click();
  await page.getByPlaceholder("신축연도 (4자리)").fill("2005");
  await page.getByPlaceholder("기계식 주차대수").fill("50");
  await fillEventDate(page, "2005-03-15");
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();

  const result = page.getByTestId("bsp-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("225,000,000");
  await expect(result).not.toContainText("250,000,000");
});

test("F-2 기계식주차 대수선 Rn — 신축 1990·대수선 2010·30대 18,000,000", async ({ page }) => {
  await page.goto(URL);
  await page.getByText("상속·증여(1시점)").click();
  await page.getByText("기계식주차전용빌딩").click();
  await page.getByPlaceholder("신축연도 (4자리)").fill("1990");
  await page.getByPlaceholder("기계식 주차대수").fill("30");
  await fillEventDate(page, "2026-03-15");
  await page.getByText("리모델링·대수선 연도").locator("..").locator("..").getByPlaceholder("해당없음").fill("2010");
  await page.getByRole("button", { name: "기준시가 계산하기" }).click();

  const result = page.getByTestId("bsp-result");
  await expect(result).toBeVisible();
  await expect(result).toContainText("18,000,000");
  await expect(result).not.toContainText("93,600,000");
});

test("F-4 조정률 모달 비율 칸 — 한 글자씩 0.5 · 0 → 안내+적용 막힘 → 0.8", async ({ page }) => {
  await page.goto(URL);
  await page.getByText("상속·증여(1시점)").click();
  await page.getByPlaceholder("건물 연면적").fill("500");
  await fillEventDate(page, "2026-03-15");
  await selectOption(page, "구조 선택", /철근콘크리트조/);
  await page.getByText("건물 특성으로 계산", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("개별건물 특성 조정률")).toBeVisible();

  const walless = dialog.getByTestId("bsp-adj-walless-ratio");
  await walless.pressSequentially("0.5");
  await expect(walless).toHaveValue("0.5");

  const normalUse = dialog.getByTestId("bsp-adj-normal-use-ratio");
  await normalUse.pressSequentially("0");
  await expect(dialog.getByTestId("bsp-adj-ratio-error")).toContainText("0 초과 1 이하");
  await expect(dialog.getByRole("button", { name: "적용" })).toBeDisabled();

  await normalUse.pressSequentially(".8");
  await expect(normalUse).toHaveValue("0.8");
  await expect(dialog.getByTestId("bsp-adj-ratio-error")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "적용" })).toBeEnabled();
  await dialog.getByRole("button", { name: "적용" }).click();
  await expect(page.getByText(/특성 \d+개 적용 · 조정률/)).toBeVisible();
});
