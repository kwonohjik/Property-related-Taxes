/**
 * E2E: 상속추정(상증법 §15) — 상속개시일별 기준금액 차감 시기 구분 (#4073 · 2026-12-07)
 *
 * 교재 「상속개시일 전 처분재산 등에 대한 상속추정금액 계산사례」 1: 부동산 처분 900, 미소명 200 (단위 백만원).
 *   - 2003.1.1. 이후 상속개시: 200 − 기준금액 180 = 20
 *   - 2002.12.31. 이전 상속개시: 기준금액 이상이면 차감 없이 미소명 전액 200 (대통령령 제17828호 부칙 §2)
 *   - 2000.12.31. 이전 상속개시: 상속추정 항목이 있으면 진행 차단 (대통령령 제17039호 부칙 §2 — 2년 구간은 2001.1.1.~)
 *
 * 상속재산은 예금 10억 하나(상속추정 결과만 본다). 입력칸 3개 = [1년 이내, 1년 초과~2년 이내, 사용처 확인 금액].
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

function summaryValue(page: Page, label: string) {
  return page
    .locator(`div:has(> span:text-is("${label}") + span.font-mono)`)
    .locator("> span.font-mono")
    .first();
}

async function startWith(page: Page, date: { year: string; month: string; day: string }) {
  await page.goto("/calc/inheritance-tax");
  // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, date);
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();

  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: "예금·펀드·채권·공제금" }).first().click();
  const dialog = page.getByTestId("estate-edit-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("예금");
  await fillAndVerify(dialog.getByLabel("잔액 또는 시가"), "1000000000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();

  // 부동산 처분 900,000,000 (1년 이내) · 사용처 확인 700,000,000 → 미소명 200,000,000 · 기준금액 180,000,000
  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed).toBeVisible();
  await presumed.getByPlaceholder("0").nth(0).fill("900000000");
  await presumed.getByPlaceholder("0").nth(2).fill("700000000");
  return presumed;
}

async function closePresumedAndCalculate(page: Page, presumed: ReturnType<Page["getByTestId"]>) {
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(presumed).toBeHidden();
  await nextSteps(page, 3); // 상속재산 → 채무 → 공제 → 세액공제·신고
  const calcResponse = page.waitForResponse(
    (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });
}

test.describe("상속추정 §15 — 2003.1.1. 경계 · 2001.1.1. 지원 하한", () => {
  test("PE-1: 2002.6.30. 사망 — 기준금액을 빼지 않고 미소명 200,000,000 전액 합산", async ({ page }) => {
    test.setTimeout(120_000);
    const presumed = await startWith(page, { year: "2002", month: "6", day: "30" });
    await expect(presumed).toContainText("2002.12.31. 이전 상속개시라 차감하지 않고 미소명 전액을 더합니다");
    await expect(presumed).toContainText("추정상속재산 가산 = 200,000,000");
    await closePresumedAndCalculate(page, presumed);
    await expect(summaryValue(page, "추정상속재산 합산")).toHaveText("+ 200,000,000");
    // 결과 「추정상속재산 요약」 산식 안내도 2002.12.31. 이전 분기 문구(엔진 echo baseDeductionApplied=false)
    await expect(page.getByText(/2002\.12\.31\. 이전 상속개시는 기준금액을 빼지 않음/)).toHaveCount(1);
  });

  test("PE-2: 2003.6.30. 사망 — 기준금액 180,000,000을 빼 20,000,000 합산 (대조군)", async ({ page }) => {
    test.setTimeout(120_000);
    const presumed = await startWith(page, { year: "2003", month: "6", day: "30" });
    await expect(presumed).toContainText("− 기준차감 180,000,000");
    await expect(presumed).toContainText("추정상속재산 가산 = 20,000,000");
    await closePresumedAndCalculate(page, presumed);
    await expect(summaryValue(page, "추정상속재산 합산")).toHaveText("+ 20,000,000");
    await expect(page.getByText(/2002\.12\.31\. 이전 상속개시는 기준금액을 빼지 않음/)).toHaveCount(0);
    await expect(page.getByText("㉡ 추정상속재산 = 미소명액 − (처분액의 20%와 2억원 중 적은 금액), 음수면 0")).toHaveCount(1);
  });

  test("PE-3: 2000.12.31. 사망 + 상속추정 항목 — 상속재산 단계에서 다음으로 넘어가지 못한다", async ({ page }) => {
    test.setTimeout(120_000);
    const presumed = await startWith(page, { year: "2000", month: "12", day: "31" });
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(presumed).toBeHidden();
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByTestId("inheritance-step-error")).toContainText("2000.12.31. 이전에 개시된 상속의 추정상속재산");
    // 상속재산 단계에 그대로 남는다(다음 단계로 넘어가지 않음)
    await expect(page.getByRole("button", { name: /상속재산 추가/ })).toBeVisible();
  });
});
