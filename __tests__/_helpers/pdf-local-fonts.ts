/**
 * 테스트 전용 PDF 글꼴 등록 — `lib/pdf/fonts.ts`의 `registerFonts()`는 한글·한자 글꼴 5개(약 14MB)를 jsDelivr CDN에서 받는다.
 * `renderToBuffer` 테스트가 그 다운로드를 기다려 5초 제한을 넘기면(실측 2026-12-04: 2.1s·4.7s/개) 코드와 무관하게
 * pre-push가 막혔다. 같은 family 이름·굵기를 설치된 로컬 글꼴로 등록한다 — 렌더 경로(fontkit·글리프 대체)는 그대로 지난다.
 * ⚠️ 글리프 모양·임베드 바이트를 단언하는 테스트는 이 대체 글꼴 위에서 의미가 없다(현재 그런 테스트 없음).
 */
import path from "node:path";
import { Font } from "@react-pdf/renderer";

// pdfjs-dist(직접 의존 — `lib/korean-law/annex-pdf-parser.ts`)가 싣는 TTF. 한글 글리프는 없어 빈 상자로 그려지지만
// 렌더는 던지지 않는다. Pretendard woff2(가변 글꼴)는 fontkit이 읽지 못한다(RangeError: Offset is outside the bounds of the DataView).
const FONT_DIR = path.resolve(__dirname, "../../node_modules/pdfjs-dist/standard_fonts");
const REGULAR = path.join(FONT_DIR, "LiberationSans-Regular.ttf");
const BOLD = path.join(FONT_DIR, "LiberationSans-Bold.ttf");
let registered = false;

export function registerLocalTestFonts() {
  if (registered) return;
  Font.register({
    family: "NanumGothic",
    fonts: [{ src: REGULAR, fontWeight: 400 }, { src: BOLD, fontWeight: 700 }, { src: BOLD, fontWeight: 800 }],
  });
  Font.register({ family: "BesshiEnclosed", fonts: [{ src: REGULAR, fontWeight: 400 }] });
  Font.register({ family: "HanjaFallback", fonts: [{ src: REGULAR, fontWeight: 400 }] });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
