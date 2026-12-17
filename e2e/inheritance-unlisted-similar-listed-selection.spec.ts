import { test, expect, type Page } from "@playwright/test";

import { addHeir, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

/**
 * E2E: 유사상장법인 자동 선정 (평가심의위원회 운영규정 §19·§20) → 비교평가액(§21)까지 한 번에
 *      — 교재 「유형별 유사상장법인 선정방법」 유형 ⓐ.
 *
 * 평가대상 자본이익률 0.06 (당기순이익 60,000,000 ÷ 자산총계 1,000,000,000 × 12/12)
 * 후보(자본이익률): C .11 · B .10 · A .08 · D .05 · E .03 · F .02 — 모두 일반기준 충족, 규모기준 이내, 같은 세세분류
 * 기대 선정: 상위 A·B, 하위 D·E (C·F는 2위 밖)
 *
 * 비교평가 숫자는 기존 교재 사례(inheritance-unlisted-similar-listed-textbook.spec.ts)의 F·I·J·K를 A·B·D·E에 대응시켜 재사용한다.
 *   A=F(종가 1,957 · 경상이익 296 · 순자산 7,506)  B=I(725·309·2,881)  D=J(6,244·3,628·23,057)  E=K(650·182·987)
 *   평가대상 1주당 경상이익 4,205 · 순자산 28,832 → 비율 10.06·12.17·1.20·25.55, 합계 52,609 · 평균 13,150
 *   최소 평가액 28,832 × 80% = 23,065 → 비교평가액 23,065
 * 선정된 법인은 자본이익률 내림차순(B .10 → A .08 → D .05 → E .03)으로 비교평가표에 나온다.
 *
 * 엔진 anchor: __tests__/tax-engine/property-valuation/similar-listed-selection.anchor.test.ts
 */

async function fillCurrency(page: Page, label: string, value: string) {
  const input = page.getByLabel(label, { exact: true }).first();
  await input.fill(value);
  await input.press("Tab");
}

type Cand = { name: string; roe: string; price: string; income: string; netAsset: string };

// 입력 순서 = 일람표 순서(자본이익률 내림차순). C·F는 선정되지 않으므로 종가평균을 비운다.
const CANDIDATES: Cand[] = [
  { name: "C", roe: "0.11", price: "", income: "100", netAsset: "1000" },
  { name: "B", roe: "0.10", price: "725", income: "309", netAsset: "2881" },
  { name: "A", roe: "0.08", price: "1957", income: "296", netAsset: "7506" },
  { name: "D", roe: "0.05", price: "6244", income: "3628", netAsset: "23057" },
  { name: "E", roe: "0.03", price: "650", income: "182", netAsset: "987" },
  { name: "F", roe: "0.02", price: "", income: "100", netAsset: "1000" },
];

async function openCalculator(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2022", month: "2", day: "1" });
  await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  await page.getByText("정식평가", { exact: true }).click();

  await page.getByTestId("unlisted-v2-corp-name").fill("甲");
  const start = page
    .locator('[data-slot="field-card"]')
    .filter({ has: page.getByText("사업개시일", { exact: true }) })
    .first();
  await start.getByLabel("연도").fill("2000");
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency(page, "보유 주식수", "600000");
  await fillCurrency(page, "1주당 액면가액", "5000");
  await fillCurrency(page, "발행주식총수", "600000");
  await fillCurrency(page, "재무상태표상 자산가액", "17299200000");

  await page.getByRole("switch", { name: /§54⑥ 평가심의위원회 신청 옵션/ }).click();
  await page.getByRole("switch", { name: /유사상장법인 주가 비교평가액 계산/ }).click();
  await page.getByTestId("similar-listed-sel-mode-auto").check();
  await expect(page.getByTestId("similar-listed-sel-form")).toBeVisible();
}

async function fillTargetAndCandidates(page: Page, candidates: Cand[]) {
  await page.getByTestId("similar-listed-sel-target-code").fill("25911");
  await fillCurrency(page, "평가대상 자산총계", "1000000000");
  await fillCurrency(page, "평가대상 매출액", "2000000000");
  await fillCurrency(page, "평가대상 당기순이익", "60000000");
  // 월수는 기본 12

  for (let i = 0; i < candidates.length; i++) {
    if (i > 0) await page.getByTestId("similar-listed-sel-add").click();
    const n = i + 1;
    const c = candidates[i];
    await page.getByTestId(`similar-listed-sel-name-${i}`).fill(c.name);
    await page.getByTestId(`similar-listed-sel-code-${i}`).fill("25911");
    await page.getByTestId(`similar-listed-sel-rate-${i}`).fill(c.roe);
    await fillCurrency(page, `후보 ${n} 자산총계`, "1000000000");
    await fillCurrency(page, `후보 ${n} 매출액`, "2000000000");
    await fillCurrency(page, `후보 ${n} 1주당 경상이익`, c.income);
    await fillCurrency(page, `후보 ${n} 1주당 순자산가액`, c.netAsset);
    if (c.price) await fillCurrency(page, `후보 ${n} 2개월간 종가평균액`, c.price);
    await page.getByTestId(`similar-listed-sel-general-${i}`).getByRole("switch").click();
  }

  await fillCurrency(page, "평가대상 1주당 경상이익", "4205");
  await fillCurrency(page, "평가대상 1주당 순자산가액", "28832");
}

test("유형 ⓐ — 후보 6개 중 A·B·D·E 자동 선정 → 비교평가액 23,065", async ({ page }) => {
  test.setTimeout(180_000);
  await openCalculator(page);
  await fillTargetAndCandidates(page, CANDIDATES);

  const sel = page.getByTestId("similar-listed-sel-result");
  await expect(sel).toBeVisible();
  await expect(page.getByTestId("similar-listed-sel-level")).toContainText("적용 업종 단계 세세분류 · 선정 4개");
  await expect(page.getByTestId("similar-listed-sel-target-rate-result")).toHaveText("0.060000");
  // 입력 순서 C B A D E F
  const expected = ["상·하위 2위 밖", "상위 선정", "상위 선정", "하위 선정", "하위 선정", "상·하위 2위 밖"];
  for (let i = 0; i < expected.length; i++) {
    await expect(page.getByTestId(`similar-listed-sel-result-${i}`)).toHaveText(expected[i]);
  }

  // 선정된 법인(B A D E 순)의 비교평가
  for (const [i, ratio, value] of [
    [0, "12.17", "8,823"],
    [1, "10.06", "19,687"],
    [2, "1.20", "7,492"],
    [3, "25.55", "16,607"],
  ] as const) {
    await expect(page.getByTestId(`similar-listed-ratio-${i}`)).toHaveText(ratio);
    await expect(page.getByTestId(`similar-listed-value-${i}`)).toHaveText(value);
  }
  await expect(page.getByTestId("similar-listed-sum")).toHaveText("52,609");
  await expect(page.getByTestId("similar-listed-average")).toHaveText("13,150");
  await expect(page.getByTestId("similar-listed-minimum")).toHaveText("23,065");
  await expect(page.getByTestId("similar-listed-comparison-value")).toHaveText("23,065");
});

test("순위 경계 동률(C·B 같은 .10) → 자동 선정 멈춤, 비교평가표 없음", async ({ page }) => {
  test.setTimeout(180_000);
  await openCalculator(page);
  await fillTargetAndCandidates(page, CANDIDATES.map((c) => (c.name === "C" ? { ...c, roe: "0.10" } : c)));

  const blocked = page.getByTestId("similar-listed-sel-blocked");
  await expect(blocked).toBeVisible();
  await expect(blocked).toHaveAttribute("data-reason", "tie_at_boundary");
  await expect(blocked).toContainText("직접 입력");
  await expect(page.getByTestId("similar-listed-result")).toHaveCount(0);
});

test("입력 방식 전환 — 자동 입력이 있으면 확인, 취소하면 입력 유지", async ({ page }) => {
  test.setTimeout(180_000);
  await openCalculator(page);
  await page.getByTestId("similar-listed-sel-target-code").fill("25911");

  await page.getByTestId("similar-listed-sel-mode-direct").click();
  const dialog = page.getByTestId("similar-listed-sel-mode-discard-dialog");
  await expect(dialog).toBeVisible();
  await page.getByTestId("similar-listed-sel-mode-discard-cancel").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("similar-listed-sel-target-code")).toHaveValue("25911");
  await expect(page.getByTestId("similar-listed-sel-mode-direct")).not.toBeChecked();

  await page.getByTestId("similar-listed-sel-mode-direct").click();
  await page.getByTestId("similar-listed-sel-mode-discard-confirm").click();
  await expect(page.getByTestId("similar-listed-companies")).toBeVisible();
  await expect(page.getByTestId("similar-listed-sel-form")).toHaveCount(0);
});
