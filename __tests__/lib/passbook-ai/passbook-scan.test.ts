/** 스캔 통장 PDF → AI 옮겨 적기 → 통장별 표 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildTransactions, mergeStatements } from "@/lib/bank-statement/build-transactions";
import { detectColumns } from "@/lib/bank-statement/detect-columns";
import { scanTables } from "@/lib/bank-statement/scan-tables";
import { checkPassbookAiAccess } from "@/lib/passbook-ai/access";
import type { PassbookScanResult, ScanPageTable, ScanRow } from "@/lib/passbook-ai/contract";
import { readScannedPassbook } from "@/lib/passbook-ai/read-scan";
import type { StructuredRunner } from "@/lib/unlisted-stock-ai/pipeline";
import { computePassbookWithdrawal } from "@/lib/tax-engine/passbook-withdrawal";

const row = (date: string, withdrawal: string, deposit: string, balance = "", memo = ""): ScanRow => ({ date, time: "", memo, withdrawal, deposit, balance });
const table = (account: string, rows: ScanRow[], unit: ScanPageTable["unit"] = "원"): ScanPageTable => ({ account, unit, rows });
const scan = (pages: ScanPageTable[][], failedPages: number[] = []): PassbookScanResult => ({
  pageCount: pages.length + failedPages.length,
  pages: pages.map((tables, i) => ({ page: i + 1, tables })),
  failedPages,
});
const parse = (s: PassbookScanResult) =>
  mergeStatements(scanTables("통장", s).map((t, i) => buildTransactions({ ...t, key: `s${i}` }, detectColumns(t.rows)!)));

describe("쪽별 줄 → 통장별 표", () => {
  it("[PS-1] 교재 사례 3을 스캔에서 읽은 줄로 넣어도 소명대상 1,440", () => {
    const p = parse(
      scan([[
        table("A 통장", [row("2022-04-15", "", "120"), row("2022-04-30", "700", ""), row("2022-09-18", "1,100", ""), row("2022-10-10", "", "1,350"), row("2023-03-25", "1,440", "")], "백만원"),
        table("B 통장", [row("2022-05-14", "", "900")], "백만원"),
      ]]),
    );
    expect(p.accounts.map((a) => a.source)).toEqual(["통장 A 통장", "통장 B 통장"]);
    expect(computePassbookWithdrawal(p.transactions, "2023-04-01").amountWithin1Y).toBe(1_440_000_000);
  });

  it("[PS-2] 계좌번호가 없는 다음 쪽은 앞 통장에 이어지고, 쪽이 바뀌는 곳도 잔액으로 검산한다", () => {
    const ok = parse(scan([[table("123-45", [row("2022-05-01", "100", "", "900")])], [table("", [row("2022-05-02", "200", "", "700")])], [table("123 -45", [row("2022-05-03", "", "50", "750")])]]));
    expect([ok.accounts.length, ok.accounts[0].transactionCount, ok.accounts[0].balanceMismatches.length]).toEqual([1, 3, 0]);
    const misread = parse(scan([[table("123-45", [row("2022-05-01", "100", "", "900")])], [table("", [row("2022-05-02", "800", "", "700")])]]));
    expect(misread.accounts[0].balanceMismatches).toEqual([{ date: "2022-05-02", expected: 100, actual: 700 }]);
  });

  it("[PS-3] 흐려서 ?로 적은 금액·연도를 모르는 날짜는 짐작하지 않고 읽지 못한 행으로 남긴다", () => {
    const p = parse(scan([[table("", [row("2022-05-01", "1?0,000", ""), row("05.02", "200", ""), row("2022-05-03", "300", "")])]]));
    expect([p.transactions.length, p.unreadable.map((u) => u.reason)]).toEqual([1, ["금액을 숫자로 읽지 못함", "날짜를 읽지 못함"]]);
  });

  it("[PS-4] 읽지 못한 쪽·거래가 없다고 읽은 쪽을 알린다", () => {
    const [t] = scanTables("통장", scan([[table("", [row("2022-05-01", "1", "")])], []], [3]));
    expect(t.notes).toEqual([expect.stringContaining("원본과 대조"), expect.stringContaining("3쪽을 읽지 못해"), expect.stringContaining("2쪽에는 거래가 없는")]);
  });
});

describe("쪽마다 읽기", () => {
  const pdf = async (pages: number) => {
    const doc = await PDFDocument.create();
    for (let i = 1; i <= pages; i++) doc.addPage([100 + i, 200]); // 쪽 폭으로 어느 쪽인지 알아본다
    return doc.save();
  };
  /** 호출마다 보낸 PDF의 쪽 번호를 알아내 답한다 */
  const runnerOf = (answer: (page: number, attempt: number) => ScanPageTable[]) => {
    const seen: number[] = [];
    const runner = (async ({ user }: Parameters<StructuredRunner>[0]) => {
      const block = user[0] as { source: { data: string } };
      const doc = await PDFDocument.load(Buffer.from(block.source.data, "base64"));
      expect(doc.getPageCount()).toBe(1);
      const page = doc.getPage(0).getWidth() - 100;
      seen.push(page);
      return { parsed: { tables: answer(page, seen.filter((p) => p === page).length) }, model: "m", usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 } };
    }) as unknown as StructuredRunner;
    return { runner, seen };
  };

  it("[PS-5] 한 쪽이 실패하면 한 번 더 읽고, 또 실패하면 그 쪽 번호를 돌려준다 — 결과는 쪽 순서", async () => {
    const { runner, seen } = runnerOf((page, attempt) => {
      if (page === 2 && attempt === 1) throw new Error("일시 오류");
      if (page === 4) throw new Error("계속 실패");
      return [table(`p${page}`, [])];
    });
    const r = await readScannedPassbook({ bytes: await pdf(5), pageCount: 5, runner });
    expect(r.pages.map((p) => [p.page, p.tables[0].account])).toEqual([[1, "p1"], [2, "p2"], [3, "p3"], [5, "p5"]]);
    expect(r.failedPages).toEqual([4]);
    expect(seen.filter((p) => p === 4)).toHaveLength(2);
  });

  it("[PS-6] 로그인 만료처럼 처음부터 모두 실패하면 이유를 던지고 남은 쪽을 부르지 않는다", async () => {
    const { runner, seen } = runnerOf(() => {
      throw new Error("claude CLI 로그인이 필요합니다");
    });
    await expect(readScannedPassbook({ bytes: await pdf(30), pageCount: 30, runner })).rejects.toThrow("로그인이 필요합니다");
    expect(seen.length).toBeLessThan(15);
  });

  it("[PS-7] 중단하면 새 쪽을 읽지 않는다", async () => {
    const abort = new AbortController();
    const { runner, seen } = runnerOf(() => {
      abort.abort();
      return [];
    });
    await expect(readScannedPassbook({ bytes: await pdf(20), pageCount: 20, runner, signal: abort.signal })).rejects.toThrow();
    expect(seen.length).toBeLessThanOrEqual(4);
  });
});

describe("구독 전용·개발 서버 전용", () => {
  it("[PS-8] 개발 서버 + 스위치일 때만 열린다", () => {
    expect(checkPassbookAiAccess({ NODE_ENV: "development", UNLISTED_STOCK_AI_DEV: "1" }).ok).toBe(true);
    expect(checkPassbookAiAccess({ NODE_ENV: "development" }).ok).toBe(false);
    expect(checkPassbookAiAccess({ NODE_ENV: "production", UNLISTED_STOCK_AI_DEV: "1", ANTHROPIC_API_KEY: "x" }).ok).toBe(false);
  });

  it("[PS-9] API로 부르는 길이 없다 — 실행부는 구독 CLI 하나뿐", () => {
    const route = readFileSync("app/api/passbook-ai/read/route.ts", "utf8");
    expect(route).toContain("runner: runStructuredViaCli");
    expect(route).not.toMatch(/process\.env\.ANTHROPIC_API_KEY|tool-run/);
    expect(readFileSync("lib/passbook-ai/read-scan.ts", "utf8")).not.toMatch(/tool-run|new Anthropic/);
  });
});
