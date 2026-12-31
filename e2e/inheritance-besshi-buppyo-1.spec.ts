/**
 * E2E: 별지 제9호서식 부표 1 「상속세과세가액계산명세서」
 *
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §3 · §4.2
 * 입력 → 계산 → 부표 1(㉙ = 별지9호 ⑱) · 선택 출력(A4 가로) · PDF · 이력 재열람 · 재산 45건
 */
import fs from "node:fs";

import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addHeir, nextSteps, calcAndWaitResult } from "./_helpers/tax-flow";

// 우회 헤더가 있으면 PDF 글꼴 CDN 요청이 CORS로 막힌다
test.use({ extraHTTPHeaders: {} });

const BP1_LABEL = "별지 제9호서식 부표1 (상속세과세가액)";
const TITLE = "상속세과세가액계산명세서";

/** 쪽별 글자(공백 제거 — 조판에 따라 낱말 중간이 갈린다)와 방향 */
async function pdfPages(data: Buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  return Promise.all(
    Array.from({ length: doc.numPages }, async (_, i) => {
      const page = await doc.getPage(i + 1);
      const { width, height } = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      return {
        landscape: width > height,
        text: items.map((it) => ("str" in it ? it.str : "")).join("").replace(/\s/g, ""),
      };
    }),
  );
}

const printPdf = async (page: Page) => {
  await page.emulateMedia({ media: "print" });
  const pages = await pdfPages(await page.pdf({ preferCSSPageSize: true }));
  await page.emulateMedia({ media: "screen" });
  return pages;
};

const lastCell = (page: Page, testId: string) => page.getByTestId(testId).locator("td").last();

/** 상속인 자녀 1명 + 토지 1,000㎡ × 100만원 */
async function calculateLand(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2026", month: "6", day: "1" });
  await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: /상속재산 추가/ }).click();
  await page.getByRole("button", { name: /토지/ }).first().click();
  await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
  await page.getByPlaceholder("면적 입력").fill("1000");
  await page.getByPlaceholder("공시지가 단가").fill("1000000");
  await page.getByRole("dialog").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await nextSteps(page, 3);
  await calcAndWaitResult(page);
}

test("BP1-1: 표시 · ㉙ = 별지9호 ⑱ · 선택 출력(A4 가로) · PDF 내려받기", async ({ page }) => {
  test.setTimeout(180_000);
  await calculateLand(page);

  const root = page.getByTestId("bp1-root");
  await page.getByTestId("bp1-toggle").getByRole("button").click();
  await expect(root.getByTestId("bp1-row-0")).toContainText("A11");
  await expect(root.getByTestId("bp1-row-0")).toContainText("1,000,000,000");
  await expect(root.getByTestId("bp1-row-total")).toContainText("1,000,000,000");
  await expect(lastCell(page, "bp1-b-23")).toHaveText("5,000,000");
  await expect(lastCell(page, "bp1-b-29")).toHaveText("995,000,000");
  await expect(page.getByTestId("ff9-⑱")).toContainText("995,000,000");

  const panel = page.getByTestId("print-selection-panel");
  await panel.getByRole("checkbox", { name: BP1_LABEL }).check();
  const alone = await printPdf(page);
  // 서식 쪽은 A4 가로다(화면 제목·면책 고지는 세로 쪽 — 다른 가로 서식과 같다). 가.·나.·주석이 한 쪽에 들어간다
  const sheets = alone.filter((p) => p.landscape);
  expect(sheets).toHaveLength(1);
  expect(sheets[0].text.startsWith("[별지제9호서식부표1]")).toBe(true);
  expect(sheets[0].text).toContain("995,000,000");

  // 별지9호(세로)·부표 2(가로)와 함께 — 각 서식이 새 쪽에서 시작한다
  await panel.getByRole("checkbox", { name: "별지 제9호서식 (앞쪽)" }).check();
  await panel.getByRole("checkbox", { name: "별지 제9호서식 부표2 (상속인별)" }).check();
  const together = await printPdf(page);
  expect(together.filter((p) => p.text.startsWith("[별지제9호서식부표1]") && p.landscape)).toHaveLength(1);
  const bp2 = together.filter((p) => p.text.startsWith("[별지제9호서식부표2]"));
  expect(bp2.length).toBeGreaterThan(0);

  const merged = page.waitForEvent("download");
  await panel.getByRole("button", { name: "선택 항목 PDF" }).click();
  const mergedPages = await pdfPages(fs.readFileSync(await (await merged).path()));
  expect(mergedPages.filter((p) => p.text.includes(`[별지제9호서식부표1](2025.3.21.개정)${TITLE}`))).toHaveLength(1);

  await expect(root.getByTestId("bp1-pdf-btn")).toHaveAttribute("href", /^blob:/, { timeout: 60_000 });
  const download = page.waitForEvent("download");
  await root.getByTestId("bp1-pdf-btn").click();
  expect((await download).suggestedFilename()).toBe("상속세과세가액계산명세_부표1_2026-06-01.pdf");
});

test("BP1-2: 이력에서 다시 열어 계산해도 부표 1이 같다", async ({ page }) => {
  test.setTimeout(120_000);
  await calculateLand(page);
  await expect(page.getByText(/이력에 자동 저장되었습니다/).first()).toBeVisible({ timeout: 15_000 });
  await page.goto("/history");
  await page.getByRole("button", { name: "편집", exact: true }).first().click();
  await expect(page).toHaveURL(/inheritance-tax/, { timeout: 10_000 });
  await expect(page.getByLabel("연도").first()).toHaveValue("2026");
  await nextSteps(page, 4);
  await calcAndWaitResult(page);
  await page.getByTestId("bp1-toggle").getByRole("button").click();
  await expect(lastCell(page, "bp1-b-29")).toHaveText("995,000,000");
});

test("BP1-3: 재산 45건 — 화면 전 행 · 인쇄 쪽마다 열 머리글 · 나.는 한 쪽 · PDF", async ({ page }) => {
  test.setTimeout(180_000);
  // 45건을 화면에서 하나씩 넣지 않고 이력 복원 경로(sessionStorage)로 싣는다
  const estateItems = Array.from({ length: 45 }, (_, i) => ({
    id: `e${i}`,
    category: "cash",
    name: `현금${i + 1}`,
    marketValue: 100_000_000 + i,
  }));
  // 계산기 화면에서 넣으면 그 화면의 복원 effect가 먼저 가져갈 수 있다 — 다른 화면에서 넣고 들어간다
  await page.goto("/history");
  await page.evaluate(
    (form) => sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(form)),
    {
      deathDate: "2026-06-01",
      heirs: [{ id: "c", relation: "child", name: "갑", residentNumber: "700101-1000000", birthDate: "1970-01-01", isHeir: true }],
      estateItems,
    },
  );
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByLabel("연도").first()).toHaveValue("2026");
  await nextSteps(page, 4);
  await calcAndWaitResult(page);

  const root = page.getByTestId("bp1-root");
  await page.getByTestId("bp1-toggle").getByRole("button").click();
  await expect(root.getByTestId(/^bp1-row-\d+$/)).toHaveCount(45);
  await expect(root.getByTestId("bp1-row-44")).toContainText("100,000,044");

  await page.getByTestId("print-selection-panel").getByRole("checkbox", { name: BP1_LABEL }).check();
  const pages = await printPdf(page);
  const sheets = pages.filter((p) => p.landscape);
  expect(sheets.length).toBeGreaterThan(1);
  const all = sheets.map((p) => p.text).join("");
  for (let i = 0; i < 45; i++) expect(all).toContain((100_000_000 + i).toLocaleString("ko-KR"));
  const rowPages = sheets.filter((p) => p.text.includes("A11"));
  expect(rowPages.length).toBeGreaterThan(1);
  for (const p of rowPages) expect(p.text).toContain("평가가액");
  const naPages = sheets.filter((p) => p.text.includes("비과세재산가액") || p.text.includes("가산하는증여재산가액"));
  expect(naPages).toHaveLength(1);
  expect(naPages[0].text).toContain("비과세재산가액");
  expect(naPages[0].text).toContain("가산하는증여재산가액");

  await expect(root.getByTestId("bp1-pdf-btn")).toHaveAttribute("href", /^blob:/, { timeout: 60_000 });
  const download = page.waitForEvent("download");
  await root.getByTestId("bp1-pdf-btn").click();
  const file = await pdfPages(fs.readFileSync(await (await download).path()));
  expect(file.length).toBeGreaterThan(1);
  expect(file.every((p) => p.landscape)).toBe(true);
  for (const p of file.filter((x) => x.text.includes("A11"))) expect(p.text).toContain("평가가액");
});

/** 상속인 자녀 1명 + 재산 — 이력 복원 경로로 싣고 계산한다 */
async function calculateRestored(page: Page, estateItems: unknown[]) {
  await page.goto("/history");
  await page.evaluate(
    (form) => sessionStorage.setItem("inheritanceTaxResumeInput", JSON.stringify(form)),
    {
      deathDate: "2026-06-01",
      heirs: [{ id: "c", relation: "child", name: "갑", residentNumber: "700101-1000000", birthDate: "1970-01-01", isHeir: true }],
      estateItems,
    },
  );
  await page.goto("/calc/inheritance-tax");
  await expect(page.getByLabel("연도").first()).toHaveValue("2026");
  await nextSteps(page, 4);
  await calcAndWaitResult(page);
}

// 긴 소재지 5·6행 — 「신고서 항목 주석」이 쪽 경계에 걸리는 건수다
for (const lands of [5, 6]) {
  test(`BP1-4: 인쇄에서 주석은 쪽 경계에서 갈라지지 않는다 (토지 ${lands}건)`, async ({ page }) => {
    test.setTimeout(180_000);
    const road = "세종특별자치시 국세청로 8-14 정부세종2청사 국세청 별관";
    await calculateRestored(page, [
      { id: "a", category: "real_estate_apartment", name: "아파트", marketValue: 900_000_000, estateAddress: { road: `${road} 아파트 단지`, dong: "101동", ho: "1203" } },
      ...Array.from({ length: lands }, (_, i) => ({
        id: `l${i}`,
        category: "real_estate_land",
        name: "토지",
        marketValue: 100_000_000 + i,
        estateAddress: { road: `${road} 뒤편 임야 일원 산 123-45번지 외 3필지` },
      })),
    ]);
    await page.getByTestId("print-selection-panel").getByRole("checkbox", { name: BP1_LABEL }).check();
    const pages = await printPdf(page);
    const noted = pages.filter((p) => p.text.includes("신고서항목주석") || p.text.includes("※"));
    expect(noted).toHaveLength(1);
    expect(noted[0].text).toContain("신고서항목주석");
    expect(noted[0].text.match(/※/g)).toHaveLength(2);
  });
}

test("BP1-5: 긴 가상자산 수량은 ⑤ 칸 안에서 줄을 바꾼다", async ({ page }) => {
  test.setTimeout(120_000);
  await calculateRestored(page, [
    { id: "x", category: "crypto_asset", name: "가상자산", cryptoQuantity: 123456789.12345678, cryptoUnitPrice: 1 },
  ]);
  await page.getByTestId("bp1-toggle").getByRole("button").click();
  const quantity = page.getByTestId("bp1-row-0").locator("td").nth(6);
  await expect(quantity).toHaveText("123,456,789.12345678");
  expect(await quantity.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
