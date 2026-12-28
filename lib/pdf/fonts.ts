/**
 * @react-pdf/renderer 한국어 폰트 등록
 * - NanumGothic — 한글+라틴 본문 (jsDelivr CDN). enclosed-alphanumerics(①~⑲·㉠㉡·㉮㉯) 글리프 없음.
 * - BesshiEnclosed (IBM Plex Sans KR) — fallback. NanumGothic이 결여한 enclosed 글리프 전용.
 *   react-pdf 4.x는 `fontFamily` 배열 per-glyph fallback 지원(textkit fontSubstitution) →
 *   본문은 NanumGothic 유지(시각 변화 0), enclosed 마커만 자동 치환. → `BESSHI_FONT_STACK` 사용.
 * - HanjaFallback (Noto Sans KR, KR 서브셋 OTF · SIL OFL 1.1) — 맨 끝 fallback. 앞의 두 글꼴에 한자가
 *   하나도 없어 사용자가 입력한 한자(법인명·대표자·피상속인·상속인 성명)가 저바이트 라틴 글자로 깨졌다(RO2612 r2-pdf-robust-03).
 *   KS X 1001 한자 4,888자 중 4,885자 보유(fontkit 실측 — 없는 것: U+9699·U+F95F·U+F9AA).
 *
 * 비상장주식 평가서(별지 제4호 부표3) PDF 전용 — 저바이트 절단 폴백(b/c/d…) 정정.
 * Plan: docs/00-pm/inheritance-besshi-pdf-2025-revision-parity.plan.md §3
 */
import { Font } from "@react-pdf/renderer";

/** 본문 NanumGothic + enclosed 글리프 fallback + 한자 fallback 스택 (react-pdf fontFamily 배열) */
export const BESSHI_FONT_STACK = ["NanumGothic", "BesshiEnclosed", "HanjaFallback"] as const;

/**
 * 로드에 실패한 글꼴 원본을 다시 받을 수 있게 한다 (RO2612 pdf-core-12).
 * react-pdf `FontSource.load`는 첫 로드 promise를 `loadResultPromise`에 캐시하는데, 거부된 promise도 그대로 남겨
 * 다시 fetch하지 않는다 → CDN이 잠깐 끊겨 한 번 실패하면 새로 고치기 전까지 PDF가 계속 실패했다.
 * 실패하면 캐시를 비워 다음 시도에서 다시 받는다(성공한 원본은 그대로 캐시).
 */
function retryFailedLoads() {
  for (const family of Object.values(Font.getRegisteredFonts())) {
    for (const source of family.sources) {
      const load = source.load.bind(source);
      source.load = () =>
        load().catch((e: unknown) => {
          source.loadResultPromise = null;
          throw e;
        });
    }
  }
}

type VerticalMetrics = { ascent: number; descent: number; unitsPerEm: number };

/**
 * 대체 글꼴의 세로 치수(ascent·descent)를 본문 글꼴에 맞춘다.
 * react-pdf textkit은 줄의 기준선을 그 줄에 쓴 글꼴 ascent의 최댓값으로 잡는다. 원문자(IBM Plex 1.085em)나
 * 한자(Noto 1.16em)가 있는 칸은 본문(NanumGothic 0.844em)보다 글자가 1.7~2.2pt 내려가고 행이 높아져,
 * 같은 행의 금액·날짜와 어긋났다. 글리프 모양은 그대로다.
 */
export function alignFallbackMetrics(bodyFamily: string, fallbackFamilies: readonly string[]) {
  const fonts = Font.getRegisteredFonts();
  const body = fonts[bodyFamily].sources.find((s) => s.fontWeight === 400)!;
  for (const source of fallbackFamilies.flatMap((name) => fonts[name].sources)) {
    const load = source.load.bind(source);
    source.load = async () => {
      await Promise.all([load(), body.load()]);
      const from = body.data as unknown as VerticalMetrics;
      const to = source.data as unknown as VerticalMetrics;
      const k = to.unitsPerEm / from.unitsPerEm;
      Object.defineProperty(to, "ascent", { value: from.ascent * k, configurable: true });
      Object.defineProperty(to, "descent", { value: from.descent * k, configurable: true });
    };
  }
}

let registered = false;

export function registerFonts() {
  if (registered) return;
  Font.register({
    family: "NanumGothic",
    fonts: [
      {
        src: "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/nanumgothic/NanumGothic-Regular.ttf",
        fontWeight: 400,
      },
      {
        src: "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/nanumgothic/NanumGothic-Bold.ttf",
        fontWeight: 700,
      },
      {
        src: "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/nanumgothic/NanumGothic-ExtraBold.ttf",
        fontWeight: 800,
      },
    ],
  });
  // fallback — enclosed-alphanumerics 보유(IBM Plex Sans KR, U+2460~·U+3200~ 커버 검증 완료).
  // react-pdf는 출력 PDF에 실제 사용된 글리프만 임베드하므로 원본 용량은 출력에 영향 없음.
  Font.register({
    family: "BesshiEnclosed",
    fonts: [
      {
        src: "https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/ibmplexsanskr/IBMPlexSansKR-Regular.ttf",
        fontWeight: 400,
      },
    ],
  });
  // 한자 fallback — KR 서브셋 OTF(CFF) 약 4.6MB(brotli 전송 약 3.9MB). react-pdf는 스택의 family를 글리프가
  // 쓰이지 않아도 모두 받으므로(layout loadFonts) 세션의 첫 PDF 생성 때 그만큼 더 받는다(이후 캐시). 고정 태그(Sans2.004)로 받는다 — main 브랜치 재구성에 흔들리지 않게.
  Font.register({
    family: "HanjaFallback",
    fonts: [
      {
        src: "https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@Sans2.004/Sans/SubsetOTF/KR/NotoSansKR-Regular.otf",
        fontWeight: 400,
      },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]); // 한국어 자동 하이픈 비활성화
  retryFailedLoads(); // 먼저 — 아래 대기가 본문 글꼴 로드에 실패해도 다시 받는다
  alignFallbackMetrics(BESSHI_FONT_STACK[0], BESSHI_FONT_STACK.slice(1));
  registered = true;
}
