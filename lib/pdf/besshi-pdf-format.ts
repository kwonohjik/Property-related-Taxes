/** 별지 제4호 부표3 PDF 숫자 표시 — 본문·제2·4쪽 파일 공유 */
export function fmt(n: number): string {
  return n.toLocaleString("ko-KR"); // 브라우저 로케일 무관 (RO2612 r2-pdf-robust-01)
}

/** 음수는 △ 표기 */
export function renderDelta(n: number): string {
  return n < 0 ? `△${fmt(Math.abs(n))}` : fmt(n);
}
