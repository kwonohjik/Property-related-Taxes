/**
 * E2E: §63③ 최대주주 할증 — 평가기준일별 가산율 (상장주식 · 상속)
 *
 * 평가기준일(상속개시일) 2010-06-01 — 2019.12.31. 이전이라 최대주주등이 100분의 50을 초과 보유하면 100분의 30,
 * 이하면 100분의 20을 가산한다(2020.1.1. 폐지). 평균가 8,452 × 100주:
 *   - 50% 초과: ⑩ = floor(8,452 × 130%) = 10,987 · 적용 할증률 30%
 *   - 50% 이하: ⑩ = floor(8,452 × 120%) = 10,142 · 적용 할증률 20%
 *   - 미선택: 50% 칸은 기본값이 없고 ⑧이 계산 전에 막는다(자동 20% fallback 금지)
 *
 * 의도적으로 라벨(「× 1.3」·「30%」)을 단언한다 — 가산율이 0.2 고정 문자열로 되돌아가면 실패해야 한다(mutation probe).
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addHeir, closeHeirEditModal, closeStockModal } from "./_helpers/tax-flow";

async function gotoStep0(page: Page, date = { year: "2010", month: "6", day: "1" }) {
  await page.goto("/calc/inheritance-tax");
  // hydration 대기 — 클릭·fill 유실 방지(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, date);
  await addHeir(page, "heir", "child");
  await closeHeirEditModal(page);
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function openListedStockCard(page: Page) {
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByText("상장주식", { exact: true }).click();
}

/** 모달 안: 평균가·주식수 + §63③ 최대주주(대기업) */
async function fillListedMajorShareholder(page: Page) {
  await page.getByPlaceholder("주식 수 입력").fill("100");
  await page.getByTestId("ls-avg-price").fill("8452");
  const toggle = page.getByRole("switch", { name: /§63③ 최대주주/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  // 2010 평가기준일: 중소기업이면 조특법 제외라 50% 칸이 없다 → 대기업
  await page.getByText("대기업", { exact: true }).click();
  // 최대주주로 답했으므로 금융재산공제의 최대주주 여부도 골라야 계산된다 (상증법 §22②)
  await page.getByTestId(/^section22-question-/).getByRole("radio", { name: /^해당 금융재산/ }).click();
}

async function gotoLastStepAndCalc(page: Page) {
  for (let i = 0; i < 6; i++) {
    const nextBtn = page.getByRole("button", { name: /^다음/ });
    if (await nextBtn.isVisible().catch(() => false)) {
      await nextBtn.click();
      await page.waitForTimeout(200);
    }
  }
  await page.getByRole("button", { name: /계산하기/ }).click();
}

test.describe("§63③ 최대주주 할증 평가기준일별 가산율 (상장·상속 2010-06-01)", () => {
  test("50% 초과 선택 → 미리보기 × 1.3 · 별지 ⑩ 10,987 · 적용 할증률 30%", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillListedMajorShareholder(page);

    // 50% 칸은 기본 선택 없음 — 두 옵션 모두 미선택
    await expect(page.getByTestId("max-shareholder-over50-field")).toBeVisible();
    await expect(page.getByTestId("max-shareholder-over50-over")).not.toBeChecked();
    await expect(page.getByTestId("max-shareholder-over50-within")).not.toBeChecked();

    await page.getByTestId("max-shareholder-over50-over").check();
    await expect(page.getByTestId("ls-preview-per-share-formula")).toContainText("× 1.3)");
    await expect(page.getByTestId("ls-preview-per-share-formula")).toContainText("10,987");

    await closeStockModal(page);
    // 계산 요청 body에 새 필드가 실린다(⑫ Zod strip·④ 누락 방지 — Network 탭 확인과 같은 단언)
    const calcRequest = page.waitForRequest(
      (r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
    );
    await gotoLastStepAndCalc(page);
    const body = (await calcRequest).postData() ?? "";
    expect(body).toContain('"isMaxShareholderOver50":true');
    await expect(page.getByTestId("ls-besshi-result-section")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("ls-besshi-p1-⑩")).toContainText("10,987");
    await expect(page.getByTestId("ls-besshi-p1-premium-rate")).toContainText("30%");
    await expect(page.getByTestId("ls-besshi-p1-premium-rate")).toContainText("⑩ = ⑨ × 130%");
  });

  test("50% 이하 선택 → 20% (⑩ 10,142 · 적용 할증률 20%)", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillListedMajorShareholder(page);
    await page.getByTestId("max-shareholder-over50-within").check();
    await expect(page.getByTestId("ls-preview-per-share-formula")).toContainText("× 1.2)");

    await closeStockModal(page);
    await gotoLastStepAndCalc(page);
    await expect(page.getByTestId("ls-besshi-result-section")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("ls-besshi-p1-⑩")).toContainText("10,142");
    await expect(page.getByTestId("ls-besshi-p1-premium-rate")).toContainText("20%");
    // 「이하」 입력도 결과 재산평가 고지에 남는다(종전엔 「초과」·「미입력」만 고지 — 2026-12-07)
    await page.getByRole("button", { name: /재산 평가 내역 \(1건\)/ }).click();
    await expect(page.getByText(/100분의 50 이하를 보유\(입력\)해 100분의 20을 가산/).first()).toBeVisible({ timeout: 15_000 });
  });

  test("미선택 → 1단계(재산) 「다음」에서 막는다(요청 0건·결과 없음)", async ({ page }) => {
    // 2026-12-07 — 종전엔 1단계 게이트가 상장주식 검사를 안 불러 마지막 계산에서야 막혔다(collectStepErrors step 1)
    test.setTimeout(90_000);
    const calls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/calc/inheritance") && r.method() === "POST") calls.push(r.url());
    });
    await gotoStep0(page);
    await openListedStockCard(page);
    await fillListedMajorShareholder(page);
    await closeStockModal(page);
    await page.getByRole("button", { name: /^다음/ }).click();

    await expect(page.getByText(/50% 초과 보유 여부를 선택해야 합니다/).first()).toBeVisible({ timeout: 10_000 });
    // 1단계에 머문다 — 주식 추가 버튼이 그대로 보이고 계산 버튼은 없다
    await expect(page.getByRole("button", { name: /주식·지분 추가/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /계산하기/ })).toHaveCount(0);
    expect(calls).toHaveLength(0);
  });

  test("1998 상속개시일 → 10% + 결과 화면 재산평가에 「평가기준일 전 3개월」 확인 필요 고지", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoStep0(page, { year: "1998", month: "6", day: "1" });
    await openListedStockCard(page);
    await page.getByPlaceholder("주식 수 입력").fill("100");
    await page.getByTestId("ls-avg-price").fill("8452");
    const toggle = page.getByRole("switch", { name: /§63③ 최대주주/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await page.getByTestId(/^section22-question-/).getByRole("radio", { name: /^해당 금융재산/ }).click();
    await closeStockModal(page);
    await gotoLastStepAndCalc(page);

    // 재산별 고지는 「재산 평가 내역」 접힘 칸에 있다(다른 재산 고지와 같은 자리)
    await page.getByRole("button", { name: /재산 평가 내역 \(1건\)/ }).click();
    await expect(page.getByText(/「평가기준일 전 3개월」/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/929,700/).first()).toBeVisible();
  });
});
