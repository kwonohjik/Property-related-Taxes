/**
 * 종합부동산세 신고서 서식 단일출처 상수
 *
 * 설계: docs/02-design/features/comprehensive-case12-replica.ui.design.md §1
 * 현행 종합부동산세법 시행규칙 서식(KoreanLaw get_annexes bylSeq 003100·003500, <개정 2025. 3. 21.>, 시행 2025. 6. 4.) 기준.
 *   - 별지 제31호서식 신고서 · 같은 서식 부표 과세표준 계산명세서
 *   - 별지 제35호서식 세부담 상한 초과세액 계산명세서 · 같은 서식 부표 직전연도 종합부동산세상당액 계산서
 * 연혁: 「1세대 1주택자 추가공제」 칸 삭제·한 칸씩 당김은 2023. 3. 20. 개정(별지 제3호·제5호서식),
 *   별지 번호 변경(제3호→제31호, 제5호→제35호)·고령자/장기보유 세액공제 1칸 통합·납부유예 칸 신설은 2025. 3. 21. 개정.
 *   귀속연도와 관계없이 현행 서식으로 그린다(사용자 결정 「현행판 단일 전환」, RO2612 서식 대조).
 */

// ============================================================
// 셀 CSS 클래스 (amount-column-align 스킬)
// ============================================================

/** 금액 셀 공통: 우측정렬 + 고정폭 + 콤마 세로정렬 */
export const BESSHI_CELL_AMOUNT =
  "text-right font-mono tabular-nums whitespace-nowrap px-1.5 py-1 min-w-[90px]";

/** 라벨 셀 */
export const BESSHI_CELL_LABEL = "px-1.5 py-1 text-xs text-gray-800 dark:text-gray-200";

/** 칸번호 셀 */
export const BESSHI_CELL_NO =
  "px-1.5 py-1 text-center text-xs font-semibold text-violet-700 dark:text-violet-300 w-7";

/** 세율·비율 셀 */
export const BESSHI_CELL_RATE = "text-center font-mono tabular-nums px-1.5 py-1 min-w-[60px]";

/** 테이블 행 — 기본 구분선 */
export const BESSHI_ROW = "border-b border-gray-200 dark:border-gray-700";

/** 테이블 행 — 합계/강조 */
export const BESSHI_ROW_TOTAL =
  "border-b-2 border-gray-400 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/50 font-semibold";

/** 테이블 행 — 소제목 */
export const BESSHI_ROW_HEADER =
  "bg-gray-100 dark:bg-gray-800 border-b border-t border-gray-400 dark:border-gray-600";

// ============================================================
// 서식 헤더 (별지 번호 + 개정일)
// ============================================================

/** 현행 서식 개정 표기 — 4서식 공통 */
const REVISED_CURRENT = "<개정 2025. 3. 21.>";

export const FORM_HEADER = {
  main: {
    /** 서식 제목 — 과세연도는 컴포넌트 props로 주입 */
    titleTemplate: (year: number) => `${year}년도 종합부동산세 신고서`,
    formCode: "별지 제31호서식",
    revised: REVISED_CURRENT,
    hint: "2025. 6. 4. 시행 현행 서식으로 그립니다 — 그 전 귀속분도 칸 번호는 현행 서식 기준입니다.",
  },
  buppyo3: {
    titleTemplate: (year: number) => `${year}년도 종합부동산세 과세표준 계산명세서`,
    formCode: "별지 제31호서식 부표",
    revised: REVISED_CURRENT,
  },
  buppyo5: {
    titleTemplate: (year: number) =>
      `${year}년도 세부담 상한 초과세액 계산명세서`,
    formCode: "별지 제35호서식",
    revised: REVISED_CURRENT,
  },
  buppyo5sub: {
    titleTemplate: (year: number) =>
      `${year - 1}년도 직전연도 종합부동산세상당액 계산서`,
    formCode: "별지 제35호서식 부표",
    revised: REVISED_CURRENT,
  },
} as const;

// ============================================================
// 제출 서류 4항 (별지 제31호서식 원문 verbatim)
// ============================================================

export const REQUIRED_DOCS = [
  "종합부동산세 과세표준 계산명세서 1부",
  "과세대상 물건명세서 1부",
  "세부담 상한 초과세액 계산명세서(세부담 상한을 신청하는 경우로 한정합니다) 1부",
  "합산배제 (변동)신고서, 1세대 1주택자 판단 시 주택 수 산정 제외 (변경)신청서, 세율 적용 시 주택 수 산정 제외 (변경)신청서, 법인 주택분 종합부동산세 일반 누진세율 적용 신고서, 1세대 1주택자 보유기간 계산 특례 (변경)신청서, 종합부동산세 공동명의 1주택자 특례 (변경)신청서, 주택분 종합부동산세액 납부유예 신청서(각각 해당하는 경우에만 제출합니다) 각 1부",
] as const;

// ============================================================
// 신고 구분·확인 문구 (별지 제31호서식 원문 verbatim)
// ============================================================

/** 신고 구분 — 이 계산은 정기신고 기준이라 정기신고에 표시 */
export const FILING_TYPE_LINE = "[√]정기신고, [ ]수정신고, [ ]경정청구";

export const FILING_DECLARATION =
  "「종합부동산세법」 제16조(정기신고), 「국세기본법」 제45조(수정신고), 같은 법 제45조의3(기한 후 신고) 및 「농어촌특별세법」 제7조제1항(신고ㆍ납부 등)에 따라 신고하며, 위 내용을 충분히 검토하였고 신고인이 알고 있는 사실 그대로 정확하게 적었음을 확인합니다.";

export const AGENT_DECLARATION =
  "세무대리인은 조세전문자격자로서 위 신고서를 성실하고 공정하게 작성하였음을 확인합니다.";

// ============================================================
// 세부담 상한비율 라벨 (별지 제35호서식 ⑯ — 원문은 150% 한 칸)
// ============================================================

/** 2021·2022 귀속 다주택 300%는 당시 종합부동산세법 §10에만 있다(현행 서식 ⑯ 원문은 150%). 구 200%(조정대상지역 2주택)는 2020.8.18. 삭제돼 지원 연도(2021~)에 쓰이지 않는다. */
export const CAP_RATE_LABELS: Record<number, string> = {
  1.5: "150% (일반)",
  3.0: "300% (구 다주택·3주택 이상)",
};

// ============================================================
// 열 구성 (주택/종합합산/별도합산)
// ============================================================

export const FORM_COLUMNS = [
  { key: "housing", label: "주택" },
  { key: "aggLand", label: "종합합산토지" },
  { key: "sepLand", label: "별도합산토지" },
] as const;

export type FormColumnKey = (typeof FORM_COLUMNS)[number]["key"];

// ============================================================
// 용지 규격 (신고서 하단 고정)
// ============================================================

export const PAPER_SPEC = "210mm×297mm(백상지 80g/㎡ 또는 중질지 80g/㎡)";

// ============================================================
// 포맷 헬퍼
// ============================================================

/** 천단위 콤마 ("원" 미표기) */
export function fmtKRW(n: number | undefined | null): string {
  if (n == null || n === 0) return "0";
  return Math.round(n).toLocaleString("ko-KR");
}

/** 빈칸 (미해당) */
export const DASH = "—";

/** 퍼센트 표기 (소수·배수 → %) */
export function fmtPct(rate: number, digits = 1): string {
  return `${(rate * 100).toFixed(digits).replace(/\.?0+$/, "")}%`;
}

/** data-besshi-cell testid 생성 헬퍼 */
export function besshiTestId(prefix: string, cell: string, col?: string): string {
  return col ? `${prefix}${cell}-${col}` : `${prefix}${cell}`;
}
