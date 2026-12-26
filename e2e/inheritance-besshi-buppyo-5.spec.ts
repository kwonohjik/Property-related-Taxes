/**
 * E2E: 별지 제9호서식 부표 5 「영리법인 상속세 면제 및 납부 명세서」
 *
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §3 · §4.2
 * 영리법인 2곳에 유증 → 법인마다 1장 · 「계」 행 · 선택 출력(법인마다 새 쪽) · PDF 내려받기
 */
import fs from "node:fs";

import { test, expect, type Page } from "@playwright/test";
import {
  fillDateAndVerify,
  addHeir,
  closeHeirEditModal,
  nextSteps,
  calcAndWaitResult,
} from "./_helpers/tax-flow";

// 우회 헤더가 있으면 PDF 글꼴 CDN 요청이 CORS로 막힌다
test.use({ extraHTTPHeaders: {} });

/** 인쇄 결과의 쪽별 글자(공백 제거 — 조판에 따라 낱말 중간이 갈린다) */
async function pdfTexts(data: Buffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  return Promise.all(
    Array.from({ length: doc.numPages }, async (_, i) => {
      const { items } = await (await doc.getPage(i + 1)).getTextContent();
      return items.map((it) => ("str" in it ? it.str : "")).join("").replace(/\s/g, "");
    }),
  );
}

async function addCorporation(page: Page, name: string, ratioPercent?: string) {
  await addHeir(page, "corporate", undefined, { keepModalOpen: true });
  const dialog = page.getByRole("dialog", { name: "상속인 편집" });
  await page.getByPlaceholder("예: 홍길동").first().fill(name);
  if (ratioPercent) {
    await dialog.getByRole("button", { name: /주주 추가/ }).click();
    await dialog.getByTestId("corp-shareholder-share-ratio").fill(ratioPercent);
    await expect(dialog.getByPlaceholder("주주 성명")).toHaveValue("갑");
  }
  await closeHeirEditModal(page);
}

/** 토지 1필지를 만들고 전액을 그 법인에 유증 */
async function bequeathLand(page: Page, area: string, corporation: string) {
  const estateDialog = page.getByTestId("estate-edit-dialog");
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  // 토지 행이 이미 있으면 행도 「토지」 버튼이다 — 종류 고르기 버튼은 뒤에 있다
  await page.getByRole("button", { name: /토지/ }).last().click();
  await expect(estateDialog).toBeVisible();
  await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
  await page.getByPlaceholder("면적 입력").fill(area);
  await page.getByPlaceholder("공시지가 단가").fill("1000000");
  await estateDialog.locator('[data-testid^="estate-chip-heir-allocation-"]').first().click();
  const allocRows = estateDialog.getByTestId("heir-allocation-rows");
  await allocRows.getByRole("button", { name: new RegExp(corporation) }).click();
  await expect(estateDialog.getByText(/합계 [\d,]+ ✓/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(estateDialog).toBeHidden();
}

async function setupResult(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "1" });
  await addHeir(page, "heir", "child", { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill("갑");
  await closeHeirEditModal(page);
  await addCorporation(page, "가나상사", "40");
  await addCorporation(page, "다라물산");
  await page.getByRole("button", { name: /^다음/ }).click();
  await bequeathLand(page, "1000", "가나상사");
  await bequeathLand(page, "500", "다라물산");
  await nextSteps(page, 3);
  await calcAndWaitResult(page);
}

test("BP5-1: 법인 2곳 = 2장 · 계 행 · 선택 출력 · PDF", async ({ page }) => {
  test.setTimeout(180_000);
  await setupResult(page);

  const root = page.getByTestId("bp5-root");
  await page.getByTestId("bp5-toggle").getByRole("button").click();
  const first = root.getByTestId("bp5-sheet-0");
  const second = root.getByTestId("bp5-sheet-1");
  await expect(root.getByTestId(/^bp5-sheet-\d+$/)).toHaveCount(2);
  await expect(first.getByTestId("bp5-ga-1")).toContainText("가나상사");
  await expect(first.getByTestId("bp5-ga-2")).toContainText("1,000,000,000");
  await expect(first.getByTestId("bp5-na-0")).toContainText("40%");
  await expect(first.getByTestId("bp5-na-total")).toContainText("계");
  await expect(second.getByTestId("bp5-ga-1")).toContainText("다라물산");
  await expect(root.getByTestId("bp5-notes")).toContainText("다라물산");

  // 별지9호 ㊱ = Σ 장별 ⑪ 계
  const payment = (await first.getByTestId("bp5-na-total").locator("td").last().textContent())!;
  await expect(page.getByTestId("ff9-㊱")).toContainText(payment);

  // 선택 출력 — 부표 5만 인쇄
  const panel = page.getByTestId("print-selection-panel");
  await panel.getByRole("checkbox", { name: "별지 제9호서식 부표5 (영리법인 면제·납부)" }).check();
  await page.emulateMedia({ media: "print" });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await expect(page.locator('[data-print-id="filing-form-9"]')).toBeHidden();
  const printed = await page.pdf({ preferCSSPageSize: true });
  // 법인마다 새 쪽 — 서식 이름이 쪽마다 한 번, 두 법인이 다른 쪽에 있다
  const pages = await pdfTexts(printed);
  // 부표 5만 고르면 쪽수 = 법인 수 — 화면 제목만 찍히는 앞 쪽이 없다
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain("영리법인상속세면제및납부명세서");
  expect(pages[0]).toContain("가나상사");
  expect(pages[0]).not.toContain("500,000,000");
  expect(pages[1]).toContain("영리법인상속세면제및납부명세서");
  expect(pages[1]).toContain("다라물산");

  // 앞에 다른 서식을 함께 고르면 첫 장도 새 쪽에서 시작한다
  await page.emulateMedia({ media: "screen" });
  const form9 = panel.getByRole("checkbox", { name: "별지 제9호서식 (앞쪽)" });
  await form9.check();
  await page.emulateMedia({ media: "print" });
  const together = await pdfTexts(await page.pdf({ preferCSSPageSize: true }));
  // 쪽이 서식 머리(부표 번호)로 시작해야 한다 — 별지9호 본문에도 부표 5의 이름이 나오므로 이름만으로 세지 않는다
  expect(together.filter((t) => t.startsWith("[별지제9호서식부표5]"))).toHaveLength(2);
  await page.emulateMedia({ media: "screen" });
  await form9.uncheck();

  // 통합 「선택 항목 PDF」에도 법인마다 1쪽
  const merged = page.waitForEvent("download");
  await panel.getByRole("button", { name: "선택 항목 PDF" }).click();
  const mergedPages = await pdfTexts(fs.readFileSync(await (await merged).path()));
  expect(mergedPages.filter((t) => t.includes("영리법인상속세면제및납부명세서"))).toHaveLength(2);

  // 링크 주소가 만들어지기 전의 클릭은 아무 일도 하지 않는다
  await expect(root.getByTestId("bp5-pdf-btn")).toHaveAttribute("href", /^blob:/, { timeout: 60_000 });
  const download = page.waitForEvent("download");
  await root.getByTestId("bp5-pdf-btn").click();
  expect((await download).suggestedFilename()).toBe("영리법인상속세면제납부명세_부표5_2026-06-01.pdf");
});
