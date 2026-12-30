import Link from "next/link";
import { LegalVerifyPanel } from "@/components/admin/LegalVerifyPanel";
import { GIFT_DEEMED_SCOPE_SHORT } from "@/lib/calc/gift-deemed-type-meta";
import { isUnlistedStockAiEnabled } from "@/lib/unlisted-stock-ai/access-guard";

/**
 * 「주식 평가」 하위 메뉴 — PDF로 비상장주식 자동 입력(개발 서버 전용 · D-1). 기능과 같은 게이트로만 그린다 —
 * 배포 화면·E2E 레이아웃(`home-menu-layout` 1280×720)은 그대로다.
 */
const STOCK_PDF_SUB = {
  parentHref: "/tools/stock-valuation?new=1",
  href: "/tools/stock-valuation?new=1&pdf=1",
  label: "PDF 자동 입력",
  title: "PDF로 비상장주식 자동 입력",
  cardTestId: "home-stock-valuation-card",
  linkTestId: "home-stock-pdf-import",
} as const;

/**
 * 「증여세」 하위 메뉴 — 공익법인 출연재산 사후관리(상증법 §48②) 추징 증여세 계산기.
 * 메뉴 16칸이 lg 4열 4행을 꽉 채워 17번째 카드를 두면 한 행이 늘어난다(`home-menu-layout` 1280×720) — 카드 안 보조 링크로 둔다.
 */
const PUBLIC_INTEREST_SUB = {
  parentHref: "/calc/gift-tax",
  href: "/calc/public-interest-postmgmt",
  label: "공익법인 추징",
  title: "공익법인 출연재산 사후관리 추징 계산",
  cardTestId: "home-gift-tax-card",
  linkTestId: "home-public-interest-postmgmt",
} as const;

type Tone =
  | "sky"
  | "cyan"
  | "emerald"
  | "amber"
  | "rose"
  | "orange"
  | "indigo"
  | "violet"
  | "slate";

/** 정적 색조 매핑 (dynamic `bg-${tone}-50` 금지 — JIT purge 차단). */
const TONE_STYLE: Record<Tone, { card: string; chip: string; title: string }> = {
  sky: {
    card: "hover:border-sky-300 hover:bg-sky-50/60 dark:hover:border-sky-700 dark:hover:bg-sky-950/30",
    chip: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
    title: "group-hover:text-sky-700 dark:group-hover:text-sky-300",
  },
  cyan: {
    card: "hover:border-cyan-300 hover:bg-cyan-50/60 dark:hover:border-cyan-700 dark:hover:bg-cyan-950/30",
    chip: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300",
    title: "group-hover:text-cyan-700 dark:group-hover:text-cyan-300",
  },
  emerald: {
    card: "hover:border-emerald-300 hover:bg-emerald-50/60 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/30",
    chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    title: "group-hover:text-emerald-700 dark:group-hover:text-emerald-300",
  },
  amber: {
    card: "hover:border-amber-300 hover:bg-amber-50/60 dark:hover:border-amber-700 dark:hover:bg-amber-950/30",
    chip: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
    title: "group-hover:text-amber-700 dark:group-hover:text-amber-300",
  },
  rose: {
    card: "hover:border-rose-300 hover:bg-rose-50/60 dark:hover:border-rose-700 dark:hover:bg-rose-950/30",
    chip: "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
    title: "group-hover:text-rose-700 dark:group-hover:text-rose-300",
  },
  orange: {
    card: "hover:border-orange-300 hover:bg-orange-50/60 dark:hover:border-orange-700 dark:hover:bg-orange-950/30",
    chip: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
    title: "group-hover:text-orange-700 dark:group-hover:text-orange-300",
  },
  indigo: {
    card: "hover:border-indigo-300 hover:bg-indigo-50/60 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/30",
    chip: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300",
    title: "group-hover:text-indigo-700 dark:group-hover:text-indigo-300",
  },
  violet: {
    card: "hover:border-violet-300 hover:bg-violet-50/60 dark:hover:border-violet-700 dark:hover:bg-violet-950/30",
    chip: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    title: "group-hover:text-violet-700 dark:group-hover:text-violet-300",
  },
  slate: {
    card: "hover:border-slate-300 hover:bg-slate-50/60 dark:hover:border-slate-600 dark:hover:bg-slate-800/40",
    chip: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
    title: "group-hover:text-slate-700 dark:group-hover:text-slate-300",
  },
};

const MENU = [
  {
    href: "/calc/transfer-tax?new=1",
    title: "양도소득세",
    subtitle: "부동산 매도 양도차익 과세",
    icon: "🏠",
    tone: "sky",
  },
  {
    // 판정 전용 메뉴 — 세액이 아니라 비과세 여부를 답한다. 양도세 바로 옆에 둔다.
    href: "/calc/one-house-exemption?new=1",
    title: "1세대1주택 비과세 판정",
    subtitle: "보유 주택으로 비과세·기한 판정",
    icon: "🏡",
    tone: "violet",
  },
  {
    // 판정 전용 메뉴 — 세액이 아니라 다주택 중과 여부와 사유를 답한다. 1주택 판정과 입력을 함께 쓴다(새 건으로 연다 — D5).
    href: "/calc/multi-house-surcharge?new=1",
    title: "다주택 중과 판정",
    subtitle: "보유 주택으로 중과 여부·사유 판정",
    icon: "⚖️",
    tone: "rose",
  },
  {
    // 판정 전용 메뉴 — 세액이 아니라 토지의 사업용·비사업용 여부를 답한다. 다주택 중과 판정 바로 뒤(15번째 · lg 4열 4행 그대로).
    href: "/calc/non-business-land?new=1",
    title: "비사업용 토지 판정",
    subtitle: "토지의 사업용·비사업용 여부 판정",
    icon: "🌾",
    tone: "amber",
  },
  {
    // 판정 전용 메뉴 — 세액이 아니라 §101② 우회양도 부인 여부를 답한다. 비사업용 토지 판정 바로 뒤(16번째 · lg 4열 4행을 꽉 채운다).
    // ⚠️ 부제는 CI(Linux) 글꼴에서도 한 줄이어야 한다 — 「… 양도 판정」은 두 줄로 접혀 그 행이 높아졌고, 이미 두 줄인
    //    「증여로 보는 경우」가 다른 행으로 밀려 높은 행이 둘이 되며 home-menu-layout이 732.5px > 720으로 실패했다(PR #3684 CI 실측).
    href: "/calc/gift-resale-101-2",
    title: "증여 후 우회양도 판정",
    subtitle: "특수관계인 증여 후 10년 내 양도",
    icon: "🔁",
    tone: "indigo",
  },
  {
    href: "/calc/transfer-tax/multi?new=1",
    title: "양도소득세 (다건)",
    subtitle: "복수 양도 연간 합산·차손 통산",
    icon: "🏘️",
    tone: "cyan",
  },
  {
    href: "/calc/stock-transfer-tax?new=1",
    title: "주식 양도소득세",
    subtitle: "상장·비상장 대주주 판정",
    icon: "📈",
    tone: "emerald",
  },
  {
    href: "/calc/inheritance-tax",
    title: "상속세",
    subtitle: "상속재산 누진 과세·공제",
    icon: "📜",
    tone: "amber",
  },
  {
    href: "/calc/gift-tax",
    title: "증여세",
    subtitle: "무상 취득 증여재산 과세",
    icon: "🎁",
    tone: "rose",
  },
  {
    href: "/calc/gift-deemed",
    title: "증여로 보는 경우",
    subtitle: GIFT_DEEMED_SCOPE_SHORT,
    icon: "🎀",
    tone: "rose",
  },
  {
    href: "/calc/acquisition-tax",
    title: "취득세",
    subtitle: "부동산 취득 시 지방세",
    icon: "🔑",
    tone: "orange",
  },
  {
    href: "/calc/property-tax",
    title: "재산세",
    subtitle: "보유 부동산 매년 과세",
    icon: "🏢",
    tone: "indigo",
  },
  {
    href: "/calc/comprehensive-tax?new=1",
    title: "종합부동산세",
    subtitle: "기준 초과 보유자 국세",
    icon: "🏛️",
    tone: "violet",
  },
  {
    href: "/tools/building-standard-price",
    title: "건물 기준시가 계산기",
    subtitle: "양도·상속·증여 건물분 기준시가 산정",
    icon: "🏗️",
    tone: "cyan",
  },
  {
    href: "/tools/stock-valuation?new=1",
    title: "주식 평가",
    subtitle: "상장·비상장주식 보충적 평가",
    icon: "📊",
    tone: "emerald",
  },
  {
    href: "/law",
    title: "법령 리서치",
    subtitle: "조문·판례·별표 통합 검색",
    icon: "📚",
    tone: "slate",
  },
] as const satisfies ReadonlyArray<{
  href: string;
  title: string;
  subtitle: string;
  icon: string;
  tone: Tone;
}>;

export default function HomePage() {
  const subs = isUnlistedStockAiEnabled() ? [PUBLIC_INTEREST_SUB, STOCK_PDF_SUB] : [PUBLIC_INTEREST_SUB];
  return (
    <main className="flex flex-1 flex-col items-center px-4 py-8 sm:py-10">
      <div className="flex w-full max-w-5xl flex-1 flex-col">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            한국 부동산 세금 계산기
          </h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            부동산 세금 계산과 비과세 판정, 법령 리서치를 한 곳에서
          </p>
        </div>

        {/*
          🔑 lg에서 **4열**이다. 3열이던 때 13번째 메뉴(1세대1주택 비과세 판정)를 더하자
             그리드가 한 행 늘어 847px가 되어 「1280×720 한 화면에 들어간다」는 설계 제약이
             깨졌다(`e2e/home-menu-layout.spec.ts`가 잡았다). 제약을 낮추는 대신 열을 늘린다.
        */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-3 lg:grid-cols-4">
          {MENU.map((item) => {
            const tone = TONE_STYLE[item.tone];
            const sub = subs.find((s) => s.parentHref === item.href);
            const card = (
              <Link
                key={item.href}
                href={item.href}
                className={`group flex flex-col rounded-xl border p-4 transition-all hover:shadow-sm sm:p-5 ${tone.card} ${sub ? "h-full pb-12 sm:pb-12 lg:pb-5" : ""}`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-2xl ${tone.chip}`}
                  >
                    {item.icon}
                  </span>
                  <h2
                    className={`text-sm font-semibold leading-tight sm:text-base ${tone.title}`}
                  >
                    {item.title}
                  </h2>
                </div>
                <p className="mt-3 text-xs leading-snug text-muted-foreground sm:text-sm">
                  {item.subtitle}
                </p>
              </Link>
            );
            if (!sub) return card;
            // 링크 안에 링크를 둘 수 없어 카드 위에 겹쳐 둔다. lg(4열)는 머리 줄 오른쪽 빈 곳 — 카드 높이가 그대로라 1280×720 한 화면 제약을 지킨다.
            // 그보다 좁으면 제목과 겹치므로 카드 아래쪽(카드 링크가 pb로 자리를 비운다 — 이 폭에는 한 화면 제약이 없다)
            return (
              <div key={item.href} className="relative" data-testid={sub.cardTestId}>
                {card}
                <Link
                  href={sub.href}
                  data-testid={sub.linkTestId}
                  title={sub.title}
                  className={`absolute bottom-3 left-4 rounded-md px-2 py-1 text-xs font-medium sm:left-5 lg:bottom-auto lg:left-auto lg:right-4 lg:top-4 ${tone.chip} hover:underline`}
                >
                  {sub.label}
                </Link>
              </div>
            );
          })}
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          본 계산기는 참고용이며, 정확한 세금 신고는 세무 전문가와 상담하세요.
        </p>

        {/* 개발자 도구: 법령 조문 검증 — 메인 메뉴 아래 footer 영역 */}
        <div className="mt-auto pt-8">
          <LegalVerifyPanel />
        </div>
      </div>
    </main>
  );
}
