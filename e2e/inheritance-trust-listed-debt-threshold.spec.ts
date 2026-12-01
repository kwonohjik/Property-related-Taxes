/**
 * E2E: 상속세 — 신탁재산(§9) 그룹 입력 · 상장주식 전후 2개월 평균 평가 · 채무 추정상속재산 임계 미달 (2026-12-01)
 *
 * 기존 E2E에 없던 «화면 입력 → 엔진 → 결과» 경로 3개만 얇게 고정한다(숫자 자체는 엔진 단위 테스트가 지킨다).
 *   1) `신탁재산 (§9)` 그룹으로 입력한 금전신탁이 상속재산에 합산된다 (§9①: 피상속인이 신탁한 재산은 상속재산)
 *   2) 상장주식 모달의 «전후 2개월 종가 단순평균 × 주식 수»가 평가액이 된다 (§63①1호 가목 — 상속개시일 종가가 아니다)
 *   3) 은행 차입 4억(1년 6개월 전)은 추정상속재산에 들지 않는다 — §15①2호는 채무 합계가
 *      1년 내 2억 이상 또는 2년 내 5억 이상일 때만 추정한다
 *
 * 입력: 금전신탁 1억 + 상장주식 10,000주 × 50,000원(최대주주 아님) = 5억 → 상속재산 6억.
 * 장례비는 입력하지 않는다 — 증빙이 없어도 500만 미만이면 500만으로 보아 5,000,000 공제(시행령 §9②1호).
 * 기대: 상속재산 평가액 600,000,000 − 장례비 5,000,000 → 과세가액 595,000,000 (채무 추정이 잘못 들면 995,000,000).
 *
 * ⚠️ 금전신탁은 수익자를 피상속인 본인으로 본 입력이다(타인이 수익자면 §9① 단서로 상속재산에서 빠진다).
 */

import { test, expect, type Page } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/** 결과 요약 카드의 «라벨 → 값» 행 값 칸. SummaryRow는 testid가 없어 `라벨 span + 값 span` 구조로 집는다. */
function summaryValue(page: Page, label: string) {
  return page
    .locator(`div:has(> span:text-is("${label}") + span.font-mono)`)
    .locator("> span.font-mono")
    .first();
}

test.describe("상속세 — 신탁재산 §9 · 상장주식 평균 평가 · 채무 §15 임계 미달", () => {
  test("TL-1: 신탁 1억 + 상장주식 5억 − 장례 500만 = 과세가액 595,000,000 (채무 4억은 추정 제외)", async ({
    page,
  }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });

    await fillDateAndVerify(page, { year: "2026", month: "3", day: "26" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    // 1) 금전신탁 — 신탁재산(§9) 그룹 → 예금·펀드·채권·공제금. 모달 칩 «신탁 §9»로 간주상속재산 분류를 확인한다.
    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /신탁재산 \(§9\)/ }).first().click();
    await page.getByRole("button", { name: "예금·펀드·채권·공제금" }).first().click();
    const trust = page.getByTestId("estate-edit-dialog");
    await expect(trust).toBeVisible();
    await expect(trust.getByText("신탁 §9", { exact: true })).toBeVisible();
    await trust.getByPlaceholder(/선택 입력/).fill("금전신탁");
    await fillAndVerify(trust.getByLabel("잔액 또는 시가"), "100000000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(trust).toBeHidden();

    // 2) 상장주식 — 전후 2개월 종가 단순평균 50,000원 × 10,000주 (상속개시일 종가가 아니다)
    await page.getByRole("button", { name: /\+ 주식·지분 추가/ }).click();
    await page.getByRole("button", { name: /상장주식/ }).first().click();
    const stock = page.getByRole("dialog").first();
    await expect(stock).toBeVisible();
    await stock.getByPlaceholder("종목명 검색 또는 자동조회 시 자동 입력").fill("갑 상장주식");
    await stock.getByPlaceholder("6자리 숫자").fill("005930");
    await fillAndVerify(stock.getByPlaceholder("주식 수 입력"), "10000");
    await fillAndVerify(stock.getByPlaceholder("금액 입력").first(), "50000");
    await stock.getByRole("button", { name: "닫기" }).click();
    await expect(stock).toBeHidden();

    // 3) 금융기관 채무 부담 4억 — 1년 6개월 전이라 «1년 초과~2년 이내» 칸, 사용처 확인 0.
    //    2년 내 합계 4억 < 5억 → 임계 미달(가산 0)
    await page.getByRole("button", { name: /\+ 금융기관 채무 부담/ }).click();
    const debt = page.getByTestId("presumed-edit-dialog");
    await expect(debt).toBeVisible();
    await debt.getByPlaceholder("0").nth(1).fill("400000000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(debt).toBeHidden();

    // Step2(장례비 비움) → Step3 → Step4 → 계산
    await nextSteps(page, 3);
    const calcResponse = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: /계산하기/ }).click();
    const resp = await calcResponse;
    expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
    await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });

    // 신탁 1억 + 상장주식 5억 = 6억(종가 60,000원으로 평가했다면 7억)
    await expect(summaryValue(page, "상속재산 평가액")).toHaveText("600,000,000");
    await expect(summaryValue(page, "장례비·채무 차감")).toHaveText("- 5,000,000");
    // 채무 4억이 추정상속재산으로 잘못 들면 995,000,000
    await expect(summaryValue(page, "상속세 과세가액")).toHaveText("595,000,000");
  });
});
