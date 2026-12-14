/**
 * E2E: 증여세 — 교재(회계사 10) 문제 01 물음 1의 5/12 회차 화면 경로
 *
 * 사례: 2026.5.12. 아버지가 상가 증여(감정가액 평균 600,000,000 · 감정평가수수료 5,500,000).
 *   2026.4.7. 어머니가 토지 증여(시가 350M − 인수 채무 50M = 과세가액 300M · 과세표준 265M · 산출세액 43M)를 이미 받았다.
 *   2026.3.5. 할머니 현금 15M은 합산 대상이 아니다 — 증여재산공제 한도(5천만)만 15M 소진 → «기사용 공제» 15M으로 입력.
 * 손계산(교재 해답과 일치):
 *   합산 과세가액 300M + 600M = 900M (§47② 부·모는 동일인)
 *   증여재산공제 5천만 − 15M = 35M · 감정평가수수료 5.5M → 500만 한도(시행령 §20의3③) → 과세표준 860M
 *   산출세액 90M + (860M − 500M) × 30% = 198M
 *   기납부세액공제 Min(43M, 198M × 265M/860M = 61,011,627) = 43M (§58)
 *   신고세액공제 (198M − 43M) × 3% = 4,650,000 → 납부세액 150,350,000
 *
 * 엔진 anchor: __tests__/tax-engine/gift/textbook-q01-four-round-carryover.test.ts
 * 입력 주의: ⑤·⑦은 증여재산가액 입력 시 자동 채워진다(⑦ = 40,000,000 콤마 서식). 값을 덮어쓰려면 먼저 클릭해
 *   포커스 전환 재렌더(콤마 → raw)가 끝난 뒤 입력해야 한다 — fill이 재렌더와 겹치면 숫자가 이어 붙는다.
 */
import { test, expect } from "@playwright/test";
import {
  fillAndVerify,
  fillDateAndVerify,
  calcAndWaitResult,
  closePriorGiftModal,
} from "./_helpers/tax-flow";

test("교재 회계사10 문제01 — 5/12 아버지 상가 증여: 어머니분 합산·기사용 공제 15M·감정수수료 한도 → 납부세액 150,350,000", async ({
  page,
}) => {
  test.setTimeout(120_000);

  // Step1: 증여일 2026-05-12 · 증여자 아버지
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2026", month: "5", day: "12" });
  await page.locator("select").first().selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step2: 상업용 건물(상가) — 감정평가액 600,000,000
  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /상업용 건물/ }).first().click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeVisible();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("예: 강남 아파트, 본가 토지").fill("상가");
  const appraisedToggle = dialog.getByRole("switch", { name: /^감정평가액/ });
  if ((await appraisedToggle.getAttribute("aria-checked")) !== "true") {
    await appraisedToggle.click();
  }
  await fillAndVerify(dialog.getByRole("textbox", { name: "감정평가액" }), "600000000");
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step3: 사전증여 — 어머니 2026-04-07 (증여재산가액 300M · 과세표준 ⑤ 265M · 산출세액 ⑦ 43M)
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const prior = page.getByTestId("prior-gift-edit-dialog");
  await expect(prior).toBeVisible();
  await prior.getByTestId("gift-prior-donor-select").selectOption("mother");
  await prior.getByRole("textbox", { name: "연도" }).fill("2026");
  await prior.getByRole("textbox", { name: "월" }).fill("4");
  await prior.getByRole("textbox", { name: "일" }).fill("7");
  const amount = prior.getByPlaceholder("금액 입력").first();
  await amount.fill("300000000");
  await amount.press("Tab");
  // 2024.1.1. 이후 직계존속 합산 회차는 「그 회차 혼인·출산 공제액」이 필수 — 교재 사례에 혼인·출산 공제가 없으므로 0 (세액 불변)
  await fillAndVerify(prior.getByTestId("gift-prior-round-marriage-birth"), "0");

  const taxBase = prior.getByRole("textbox", { name: "과세표준 ⑤" });
  const computedTax = prior.getByRole("textbox", { name: "산출세액 ⑦" });
  // 자동 채움 값(300M − 공제 5천만 기준)을 교재 값(공제 35M 기준)으로 덮어쓴다
  await taxBase.click(); // 혼인·출산 칸 입력으로 포커스가 떠났다 — 포커스 시 raw 표시(콤마 없음)로 돌린 뒤 비교
  await expect(taxBase).toHaveValue("250000000");
  await fillAndVerify(taxBase, "265000000");
  await computedTax.click(); // 포커스 전환 재렌더(콤마 → raw) 완료 후 입력
  await expect(computedTax).toHaveValue("40000000");
  await fillAndVerify(computedTax, "43000000");
  await closePriorGiftModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();

  // Step4: 10년 내 기사용 공제 15M(할머니분) + 감정평가수수료 5.5M
  await page.getByRole("button", { name: /10년 내 기사용 공제/ }).click();
  await fillAndVerify(
    page.getByRole("textbox", { name: "10년 내 기사용 증여재산공제 합계" }),
    "15000000",
  );
  await page.getByRole("button", { name: /감정평가수수료/ }).click();
  await fillAndVerify(
    page.getByRole("textbox", { name: "감정평가법인 수수료" }),
    "5500000",
  );

  await calcAndWaitResult(page, { taxType: "gift" });

  // 별지 제10호 칸(testid besshi10-0-{칸번호}): 합산 → 공제 → 수수료 → 과세표준 → 산출세액 → 기납부·신고세액공제 → 자진납부할 세액
  const cells: Array<[string, string]> = [
    ["㉓", "300,000,000"], // 동일인(어머니) 10년 합산 가산액
    ["㉔", "900,000,000"], // 증여세 과세가액
    ["㉖", "35,000,000"], // 증여재산공제 — 한도 5천만 − 할머니분 15M
    ["㉝", "5,000,000"], // 감정평가수수료 — 5.5M → 500만 한도
    ["㉞", "860,000,000"], // 과세표준
    ["㊱", "198,000,000"], // 산출세액
    ["㊷", "43,000,000"], // 기납부세액 = Min(43M, 한도 61,011,627)
    ["㊹", "4,650,000"], // 신고세액공제 (198M − 43M) × 3%
    ["㊿", "150,350,000"], // 자진납부할 세액
  ];
  for (const [no, amountText] of cells) {
    await expect(page.getByTestId(`besshi10-0-${no}`)).toContainText(amountText);
  }
});
