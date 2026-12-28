/**
 * E2E: 상속세 별지 제9호서식의 인쇄·PDF 쪽 배치 — 실제 PDF로 잰다 (본체 리뷰 2026-12 N-16 · N-77)
 *
 * N-16 브라우저 인쇄: 좌우 두 표를 grid에 담으면 쪽이 갈릴 때 되풀이되는 표 머리글 높이가 격자 높이에 들어가지 않아,
 *      표 끝줄(㉟ · ㊺)이 테두리 밖으로 나와 아래 확인 문구와 겹쳤다. 표가 쪽 경계에 걸리는 위치는 앞 내용의 높이에
 *      따라 다르므로 서식 앞 여백을 바꿔 가며 잰다.
 * N-77 PDF: 좌우 두 표를 세로로 이어 붙여 앞쪽 1면 서식이 2쪽이 됐고, 2쪽에는 서식 이름이 없었다.
 *
 * 실행: npx playwright test e2e/inheritance-form9-print.spec.ts
 */
import fs from "node:fs";

import { test, expect, type Page } from "@playwright/test";

import { fillDateAndVerify, addLandAsset, nextSteps, calcAndWaitResult, addHeir } from "./_helpers/tax-flow";
import { setupAddress } from "./_helpers/fill-address";

// PDF 글꼴은 CDN에서 받는다 — rate-limit 우회 헤더가 붙으면 CORS에 막혀 「⚠ PDF 오류」가 된다
test.use({ extraHTTPHeaders: {} });

interface Item {
  str: string;
  x: number;
  y: number; // 쪽 아래에서 잰 글자 밑줄(baseline) 위치(pt)
}
interface PdfPage {
  width: number;
  items: Item[];
}

async function readPdf(data: Uint8Array): Promise<PdfPage[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: PdfPage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i);
    const tc = await pg.getTextContent();
    pages.push({
      width: pg.getViewport({ scale: 1 }).width,
      items: tc.items.flatMap((it) =>
        "str" in it && it.str.trim() !== "" ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number }] : [],
      ),
    });
  }
  return pages;
}

/** 글꼴·조판에 따라 낱말 중간에서 조각나므로 공백을 뺀 문자열로 찾는다 */
const squash = (p: PdfPage) => p.items.map((it) => it.str).join("").replace(/\s/g, "");
const find = (p: PdfPage, needle: string) => p.items.find((it) => it.str.replace(/\s/g, "").includes(needle));

async function toResult(page: Page, decedentAddress?: string) {
  await page.goto("/calc/inheritance-tax");
  await page.getByPlaceholder("성명").first().fill("홍길동");
  await fillDateAndVerify(page, { year: "2026", month: "3", day: "5" });
  if (decedentAddress) await setupAddress(page, undefined, decedentAddress);
  await addHeir(page, "heir", "child", { residentNumber: "900202-2000000" });
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "3000", unitPrice: "1000000" });
  await nextSteps(page, 3);
  await calcAndWaitResult(page);
}

test.describe("상속세 별지 제9호서식 — 인쇄·PDF 쪽 배치", () => {
  test("N-16: 앞 내용 높이가 달라도 표 끝줄 ㉟·㊺이 확인 문구와 겹치지 않는다", async ({ page }) => {
    test.setTimeout(150_000);
    await toResult(page);
    await page
      .getByTestId("print-selection-panel")
      .getByRole("checkbox", { name: "별지 제9호서식 (앞쪽)" })
      .click();
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => document.fonts.ready);

    const overlapped: string[] = [];
    let split = 0;
    for (let offset = 0; offset <= 900; offset += 60) {
      await page.evaluate((h) => {
        document.getElementById("e2e-spacer")?.remove();
        const section = document.querySelector("[data-print-id='filing-form-9']")!;
        const spacer = document.createElement("div");
        spacer.id = "e2e-spacer";
        spacer.style.height = `${h}px`;
        section.parentElement!.insertBefore(spacer, section);
      }, offset);
      const pages = await readPdf(new Uint8Array(await page.pdf({ format: "A4", preferCSSPageSize: true, printBackground: true })));

      const confirmPage = pages.findIndex((p) => find(p, "제64조제1항"));
      expect(confirmPage, `여백 ${offset}px: 확인 문구`).toBeGreaterThanOrEqual(0);
      const firstRowPage = pages.findIndex((p) => find(p, "상속세과세가액"));
      // 좌·우 두 단의 끝줄(㉟ 「그 밖의 공제」 · ㊺ 「신고납부」)을 모두 잰다 — 긴 쪽 단만 겹칠 수 있다
      for (const [label, needle] of [["㉟", "그밖의공제"], ["㊺", "신고납부"]]) {
        const rowPage = pages.findIndex((p) => find(p, needle));
        expect(rowPage, `여백 ${offset}px: ${label} 줄`).toBeGreaterThanOrEqual(0);
        if (firstRowPage !== rowPage) split++;
        if (rowPage !== confirmPage) continue;
        // 줄 안쪽 여백 + 표 아래 간격. 실측(2026-12-26): 고친 배치 27.0pt 이상 · 겹치던 배치 -7.5~21.7pt
        const gap = find(pages[rowPage], needle)!.y - find(pages[confirmPage], "제64조제1항")!.y;
        if (gap < 24) overlapped.push(`${offset}px ${label}(${gap.toFixed(1)}pt)`);
      }
    }
    expect(overlapped).toEqual([]);
    // 표가 쪽에 걸리는 배치를 실제로 지났는지 — 아니면 위 단언은 아무것도 재지 않은 것이다
    expect(split).toBeGreaterThan(0);

    // 인쇄 폭이 md(768px)보다 좁아져도(배율 110% · 여백 있는 A4) 서식처럼 좌우 2단이다
    const narrow = await readPdf(new Uint8Array(await page.pdf({ format: "A4", scale: 1.1, preferCSSPageSize: true })));
    const right = narrow.find((p) => find(p, "납부지연"))!;
    expect(find(right, "납부지연")!.x).toBeGreaterThan(right.width / 2);
  });

  test("N-77: PDF는 좌우 2단 서식이 1쪽에 다 들어가고, 넘어간 쪽에는 서식 이름이 있다", async ({ page }) => {
    test.setTimeout(150_000);
    // ⑪ 주소 칸이 여러 줄이 되어 「계산 상세 주석」이 2쪽으로 넘어가는 시료
    await toResult(page, "서울특별시 강남구 테스트동 1-1 ".repeat(12).trim());
    const button = page.getByTestId("ff9-pdf-button");
    await expect(button).toHaveText(/별지9호 PDF/, { timeout: 60_000 });
    const download = page.waitForEvent("download", { timeout: 60_000 });
    await button.click();
    const pages = await readPdf(new Uint8Array(fs.readFileSync(await (await download).path())));

    const first = squash(pages[0]);
    for (const needle of ["상속세과세가액", "그밖의공제", "납부지연가산세", "신고납부", "세무대리인", "담당공무원확인사항", "행정정보공동이용동의서"]) {
      expect(first, `1쪽: ${needle}`).toContain(needle);
    }
    // 좌우 2단 — 왼쪽 표의 ⑱ 줄과 오른쪽 표의 ㊵ 줄이 쪽의 다른 절반에 있다
    expect(find(pages[0], "상속세과세가액")!.x).toBeLessThan(pages[0].width / 2);
    expect(find(pages[0], "납부지연가산세")!.x).toBeGreaterThan(pages[0].width / 2);
    // 「계산 상세 주석」이 2쪽으로 넘어가는 시료다 — 1쪽뿐이면 아래 머리글 단언이 아무것도 재지 않는다
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages.slice(1)) expect(squash(p)).toContain("별지제9호서식");
  });
});
