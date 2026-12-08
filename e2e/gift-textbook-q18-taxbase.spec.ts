/**
 * E2E: 교재(회계사 22 · 문제 18 «증여세 과세표준») 화면 경로 — 부담부증여 · 신고기한 내 반환 · 저가양수(§35①) · 감정평가수수료
 *
 * 사례: 거주자 을(30세)이 2026년 이모(3촌 혈족 — 특수관계인 · 증여재산공제 1천만)로부터
 *   ① 2.27. 토지 200,000,000 증여(담보 은행차입금 150,000,000 인수) — 이모는 직계존비속이 아니라 §47③ 추정 없이 채무인수 인정
 *   ② 7.16. 부동산 300,000,000 증여 → 10.16. 반환(신고기한 2026.10.31. 이내 · 반환 전 결정 없음) → §4④ 처음부터 증여 없음 → 입력하지 않는다
 *   ③ 3.3. 시가 400,000,000 비상장주식을 40,000,000에 양수(§35①) → 이익 (400M − 40M) − Min(400M × 30%, 3억) = 240,000,000
 *   ④ 감정평가수수료 6,000,000 → 감정평가법인 수수료 500만 한도
 * 교재 해답: 증여재산가액 440,000,000(= 200M + 240M) · 채무인수액 150,000,000 · 증여세 과세가액 290,000,000
 *   · 증여재산공제 10,000,000 · 감정평가수수료공제 5,000,000 · 증여세 과세표준 275,000,000
 *
 * 경로: /calc/gift-deemed «저가양수» → «이 금액으로 증여세 계산하기» → /calc/gift-tax 에서 토지(감정평가액 + 인수 채무)를 더하고
 *   감정평가수수료를 넣어 별지10호 ⑰~㉞ 칸을 본다. 증여세 화면에는 반환 입력칸이 없다 — 반환분은 증여재산에 넣지 않는 것이 처리다.
 * 엔진 anchor: __tests__/tax-engine/gift/textbook-q18-gift-taxbase.test.ts
 */
import { test, expect } from "@playwright/test";
import { fillAndVerify, fillDateAndVerify, calcAndWaitResult } from "./_helpers/tax-flow";

test("교재 문제18 — 저가양수 240,000,000 + 토지 200,000,000(채무 150,000,000) − 공제 1천만 − 수수료 한도 500만 = 과세표준 275,000,000", async ({
  page,
}) => {
  test.setTimeout(120_000);

  // ③ 저가양수 — 증여의제 계산기 (특수관계인 간 거래 · 저가 양수가 기본값)
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-bargain_transfer").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("연도").first().fill("2026");
  await dialog.getByLabel("월").first().fill("3");
  await dialog.getByLabel("일", { exact: true }).first().fill("3");
  await fillAndVerify(dialog.getByRole("textbox", { name: "시가" }), "400000000");
  await fillAndVerify(dialog.getByRole("textbox", { name: "거래대가" }), "40000000");
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
  await expect(page.getByTestId("deemed-result-value")).toContainText("240,000,000", { timeout: 15_000 });

  // 증여세 계산기 — 증여자 이모(기타친족)
  await page.getByText("이 금액으로 증여세 계산하기").click();
  await page.waitForURL(/gift-tax/, { timeout: 20_000 });
  await fillDateAndVerify(page, { year: "2026", month: "3", day: "3" });
  await page.locator("select").first().selectOption("other_relative");
  await page.getByRole("button", { name: /^다음/ }).click(); // → 증여재산 (이관된 저가양수 이익 240,000,000)

  // ① 토지 — 감정평가액 200,000,000 · 수증자 인수 채무 150,000,000
  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /토지/ }).first().click();
  const land = page.getByRole("dialog");
  await land.getByPlaceholder("예: 강남 아파트, 본가 토지").fill("토지");
  const appraisedToggle = land.getByRole("switch", { name: /^감정평가액/ });
  if ((await appraisedToggle.getAttribute("aria-checked")) !== "true") {
    await appraisedToggle.click();
  }
  await fillAndVerify(land.getByRole("textbox", { name: "감정평가액" }), "200000000");
  const collateralToggle = land.getByRole("switch", { name: /담보·임대/ });
  if ((await collateralToggle.getAttribute("aria-checked")) !== "true") {
    await collateralToggle.click();
  }
  await fillAndVerify(land.getByRole("textbox", { name: "수증자 인수 채무액 (§47①)" }), "150000000");
  await land.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click(); // → 비과세·합산
  await page.getByRole("button", { name: /^다음/ }).click(); // → 공제·세액공제

  // ④ 감정평가수수료 6,000,000 (500만 한도)
  await page.getByRole("button", { name: /감정평가수수료/ }).click();
  await fillAndVerify(page.getByRole("textbox", { name: "감정평가법인 수수료" }), "6000000");
  await calcAndWaitResult(page, { taxType: "gift" });

  for (const [no, amountText] of [
    ["⑰", "440,000,000"], // 증여재산가액 = 200M + 240M
    ["㉒", "150,000,000"], // 채무액
    ["㉔", "290,000,000"], // 증여세 과세가액 = 440M − 150M
    ["㉘", "10,000,000"], // 증여재산공제 — 그 밖의 친족
    ["㉝", "5,000,000"], // 감정평가수수료 — 6M → 500만 한도
    ["㉞", "275,000,000"], // 과세표준
  ] as const) {
    await expect(page.getByTestId(`besshi10-0-${no}`)).toContainText(amountText);
  }
});
