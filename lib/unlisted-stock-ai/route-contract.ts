/**
 * 비상장주식 PDF 자동 입력 — route 계약(화면·서버 공용 이름). 서버 전용 모듈을 import하지 않는다(타입만).
 * 설계: docs/02-design/features/unlisted-stock-pdf-auto-valuation.engine.design.md §1.2
 */
export const UNLISTED_AI_ROUTE = "/api/unlisted-stock-ai/extract";

export const UNLISTED_AI_DOC_KINDS = [
  "form3",
  "form15",
  "form50eul",
  "bs_fiscal",
  "bs_valuation",
  "income_stmt",
  "corp_info",
  "delta_data",
  "misc_notes",
  "other",
] as const;
export type UnlistedAiDocKind = (typeof UNLISTED_AI_DOC_KINDS)[number];

export type UnlistedAiErrorCode =
  | "RATE_LIMITED"
  | "FORBIDDEN"
  | "INVALID_INPUT"
  | "NOT_PDF"
  | "FILE_TOO_LARGE"
  | "TOO_MANY_PAGES"
  | "AI_UNAVAILABLE"
  | "EXTRACTION_FAILED"
  | "AI_UPSTREAM_ERROR";

/** 호출 합산 사용량 — 금액은 정가 추정(청구서 아님). 단가표에 없는 모델의 호출은 금액에서 빠지고 costPartial */
export type UnlistedAiUsage = {
  calls: number;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  costUsd: number;
  costPartial: boolean;
  /** Claude 구독(`claude` CLI)으로 호출했다 — API 요금이 없고 금액은 정가 환산 추정일 뿐이다 */
  subscription?: boolean;
};

import type { ClassifiedDocument } from "./classify";
import type { ExtractedDocument } from "./document-schemas";
import type { CrossCheckFinding } from "./cross-check";

/**
 * 추출 결과(PR-2b) — 칸 매핑(`fragment`)·질문·출처 배지는 PR-3이 이 `bundle`로 만든다.
 * `blockers`가 있으면 종목을 만들지 않는다(D-12 평가기준일 재무상태표 없음 · D-14 보험업).
 */
export type UnlistedAiExtractResult = {
  documents: ClassifiedDocument[];
  bundle: ExtractedDocument[];
  findings: CrossCheckFinding[];
  blockers: string[];
  notices: string[];
  usage: UnlistedAiUsage;
};

export type UnlistedAiStage = "inspect" | "classify" | "extract" | "crosscheck";

export type UnlistedAiStreamEvent =
  | { type: "stage"; stage: UnlistedAiStage; done: number; total: number; label?: string }
  | { type: "usage"; usage: UnlistedAiUsage }
  | { type: "result"; data: UnlistedAiExtractResult }
  | { type: "error"; code: UnlistedAiErrorCode; message: string };
