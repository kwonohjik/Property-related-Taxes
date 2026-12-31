/**
 * E2E: 상속추정(상증법 §15) — 1년 2억만 발동하면 1년 이내분의 사용처 확인 금액만 뺀다
 * 계획서: docs/00-pm/inheritance-presumed-item-rows.plan.md §4 C3·C5 (단위 백만원)
 *
 * 부동산 처분 1년 이내 300 · 1년 초과~2년 100 · 사용처 확인 100
 *   → 1년 이내분 칸이 비어 있으면 다음 단계로 못 감 / 0을 넣으면 300 − 0 − 기준금액 60 = 240
 */
import { test, expect } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

test("PV-1: 1년 이내분 확인 금액을 묻고, 0이면 산입액 240,000,000 · 결과표에 이유 표시", async ({ page }) => {
  test.setTimeout(120_000);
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
  await expect(estate).toBeVisible();
  await estate.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("예금");
  await fillAndVerify(estate.getByLabel("잔액 또는 시가"), "1000000000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(estate).toBeHidden();

  await page.getByRole("button", { name: /\+ 부동산 및 부동산권리 처분/ }).click();
  const presumed = page.getByTestId("presumed-edit-dialog");
  await expect(presumed).toBeVisible();
  await presumed.getByPlaceholder("0").nth(0).fill("300000000");
  await presumed.getByPlaceholder("0").nth(1).fill("100000000");
  const within1Y = presumed.getByTestId("presumed-verified-within-1y");
  await expect(within1Y).toHaveCount(0); // 확인 금액을 넣기 전에는 묻지 않는다
  await presumed.getByPlaceholder("0").nth(2).fill("100000000");
  await expect(within1Y).toBeVisible();
  await expect(presumed).not.toContainText("추정상속재산 가산 =");

  // 비어 있으면 단계 진행 차단
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(presumed).toBeHidden();
  await page.getByRole("button", { name: /^다음/ }).click();
  await expect(page.getByTestId("inheritance-step-error")).toContainText("1년 이내분을 입력하세요");

  // 0도 입력값
  await page.locator('[data-testid^="presumed-table-row-"]').click();
  // 다시 연 직후에는 자동 초점이 첫 단추로 가면서 입력을 가로챌 수 있다 — 초점이 자리 잡은 뒤 넣는다
  await expect(presumed.getByTestId("presumed-row-add")).toBeFocused();
  await within1Y.fill("0");
  await expect(within1Y).toHaveValue("0");
  await expect(presumed).toContainText("추정상속재산 가산 = 240,000,000");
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
  expect(resp.request().postDataJSON().presumedItems[0].verifiedUseAmountWithin1Y).toBe(0);

  await page.getByTestId("source-data-summary").getByRole("button").first().click();
  const row = page.getByTestId("presumed-result-row-real_estate");
  await expect(row).toContainText("240,000,000");
  await expect(page.getByTestId("presumed-result-reason-real_estate")).toContainText("100,000,000원은 빼지 않습니다");

  // 인쇄 — 금액 열 7개 표는 A4 가로 쪽에 잘리지 않고 들어간다(출력 항목은 먼저 「전체 선택」해야 인쇄된다)
  await page.getByRole("button", { name: "전체 선택" }).click();
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.pdf({ format: "A4", preferCSSPageSize: true, printBackground: true });
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  let found = false;
  for (let i = 1; i <= doc.numPages && !found; i++) {
    const pg = await doc.getPage(i);
    const { width, height } = pg.getViewport({ scale: 1 });
    const items = (await pg.getTextContent()).items.flatMap((it) => ("str" in it && it.str.trim() ? [it] : []));
    const text = items.map((it) => it.str).join("").replace(/\s/g, "");
    if (!text.includes("추정상속재산요약")) continue;
    found = true;
    expect(width).toBeGreaterThan(height);
    expect(text).toContain("과세가액산입액");
    expect(text).toContain("240,000,000");
    expect(items.filter((it) => (it.transform[4] as number) + it.width > width).map((it) => it.str)).toEqual([]);
  }
  expect(found, "추정상속재산 요약이 인쇄물에 없다").toBe(true);
});
