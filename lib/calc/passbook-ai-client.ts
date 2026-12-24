/** 스캔 통장 PDF AI 읽기 — 화면 쪽 호출 */
import { PASSBOOK_AI_ROUTE, type PassbookAiEvent, type PassbookScanResult } from "@/lib/passbook-ai/contract";

export async function isPassbookAiEnabled(): Promise<boolean> {
  try {
    const res = await fetch(PASSBOOK_AI_ROUTE);
    return res.ok && ((await res.json()) as { enabled?: boolean }).enabled === true;
  } catch {
    return false;
  }
}

/** 실패하면 화면에 보일 문구로 던진다 */
export async function requestPassbookScan(file: File, signal: AbortSignal, onProgress: (done: number, total: number) => void): Promise<PassbookScanResult> {
  const body = new FormData();
  body.append("file", file);
  const res = await fetch(PASSBOOK_AI_ROUTE, { method: "POST", body, signal });
  if (!res.ok || !res.body) {
    const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(json?.error?.message ?? `요청이 실패했습니다(${res.status}).`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    buf += decoder.decode(value, { stream: !done });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const e = JSON.parse(line) as PassbookAiEvent;
      if (e.type === "progress") onProgress(e.done, e.total);
      else if (e.type === "error") throw new Error(e.message);
      else return e.data;
    }
    if (done) throw new Error("읽은 결과를 받지 못했습니다. 다시 시도해 주세요.");
  }
}
