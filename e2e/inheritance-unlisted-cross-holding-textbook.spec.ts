import { test, expect, type Page } from "@playwright/test";

import {
  addHeir,
  calcAndWaitResult,
  closeStockModal,
  fillDateAndVerify,
  nextSteps,
} from "./_helpers/tax-flow";

/**
 * E2E: 교재 «상호출자주식의 평가사례» Ⅱ·Ⅲ 화면 출력 대조 — 비상장주식 정식평가(V2) · 다른 비상장법인 주식 보유.
 * 평가준칙 §60②(상호출자 연립방정식) · 상증령 §54③(10% 초과 Max(장부가액, 보충적평가액)) · §55①.
 * 엔진 손계산·근거: __tests__/tax-engine/property-valuation/cross-holding-equations.test.ts
 *
 * 평가대상 = A법인(상속 주식), 보유주식 = B법인(B도 A 주식을 보유 — 상호출자).
 * A의 1주당 순손익가치 ρ는 3개 사업연도 ①소득금액을 같게 넣어 만든다(1주당 순손익액 ÷ 환원율 10%).
 *
 * ⚠️ 사례 Ⅱ — 교재는 계수를 중간에 반올림(0.0665·9,165)해 B 13,133 · B주식 78,798,000으로 적었다.
 *    분수 그대로 풀면 13,135 · 78,810,000이다(엔진 anchor와 같다). A 1주당 평가액 22,030은 교재와 같다.
 * ⚠️ 사례 Ⅰ(보유주식 1.3 할증)은 화면에 없다 — 상증령 §53⑧4호(2021.2.17. 이후 신고분)로 할증을 빼므로
 *    엔진 직접 호출로만 재현한다.
 * ⚠️ 사례 Ⅲ은 교재에 평가기준일이 없다 — 2026.6.15.로 넣어 A 최종액에 §54① 단서 80% 하한이 걸린다
 *    (교재는 상호출자주식 가액 «다» 단계에서 끝나므로 A 최종액은 교재 대조 대상이 아니다).
 * ⚠️ 사례 Ⅱ(평가기준일 2010.4.16.)는 증여 마법사로 연다 — 상속세 계산은 2016.1.1. 이후 상속만 지원한다.
 */

type Case = {
  wizard?: "gift";
  date: { year: string; month: string; day: string };
  startYear: string;
  issued: string;
  owned: string;
  fyIncome: string;
  assets: string;
  liabilities: string;
  holding: {
    shares: string;
    total: string;
    book: string;
    P: string;
    d: string;
    eta: string;
    rho: string;
    a: string;
  };
};

function fieldCard(page: Page, label: string) {
  return page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) }).first();
}

/** 같은 라벨이 법인 정보(앞)·보유주식 행(뒤)에 둘 다 있다 — 보유주식 행은 나중에 렌더되므로 last */
async function fillCurrency(page: Page, label: string, value: string, which: "first" | "last" = "first") {
  const all = page.getByLabel(label, { exact: true });
  const input = which === "first" ? all.first() : all.last();
  await input.fill(value);
  await input.press("Tab");
}

/** 연도별 순손익 표 — col 0~2 = 평가기준일 이전 1·2·3년, row 0 = ①소득금액 */
async function fillFy(page: Page, col: number, value: string) {
  const input = page.locator(`[data-fy-col="${col}"][data-fy-row="0"] input`);
  await input.fill(value);
  await input.press("Tab");
}

async function fillCase(page: Page, c: Case) {
  await page.goto(c.wizard === "gift" ? "/calc/gift-tax" : "/calc/inheritance-tax");
  await fillDateAndVerify(page, c.date);
  if (c.wizard !== "gift") await addHeir(page, "heir", "child");
  await nextSteps(page, 1);
  await page.getByRole("button", { name: /주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).click();
  // 증여 마법사 1단계는 자산명이 필수인데 정식평가 화면에는 그 칸이 없다 — 간편평가의 「회사명」에 먼저 적는다
  if (c.wizard === "gift") await page.locator("#simple-corp-name").fill("A법인");
  await page.getByText("정식평가", { exact: true }).click();

  // 법인 정보 — A법인
  await page.getByTestId("unlisted-v2-corp-name").fill("A법인");
  const start = fieldCard(page, "사업개시일");
  await start.getByLabel("연도").fill(c.startYear);
  await start.getByLabel("월").fill("1");
  await start.getByLabel("일", { exact: true }).fill("1");
  await fillCurrency(page, "보유 주식수", c.owned);
  await fillCurrency(page, "1주당 액면가액", "5000");
  await fillCurrency(page, "발행주식총수", c.issued);
  for (const col of [0, 1, 2]) await fillFy(page, col, c.fyIncome);
  // 자산가액은 B주식 장부가액을 포함한 재무상태표 금액
  await fillCurrency(page, "재무상태표상 자산가액", c.assets);
  await fillCurrency(page, "재무상태표상 부채액", c.liabilities);

  // 다른 비상장법인 주식 보유 — B법인(10% 초과 + 상호출자)
  await page.getByRole("button", { name: "+ 다른 비상장법인 주식 보유 추가" }).click();
  await page.getByPlaceholder("발행법인명").fill("B법인");
  await fillCurrency(page, "보유 주식수", c.holding.shares, "last");
  await fillCurrency(page, "발행주식총수", c.holding.total, "last");
  await expect(page.getByText(/보유비율 20\.00% — 10% 초과/)).toBeVisible();
  await fillCurrency(page, "장부가액", c.holding.book, "last");
  await page.getByText("상호출자 (상대도 평가대상 주식 보유)", { exact: true }).click();
  await expect(page.getByLabel("상대 자산총액(주식제외) P", { exact: true })).toBeVisible();
  await fillCurrency(page, "상대 자산총액(주식제외) P", c.holding.P);
  await fillCurrency(page, "상대 부채총계 d", c.holding.d);
  await fillCurrency(page, "상대 발행주식총수 η", c.holding.eta);
  await fillCurrency(page, "상대 1주당 순손익가치 ρ", c.holding.rho);
  await fillCurrency(page, "상대가 보유한 평가대상 주식수 a", c.holding.a);
}

async function calcAndOpenSchedule(page: Page, wizard?: "gift") {
  await closeStockModal(page);
  await nextSteps(page, wizard === "gift" ? 2 : 3);
  await calcAndWaitResult(page, { taxType: wizard ?? "inheritance" });
  await page.getByRole("button", { name: /별지 제4호 부표3 비상장주식 평가서/ }).click();
}

test("교재 상호출자 사례Ⅲ — B 1주당 111,912 · 보충적 11,191,200 < 장부 25,000,000 → 적용액 장부 · 평가차액 0", async ({ page }) => {
  test.setTimeout(120_000);
  await fillCase(page, {
    date: { year: "2026", month: "6", day: "15" },
    startYear: "2011",
    issued: "1000",
    owned: "600",
    fyIncome: "4000000", // 1주당 4,000 → ρ₁ 40,000
    assets: "175000000", // P₁ 150,000,000 + B주식 25,000,000
    liabilities: "50000000",
    holding: { shares: "100", total: "500", book: "25000000", P: "100000000", d: "10000000", eta: "500", rho: "30000", a: "400" },
  });

  // 입력 화면 — 7번 상호출자 결과 카드 (발행법인 · 1주당 평가액 · 장부가액 · 보충적평가 · 적용액)
  const dialog = page.getByTestId("stock-edit-dialog");
  await expect(dialog.getByRole("row", { name: "B법인 111,912 25,000,000 11,191,200 25,000,000", exact: true })).toBeVisible();
  await expect(dialog.getByText(/②평가차액 자동 주입액 = 0 원/)).toBeVisible();

  // 결과 화면 — 별지 제4호 부표3
  await calcAndOpenSchedule(page);
  await expect(page.getByRole("row", { name: "B법인 주식 25,000,000 25,000,000 0", exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /^④ 1주당 순자산가액 \(③ ÷ ①\) 125,000$/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^⑥ 1주당 평가액 \(㉮·㉯ 중 많은 금액\) 100,000$/ })).toBeVisible();
});

test("교재 상호출자 사례Ⅱ — B 1주당 13,135(교재 13,133) · B주식 78,810,000 → 평가차액 18,810,000 · A 1주당 22,030", async ({ page }) => {
  test.setTimeout(120_000);
  await fillCase(page, {
    wizard: "gift",
    date: { year: "2010", month: "4", day: "16" },
    startYear: "2001",
    issued: "50000",
    owned: "30000",
    fyIncome: "125000000", // 1주당 2,500 → ρ₁ 25,000
    assets: "1060000000", // 1,000,000,000 + B주식 60,000,000
    liabilities: "200000000",
    holding: { shares: "6000", total: "30000", book: "60000000", P: "400000000", d: "200000000", eta: "30000", rho: "15000", a: "5000" },
  });

  const dialog = page.getByTestId("stock-edit-dialog");
  await expect(dialog.getByRole("row", { name: "B법인 13,135 60,000,000 78,810,000 78,810,000", exact: true })).toBeVisible();
  await expect(dialog.getByText(/②평가차액 자동 주입액 = 18,810,000 원/)).toBeVisible();

  await calcAndOpenSchedule(page, "gift");
  await expect(page.getByRole("row", { name: "B법인 주식 78,810,000 60,000,000 18,810,000", exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /^④ 1주당 순자산가액 \(③ ÷ ①\) 17,576$/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /^⑥ 1주당 평가액 \(㉮·㉯ 중 많은 금액\) 22,030$/ })).toBeVisible();
});
