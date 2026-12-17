/**
 * 숫자 근거 대조 — 추출 금액의 근거는 인쇄된 그대로 옮긴 `quote`다(설계 §7.4).
 *
 * - `parseKrwQuote`: 인쇄 문자열 → 정수 원. 콤마 묶음이 3자리가 아니면(인쇄 오기 「18,7263,640」·「2,236,788998」) 읽지 않는다(null) —
 *   값을 고쳐 읽지 않는다. 「△」·「▲」·「-」는 음수, 괄호는 재무상태표 차감 표시라 부호를 정하지 않는다(`parenthesized`).
 * - `numberInPageText`: 그 숫자가 쪽 텍스트 층에 있는가 — 숫자만 비교(콤마 위치 무관). 실측(V-7, 사례 K 205쪽 pdfjs):
 *   굵은 글씨 총계 3개는 텍스트 층에 아예 없다 → 못 찾으면 질문이 아니라 정보 배지(`mismatch`)로 둔다.
 */
import { TEXT_LAYER_MIN_AMOUNTS } from "./limits";

export type ParsedQuote = { value: number; parenthesized: boolean };

const GROUPED = /^\d{1,3}(,\d{3})+$/;
const PLAIN = /^\d+$/;

export function parseKrwQuote(quote: string): ParsedQuote | null {
  let s = quote.replace(/\s/g, "").replace(/원$/, "");
  let negative = false;
  let parenthesized = false;
  if (/^\(.*\)$/.test(s)) {
    parenthesized = true;
    s = s.slice(1, -1);
  }
  if (/^[△▲-]/.test(s)) {
    negative = true;
    s = s.slice(1);
  }
  if (!(GROUPED.test(s) || PLAIN.test(s))) return null;
  const n = Number(s.replace(/,/g, ""));
  if (!Number.isSafeInteger(n)) return null;
  return { value: negative ? -n : n, parenthesized };
}

export type QuoteAgreement = "ok" | "unparseable" | "differs";

/** 추출 금액(amount)이 인쇄 문자열과 맞는가 — 괄호(차감 표시)는 절댓값으로 본다 */
export function quoteAgreesWithAmount(quote: string, amount: number): QuoteAgreement {
  const p = parseKrwQuote(quote);
  if (!p) return "unparseable";
  if (p.value === amount) return "ok";
  if (p.parenthesized && Math.abs(p.value) === Math.abs(amount)) return "ok";
  return "differs";
}

function digitTokens(text: string): Set<string> {
  return new Set((text.match(/\d[\d,]*/g) ?? []).map((t) => t.replace(/,/g, "")));
}

/** 숫자(콤마 무관)가 쪽 텍스트에 한 덩어리로 있는가 — 항목 사이 공백으로 쪼개진 경우도 본다 */
export function numberInPageText(quote: string, pageText: string): boolean {
  const digits = quote.replace(/\D/g, "");
  if (!digits) return false;
  return digitTokens(pageText).has(digits) || digitTokens(pageText.replace(/\s+/g, "")).has(digits);
}

/** 쪽에 금액 텍스트 층이 있는가 — 콤마 묶음 숫자 개수로 판정(라벨만 텍스트인 스캔 쪽을 거른다) */
export function hasAmountTextLayer(pageText: string): boolean {
  return (pageText.match(/\d{1,3}(,\d{3})+/g) ?? []).length >= TEXT_LAYER_MIN_AMOUNTS;
}

export type TextCheck = "match" | "mismatch" | "scan_unverified";

export function textCheck(quote: string, page: { hasTextLayer: boolean; text: string } | undefined): TextCheck {
  if (!page || !page.hasTextLayer) return "scan_unverified";
  return numberInPageText(quote, page.text) ? "match" : "mismatch";
}
