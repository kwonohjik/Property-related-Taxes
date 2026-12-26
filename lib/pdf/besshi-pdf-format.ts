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
