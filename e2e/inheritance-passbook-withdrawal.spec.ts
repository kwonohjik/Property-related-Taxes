/**
 * E2E: 통장 거래내역 업로드 → 추정상속재산 (상증령 §11①2호)
 * 교재 사례 3(사망 2023.4.1. · 백만원): 출금 3,240 − (입금 2,370 − 별도 조성 570) = 1,440 → 산입 1,240
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import * as XLSX from "xlsx";
import { addHeir, fillAndVerify, fillDateAndVerify, nextSteps } from "./_helpers/tax-flow";
import { TEXTBOOK_ROWS } from "../__tests__/lib/bank-statement/textbook-table.fixture";

function xlsxBuffer(rows: string[][]): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "거래내역");
  return Buffer.from(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

async function openPassbook(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2023", month: "4", day: "1" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /\+ 현금·예금·유가증권 인출·처분액/ }).click();
  await page.getByTestId("passbook-open").click();
  await expect(page.getByTestId("passbook-dialog")).toBeVisible();
}
const upload = (page: Page, name: string, buffer: Buffer) =>
  page.getByTestId("passbook-file-input").setInputFiles({ name, mimeType: "application/octet-stream", buffer });
const netRow = (page: Page) => page.getByTestId("passbook-dialog").getByRole("row", { name: /소명대상 = / });

test.describe("통장 거래내역 → 추정상속재산", () => {
  test("PB-1: 교재 표 엑셀 → 1,440 소명대상 → 적용 → 결과 1,240 산입·산식 표시", async ({ page }) => {
    test.setTimeout(150_000);
    await openPassbook(page);
    await upload(page, "통장.xlsx", xlsxBuffer(TEXTBOOK_ROWS));
    await expect(netRow(page)).toContainText("1,440,000,000");
    await expect(page.getByTestId("passbook-deposit-row-2022-05-14")).toContainText("200,000,000");
    await expect(page.getByTestId("passbook-accounts")).toContainText("잔액 검산 일치");
    await expect(page.getByTestId("passbook-warnings")).toContainText("2년 이내 첫날은 2021-04-01");

    // 확인하기 전에는 적용할 수 없고, 재입금액을 고치면 확인이 풀린다
    const apply = page.getByTestId("passbook-apply");
    await expect(apply).toBeDisabled();
    await page.getByTestId("passbook-confirm").getByRole("switch").click();
    await expect(apply).toBeEnabled();
    await page.getByTestId("passbook-deposit-row-2022-05-14").getByRole("button", { name: "전액 별도 조성" }).click();
    await expect(apply).toBeDisabled();
    await page.getByTestId("passbook-deposit-row-2022-05-14").getByRole("button", { name: "자동값으로" }).click();
    await expect(netRow(page)).toContainText("1,440,000,000");
    await page.getByTestId("passbook-confirm").getByRole("switch").click();
    await apply.click();
    await expect(page.getByTestId("passbook-dialog")).toBeHidden();

    const editor = page.getByTestId("presumed-edit-dialog");
    await expect(editor).toContainText("추정상속재산 가산 = 1,240,000,000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();

    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: "예금·펀드·채권·공제금" }).first().click();
    const estate = page.getByTestId("estate-edit-dialog");
    await estate.getByPlaceholder(/예: 강남 아파트, 본가 토지|선택 입력/).fill("예금");
    await fillAndVerify(estate.getByLabel("잔액 또는 시가"), "1980000000");
    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await nextSteps(page, 3);
    const response = page.waitForResponse((r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST");
    await page.getByRole("button", { name: /계산하기/ }).click();
    const res = await response;
    expect(res.ok()).toBe(true);
    expect(res.request().postDataJSON().presumedItems[0].passbook.within1Y.netWithdrawal).toBe(1_440_000_000);
    await expect(page.getByText("상속세 과세 요약").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('div:has(> span:text-is("추정상속재산 합산") + span.font-mono)').first()).toContainText("1,240,000,000");
    await expect(page.getByTestId("presumed-passbook-formula")).toContainText("570,000,000");
  });

  test("PB-2: 같은 표를 PDF로 올려도 1,440", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const printer = await browser.newPage();
    const cell = (tag: string, text: string, span = 1) => `<${tag} colspan="${span}">${text}</${tag}>`;
    const body = TEXTBOOK_ROWS.slice(2).map((r, i) => `<tr>${r.map((c) => cell(i ? "td" : "th", c)).join("")}</tr>`).join("");
    await printer.setContent(
      `<style>table{border-collapse:collapse;width:100%}td,th{border:1px solid;text-align:center;padding:4px;font-size:12px}</style>
       <p style="text-align:right">(단위 : 백만원)</p>
       <table><tr>${cell("th", "입출금")}${cell("th", "A 통장", 3)}${cell("th", "B 통장", 3)}${cell("th", "비 고")}</tr>${body}</table>`,
    );
    const pdf = await printer.pdf({ format: "A4" });
    await printer.close();
    await openPassbook(page);
    await upload(page, "통장.pdf", pdf);
    await expect(netRow(page)).toContainText("1,440,000,000", { timeout: 30_000 });
    await expect(page.getByTestId("passbook-accounts")).toContainText("A 통장 — 2022-04-01 ~ 2023-03-25, 입출금 6건 · 잔액 검산 일치");
  });

  test("PB-3: 머리글을 모르는 표는 열을 직접 고르고, 표가 아닌 파일은 이유를 알린다", async ({ page }) => {
    test.setTimeout(120_000);
    await openPassbook(page);
    await upload(page, "내역.csv", Buffer.from("가,나,다,라\n2022-05-01,300000000,0,700000000\n2022-06-01,0,100000000,800000000\n"));
    const dialog = page.getByTestId("passbook-dialog");
    await dialog.getByLabel("1번째 열").selectOption("date");
    await dialog.getByLabel("2번째 열").selectOption("withdrawal");
    await dialog.getByLabel("3번째 열").selectOption("deposit");
    await dialog.getByLabel("4번째 열").selectOption("balance");
    await dialog.getByRole("button", { name: "이 열로 읽기" }).click();
    await expect(netRow(page)).toContainText("200,000,000");
    await upload(page, "메모.csv", Buffer.from("안녕하세요\n"));
    await expect(page.getByTestId("passbook-errors")).toContainText("메모");
  });

  test("PB-4: 유가증권 500을 손으로 더한 뒤 다시 적용하면 통장분만 바뀌고, 상속개시일을 바꾸면 막는다", async ({ page }) => {
    test.setTimeout(150_000);
    await openPassbook(page);
    await upload(page, "통장.xlsx", xlsxBuffer(TEXTBOOK_ROWS));
    // 열을 다시 지정해도 자동으로 읽은 열·단위(백만원)에서 시작한다
    await page.getByRole("button", { name: "열 다시 지정" }).click();
    await page.getByRole("button", { name: "이 열로 읽기" }).click();
    await expect(netRow(page)).toContainText("1,440,000,000");
    const confirm = page.getByTestId("passbook-confirm").getByRole("switch");
    await confirm.click();
    await page.getByTestId("passbook-apply").click();

    const editor = page.getByTestId("presumed-edit-dialog");
    const within1Y = editor.getByPlaceholder("0").nth(0);
    // 금액 칸은 포커스 때 콤마를 빼며 다시 그려져 fill의 선택이 풀린다 — 실제 입력처럼 전체 선택 후 친다
    await within1Y.press("ControlOrMeta+a");
    await within1Y.pressSequentially("1940000000");
    await expect(within1Y).toHaveValue(/^1,?940,?000,?000$/);
    await expect(page.getByTestId("passbook-issue")).toHaveCount(0);
    await page.getByTestId("passbook-open").click();
    await page.getByTestId("passbook-deposit-row-2022-05-14").getByRole("button", { name: "전액 별도 조성" }).click();
    await expect(page.getByTestId("passbook-apply-mode")).toHaveCount(0);
    const net = Number((await netRow(page).getByRole("cell").nth(1).innerText()).replace(/,/g, ""));
    await confirm.click();
    await page.getByTestId("passbook-apply").click();
    await expect(page.getByTestId("passbook-dialog")).toBeHidden();
    await expect(within1Y).toHaveValue((net + 500_000_000).toLocaleString("ko-KR"));

    // 유가증권 처분 명세는 통장을 다시 적용해도 그대로 남아 따로 더해진다
    await editor.getByTestId("presumed-row-add").click();
    await editor.getByLabel("1번째 행 재산명").fill("주식");
    const received = editor.getByTestId("presumed-row-date-0");
    await received.getByLabel("연도").fill("2022");
    await received.getByLabel("월", { exact: true }).fill("12");
    await received.getByLabel("일", { exact: true }).fill("10");
    await editor.getByTestId("presumed-row-amount-0").fill("120000000");
    await page.getByTestId("passbook-open").click();
    await expect(page.getByTestId("passbook-rows-kept")).toContainText("유가증권 처분 명세 1건은 바꾸지 않고 그대로 둡니다");
    await expect(page.getByTestId("passbook-apply-mode")).toHaveCount(0);
    if ((await confirm.getAttribute("aria-checked")) !== "true") await confirm.click();
    await page.getByTestId("passbook-apply").click();
    await expect(page.getByTestId("passbook-dialog")).toBeHidden();
    await expect(within1Y).toHaveValue((net + 500_000_000).toLocaleString("ko-KR"));
    await expect(editor.getByTestId("presumed-row-period-0")).toHaveText("1년 이내");
    await expect(editor.getByTestId("presumed-period-totals")).toContainText(`1년 이내 ${(net + 620_000_000).toLocaleString("ko-KR")}`);

    await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
    await page.getByRole("button", { name: "이전", exact: true }).click();
    await fillDateAndVerify(page, { year: "2023", month: "5", day: "1" });
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.getByRole("button", { name: /^다음/ }).click();
    await expect(page.getByTestId("inheritance-step-error")).toContainText("상속개시일 2023-04-01 기준으로 계산한 금액");
  });

  /** 글자 정보 없이 사진만 들어 있는 PDF */
  async function scannedPdf(browser: Browser): Promise<Buffer> {
    const p = await browser.newPage({ viewport: { width: 600, height: 400 } });
    await p.setContent("<h1>통장 사본</h1><p>2022-04-30 출금 700</p>");
    const png = (await p.screenshot()).toString("base64");
    await p.setContent(`<img src="data:image/png;base64,${png}">`);
    const pdf = await p.pdf();
    await p.close();
    return pdf;
  }

  test("PB-5: 스캔 PDF — 「AI로 읽기」를 눌러야 전송하고, 읽은 줄로 계산하며, 엑셀로 받아 고쳐 올릴 수 있다", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const row = (date: string, withdrawal: string, deposit: string, balance: string) => ({ date, time: "", memo: "", withdrawal, deposit, balance });
    const rows = [row("2022-04-30", "700,000,000", "", "300,000,000"), row("2022-05-14", "", "200,000,000", "600,000,000")];
    let posts = 0;
    await page.route("**/api/passbook-ai/read", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } });
      posts++;
      const data = { pageCount: 2, pages: [{ page: 1, tables: [{ account: "123-45", unit: "원", rows }] }], failedPages: [2] };
      await route.fulfill({ contentType: "application/x-ndjson", body: `${JSON.stringify({ type: "progress", done: 1, total: 2 })}\n${JSON.stringify({ type: "result", data })}\n` });
    });
    await openPassbook(page);
    await upload(page, "스캔.pdf", await scannedPdf(browser));
    await expect(page.getByTestId("passbook-scans")).toContainText("구독 사용량이 차감");
    expect(posts).toBe(0);
    await page.getByTestId("passbook-scan-read").click();
    await expect(netRow(page)).toContainText("500,000,000");
    await expect(page.getByTestId("passbook-scans")).toHaveCount(0);
    const warnings = page.getByTestId("passbook-warnings");
    await expect(warnings).toContainText("2쪽을 읽지 못해");
    await expect(warnings).toContainText("계산 500,000,000원, 파일 600,000,000원"); // 잔액 검산이 잘못 읽은 줄을 잡는다

    // 엑셀로 받아 300으로 고쳐 다시 올린다
    const download = page.waitForEvent("download");
    await page.getByTestId("passbook-scan-download").click();
    const book = XLSX.readFile(await (await download).path());
    const cells = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, defval: "" });
    expect(cells[2].slice(0, 6)).toEqual(["2022-05-14", "", "", "", "200,000,000", "600,000,000"]);
    cells[2][4] = "300,000,000";
    await page.getByRole("button", { name: "스캔 123-45 빼기" }).click();
    await upload(page, "고친 통장.xlsx", xlsxBuffer(cells));
    await expect(netRow(page)).toContainText("400,000,000");
    await expect(page.getByTestId("passbook-accounts")).toContainText("잔액 검산 일치");
  });

  test("PB-6: AI를 쓸 수 없는 환경이면 스캔 PDF는 이유를 알리고 거절한다", async ({ page, browser }) => {
    await page.route("**/api/passbook-ai/read", (route) => route.fulfill({ json: { enabled: false } }));
    await openPassbook(page);
    await upload(page, "스캔.pdf", await scannedPdf(browser));
    await expect(page.getByTestId("passbook-errors")).toContainText("스캔 PDF라 읽을 수 없습니다");
    await expect(page.getByTestId("passbook-scans")).toHaveCount(0);
  });
});
