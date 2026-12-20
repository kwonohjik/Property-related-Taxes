/**
 * 비상장주식 PDF 자동 입력 — 분류 → 문서별 추출(쪽 분할 · D-17) → 검산 파이프라인 (서버 전용).
 * 설계 §7·§8 · 계획 §3.2~3.4.
 *
 * - 분류: 파일 1개당 LLM 1회(파일 전체 base64). 추출: 문서 1건당 1회 — 그 문서 쪽만 잘라 보낸다(`extractPdfPages`).
 * - 문서 1건 추출이 실패해도 나머지는 계속한다(`extraction_failed` finding). 전부 실패면 `ExtractionFailedError`.
 * - `signal`이 끊기면 새 호출을 보내지 않고 그 오류를 그대로 던진다(route가 499로 끝낸다).
 * - LLM 호출은 `runner`로 주입한다 — 기본은 1주택 `runStructured`(스트리밍 · 서버 측 대체 모델 · 구조화 출력).
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { runStructured } from "@/lib/one-house-ai/tool-run";
import { AI_STREAMING_MAX_TOKENS, ExtractionFailedError, type AiUsage } from "@/lib/one-house-ai/model";
import { classifyPagesSchema, checkDocumentSet, groupDocuments, type ClassifiedDocument } from "./classify";
import { DOCUMENT_SCHEMAS, normalizeDocument, type ExtractedDocument } from "./document-schemas";
import { runCrossCheck, type CrossCheckFinding } from "./cross-check";
import { CLASSIFY_INSTRUCTION, UNLISTED_AI_SYSTEM, extractInstruction } from "./prompts";
import { extractPdfPages, type InspectedPdf } from "./pdf-inspect";
import { sumUsage } from "./usage";
import { UNLISTED_AI_EXTRACT_CONCURRENCY } from "./limits";
import type { UnlistedAiExtractResult, UnlistedAiStreamEvent } from "./route-contract";

export type StructuredRunner = <T>(params: {
  system: string;
  user: Anthropic.Beta.BetaContentBlockParam[];
  schema: z.ZodType<T>;
  maxTokens: number;
  signal?: AbortSignal;
}) => Promise<{ parsed: T; model: string; usage: AiUsage }>;

export type PipelineFile = { name: string; bytes: Uint8Array; inspected: InspectedPdf };

function pdfBlock(bytes: Uint8Array): Anthropic.Beta.BetaContentBlockParam {
  return { type: "document", source: { type: "base64", media_type: "application/pdf", data: Buffer.from(bytes).toString("base64") } };
}

/** 동시 실행 상한 — 끊기면 새 작업을 시작하지 않는다 */
async function pool<T>(items: readonly T[], limit: number, signal: AbortSignal | undefined, work: (item: T, i: number) => Promise<void>) {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      signal?.throwIfAborted();
      const i = next++;
      await work(items[i], i);
    }
  });
  await Promise.all(lanes);
}

export async function runUnlistedAiPipeline(opts: {
  files: readonly PipelineFile[];
  signal?: AbortSignal;
  emit?: (e: UnlistedAiStreamEvent) => void;
  runner?: StructuredRunner;
  /** 구독 CLI 실행부 — 사용량 표시를 「API 요금 없음」으로 바꾼다 */
  subscription?: boolean;
  concurrency?: number;
}): Promise<UnlistedAiExtractResult> {
  const { files, signal } = opts;
  const emit = opts.emit ?? (() => {});
  const runner: StructuredRunner = opts.runner ?? ((p) => runStructured(p));
  const concurrency = opts.concurrency ?? UNLISTED_AI_EXTRACT_CONCURRENCY;
  const calls: { model: string; usage: AiUsage }[] = [];
  const findings: CrossCheckFinding[] = [];
  const notices: string[] = [];
  const pushUsage = () => emit({ type: "usage", usage: sumUsage(calls, opts.subscription) });

  // 1. 분류 — 파일마다 1회
  const classified: ClassifiedDocument[] = [];
  let classifiedFiles = 0;
  emit({ type: "stage", stage: "classify", done: 0, total: files.length });
  await pool(files, concurrency, signal, async (file, fileIndex) => {
    try {
      const run = await runner({
        system: UNLISTED_AI_SYSTEM,
        user: [pdfBlock(file.bytes), { type: "text", text: CLASSIFY_INSTRUCTION }],
        schema: classifyPagesSchema,
        maxTokens: AI_STREAMING_MAX_TOKENS,
        signal,
      });
      calls.push(run);
      const docs = groupDocuments(fileIndex, run.parsed.pages, file.inspected.pageCount);
      classified.push(...docs);
      const covered = new Set(run.parsed.pages.map((p) => p.page));
      const missing = file.inspected.pages.filter((p) => !covered.has(p.page)).map((p) => p.page);
      if (missing.length) notices.push(`「${file.name}」 ${missing.join("·")}쪽은 분류되지 않아 읽지 않았습니다.`);
      classifiedFiles++;
    } catch (e) {
      if (signal?.aborted) throw e;
      notices.push(`「${file.name}」 쪽 분류에 실패했습니다 — 이 파일은 읽지 않았습니다(${(e as Error).message}).`);
    }
    emit({ type: "stage", stage: "classify", done: classifiedFiles, total: files.length, label: file.name });
  });
  pushUsage();
  if (classifiedFiles === 0) throw new ExtractionFailedError("모든 파일의 쪽 분류에 실패했습니다");
  classified.sort((a, b) => a.fileIndex - b.fileIndex || a.pages[0] - b.pages[0]);

  // 2. 문서별 추출 — 그 문서 쪽만 잘라 보낸다(D-17)
  const bundle: (ExtractedDocument | undefined)[] = new Array(classified.length);
  let extracted = 0;
  emit({ type: "stage", stage: "extract", done: 0, total: classified.length });
  await pool(classified, concurrency, signal, async (doc, i) => {
    const file = files[doc.fileIndex];
    try {
      const run = await runner({
        system: UNLISTED_AI_SYSTEM,
        user: [pdfBlock(await extractPdfPages(file.bytes, doc.pages)), { type: "text", text: extractInstruction(doc.kind) }],
        schema: DOCUMENT_SCHEMAS[doc.kind] as z.ZodType<unknown>,
        maxTokens: AI_STREAMING_MAX_TOKENS,
        signal,
      });
      calls.push(run);
      bundle[i] = normalizeDocument(doc.kind, run.parsed, { docKey: doc.docKey, fileIndex: doc.fileIndex, pages: doc.pages });
    } catch (e) {
      if (signal?.aborted) throw e;
      findings.push({
        id: `extraction_failed:${doc.docKey}`,
        kind: "extraction_failed",
        severity: "mismatch",
        docRefs: [doc.docKey],
        message: `「${file.name}」 ${doc.pages.join("·")}쪽 문서를 읽지 못했습니다 — 다시 올리거나 직접 입력하세요(${(e as Error).message})`,
      });
    }
    extracted++;
    emit({ type: "stage", stage: "extract", done: extracted, total: classified.length, label: doc.docKey });
  });
  pushUsage();
  const docs = bundle.filter((d): d is ExtractedDocument => !!d);
  if (classified.length > 0 && docs.length === 0) throw new ExtractionFailedError("문서를 하나도 읽지 못했습니다");

  // 3. 검산(결정론) · 문서 세트 점검
  emit({ type: "stage", stage: "crosscheck", done: 0, total: 1 });
  const pageOf = (fileIndex: number, page: number) => files[fileIndex]?.inspected.pages[page - 1];
  findings.push(...runCrossCheck(docs, pageOf));
  const set = checkDocumentSet(classified, docs);
  findings.push(...set.findings);
  const scanPages = files.reduce((n, f) => n + f.inspected.pages.filter((p) => !p.hasTextLayer).length, 0);
  if (scanPages > 0) notices.push(`텍스트 층이 없는 쪽(스캔) ${scanPages}개는 원문 숫자 대조를 할 수 없어 서식 간 검산만 했습니다.`);
  emit({ type: "stage", stage: "crosscheck", done: 1, total: 1 });

  return { documents: classified, bundle: docs, findings, blockers: set.blockers, notices, usage: sumUsage(calls, opts.subscription) };
}
