/** AI가 쪽별로 옮겨 적은 줄 → 통장별 표. 여기부터는 엑셀·CSV와 같은 길(열 인식 → 거래 → 잔액 검산)을 탄다. */
import type { PassbookScanResult, ScanPageTable, ScanRow } from "@/lib/passbook-ai/contract";
import type { StatementTable } from "./types";

const HEADER = ["거래일자", "시각", "적요", "출금액", "입금액", "잔액", "원본 쪽"];

/** 글자 정보가 없는 PDF — AI로 읽을 수 있으면 화면이 「AI로 읽기」를 보인다 */
export class ScannedPdfError extends Error {}

export function scanTables(source: string, scan: PassbookScanResult): Omit<StatementTable, "key">[] {
  const groups: { account: string; unit: ScanPageTable["unit"]; rows: (ScanRow & { page: number })[] }[] = [];
  for (const { page, tables } of scan.pages) {
    tables.forEach((t, i) => {
      if (t.rows.length === 0) return;
      const id = t.account.replace(/\s/g, "");
      // 이름이 없는 표는 앞쪽에서 이어지는 통장이다. 한 쪽 안의 둘째 표는 이어지는 것이 아니다
      const last = groups.at(-1);
      let g = id ? groups.find((x) => x.account.replace(/\s/g, "") === id && x.unit === t.unit) : i === 0 && last?.unit === t.unit ? last : undefined;
      if (!g) groups.push((g = { account: t.account.trim(), unit: t.unit, rows: [] }));
      g.rows.push(...t.rows.map((r) => ({ ...r, page })));
    });
  }
  const empty = scan.pages.filter((p) => p.tables.every((t) => t.rows.length === 0)).map((p) => p.page);
  const notes = ["AI가 스캔에서 옮겨 적은 값입니다. 원본과 대조하세요."];
  if (scan.failedPages.length > 0) notes.push(`${scan.failedPages.join("·")}쪽을 읽지 못해 그 쪽의 거래가 빠져 있습니다.`);
  if (empty.length > 0) notes.push(`${empty.join("·")}쪽에는 거래가 없는 것으로 읽었습니다. 맞는지 확인하세요.`);
  return groups.map((g, i) => ({
    source: `${source}${g.account ? ` ${g.account}` : groups.length > 1 ? ` (${i + 1}번째 통장)` : ""}`,
    rows: [
      ...(g.unit === "원" ? [] : [[`(단위 : ${g.unit})`]]),
      HEADER,
      ...g.rows.map((r) => [r.date, r.time, r.memo, r.withdrawal, r.deposit, r.balance, String(r.page)]),
    ],
    notes: i === 0 ? notes : notes.slice(0, 1),
    fromScan: true,
  }));
}
