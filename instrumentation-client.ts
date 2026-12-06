/**
 * 브라우저 Sentry 초기화 — Next.js가 앱 화면이 동작하기 전에 자동 실행하는 파일(`instrumentation-client.ts`).
 *
 * 종전 이름 `sentry.client.config.ts`는 Turbopack 빌드가 읽지 않아 클라이언트 번들에 Sentry가 아예 빠져 있었다
 * (2026-12 실측: Sentry 10.78·11.23 모두 DSN 설정 빌드에서 `.next/static` 내 DSN 0건).
 */
import * as Sentry from "@sentry/nextjs";

// NEXT_PUBLIC_SENTRY_DSN 미설정 시 graceful skip
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

    // 성능 트래이싱 (프로덕션에서만 활성화)
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,

    // 세션 리플레이 (에러 발생 시 1%, 일반 0.1%)
    replaysOnErrorSampleRate: process.env.NODE_ENV === "production" ? 1.0 : 0,
    replaysSessionSampleRate: process.env.NODE_ENV === "production" ? 0.001 : 0,

    integrations: [
      Sentry.replayIntegration({
        // 개인정보 보호: input 내용 마스킹
        maskAllInputs: true,
        blockAllMedia: true,
      }),
    ],

    // 개발 환경에서 콘솔 출력 비활성화
    debug: false,
  });
}

// App Router 화면 이동 추적 — Next.js가 이동 시작마다 호출한다(미초기화 시 Sentry 쪽에서 무시).
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
