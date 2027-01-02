/**
 * 2028.1.1. 이후 양도분 장기거주·장기보유 소득공제 **공제율·산식 문구** leaf (「소득세법」 §95②·③).
 *
 * 표 상수·연혁 경계는 `data/lthd-2028-era.ts`. 그 전 양도는 종전 leaf(`calcLongTermRate` 안의 연혁)가 담당한다.
 * 의존은 표 상수뿐이라 클라이언트에서 직접 import해도 안전하다.
 */
import { LTHD_2028_TABLES, type Lthd2028Era, type LthdTableId } from "./data/lthd-2028-era";

export interface LthdRate2028 {
  table: LthdTableId;
  era: Lthd2028Era;
  totalPct: number;
  /** 적용된 보유기간분 % — t1 2028에서 거주율이 높으면 0 */
  holdingPct: number;
  /** 적용된 거주기간분 % — t1 2028에서 보유율이 높거나 같으면 0 */
  residencePct: number;
  /** 두 열의 표 값(적용 여부와 무관) — 산식 문구용 */
  holdingColumnPct?: number;
  residenceColumnPct?: number;
}

const MIN_HOLDING_YEARS = 3;
const MIN_RESIDENCE_YEARS = 2;

export function lthdRateAt(a: {
  era: Lthd2028Era;
  table: LthdTableId;
  holdingYears: number;
  residenceYears: number;
}): LthdRate2028 {
  const { era, table, holdingYears, residenceYears } = a;
  const cols = LTHD_2028_TABLES[era][table];
  const eligible = holdingYears >= MIN_HOLDING_YEARS;
  const h = cols.holding ? (eligible ? Math.min(holdingYears * cols.holding.perYearPct, cols.holding.capPct) : 0) : undefined;
  const r = cols.residence
    ? eligible && residenceYears >= MIN_RESIDENCE_YEARS
      ? Math.min(residenceYears * cols.residence.perYearPct, cols.residence.capPct)
      : 0
    : undefined;
  let holdingPct = h ?? 0;
  let residencePct = r ?? 0;
  // 표1 2028 — 「거주기간별 공제율과 보유기간별 공제율 중 높은 것」. 같으면 보유분으로 둔다.
  if (table === "t1" && h !== undefined && r !== undefined) {
    if (r > h) holdingPct = 0;
    else residencePct = 0;
  }
  return {
    table,
    era,
    totalPct: holdingPct + residencePct,
    holdingPct,
    residencePct,
    ...(h !== undefined ? { holdingColumnPct: h } : {}),
    ...(r !== undefined ? { residenceColumnPct: r } : {}),
  };
}

export function lthdHoldingTerm(x: LthdRate2028, holdingYears: number): string {
  const c = LTHD_2028_TABLES[x.era][x.table].holding;
  if (!c) return "보유기간별 공제율 없음(2029.1.1. 이후 양도)";
  return holdingYears < MIN_HOLDING_YEARS
    ? `보유 ${holdingYears}년(3년 미만 — 공제 없음)=0%`
    : `보유 ${holdingYears}년×${c.perYearPct}%=${x.holdingColumnPct}%`;
}

export function lthdResidenceTerm(x: LthdRate2028, holdingYears: number, residenceYears: number): string {
  const c = LTHD_2028_TABLES[x.era][x.table].residence;
  if (!c) return "거주기간 공제 없음";
  if (holdingYears < MIN_HOLDING_YEARS) return `거주 ${residenceYears}년(보유 3년 미만 — 공제 없음)=0%`;
  return residenceYears < MIN_RESIDENCE_YEARS
    ? `거주 ${residenceYears}년(2년 미만 — 거주기간 공제 없음)=0%`
    : `거주 ${residenceYears}년×${c.perYearPct}%=${x.residenceColumnPct}%`;
}

/** 공제율 전체를 한국어로 풀어 쓴다 — 표별 합산·높은 것·단일 열. */
export function lthdRateFormula(x: LthdRate2028, holdingYears: number, residenceYears: number): string {
  const cap = (kind: "holding" | "residence") => LTHD_2028_TABLES[x.era][x.table][kind]!.capPct;
  if (x.table === "t3") return `${lthdHoldingTerm(x, holdingYears)} (${cap("holding")}% 한도)`;
  if (x.era === "2029") return `${lthdResidenceTerm(x, holdingYears, residenceYears)} (${cap("residence")}% 한도 — 2029.1.1. 이후 양도는 거주기간만)`;
  const terms = [lthdHoldingTerm(x, holdingYears), lthdResidenceTerm(x, holdingYears, residenceYears)];
  return x.table === "t2"
    ? `${terms[0]} + ${terms[1]} = ${x.totalPct}%`
    : `${terms[0]}·${terms[1]} 중 높은 ${x.totalPct}%`;
}

/** 연수를 넣기 전의 표 규칙 문구 — 화면 안내·겸용 산식(값은 표 상수에서 만든다). */
export function lthdTableRuleText(era: Lthd2028Era, table: LthdTableId): string {
  const { holding, residence } = LTHD_2028_TABLES[era][table];
  const terms = [
    holding ? `보유연수×${holding.perYearPct}%(최대 ${holding.capPct}%)` : undefined,
    residence ? `거주연수×${residence.perYearPct}%(최대 ${residence.capPct}%)` : undefined,
  ].filter((t): t is string => !!t);
  if (terms.length < 2) return terms[0];
  return table === "t1" ? `${terms.join("·")} 중 높은 율` : terms.join(" + ");
}

/** 보유분·거주분 줄의 괄호 설명 — 표1 2028에서 낮은 쪽은 적용하지 않았다는 사실을 붙인다. */
export function lthdColumnDesc(x: LthdRate2028, column: "holding" | "residence", term: string): string {
  const applied = column === "holding" ? x.holdingPct : x.residencePct;
  const value = column === "holding" ? x.holdingColumnPct : x.residenceColumnPct;
  return x.table === "t1" && applied === 0 && (value ?? 0) > 0 ? `${term} — 더 높은 쪽 하나만 적용` : term;
}
