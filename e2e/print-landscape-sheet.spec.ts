/**
 * E2E: 넓은 양식의 가로 용지 인쇄 — 실제 PDF(page.pdf)로 잰다 (RO2612 F1 · 사용자 결정 D1)
 *
 * 인쇄 배치(쪽 크기·잘림·축소)는 jsdom이 재지 못한다. 배선 단언은 `__tests__/print/print-landscape-sheet.test.tsx`,
 * 여기서는 그 배선이 Chromium 인쇄에서 실제로 먹는지 본다.
 *
 * 종전 결함(2026-12 리뷰 r2-print-layout-01): 다종목 주식 신고서를 A4 세로로 인쇄하면 2종목째 금액이
 * 「500,000,000」 → 「500」으로 잘리고, 3종목째 열은 통째로 빠졌다(overflow 래퍼에 잘림).
 *
 * 무엇을 단언하는가
 *  - 신고서가 **가로 쪽**(폭 > 높이)에 인쇄된다 · 다른 섹션은 세로 쪽 그대로다.
 *  - 모든 글자가 **쪽 안**에 있다(오른쪽 끝을 넘는 글자 0개) — 잘림 회귀.
 *  - 신고서 금액 글자 크기가 줄지 않았다 — 넓은 표가 넘치면 Chromium은 **문서 전체**를 최대 1/1.5까지 줄인다
 *    (가로 지정 전 부표1·부표2 인쇄물이 2/3로 줄던 원인). text-xs(12px) = 9pt.
 *  - 5종목(가로 예산 960px 초과)은 열 묶음 표로 나뉘어 「종목 5」와 그 금액이 인쇄물에 있다.
 *  - 앱 셸 헤더는 인쇄에서 빠진다(전역 `header` 요소 선택자를 `header[data-site-header]`로 좁힘).
 *
 * 🔑 출력 항목을 먼저 「전체 선택」해야 한다 — 기본은 전체 미선택이라 섹션이 모두 print:hidden이다
 *    (memory 「인쇄 E2E는 『전체 선택』 먼저」 · stock-filing-form-column-width.spec.ts CW-2).
 *
 * 실행: npx playwright test e2e/print-landscape-sheet.spec.ts
 */

import { test, expect, type Page } from "@playwright/test";

import { gotoStockTransferTax, fillItemThroughStep3 } from "./_helpers/stock-item-fill";

interface PdfPage {
  landscape: boolean;
  width: number;
  text: string;
  /** 오른쪽 끝(x + 폭)이 쪽 폭을 넘는 글자 */
  overflow: string[];
  /** 「n,nnn,nnn」 금액 글자의 글꼴 크기(pt) */
  amountFontPt: number[];
}

async function printToPdf(page: Page): Promise<PdfPage[]> {
  await page.getByRole("button", { name: "전체 선택" }).click();
  await page.emulateMedia({ media: "print" });
  // 글꼴 로딩 완료 전 인쇄하면 대체 글꼴 폭으로 배치돼 넘침 판정이 흔들린다
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.pdf({ format: "A4", preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: "screen" });

  // 동적 import — 기존 spec과 같은 방식(nh99-browser-verify-result.spec.ts)
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const pages: PdfPage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const items = tc.items.flatMap((it) =>
      "str" in it && it.str.trim() !== "" ? [{ str: it.str, transform: it.transform as number[], width: it.width }] : [],
    );
    pages.push({
      landscape: vp.width > vp.height,
      width: vp.width,
      text: items.map((it) => it.str).join(" "),
      overflow: items.filter((it) => it.transform[4] + it.width > vp.width + 1).map((it) => it.str),
      amountFontPt: items
        .filter((it) => /^\d{1,3}(,\d{3})+$/.test(it.str.trim()))
        .map((it) => Math.hypot(it.transform[0], it.transform[1])),
    });
  }
  return pages;
}

async function stocksToResult(page: Page, n: number) {
  await gotoStockTransferTax(page);
  const months = ["02", "04", "06", "08", "10"];
  for (let i = 0; i < n; i++) {
    if (i > 0) await page.getByTestId("stock-item-add").click();
    await fillItemThroughStep3(page, `종목${i + 1}호`, { y: "2024", m: months[i], d: "01" });
  }
  await page.getByRole("button", { name: "결과 보기" }).click();
  await expect(page.getByText(new RegExp(`다자산 합산 \\(${n}종목\\)`))).toBeVisible({ timeout: 60_000 });
}

function expectNoClipOrShrink(pages: PdfPage[]) {
  // 잘림 검사는 이 변경의 대상인 가로 쪽(넓은 양식)만 본다 — 세로 쪽의 다른 결과 섹션 회귀는 이 spec 범위 밖
  for (const [i, p] of pages.entries()) {
    if (!p.landscape) continue;
    expect(p.overflow, `${i + 1}쪽 — 쪽 폭(${Math.round(p.width)}pt)을 넘는 글자`).toEqual([]);
  }
  const sheet = pages.filter((p) => p.landscape);
  const fonts = sheet.flatMap((p) => p.amountFontPt);
  expect(fonts.length, "가로 쪽에 금액 글자가 없다").toBeGreaterThan(0);
  // text-xs 12px = 9pt. 문서 전체 축소(최대 1/1.5 → 6pt)가 일어나면 여기서 잡힌다.
  expect(Math.min(...fonts), "가로 쪽 금액 글자가 줄었다(문서 전체 축소)").toBeGreaterThanOrEqual(8.5);
}

test.describe("넓은 양식 — 가로 용지 인쇄 (RO2612 F1)", () => {
  test("PL-1: 2종목 신고서 — 가로 쪽 · 종목 2 금액이 잘리지 않는다 · 다른 섹션은 세로 · 앱 헤더 제외", async ({ page }) => {
    test.setTimeout(300_000);
    await stocksToResult(page, 2);
    const pages = await printToPdf(page);

    const sheet = pages.filter((p) => p.landscape);
    expect(sheet.length, "가로 쪽이 없다").toBeGreaterThan(0);
    expect(pages.some((p) => !p.landscape), "세로 쪽(다른 섹션)이 없다").toBe(true);

    const sheetText = sheet.map((p) => p.text).join(" ");
    expect(sheetText).toContain("종목 2");
    expect(sheetText).toContain("200,000,000"); // 합계 열 양도가액 — 종목 2 열까지 읽혀야 합계가 의미 있다
    expect(sheetText).toContain("100,000,000");
    expectNoClipOrShrink(pages);

    expect(pages.map((p) => p.text).join(" "), "앱 셸 헤더가 인쇄됐다").not.toContain("한국 부동산 세금 계산기");
  });

  test("PL-2: 5종목 신고서 — 가로 예산 초과 → 열 묶음 표 · 종목 1~5가 모두 가로 쪽에 있다", async ({ page }) => {
    test.setTimeout(480_000);
    await stocksToResult(page, 5);
    const pages = await printToPdf(page);

    const sheetText = pages
      .filter((p) => p.landscape)
      .map((p) => p.text)
      .join(" ");
    for (let i = 1; i <= 5; i++) expect(sheetText, `종목 ${i} 열 머리`).toContain(`종목 ${i}`);
    expect(sheetText).toContain("500,000,000"); // 합계 열 양도가액
    expectNoClipOrShrink(pages);
  });
});
