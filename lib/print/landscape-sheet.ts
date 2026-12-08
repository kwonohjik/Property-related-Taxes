/**
 * 가로 용지 인쇄 — A4 세로에 안 들어가는 넓은 양식은 A4 가로 쪽에 인쇄한다(RO2612 F1 · 사용자 결정 D1).
 *
 * CSS 정본은 `app/globals.css`의 `@page landscape-sheet`와 `.print-landscape-sheet`다.
 * 이 클래스를 양식의 **바깥 래퍼**(제목·주석까지 함께 넘어갈 단위)에 단다 — 표에만 달면 제목은 세로 쪽,
 * 표는 가로 쪽으로 갈라진다. 앞뒤 섹션과는 named page 경계에서 쪽이 자동으로 나뉜다.
 *
 * 열 수가 가변인 표(다종목 주식·다건 양도)는 가로 쪽에도 안 들어갈 수 있다 — `chunkColumnsForPrint`로
 * 열을 묶음별 표로 나눠 인쇄한다(데이터 손실 없음 · 금액 칸 고정폭 유지).
 */

/** 양식 래퍼에 다는 가로 named page 클래스 (app/globals.css). */
export const PRINT_LANDSCAPE_SHEET = "print-landscape-sheet";

/**
 * A4 세로 인쇄 폭 예산(px). 본문 190mm ≈ 718px에서 페이지 좌우 패딩(px-4 = 32px)·카드 테두리를 빼고
 * 여유를 둔 보수값이다. 표 폭이 이 값을 넘으면 가로 쪽으로 보낸다.
 */
export const PRINT_PORTRAIT_BUDGET_PX = 660;

/**
 * A4 가로 인쇄 폭 예산(px). 본문 277mm ≈ 1047px에서 같은 패딩·테두리를 빼고 여유를 둔 보수값이다.
 * 한 표의 폭이 이 값을 넘지 않도록 열을 묶는다.
 */
export const PRINT_LANDSCAPE_BUDGET_PX = 960;

/**
 * 데이터 열을 「고정 열(항목) + 묶음 열 합 ≤ 예산」이 되도록 앞에서부터 묶는다.
 * 한 열만으로 예산을 넘더라도 그 열은 빈 묶음이 되지 않게 혼자 한 묶음을 이룬다.
 */
export function chunkColumnsForPrint<T>(
  columns: readonly T[],
  widthPx: (column: T) => number,
  fixedPx: number,
  budgetPx: number = PRINT_LANDSCAPE_BUDGET_PX,
): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let used = fixedPx;
  for (const column of columns) {
    const w = widthPx(column);
    if (current.length > 0 && used + w > budgetPx) {
      chunks.push(current);
      current = [];
      used = fixedPx;
    }
    current.push(column);
    used += w;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
