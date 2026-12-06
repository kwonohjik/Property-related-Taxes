import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @react-pdf/renderer는 Node.js 전용 모듈 — 서버 외부 패키지로 처리
  serverExternalPackages: ["@react-pdf/renderer"],
  // LAN IP / 다른 호스트에서 dev 서버 접속 시 HMR·webpack 리소스 차단 해제 (Next.js 16)
  allowedDevOrigins: ["192.168.1.134"],
  // dev 인디케이터를 우측 하단으로 이동 — 좌하단 "홈으로" pill과 겹침 방지 (dev 전용, 프로덕션 무영향)
  devIndicators: { position: "bottom-right" },
};

// NEXT_PUBLIC_SENTRY_DSN 설정 시에만 Sentry 래핑 (환경변수 미설정 시 원본 config 반환)
async function buildConfig(): Promise<NextConfig> {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) {
    return nextConfig;
  }

  const { withSentryConfig } = await import("@sentry/nextjs/config");

  return withSentryConfig(nextConfig, {
    // Sentry 조직·프로젝트 (환경변수로 주입)
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,

    // 소스맵 업로드 (프로덕션 빌드에서만)
    silent: true,
    widenClientFileUpload: true,

    // 터널 라우트 (광고 차단기 우회)
    tunnelRoute: "/monitoring",

    // 트리쉐이킹: Sentry SDK 디버그 로그 문장 제거 (v11에서 `disableLogger` 제거 → 이 옵션으로 이관)
    bundleSizeOptimizations: { excludeDebugStatements: true },
    // Vercel Cron 자동 모니터: v11은 `webpack.automaticVercelMonitors`로 옮겨졌고 기본값 false — 종전 `false`와 동일해 생략
  });
}

export default buildConfig();
