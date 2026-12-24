/**
 * 스캔 통장 PDF AI 읽기 — 로컬 개발 서버 전용 게이트.
 * 비상장주식 PDF 자동 입력과 같은 스위치(`UNLISTED_STOCK_AI_DEV=1`)로 켠다. 호출은 늘 Claude 구독(`claude` CLI)이고 API 키 경로가 없다.
 */
import type { AccessGateResult } from "@/lib/one-house-ai/access-guard";
import { UNLISTED_STOCK_AI_OPT_IN_ENV } from "@/lib/unlisted-stock-ai/access-guard";

export function checkPassbookAiAccess(env: Record<string, string | undefined> = process.env): AccessGateResult {
  if (env.NODE_ENV === "development" && env[UNLISTED_STOCK_AI_OPT_IN_ENV] === "1") return { ok: true };
  return {
    ok: false,
    status: 403,
    code: "FORBIDDEN",
    message: `스캔 PDF 읽기는 로컬 개발 서버에서 ${UNLISTED_STOCK_AI_OPT_IN_ENV}=1을 켰을 때만 쓸 수 있습니다.`,
  };
}
