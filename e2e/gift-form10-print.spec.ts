/**
 * E2E: 증여세 별지 제10호서식의 인쇄 쪽 배치 — 실제 PDF로 잰다
 *
 * 좌우 두 표가 인쇄에서 grid의 직접 자식이면, 쪽이 갈릴 때 되풀이되는 표 머리글 높이가 격자 높이에 들어가지 않아
 * 표 끝줄(㊴ · (53))이 테두리 밖으로 나와 뒤 내용과 겹쳤다(상속세 별지 제9호서식 N-16과 같은 결함).
 * 표가 쪽 경계에 걸리는 위치는 앞 내용의 높이에 따라 다르므로 서식 앞 여백을 바꿔 가며 잰다.
 *
 * 실행: npx playwright test e2e/gift-form10-print.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";

import { fillDateAndVerify, addLandAsset, nextSteps, calcAndWaitResult } from "./_helpers/tax-flow";

interface Item {
  str: string;
  y: number; // 쪽 아래에서 잰 글자 밑줄(baseline) 위치(pt)
}

async function readPdf(data: Uint8Array): Promise<Item[][]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: Item[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    pages.push(tc.items.flatMap((it) => ("str" in it && it.str.trim() !== "" ? [{ str: it.str, y: it.transform[5] as number }] : [])));
  }
  return pages;
}

/** 글꼴·조판에 따라 낱말 중간에서 조각나므로 공백을 뺀 문자열로 찾는다 */
const find = (items: Item[], needle: string) => items.find((it) => it.str.replace(/\s/g, "").includes(needle));

async function toResult(page: Page) {
  await page.goto("/calc/gift-tax");
  await fillDateAndVerify(page, { year: "2026", month: "3", day: "5" });
  await page.getByTestId("gift-donor-select").selectOption("father");
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "300", unitPrice: "1000000", addButtonName: /증여재산 추가/, keepModalOpen: true });
  await page.getByPlaceholder(/본가 토지/).fill("본가 토지");
  await page.getByRole("dialog").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("estate-edit-dialog")).toBeHidden();
  await nextSteps(page, 2);
  await calcAndWaitResult(page, { taxType: "gift", timeout: 60_000 });
}

test.describe("증여세 별지 제10호서식 — 인쇄 쪽 배치", () => {
  test("앞 내용 높이가 달라도 표 끝줄 ㊴·(53)이 뒤 내용과 겹치지 않는다", async ({ page }) => {
    test.setTimeout(150_000);
    await toResult(page);
    await page
      .getByTestId("print-selection-panel")
      .getByRole("checkbox", { name: "별지 제10호서식 (건 0)" })
      .click();
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => document.fonts.ready);

    const overlapped: string[] = [];
    let split = 0;
    for (let offset = 0; offset <= 900; offset += 60) {
      await page.evaluate((h) => {
        document.getElementById("e2e-spacer")?.remove();
        document.getElementById("e2e-end")?.remove();
        const section = document.querySelector("[data-print-id='filing-form-10']")!;
        const spacer = document.createElement("div");
        spacer.id = "e2e-spacer";
        spacer.style.height = `${h}px`;
        section.parentElement!.insertBefore(spacer, section);
        // 서식 바로 뒤에 오는 내용 — 끝줄이 테두리 밖으로 밀리면 이 줄과의 간격이 줄어든다
        const end = document.createElement("div");
        end.id = "e2e-end";
        end.textContent = "ENDMARK";
        section.appendChild(end);
      }, offset);
      const pages = await readPdf(new Uint8Array(await page.pdf({ format: "A4", preferCSSPageSize: true, printBackground: true })));

      const endPage = pages.findIndex((p) => find(p, "ENDMARK"));
      expect(endPage, `여백 ${offset}px: 끝 표지`).toBeGreaterThanOrEqual(0);
      const firstRowPage = pages.findIndex((p) => find(p, "증여재산가액"));
      // 좌·우 두 단의 끝줄(㊴ 「이자상당액」 · (53) 「신고납부」)을 모두 잰다
      for (const [label, needle] of [["㊴", "이자상당액"], ["(53)", "신고납부"]]) {
        const rowPage = pages.findIndex((p) => find(p, needle));
        expect(rowPage, `여백 ${offset}px: ${label} 줄`).toBeGreaterThanOrEqual(0);
        if (firstRowPage !== rowPage) split++;
        if (rowPage !== endPage) continue;
        // 줄 안쪽 여백 + 카드 안쪽 여백. 실측(2026-12-26): 고친 배치 35.2pt 이상 · 수정 전 끝줄이 밀린 배치 -0.7~27.0pt
        const gap = find(pages[rowPage], needle)!.y - find(pages[endPage], "ENDMARK")!.y;
        if (gap < 30) overlapped.push(`${offset}px ${label}(${gap.toFixed(1)}pt)`);
      }
    }
    expect(overlapped).toEqual([]);
    // 표가 쪽에 걸리는 배치를 실제로 지났는지 — 아니면 위 단언은 아무것도 재지 않은 것이다
    expect(split).toBeGreaterThan(0);
  });
});
