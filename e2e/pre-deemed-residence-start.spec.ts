/**
 * E2E: 의제취득일(1985.1.1.) 전 취득 주택 — 실제 입주일 입력 허용 + 1985.1.1. 전 거주는 잘라 센다
 * 계획서: docs/00-pm/pre-deemed-residence-start.plan.md (안 B)
 *
 * 발단: 교재 「강남구 양코아파트 A동」(1983.6.15. 취득·입주 · 2026.2.19. 양도) 화면 입력 풀이 —
 * 입주일 1983-06-15가 「입주일이 취득일(1985-01-01)보다 빠릅니다 … 취득 전 임차 거주는 제외」로 막혔다.
 *
 *   PDR-E1. 화면에서 취득일 1983-06-15 입력(→ 칸 1985-01-01) · 거주 구간 1983-06-15~2026-02-19 입력
 *           → 안내·합계(41년 1개월 · 19개월 제외) · 계산 통과 · 요청 residencePeriodMonths 493 · 신고서 입주일 1983.06.15 · 거주기간 41년 1월
 *
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/pre-deemed-residence-start.spec.ts
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { setupAddress } from "./_helpers/fill-address";

async function fillDate(scope: Locator, ymd: string) {
  const [y, m, d] = ymd.split("-");
  await scope.getByLabel("연도", { exact: true }).fill(y);
  await scope.getByLabel("월", { exact: true }).fill(m);
  await scope.getByLabel("일", { exact: true }).fill(d);
  await expect(scope.getByLabel("연도", { exact: true })).toHaveValue(y);
}
/** 거주 구간 #1 날짜 칸 — FieldCard `data-field`로 스코프(같은 라벨 「입주일」이 다른 카드에도 있다) */
const periodBox = (page: Page, key: "moveInDate" | "moveOutDate") => page.locator(`[data-field="residencePeriods.0.${key}"]`);

test("PDR-E1: 1983 취득·입주 주택 — 실제 입주일 통과 · 1985.1.1. 전 19개월 제외 · 엔진 493개월", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor({ timeout: 120_000 });
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  // 풀플로우 — hydration 전 입력 유실 방지(e2e/CLAUDE.md §6)
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });

  // ① 기본 — 양도일·신고일·소재지
  await fillDate(page.getByTestId("transfer-date"), "2026-02-19");
  await fillDate(page.getByTestId("filing-date"), "2026-04-30");
  await setupAddress(page);

  // ② 양도 · ③ 취득(1983-06-15 → 의제취득일) · 환산
  await expandAssetSection(page, 2);
  const sale = page.getByRole("textbox", { name: "양도가액 (원)" });
  await sale.fill("2800000000");
  await expect(sale).toHaveValue(/2,?800,?000,?000/);
  await expandAssetSection(page, 3);
  await fillDate(page.getByRole("group", { name: "취득일" }).first(), "1983-06-15");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).click(); // blur — 의제취득일 클램프
  await expect(page.getByText("1985.1.1. 의제 취득일로 취득일 변경했습니다.")).toBeVisible();
  await page.getByRole("radio", { name: /환산취득가/ }).click();
  const phd = page.getByRole("switch", { name: /취득 당시 (개별|공동)주택가격 미공시/ }).first();
  if ((await phd.getAttribute("aria-checked")) === "true") await phd.click();
  const prices = page.getByRole("textbox", { name: "공시가격 (원)" });
  await prices.nth(0).fill("57000000");
  await prices.nth(1).fill("1334000000");
  await expect(prices.nth(1)).toHaveValue(/1,?334,?000,?000/);

  // 보유 상황 — 실제 입주일 그대로
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("heading", { name: "보유 상황 입력" }).waitFor();
  await expect(page.getByTestId("residence-deemed-hint")).toBeVisible();
  await fillDate(periodBox(page, "moveInDate"), "1983-06-15");
  await fillDate(periodBox(page, "moveOutDate"), "2026-02-19");
  await expect(page.getByText("합계 거주기간:").locator("..")).toContainText("41년 1개월 (493개월)");
  await expect(page.getByTestId("residence-deemed-trimmed")).toHaveText(" — 1985.1.1. 전 거주 1년 7개월은 빼고 셉니다");
  await page.getByRole("switch", { name: /^다른 보유 주택이 없습니다/ }).click();
  await page.getByRole("switch", { name: /^보유한 분양권·조합원입주권이 없습니다/ }).click();

  // 감면·공제 → 가산세 → 계산 (거주 구간 오류 없이 넘어가야 한다)
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("heading", { name: "감면 확인" }).waitFor({ timeout: 15_000 }); // 거주 구간 오류로 막히면 여기서 실패
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("heading", { name: "가산세 입력" }).waitFor();
  const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: /계산하기/ }).last().click();
  const resp = await res;
  expect(resp.status()).toBe(200);
  expect(JSON.parse(resp.request().postData() ?? "{}").residencePeriodMonths).toBe(493);

  // 신고서 양식 — 입주일은 실제 날짜, 거주기간은 1985.1.1.부터
  await page.getByText("신고서 양식", { exact: false }).first().waitFor({ timeout: 30_000 });
  const cell = (label: string) => page.getByRole("row").filter({ hasText: new RegExp(`^${label}`) }).first().getByRole("cell").last();
  await expect(cell("입주일")).toHaveText("1983-06-15");
  await expect(cell("거주기간")).toHaveText("41년 1월");
});
