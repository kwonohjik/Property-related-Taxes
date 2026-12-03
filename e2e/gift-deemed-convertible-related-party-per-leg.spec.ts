import { test, expect, type Page } from "@playwright/test";

/**
 * E2E: §39①3호 전환주식 — 시점별 특수관계 토글(사용자 결정 2026-12-03).
 * 계획서 `docs/00-pm/convertible-stock-leg-relation-toggle.plan.md` §7.2 (A10 고가 다목).
 *   두 시점 ON 3,334,000 · 발행 OFF 13,334,000 · 전환 OFF 0.
 * 규칙 anchor: `convertible-stock-leg-relation.anchor.test.ts` · 배선 anchor: `convertible-stock-leg-relation-wiring.anchor.test.tsx`.
 */
async function fillHighThirdParty(page: Page, opts: { skipIssueRelated?: boolean } = {}) {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-convertible_stock").click();
  const gd = page.getByTestId("deemed-detail-dialog").getByTestId("deemed-gift-date");
  await gd.getByLabel("연도").fill("2025");
  await gd.getByLabel("월").fill("3");
  await gd.getByLabel("일", { exact: true }).fill("15");
  await page.getByTestId("cs-direction-high").click();
  await page.getByTestId("cs-subtype-third_party").click();
  for (const [ph, nw] of [["전환", "30000"], ["발행", "25000"]] as const) {
    await page.getByPlaceholder(`${ph} 증자 전 1주당 평가가액 (원)`).fill("10000");
    await page.getByPlaceholder(`${ph} 증자 전 발행주식총수`).fill("100000");
    await page.getByPlaceholder(ph === "전환" ? "전환 1주당 전환가액등 (원)" : "발행 신주 1주당 인수가액 (원)").fill(nw);
    await page.getByPlaceholder(`${ph} 증자 주식수`).fill("50000");
    await page.getByPlaceholder(`${ph} 배정받지 못한 부분의 신주수`).fill("10000");
    if (ph === "발행" && opts.skipIssueRelated) continue;
    await page.getByPlaceholder(`${ph} 특수관계인이 인수한 신주수`).fill("5000");
    await page.getByPlaceholder(`${ph} 분모 신주수`).fill("50000");
  }
  const w = page.getByTestId("cs-issuance-date");
  await w.getByLabel("연도").fill("2017");
  await w.getByLabel("월").fill("3");
  await w.getByLabel("일", { exact: true }).fill("2");
}

const legSwitch = (page: Page, leg: "conv" | "issue") => page.getByTestId(`cs-${leg}-has-related`).getByRole("switch");

async function calc(page: Page) {
  await page.getByTestId("deemed-detail-confirm").click();
  await page.getByTestId("deemed-calc-btn").click();
}

test("E1 두 시점 ON(기본) → 3,334,000 · 두 토글이 켜진 채 시작", async ({ page }) => {
  await fillHighThirdParty(page);
  // ToggleCard 루트가 data-checked를 단다(Switch는 toBeChecked 미지원)
  await expect(page.getByTestId("cs-conv-has-related")).toHaveAttribute("data-checked", "true");
  await expect(page.getByTestId("cs-issue-has-related")).toHaveAttribute("data-checked", "true");
  await calc(page);
  await expect(page.getByTestId("deemed-result-value")).toContainText("3,334,000");
});

test("E2·E8 발행 OFF → 칸 숨김 · 비워도 계산 · 13,334,000 · 발행 행 사유 · body에 relatedAtIssuance:false만", async ({ page }) => {
  await fillHighThirdParty(page, { skipIssueRelated: true });
  await legSwitch(page, "issue").click();
  await expect(page.getByPlaceholder("발행 분모 신주수")).toHaveCount(0);
  await expect(page.getByPlaceholder("전환 분모 신주수")).toHaveCount(1);
  await expect(page.getByTestId("cs-issue-no-related-warning")).toBeVisible();
  const request = page.waitForRequest((r) => r.url().includes("/api/calc/gift-deemed") && r.method() === "POST");
  await calc(page);
  const body = (await request).postDataJSON();
  expect(body.relatedAtIssuance).toBe(false);
  expect("relatedAtConversion" in body).toBe(false);
  expect(body.atIssuance.relatedAcquiredShares).toBeUndefined();
  expect(body.atIssuance.ratioDenomShares).toBeUndefined();
  await expect(page.getByTestId("deemed-result-value")).toContainText("13,334,000");
  await expect(page.getByTestId("deemed-result")).toContainText("발행 시점 특수관계 없음");
});

test("E3 전환 OFF → 0원 · 결과 사유 = 전환 시점 특수관계 없음", async ({ page }) => {
  await fillHighThirdParty(page);
  await legSwitch(page, "conv").click();
  await calc(page);
  await expect(page.getByTestId("deemed-exclusion")).toContainText("전환 시점 특수관계 없음");
});

test("E4 ON에서 발행 시점 분자 공란 → 종전 차단 메시지", async ({ page }) => {
  await fillHighThirdParty(page, { skipIssueRelated: true });
  await page.getByPlaceholder("발행 분모 신주수").fill("50000");
  await calc(page);
  await expect(page.getByText("발행 시점 특수관계인이 인수한 신주수를 입력하세요").first()).toBeVisible();
  await expect(page.getByTestId("deemed-result-value")).toHaveCount(0);
});

test("E5·E6 저가 가목은 토글 없이 안내 · 저가 나목은 토글이 있고 OFF면 네 칸 숨김", async ({ page }) => {
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-convertible_stock").click();
  await page.getByTestId("cs-subtype-forfeited_realloc").click();
  await expect(page.getByTestId("cs-relation-na-note")).toBeVisible();
  await expect(page.getByTestId("cs-conv-has-related")).toHaveCount(0);
  await page.getByTestId("cs-subtype-no_realloc").click();
  await expect(page.getByTestId("cs-relation-na-note")).toHaveCount(0);
  await expect(page.getByPlaceholder("전환 증자 후 발행주식총수")).toHaveCount(1);
  await legSwitch(page, "conv").click();
  await expect(page.getByPlaceholder("전환 증자 후 발행주식총수")).toHaveCount(0);
  await expect(page.getByPlaceholder("전환 특수관계인 실권주 주식수")).toHaveCount(0);
  await expect(page.getByPlaceholder("발행 증자 후 발행주식총수")).toHaveCount(1);
});

test("E7 OFF → ON 되돌리면 입력값 보존", async ({ page }) => {
  await fillHighThirdParty(page);
  await legSwitch(page, "issue").click();
  await legSwitch(page, "issue").click();
  await expect(page.getByPlaceholder("발행 분모 신주수")).toHaveValue(/50,?000/);
  await calc(page);
  await expect(page.getByTestId("deemed-result-value")).toContainText("3,334,000");
});
