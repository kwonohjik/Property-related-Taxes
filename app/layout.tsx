import type { Metadata } from "next";
import localFont from "next/font/local";
import { Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { SelectOnFocusProvider } from "@/components/providers/SelectOnFocusProvider";
import { EnterKeyNavigationProvider } from "@/components/providers/EnterKeyNavigationProvider";
import { HeaderProfileBadge } from "@/components/layout/HeaderProfileBadge";
import { HeaderClientBanner } from "@/components/layout/HeaderClientBanner";
import { HeaderHomeLink } from "@/components/layout/HeaderHomeLink";
import Link from "next/link";
import "./globals.css";

// 한글+영문 단일 sans — Pretendard Variable self-host (OFL 1.1, app/fonts/).
// 기존 Geist Sans는 --font-sans 순환참조로 미배선 + 한글 글리프 없음 → Pretendard로 대체.
const pretendard = localFont({
  src: "./fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  display: "swap",
  weight: "100 900",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://korean-tax-calc.vercel.app";

export const metadata: Metadata = {
  title: {
    default: "한국 부동산 세금 계산기",
    template: "%s | 한국 부동산 세금 계산기",
  },
  description:
    "양도소득세·취득세·상속세·증여세·재산세·종합부동산세 무료 자동 계산. 최신 세법(2024~2025) 반영.",
  keywords: [
    "부동산 세금", "부동산 세금 계산기",
    "양도소득세 계산기", "취득세 계산기", "상속세 계산기",
    "증여세 계산기", "재산세 계산기", "종합부동산세 계산기",
    "종부세 계산기", "양도세 계산기", "1세대1주택 비과세",
    "다주택 중과세", "생애최초 취득세 감면",
  ],
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: SITE_URL,
    siteName: "한국 부동산 세금 계산기",
    title: "한국 부동산 세금 계산기",
    description:
      "양도소득세·취득세·상속세·증여세·재산세·종합부동산세 무료 자동 계산. 최신 세법(2024~2025) 반영.",
  },
  robots: { index: true, follow: true },
  metadataBase: new URL(SITE_URL),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${pretendard.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <SelectOnFocusProvider>
            <EnterKeyNavigationProvider />
            <header data-site-header className="sticky top-0 z-50 w-full border-b bg-background/80 backdrop-blur">
              <div className="mx-auto flex h-14 max-w-4xl items-center px-4">
                {/* 375에서 의뢰인 배너·프로필이 함께 뜨면 한 줄에 다 안 들어간다 — 제목이 먼저 말줄임된다 */}
                <span className="font-semibold text-sm min-w-0 truncate">한국 부동산 세금 계산기</span>
                <div className="flex-1 flex items-center justify-center gap-3">
                  <HeaderHomeLink />
                  <HeaderClientBanner />
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Link
                    href="/history"
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    계산 이력
                  </Link>
                  <HeaderProfileBadge />
                  <ThemeToggle />
                </div>
              </div>
            </header>
            {children}
          </SelectOnFocusProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
