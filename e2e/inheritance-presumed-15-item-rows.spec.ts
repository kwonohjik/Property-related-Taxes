/**
 * E2E: 상속추정(상증법 §15) 재산별 명세 — 교재 사례 4 (상속개시일 2023.10.15.)
 * 계획서: docs/00-pm/inheritance-presumed-item-rows.plan.md §4 C1 · C9
 *
 * 부동산 6건(받은 날별) → 1년 이내 1.8억 · 1년 초과~2년 7.9억 · 상가 계약금 0.4억·중도금 2억은 2년 밖
 *   소명대상 9.7억 − 확인 3억 = 6.7억 − 기준금액 1.94억 = 산입 4.76억
 */
import { test, expect } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

const ROWS: [string, string, string, string, string, string?][] = [
  ["갑토지", "2022", "12", "10", "180000000"],
  ["APT", "2022", "4", "10", "430000000", "300000000"],
  ["단독주택", "2022", "1", "5", "200000000"],
  ["상가 계약금", "2020", "8", "10", "40000000"],
  ["상가 중도금", "2021", "8", "10", "200000000"],
  ["상가 잔금", "2022", "8", "10", "160000000"],
];

test("IR-1: 교재 사례 4를 재산별 명세로 넣으면 산입액 476,000,000", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2023", month: "10", day: "15" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: "예금·펀드·채권·공제금" }).first().click();
  const estate = page.getByTestId("estate-edit-dialog");
  await estate.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("예금");
  await fillAndVerify(estate.getByLabel("잔액 또는 시가"), "1000000000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(estate).toBeHidden();

  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed.getByTestId("presumed-row-add")).toBeFocused();
  for (const [i, [name, y, m, d, amount, verified]] of ROWS.entries()) {
    await presumed.getByTestId("presumed-row-add").click();
    await presumed.getByLabel(`${i + 1}번째 행 재산명`).fill(name);
    const date = presumed.getByTestId(`presumed-row-date-${i}`);
    await date.getByLabel("연도").fill(y);
    await date.getByLabel("월", { exact: true }).fill(m);
    await date.getByLabel("일", { exact: true }).fill(d);
    await presumed.getByTestId(`presumed-row-amount-${i}`).fill(amount);
    if (verified) await presumed.getByTestId(`presumed-row-verified-${i}`).fill(verified);
  }
  await expect(presumed.getByTestId("presumed-row-period-0")).toHaveText("1년 이내");
  await expect(presumed.getByTestId("presumed-row-period-4")).toHaveText("2년보다 앞섬 — 제외");
  await expect(presumed.getByTestId("presumed-row-period-5")).toHaveText("1년 초과~2년 이내");
  await expect(presumed).toContainText("추정상속재산 가산 = 476,000,000");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/pr2-edit.png` });
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(presumed).toBeHidden();
  await nextSteps(page, 3);

  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  const sent = resp.request().postDataJSON().presumedItems[0];
  expect(sent.rows).toHaveLength(6);
  expect(sent.rows[4]).toMatchObject({ name: "상가 중도금", receivedDate: "2021-08-10", amount: 200_000_000 });

  await page.getByTestId("source-data-summary").getByRole("button").first().click();
  await expect(page.getByTestId("presumed-result-item-real_estate")).toHaveCount(6);
  await expect(page.getByTestId("presumed-result-row-real_estate")).toContainText("476,000,000");
  await expect(page.getByTestId("presumed-result-reason-real_estate")).toContainText("2건 240,000,000원은 넣지 않았습니다");
  if (process.env.SHOT) await page.getByTestId("presumed-inheritance-summary").screenshot({ path: `${process.env.SHOT}/pr2-table.png` });
});
