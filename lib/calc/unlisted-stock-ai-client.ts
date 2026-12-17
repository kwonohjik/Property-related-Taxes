/**
 * 비상장주식 PDF 자동 입력 — 화면 쪽(설계 §4.3·4.4·4.8). 서버 route는 이 파일을 import하지 않는다(boundary 테스트).
 *
 * - `checkPdfFiles`: 업로드 전 선검사(서버가 다시 한다) — 확장자·%PDF-·개수·크기·중복.
 * - `requestUnlistedAiExtract`: multipart 업로드 → NDJSON 이벤트를 한 줄씩 넘기고 `result`를 돌려준다.
 * - `makeUnlistedStockItem`: `buildFragment`가 만든 엔진 입력으로 새 비상장(정식평가) 종목을 만든다.
 */
import { UNLISTED_AI_LIMITS } from "@/lib/unlisted-stock-ai/limits";
import { UNLISTED_AI_ROUTE, type UnlistedAiErrorCode, type UnlistedAiExtractResult, type UnlistedAiStreamEvent } from "@/lib/unlisted-stock-ai/route-contract";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { newStockId } from "@/components/calc/inheritance/stock/stock-category-meta";

const MB = 1024 * 1024;

export type PdfFileCheck = { accepted: File[]; errors: string[] };

/** 이미 고른 파일에 새 파일을 더한다 — 문제 파일만 빼고 사유를 돌려준다 */
export async function checkPdfFiles(current: readonly File[], incoming: readonly File[]): Promise<PdfFileCheck> {
  const L = UNLISTED_AI_LIMITS;
  const accepted = [...current];
  const errors: string[] = [];
  for (const f of incoming) {
    if (accepted.some((x) => x.name === f.name && x.size === f.size)) {
      errors.push(`「${f.name}」은 이미 골랐습니다.`);
      continue;
    }
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      errors.push(`「${f.name}」은 PDF가 아닙니다.`);
      continue;
    }
    if ((await f.slice(0, 5).text()) !== "%PDF-") {
      errors.push(`「${f.name}」은 PDF 파일 형식이 아닙니다.`);
      continue;
    }
    if (f.size > L.maxFileBytes) {
      errors.push(`「${f.name}」이 ${L.maxFileBytes / MB}MB를 넘습니다.`);
      continue;
    }
    if (accepted.length >= L.maxFiles) {
      errors.push(`파일은 ${L.maxFiles}개까지 올릴 수 있습니다 — 「${f.name}」을 빼었습니다.`);
      continue;
    }
    if (accepted.reduce((n, x) => n + x.size, 0) + f.size > L.maxTotalBytes) {
      errors.push(`파일 합계가 ${L.maxTotalBytes / MB}MB를 넘습니다 — 「${f.name}」을 빼었습니다.`);
      continue;
    }
    accepted.push(f);
  }
  return { accepted, errors };
}

export type ExtractOutcome =
  | { ok: true; data: UnlistedAiExtractResult }
  | { ok: false; code: UnlistedAiErrorCode | "ABORTED" | "NETWORK"; message: string };

/** 업로드 1회 = 요청 1회. 이벤트는 도착 순서대로 `onEvent`에 넘긴다 */
export async function requestUnlistedAiExtract(
  files: readonly File[],
  signal: AbortSignal,
  onEvent: (e: UnlistedAiStreamEvent) => void,
): Promise<ExtractOutcome> {
  const fd = new FormData();
  for (const f of files) fd.append("files", f);
  let res: Response;
  try {
    res = await fetch(UNLISTED_AI_ROUTE, { method: "POST", body: fd, signal });
  } catch (e) {
    if (signal.aborted) return { ok: false, code: "ABORTED", message: "분석을 중단했습니다." };
    return { ok: false, code: "NETWORK", message: `서버에 연결하지 못했습니다(${(e as Error).message}).` };
  }
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => null)) as { error?: { code: UnlistedAiErrorCode; message: string } } | null;
    return { ok: false, code: body?.error?.code ?? "AI_UPSTREAM_ERROR", message: body?.error?.message ?? `요청이 실패했습니다(${res.status}).` };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let outcome: ExtractOutcome | null = null;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buf += decoder.decode(value, { stream: !done });
      const lines = buf.split("\n");
      buf = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (!line.trim()) continue;
        const e = JSON.parse(line) as UnlistedAiStreamEvent;
        onEvent(e);
        if (e.type === "result") outcome = { ok: true, data: e.data };
        if (e.type === "error") outcome = { ok: false, code: e.code, message: e.message };
      }
      if (done) break;
    }
  } catch (e) {
    if (signal.aborted) return { ok: false, code: "ABORTED", message: "분석을 중단했습니다." };
    return { ok: false, code: "NETWORK", message: `응답을 읽다 끊겼습니다(${(e as Error).message}).` };
  }
  return outcome ?? { ok: false, code: "AI_UPSTREAM_ERROR", message: "분석 결과를 받지 못했습니다." };
}

/** 새 비상장주식(정식평가) 종목 — 값은 `buildFragment`가 미답·차단 없이 만든 입력만 */
export function makeUnlistedStockItem(input: UnlistedStockValuationInput): EstateItem {
  return {
    id: newStockId(),
    category: "unlisted_stock",
    name: input.corpName,
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: input,
  };
}
