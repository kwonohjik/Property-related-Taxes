/**
 * E2E: 상속세 — 정기예금 §63④ 직접 입력 정확값 · 비상장 중소기업 주식 3:2 가중평균 정확값 (2026-12-01)
 *
 * 기존 spec이 «렌더되는지·0보다 큰지»까지만 보던 두 경로를 **정확한 금액**과 **결과 반영**까지 고정한다
 * (`deposit-savings-valuation-63-4.spec.ts` TC-3은 직접 입력 미리보기 렌더만,
 *  `inheritance-unlisted-stock-gross-estate.spec.ts`는 평가액 > 0·미리보기 일치만 본다).
 *   1) 정기예금 — 예입원금 200,000,000 + 미수이자 5,000,000 − 원천징수세액 700,000 = 204,300,000 (§63④)
 *      (미수이자 5,000,000원이 원천징수세액 700,000원을 «포함한» 금액이므로 뺀다)
 *   2) 비상장 중소기업 ㈜A — 1주당 순손익가치 20,000원·순자산가치 25,000원, 20,000주 전부 보유
 *      → 1주당 (20,000 × 3 + 25,000 × 2) ÷ 5 = 22,000원, 순자산가치 80%(20,000원)보다 높아 하한 미적용,
 *        최대주주가 아니라 §63③ 할증 없음, 부동산과다보유법인 아님(3:2) → 22,000 × 20,000주 = 440,000,000 (시행령 §54①)
 *      입력은 회사 전체 금액이다: 순손익가치 4억(연 순손익 4천만 × 3개년 ÷ 10%) · 순자산 5억 · 발행 20,000주.
 * 기대: 상속재산 평가액 644,300,000 − 장례비 5,000,000(증빙 없어도 최소 500만, 시행령 §9②1호)
 *       → 과세가액 639,300,000.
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

test.describe("상속세 — 정기예금 §63④ 직접 입력 · 비상장 중소기업 가중평균", () => {
  test("SU-1: 정기예금 204,300,000 + ㈜A 주식 440,000,000 → 평가액 644,300,000 · 과세가액 639,300,000", async ({
    page,
  }) => {
    test.setTimeout(120_000);

    await page.goto("/calc/inheritance-tax");
    // hydration 전 입력 유실 방지 (e2e/CLAUDE.md §6)
    await page.waitForFunction(() => {
      const el = document.querySelector("input");
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    });

    await fillDateAndVerify(page, { year: "2026", month: "4", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click();

    // 1) 정기예금 — §63④ 정밀평가 → 직접 입력(금융기관 확인서 실측값)
    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: "예금·펀드·채권·공제금" }).first().click();
    const savings = page.getByTestId("estate-edit-dialog");
    await expect(savings).toBeVisible();
    await savings.getByPlaceholder(/선택 입력/).fill("정기예금");
    await savings.getByText("§63④ 정밀평가", { exact: true }).first().click();
    await savings.getByText("직접 입력", { exact: true }).first().click();
    // «㉠ 예입원금» 텍스트와 입력칸 라벨이 겹쳐 aria-label 정확 일치로 지정한다
    await fillAndVerify(savings.locator('input[aria-label="예입원금"]'), "200000000");
    await fillAndVerify(savings.locator('input[aria-label="미수이자"]'), "5000000");
    await fillAndVerify(savings.locator('input[aria-label="원천징수세액"]'), "700000");
    await expect(savings).toContainText("평가액 미리보기: 204,300,000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await expect(savings).toBeHidden();

    // 2) 비상장 중소기업 ㈜A — 최대주주·부동산과다보유법인 스위치는 건드리지 않는다(둘 다 해당 없음)
    await page.getByRole("button", { name: /\+ 주식·지분 추가/ }).click();
    await page.getByRole("button", { name: /비상장주식/ }).first().click();
    const stock = page.getByRole("dialog").first();
    await expect(stock).toBeVisible();
    await stock.getByLabel(/회사명/).fill("㈜A");
    await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(0), "20000"); // 총 발행주식 수
    await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(1), "20000"); // 피상속인 보유 주식 수
    await fillAndVerify(stock.getByLabel(/직전 1사업연도 순손익액/), "40000000");
    await fillAndVerify(stock.getByLabel(/직전 2사업연도 순손익액/), "40000000");
    await fillAndVerify(stock.getByLabel(/직전 3사업연도 순손익액/), "40000000");
    await fillAndVerify(stock.getByLabel(/순자산가치 \(회사 전체/), "500000000");
    // 모달 미리보기: 1주당 최종 평가액 22,000(= 가중평균, 80% 하한 20,000 미적용) · 총 평가액 440,000,000
    await expect(stock).toContainText("1주당 최종 평가액");
    await expect(stock).toContainText("22,000");
    await expect(stock).toContainText("440,000,000");
    await stock.getByRole("button", { name: "닫기" }).click();
    await expect(stock).toBeHidden();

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

    // 결과 카드 — 두 평가액이 모두 상속재산에 반영된다
    await expect(summaryValue(page, "상속재산 평가액")).toHaveText("644,300,000");
    await expect(summaryValue(page, "장례비·채무 차감")).toHaveText("- 5,000,000");
    await expect(summaryValue(page, "상속세 과세가액")).toHaveText("639,300,000");
  });
});
