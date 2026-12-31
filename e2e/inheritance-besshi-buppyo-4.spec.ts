/**
 * E2E: 별지 제9호서식 부표 4(갑)(을) — 추정상속재산 명세 입력 → 결과 화면 서식 → 가로 인쇄
 * 계획서: docs/00-pm/inheritance-besshi-9-buppyo-4.plan.md §5 B1(국세청 작성사례 02 금액)·§3
 *
 * 인쇄 배치(쪽 방향·잘림)는 jsdom이 재지 못하므로 page.pdf로 잰다. 넓은 금액(백억 원대)과 채무를 함께 넣는다.
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";

async function addRow(dialog: Locator, i: number, name: string, [y, m, d]: string[], amount: string, verified?: string) {
  await dialog.getByTestId("presumed-row-add").click();
  await dialog.getByLabel(new RegExp(`^${i + 1}번째 행 (재산명|채권자·종류)$`)).fill(name);
  const date = dialog.getByTestId(`presumed-row-date-${i}`);
  await date.getByLabel("연도").fill(y);
  await date.getByLabel("월", { exact: true }).fill(m);
  await date.getByLabel("일", { exact: true }).fill(d);
  await dialog.getByTestId(`presumed-row-amount-${i}`).fill(amount);
  if (verified) await dialog.getByTestId(`presumed-row-verified-${i}`).fill(verified);
}

async function openPresumed(page: Page, button: RegExp) {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByTestId("presumed-edit-dialog");
  await expect(dialog.getByTestId("presumed-row-add")).toBeFocused();
  return dialog;
}
async function closePresumed(page: Page, dialog: Locator) {
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(dialog).toBeHidden();
}

test("BP4-1: 부동산·채무 명세가 부표 4에 실리고 (갑)·(을)이 가로 쪽에 잘림 없이 인쇄된다", async ({ page }) => {
  test.setTimeout(180_000);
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
  await estate.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("예금");
  await fillAndVerify(estate.getByLabel("잔액 또는 시가"), "1000000000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(estate).toBeHidden();

  const realEstate = await openPresumed(page, /\+ 부동산 및 부동산권리 처분/);
  await addRow(realEstate, 0, "■■오피스텔 101호", ["2023", "2", "15"], "500000000", "200000000");
  await closePresumed(page, realEstate);
  const debt = await openPresumed(page, /\+ .*채무/);
  await addRow(debt, 0, "성실은행 신용대출", ["2023", "5", "1"], "12345678901");
  await debt.getByLabel("1번째 행 채권자 구분").selectOption("institution");
  if (process.env.SHOT) await page.getByRole("dialog").screenshot({ path: `${process.env.SHOT}/bp4-debt-dialog.png` });
  await closePresumed(page, debt);
  await nextSteps(page, 3);
  await page.getByRole("button", { name: /계산하기/ }).click();

  const root = page.getByTestId("bp4-root");
  await expect(root).toBeVisible({ timeout: 60_000 });
  await root.getByTestId("bp4-toggle").getByRole("button").click();
  await expect(root.getByTestId("bp4-gap-02")).toContainText(
    /500,000,000.*\[√\]여 \[ \]부.*200,000,000.*300,000,000.*100,000,000.*\[√\]여 \[ \]부.*200,000,000/,
  );
  // 채무 12,345,678,901 − 2억(한도) = 12,145,678,901, 다. = 200,000,000 + 12,145,678,901
  await expect(root.getByTestId("bp4-gap-debt-1")).toContainText(
    /12,345,678,901.*\[√\]여 \[ \]부.*0.*12,345,678,901.*200,000,000.*\[√\]여 \[ \]부.*12,145,678,901/,
  );
  await expect(root.getByTestId("bp4-gap-debt-total")).toContainText("12,145,678,901");
  await expect(root.getByTestId("bp4-total")).toContainText("12,345,678,901 원");
  await expect(root.getByTestId("bp4-eul-debt-0")).toContainText(/\[√\]여 \[ \]부.*성실은행 신용대출.*2023-05-01.*12,345,678,901/);
  // 금액이 칸 안쪽 여백을 침범하지 않는다(scrollWidth는 여백 침범을 못 잡아 글자 폭으로 잰다) · 빈 줄 높이가 눌리지 않는다
  const overflowing = await root.locator("td").evaluateAll((tds) =>
    tds
      .filter((td) => {
        const range = document.createRange();
        range.selectNodeContents(td);
        const { paddingLeft, paddingRight } = getComputedStyle(td);
        return range.getBoundingClientRect().width > td.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) + 0.5;
      })
      .map((td) => td.textContent),
  );
  expect(overflowing).toEqual([]);
  const blankRow = await root.getByTestId("bp4-eul-asset-9").boundingBox();
  expect(blankRow!.height).toBeGreaterThan(15);
  if (process.env.SHOT) await root.screenshot({ path: `${process.env.SHOT}/bp4-screen.png` });

  await page.getByRole("button", { name: "전체 선택" }).click();
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.pdf({
    format: "A4", preferCSSPageSize: true, printBackground: true,
    ...(process.env.SHOT ? { path: `${process.env.SHOT}/bp4-print.pdf` } : {}),
  });
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const sheets: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const { width, height } = pg.getViewport({ scale: 1 });
    const items = (await pg.getTextContent()).items.flatMap((it) => ("str" in it && it.str.trim() ? [it] : []));
    const text = items.map((it) => it.str).join("");
    // 부표 4(갑)(을) 쪽만 — 「신고인 제출서류」는 별지 제9호서식 앞면에도 있어 쪽을 고르는 글자로 쓰지 않는다
    if (!/부표 4\(/.test(text)) continue;
    expect(width, `${i}쪽이 가로가 아니다`).toBeGreaterThan(height);
    expect(items.filter((it) => it.transform[4] + it.width > width + 1).map((it) => it.str)).toEqual([]);
    sheets.push(text);
  }
  // (갑) 1쪽 + (을) 1쪽 — 10줄 이하이면 (을)이 다음 쪽으로 넘어가지 않는다
  expect(sheets).toHaveLength(2);
  expect(sheets[0]).toContain("부표 4(갑)");
  expect(sheets[1]).toContain("부표 4(을)");
  // 맨 아래 용지 규격 줄까지 같은 쪽에 있다
  for (const s of sheets) expect(s).toContain("210mm×297mm");
});
