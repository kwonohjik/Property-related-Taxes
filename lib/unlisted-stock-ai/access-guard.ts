/**
 * 비상장주식 PDF 자동 입력 — 로컬 개발 서버 전용 게이트(계획 D-1 · D-5).
 *
 * 1주택 AI(`lib/one-house-ai/access-guard.ts`)와 같은 이유로 `npm run dev`(NODE_ENV=development) + 이 기능 전용 opt-in
 * 환경변수(`UNLISTED_STOCK_AI_DEV=1`)일 때만 연다. 배포(production)에서는 키가 있어도 닫는다. API 키 유무는 호출부가 본다.
 */
import type { AccessGateResult } from "@/lib/one-house-ai/access-guard";

export { aiRateLimitBypass } from "@/lib/one-house-ai/access-guard";

export const UNLISTED_STOCK_AI_OPT_IN_ENV = "UNLISTED_STOCK_AI_DEV";

export function checkUnlistedStockAiAccess(
  nodeEnv: string | undefined = process.env.NODE_ENV,
  optIn = process.env[UNLISTED_STOCK_AI_OPT_IN_ENV] === "1",
): AccessGateResult {
  if (nodeEnv === "development" && optIn) return { ok: true };
  if (nodeEnv === "development") {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: `비상장주식 PDF 자동 입력은 로컬 개발 서버에서 ${UNLISTED_STOCK_AI_OPT_IN_ENV}=1을 켰을 때만 씁니다 — 개발 서버는 같은 네트워크에 열려 있어 비용이 드는 호출을 기본으로 막습니다.`,
    };
  }
  return { ok: false, status: 403, code: "FORBIDDEN", message: "비상장주식 PDF 자동 입력은 로컬 개발 서버에서만 쓸 수 있습니다." };
}

/** 서버 래퍼 페이지가 계산해 화면에 내린다 — 키 + 게이트 */
export function isUnlistedStockAiEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.ANTHROPIC_API_KEY && checkUnlistedStockAiAccess(env.NODE_ENV, env[UNLISTED_STOCK_AI_OPT_IN_ENV] === "1").ok;
}
