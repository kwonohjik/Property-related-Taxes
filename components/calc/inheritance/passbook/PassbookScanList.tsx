"use client";

/** 스캔 PDF 목록 — 누르기 전에 전송·사용량을 알리고, 누른 파일만 AI로 읽는다 */
import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { StatementTable } from "@/lib/bank-statement/types";
import type { PassbookImportState } from "./usePassbookImport";

/** 읽은 표를 엑셀로 — 잘못 읽은 칸을 고쳐 다시 올릴 수 있다. 칸은 모두 글자로 넣는다(엑셀이 숫자·날짜를 바꾸지 않게) */
export async function downloadTable(table: StatementTable) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(table.rows), "거래내역");
  XLSX.writeFile(book, `${table.source.replace(/[\\/:*?"<>|]/g, "_")}.xlsx`);
}

export function PassbookScanList({ state }: { state: PassbookImportState }) {
  if (state.scans.length === 0) return null;
  const busy = state.scans.some((s) => s.progress);
  return (
    <div data-testid="passbook-scans">
      <ToneCard tone="amber" title="스캔 PDF — 글자 정보가 없습니다">
        <p className="text-xs">
          「AI로 읽기」를 누르면 이 파일이 Claude로 전송되고 Claude 구독 사용량이 차감됩니다(API 요금 없음). 읽은 값은 잔액으로 검산합니다.
        </p>
        <ul className="space-y-1 text-xs">
          {state.scans.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{s.file.name}</span>
              <span className="flex shrink-0 items-center gap-2">
                {s.progress ? (
                  <>
                    <span role="status">읽는 중… {s.progress.total > 0 && `${s.progress.done}/${s.progress.total}쪽`}</span>
                    <Button type="button" variant="outline" size="xs" onClick={state.cancelScan}>중단</Button>
                  </>
                ) : (
                  <>
                    <Button type="button" size="xs" disabled={busy} onClick={() => void state.readScan(s)} data-testid="passbook-scan-read">AI로 읽기</Button>
                    <Button type="button" variant="outline" size="xs" aria-label={`${s.file.name} 빼기`} onClick={() => state.removeScan(s.id)}>빼기</Button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </ToneCard>
    </div>
  );
}
