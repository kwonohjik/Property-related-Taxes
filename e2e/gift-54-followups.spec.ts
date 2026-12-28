/**
 * E2E: §54 후속 — 화면 배선 확인 (2026-12-19)
 *
 * [G54F-1] 상속세 Step4 — 「§24 분자 보정 — 사전증여 기간 §54 재해손실공제」 칸 안내가
 *   「과세표준이 빈 행의 §54만 / 직접 입력 시 모든 행」으로 바뀌었고, 사전증여 행이 전부 과세표준 입력 행인데
 *   이 칸에 값을 넣으면 이중 차감 비차단 경고(prior-gift-disaster-loss-double-warning)가 뜬다.
 *   경고는 차단이 아니다 — 계산이 진행되고 request body에 입력값이 그대로 실린다.
 * [G54F-2] 증여세 동시증여 추가 건 1건(건 0 부 6천만 · 건 1 조부 1억) → 이력 드로어에
 *   「동시증여 추가 건 1건」·「수증자 총 납부세액 합계」 행, 헤드라인 라벨 「주 건(건 0) 납부세액」.
 *
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";
import { addLandAsset } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";
import { closePriorGiftModal } from "./_helpers/tax-flow";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { nextSteps } from "./_helpers/tax-flow";
import { waitForCalculationSaved } from "./_helpers/history-seed";

const DISASTER_LABEL = "§24 분자 보정 — 사전증여 기간 §54 재해손실공제 (보정용)";

async function waitHydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('input[aria-label="연도"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

test("[G54F-1] 상속 Step4 §54 칸 안내 정정 · 과세표준 입력 행만 있으면 이중 차감 비차단 경고", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/inheritance-tax");
  await waitHydrated(page);
  await fillDateAndVerify(page, { year: "2025", month: "3", day: "1" });
  await addHeir(page, "heir", "child", { residentNumber: "750101-1000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "100", unitPrice: "10000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /^다음/ }).click();

  // 사전증여 1건 — 2023.1.1. 자녀 3억 · 과세표준 직접 입력 2억2천만(그 회차 §53 5천만 + §54 3천만이 빠진 값)
  await page.getByRole("button", { name: /사전증여 추가/ }).click();
  const dialog = page.getByTestId("prior-gift-edit-dialog");
  await expect(dialog).toBeVisible();
  await fillDateAndVerify(page, { year: "2023", month: "1", day: "1" }, { scope: dialog });
  await dialog.getByTestId("gift-donee-select").selectOption({ index: 1 });
  const amountInput = dialog.locator('input[placeholder="금액 입력"]').nth(0);
  await amountInput.click();
  await amountInput.fill("300000000");
  await dialog.getByRole("radio", { name: /직접 입력 \(그 회차 과세표준\)/ }).click();
  const baseInput = dialog.getByLabel("증여 과세표준");
  await expect(baseInput).toBeVisible();
  await baseInput.fill("220000000");
  await baseInput.blur(); // CurrencyInput은 포커스 중 원값, blur 뒤 콤마 표시
  await expect(baseInput).toHaveValue("220,000,000");
  await closePriorGiftModal(page);

  // Step4 — B그룹 칩 「§24 분자 보정·재해손실」
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /§24 분자 보정·재해손실/ }).click();
  const field = page.getByLabel(DISASTER_LABEL);
  await expect(field).toBeVisible();

  // 안내 문구(정정본)
  await expect(page.getByText(/이 칸은 §24 한도에만 쓰이며 상속인별 배분·§28 한도에는 반영되지 않습니다/)).toBeVisible();
  await expect(page.getByText(/이 칸 대신 증여 행의 과세표준\(§54를 뺀 금액\)과 기납부 증여세를 직접 입력하세요/)).toBeVisible();
  await expect(page.getByText(/「사전증여 증여재산공제 합계」를 직접 입력했으면: 모든 사전증여 행의 §54 합계를 넣고/)).toBeVisible();

  // 값 넣기 전 — 경고 없음
  const warning = page.getByTestId("prior-gift-disaster-loss-double-warning");
  await expect(warning).toHaveCount(0);

  await field.fill("30000000");
  await field.blur();
  await expect(field).toHaveValue("30,000,000");
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("이중 차감");
  await expect(warning).toContainText("계산은 입력한 값대로 진행합니다");
  console.log("[G54F-1] warning:", await warning.textContent());

  // 「사전증여 증여재산공제 합계」 직접 입력이 켜져 값이 있으면 행 과세표준의 §54가 빠지므로 경고 없음(검증자 경로 G) → 비우면 다시 경고
  await page.getByRole("button", { name: /사전증여 공제합계 §24/ }).click();
  const pgdField = page.getByLabel("사전증여 증여재산공제 합계 (§24 분자 차감)");
  await expect(pgdField).toBeVisible();
  await expect(page.getByText(/그 과세표준에 들어 있던 증여세 재해손실공제\(.+\)는 반영되지 않으니/)).toBeVisible();
  await pgdField.fill("50000000");
  await pgdField.blur();
  await expect(warning).toHaveCount(0);
  // 사용자처럼 지운다(포커스 시 전체 선택 → Backspace)
  await pgdField.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await pgdField.blur();
  await expect(pgdField).toHaveValue("");
  await expect(warning).toBeVisible();

  // 비차단 — 계산이 진행되고 body에 입력값이 실린다
  const reqP = page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST");
  await calcAndWaitResult(page, { taxType: "inheritance", timeout: 60_000 });
  const body = (await reqP).postDataJSON() as {
    deductionInput?: { disasterLossDeduction?: number; priorGiftDeductionTotal?: number };
    creditInput?: { priorGifts?: { giftTaxBase?: number; giftAmount?: number }[] };
  };
  const priorGifts = body.creditInput?.priorGifts ?? [];
  console.log("[G54F-1] request body:", JSON.stringify({
    disasterLossDeduction: body.deductionInput?.disasterLossDeduction,
    priorGiftDeductionTotal: body.deductionInput?.priorGiftDeductionTotal,
    priorGifts: priorGifts.map((g) => ({ giftAmount: g.giftAmount, giftTaxBase: g.giftTaxBase })),
  }));
  expect(body.deductionInput?.disasterLossDeduction).toBe(30_000_000);
  expect(priorGifts[0]?.giftTaxBase).toBe(220_000_000);
});

test("[G54F-2] 동시증여 추가 1건 → 이력 드로어 추가 건 수·수증자 합계 행 · 주 건 헤드라인 라벨", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/calc/gift-tax");
  await waitHydrated(page);

  // 건 0: 2024.5.1. 부 → 현금 6천만
  await fillDateAndVerify(page, { year: "2024", month: "5", day: "1" });
  await page.locator("select").first().selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /증여재산 추가/ }).click();
  await page.getByRole("button", { name: /현금/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "현금 금액" }).fill("60000000");
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
  await nextSteps(page, 2);

  // 건 1: 조부모 → 현금 1억
  await page.getByRole("switch", { name: /같은 날 다른 분으로부터도/ }).click();
  await page.getByRole("button", { name: "+ 동시증여 추가" }).click();
  await expect(page.getByText("동시증여 추가 건 1")).toBeVisible();
  await page.getByTestId("sim-card-0-donor-grandparent").click();
  await page.getByRole("button", { name: "+ 증여재산 추가" }).last().click();
  await page.getByRole("button", { name: /현금/ }).last().click();
  const editModal = page.getByRole("dialog");
  await expect(editModal).toBeVisible();
  await editModal.getByRole("textbox", { name: "현금 금액" }).fill("100000000");
  await editModal.getByRole("button", { name: "닫기" }).click();
  await expect(editModal).toBeHidden();

  const resP = page.waitForResponse((r) => r.url().includes("/api/calc/gift") && r.request().method() === "POST");
  await calcAndWaitResult(page, { taxType: "gift", resultText: "증여세 결정세액", timeout: 60_000 });
  const json = (await (await resP).json()) as Record<string, unknown>;
  console.log("[G54F-2] response keys:", Object.keys(json).join(","));

  // 결과 화면 합계 카드 값(이력 드로어와 대조)
  const totalCard = page.getByTestId("gift-simultaneous-total-card");
  await expect(totalCard).toContainText("수증자 총 납부세액 합계 (상증법 §4의2①)");
  const screenTotal = ((await totalCard.locator("tr").last().locator("td").last().textContent()) ?? "").replace(/[^0-9]/g, "");
  const screenRows = await totalCard.locator("tr").allTextContents();
  console.log("[G54F-2] result total card:", JSON.stringify(screenRows));
  const screenMainPayable = ((await totalCard.locator("tr").first().locator("td").last().textContent()) ?? "").replace(/[^0-9]/g, "");
  expect(screenTotal).not.toBe("");

  await waitForCalculationSaved(page, "simultaneousResults");
  const saved = await page.evaluate(
    () =>
      new Promise<{ count: number; keys: string[] }>((resolve) => {
        const req = indexedDB.open("KoreanTaxCalcLocal");
        req.onsuccess = () => {
          const all = req.result.transaction("calculations", "readonly").objectStore("calculations").getAll();
          all.onsuccess = () => {
            const gifts = (all.result as { taxType: string; resultData: Record<string, unknown> }[]).filter((r) => r.taxType === "gift");
            const rd = gifts[0]?.resultData ?? {};
            resolve({
              count: gifts.length,
              keys: Array.isArray(rd.simultaneousResults) ? ["simultaneousResults:" + rd.simultaneousResults.length] : [],
            });
          };
        };
      }),
  );
  console.log("[G54F-2] saved gift records:", JSON.stringify(saved));
  expect(saved.count).toBe(1);
  expect(saved.keys).toEqual(["simultaneousResults:1"]);

  await page.goto("/history");
  // 이력 카드 헤드라인 라벨
  await expect(page.getByText("주 건(건 0) 납부세액:").first()).toBeVisible();
  await page.getByText("주 건(건 0) 납부세액:").first().click();

  const headline = page.getByTestId("drawer-headline-value");
  await expect(headline).toBeVisible();
  const headlineLabel = await headline.locator("xpath=preceding-sibling::p[1]").textContent();
  const headlineValue = await headline.textContent();
  const summary = page.getByText("계산 결과 요약").locator("xpath=following-sibling::div[1]");
  const simRow = summary.locator("div").filter({ has: page.getByText("동시증여 추가 건", { exact: true }) });
  const totalRow = summary.locator("div").filter({ has: page.getByText("수증자 총 납부세액 합계", { exact: true }) });
  await expect(simRow).toContainText("1건");
  await expect(totalRow).toBeVisible();
  console.log("[G54F-2] drawer:", JSON.stringify({
    headlineLabel,
    headlineValue,
    simRow: await simRow.textContent(),
    totalRow: await totalRow.textContent(),
    summaryRows: await summary.locator(":scope > div").allTextContents(),
  }));
  expect(headlineLabel).toBe("주 건(건 0) 납부세액");
  // 드로어 합계 = 결과 화면 합계 카드 「합계」 · 헤드라인 = 결과 화면 맨 위(건 0)
  expect(((await totalRow.textContent()) ?? "").replace(/[^0-9]/g, "")).toBe(screenTotal);
  expect(((await headline.textContent()) ?? "").replace(/[^0-9]/g, "")).toBe(screenMainPayable);
});
