/**
 * 통장 거래내역 불러오기 상태 — 화면이 떠 있는 동안만 들고 있고 폼·이력에는 저장하지 않는다(거래내역은 개인정보).
 * 계산은 전부 파생(useMemo)이고, 폼에 쓰는 일은 「계산 결과 적용」 클릭에서만 한다.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { buildTransactions, mergeStatements } from "@/lib/bank-statement/build-transactions";
import { detectColumns } from "@/lib/bank-statement/detect-columns";
import { readStatementFile, withKey } from "@/lib/bank-statement/read-file";
import { ScannedPdfError, scanTables } from "@/lib/bank-statement/scan-tables";
import type { ColumnMap, StatementTable } from "@/lib/bank-statement/types";
import { isPassbookAiEnabled, requestPassbookScan } from "@/lib/calc/passbook-ai-client";
import { computePassbookWithdrawal } from "@/lib/tax-engine/passbook-withdrawal";

export interface LoadedTable {
  table: StatementTable;
  fileName: string;
  /** null = 열을 찾지 못해 사용자가 지정해야 한다 */
  map: ColumnMap | null;
}

/** 글자 정보가 없어 아직 읽지 못한 PDF — 사용자가 「AI로 읽기」를 누르거나 뺀다 */
export interface PendingScan {
  id: number;
  file: File;
  progress?: { done: number; total: number };
}

export function usePassbookImport(deathDate: string | undefined) {
  const [tables, setTables] = useState<LoadedTable[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [scans, setScans] = useState<PendingScan[]>([]);
  const scanSeq = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  useEffect(() => () => scanAbort.current?.abort(), []); // 화면을 떠나면 AI 호출을 멈춘다
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [version, setVersion] = useState(0);
  const [confirmedFor, setConfirmedFor] = useState<string | null>(null);

  // 파일·열·재입금액·상속개시일 중 무엇이든 바뀌면 확인을 다시 받는다
  const signature = `${deathDate}|${version}`;
  const changed = () => setVersion((v) => v + 1);

  const addFiles = async (files: File[]) => {
    setLoading(true);
    const failed: string[] = [];
    const loaded: LoadedTable[] = [];
    const scanned: PendingScan[] = [];
    for (const file of files) {
      try {
        for (const table of await readStatementFile(file)) {
          const map = detectColumns(table.rows, table.defaultUnit);
          // 열이 셋도 안 되면 표로 복원되지 않은 것이라 열을 지정할 수도 없다
          if (!map && Math.max(...table.rows.map((r) => r.filter(Boolean).length)) < 3) {
            failed.push(`${table.source}: 날짜·출금·입금 열이 있는 표를 찾지 못했습니다. 은행에서 엑셀로 받은 파일을 올려 주세요.`);
          } else loaded.push({ table, fileName: file.name, map });
        }
      } catch (e) {
        if (e instanceof ScannedPdfError && (await isPassbookAiEnabled())) scanned.push({ id: ++scanSeq.current, file });
        else failed.push(`${file.name}: ${e instanceof Error ? e.message : "읽지 못했습니다."}`);
      }
    }
    setTables((prev) => [...prev, ...loaded]);
    setScans((prev) => [...prev, ...scanned]);
    setErrors(failed);
    setLoading(false);
    changed();
  };

  const readScan = async (scan: PendingScan) => {
    const abort = new AbortController();
    scanAbort.current = abort;
    const setProgress = (progress: PendingScan["progress"]) => setScans((prev) => prev.map((s) => (s.id === scan.id ? { ...s, progress } : s)));
    setErrors([]);
    setProgress({ done: 0, total: 0 });
    try {
      const data = await requestPassbookScan(scan.file, abort.signal, (done, total) => setProgress({ done, total }));
      const found = scanTables(scan.file.name.replace(/\.[^.]+$/, ""), data).map(withKey);
      if (found.length === 0) throw new Error("거래 줄을 찾지 못했습니다. 통장 거래내역이 맞는지 확인해 주세요.");
      setTables((prev) => [...prev, ...found.map((table) => ({ table, fileName: scan.file.name, map: detectColumns(table.rows) }))]);
      setScans((prev) => prev.filter((s) => s.id !== scan.id));
      changed();
    } catch (e) {
      setProgress(undefined);
      if (!abort.signal.aborted) setErrors([`${scan.file.name}: ${e instanceof Error ? e.message : "읽지 못했습니다."}`]);
    }
  };
  const removeScan = (id: number) => setScans((prev) => prev.filter((s) => s.id !== id));

  const removeTable = (key: string) => {
    setTables((prev) => prev.filter((t) => t.table.key !== key));
    changed();
  };
  const setMap = (key: string, map: ColumnMap | null) => {
    setTables((prev) => prev.map((t) => (t.table.key === key ? { ...t, map } : t)));
    // 열을 다시 지정하면 같은 번호가 다른 거래를 가리킨다 — 그 표에서 고친 금액은 버린다
    setOverrides((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !id.startsWith(`${key}#`))));
    changed();
  };
  const setRedeposit = (id: string, amount: number | undefined) => {
    setOverrides((prev) => {
      const next = { ...prev };
      if (amount === undefined) delete next[id];
      else next[id] = amount;
      return next;
    });
    changed();
  };

  const statement = useMemo(
    () => mergeStatements(tables.flatMap(({ table, map }) => (map ? [buildTransactions(table, map)] : []))),
    [tables],
  );
  const result = useMemo(
    () => (deathDate && statement.transactions.length > 0 ? computePassbookWithdrawal(statement.transactions, deathDate, overrides) : null),
    [statement, deathDate, overrides],
  );

  return {
    tables,
    errors,
    loading,
    scans,
    readScan,
    cancelScan: () => scanAbort.current?.abort(),
    removeScan,
    overrides,
    statement,
    result,
    needsMapping: tables.some((t) => !t.map),
    confirmed: confirmedFor === signature,
    setConfirmed: (on: boolean) => setConfirmedFor(on ? signature : null),
    addFiles,
    removeTable,
    setMap,
    setRedeposit,
  };
}

export type PassbookImportState = ReturnType<typeof usePassbookImport>;
