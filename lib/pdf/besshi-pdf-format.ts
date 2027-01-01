/** 별지 제4호 부표3 PDF 숫자 표시 — 본문·제2·4쪽 파일 공유 */
export function fmt(n: number): string {
  return n.toLocaleString("ko-KR"); // 브라우저 로케일 무관 (RO2612 r2-pdf-robust-01)
}

/** 음수는 △ 표기 */
export function renderDelta(n: number): string {
  return n < 0 ? `△${fmt(Math.abs(n))}` : fmt(n);
}

/**
 * 칸보다 긴 낱말만 글자 단위로 끊는다 — 전역 설정(fonts.ts)은 낱말을 나누지 않아 긴 법인명·소재지가 옆 칸을 덮는다.
 * 글자 사이의 ""는 폭 0의 끊는 자리다(음절로만 나누면 react-pdf가 하이픈을 붙인다).
 */
export function breakLongWord(cellInnerWidthPt: number, fontSizePt: number) {
  // 칸 안쪽에 들어가는 전각 글자 수
  const max = Math.floor(cellInnerWidthPt / fontSizePt);
  return (word: string): string[] =>
    word.length > max ? Array.from(word).flatMap((ch) => [ch, ""]) : [word];
}

/**
 * 「§3①」의 ①처럼 대체 글꼴 글자가 낱말 안에 있으면 react-pdf가 그 자리를 하이픈 줄바꿈 자리로 둔다(「§3-」/「①」).
 * 10000은 textkit의 linebreak.infinity — 그 자리를 줄바꿈 후보에서 뺀다(TextProps 타입에는 없지만 layout이 넘긴다).
 */
export const NO_MID_WORD_BREAK = { hyphenationPenalty: 10000 };

/** 낱말 폭 어림(pt) — 전각·영문 대문자·m·w는 1em(「WWW」가 칸을 넘지 않게), 그 밖의 ASCII 0.61em(숫자 실측 0.607em) */
export function wordPt(word: string, fontSizePt: number) {
  return Array.from(word).reduce((sum, ch) => sum + (ch > "\u007f" || /[A-Zmw@%]/.test(ch) ? 1 : 0.61), 0) * fontSizePt;
}

/**
 * 낱말 중간 가짜 하이픈을 막는 Text 속성 — 낱말은 통째로 다음 줄에 두고, 칸보다 넓은 낱말만 글자 단위로 끊는다.
 * 콜백은 글꼴이 바뀌는 자리에서 잘린 조각(「김수한무」·「金壽限無」)을 받으므로, 넓은지는 글 전체의 낱말로 판정한다 —
 * 조각만 보면 모두 칸보다 좁아 끊을 자리가 없고, 그러면 react-pdf가 줄바꿈에 실패해 하이픈 자리로 되돌아간다.
 */
export function noFalseHyphen(text: string, cellInnerWidthPt: number, fontSizePt: number) {
  const wide = text.split(/\s+/).filter((word) => wordPt(word, fontSizePt) > cellInnerWidthPt);
  return {
    ...NO_MID_WORD_BREAK,
    hyphenationCallback: (piece: string): string[] =>
      wide.some((word) => word.includes(piece)) ? Array.from(piece).flatMap((ch) => [ch, ""]) : [piece],
  };
}

/**
 * 글자 안의 소프트 하이픈(U+00AD)을 뺀 사본 — 값이 그 글자만이면 react-pdf가 글꼴을 고르지 못해 PDF 생성이 실패한다.
 * 그 글자가 없으면 받은 객체를 그대로 돌려주고, 원본(저장값)은 바꾸지 않는다.
 */
export function stripSoftHyphens<T>(value: T): T {
  if (typeof value === "string") return value.replaceAll("\u00ad", "") as T;
  if (Array.isArray(value)) {
    const next = value.map((v) => stripSoftHyphens(v));
    return next.some((v, i) => !Object.is(v, value[i])) ? (next as T) : value;
  }
  if (value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value).map(([k, v]) => [k, stripSoftHyphens(v)] as const);
    return entries.some(([k, v]) => !Object.is(v, (value as Record<string, unknown>)[k])) ? (Object.fromEntries(entries) as T) : value;
  }
  return value;
}
