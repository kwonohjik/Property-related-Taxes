/**
 * 서버 Sentry 초기화 — Next.js가 서버 시작 시 1회 `register()`를 부른다(`instrumentation.ts`).
 *
 * 종전에는 이 파일이 없어 `sentry.server.config.ts`·`sentry.edge.config.ts`를 불러오는 곳이 없었다.
 * 실행 환경(Node 서버 / Edge)에 맞는 설정 파일만 불러온다.
 */
import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

// 서버 컴포넌트·Route Handler·Proxy에서 난 오류를 Sentry로 보낸다(미초기화 시 무시).
export const onRequestError = Sentry.captureRequestError;
