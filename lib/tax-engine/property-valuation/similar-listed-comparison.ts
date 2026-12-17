/**
 * 유사상장법인 주가 비교평가액 — 상증령 §54⑥ 1호 평가방법의 계산
 *
 * 근거: 국세청 「평가심의위원회 운영 규정」(훈령 제2752호, 2026.7.7. 시행 — KoreanLaw MCP 2026-12-06 조회)
 *   §20②   선정 — 자본이익률이 가장 근접한 상위 2개·하위 2개 (최대 4개, 미달 시 그 수만큼)
 *   §21①   비교평가액 = MAX(유사상장법인별 비교평가액의 단순평균, 영 §54② 1주당 순자산가치 × 80%)
 *   §21②   유사상장법인별 비교평가액 = 1주당 가액 × {(경상이익 비 × 3) + (순자산 비 × 2)} ÷ 5
 *          단서: 부동산과다보유법인(소법 §94①4호다목)은 경상이익 2 · 순자산 3
 *   §21③   1주당 가액 = 평가기준일 이전 2개월간 보통주 종가평균액
 *   별지 제4호 서식 작성요령 7 — 「⑲란은 ⑱란의 합계액을 유사상장법인의 숫자로 나누어서 원단위 이하는 절사한 금액」
 *
 * 반올림(사용자 결정 2026-12-06): 비교평가비율은 소수점 셋째 자리에서 반올림(교재 방식).
 *   규정 §21 본문·별지 제4호 작성요령에는 반올림 문구가 없다 — 화면에 그 사실을 고지한다.
 * 절사: 평균값은 원 단위 이하 절사 = 10원 미만 절사(작성요령 7 문언 · 교재 사례1 본문 88,290원 · 사용자 결정 2026-12-17).
 *   법인별 비교평가액·80% 하한은 원 미만 절사.
 *
 * 순수 함수 — 최대주주 할증(§63③)은 오케스트레이터가 같은 할증 함수로 적용한다(단일 소스).
 */

import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import {
  selectSimilarListedCompanies,
  type SimilarListedSelectionInput,
  type SimilarListedSelectionResult,
} from "./similar-listed-selection";

/** 유사상장법인 최대 수 — 운영규정 §20② (상위 2 + 하위 2) */
export const SIMILAR_LISTED_MAX_COMPANIES = 4;

export interface SimilarListedCompany {
  /** 법인명 (표시용) */
  name: string;
  /** 평가기준일 이전 2개월간 보통주 종가평균액 (원) — §21③ */
  avgClosingPrice: number;
  /** 1주당 경상이익 (원) — §22① · 유사상장법인 비교요소일람표 */
  perShareOrdinaryIncome: number;
  /** 1주당 순자산가액 (원) — §22⑤ · 유사상장법인 비교요소일람표 */
  perShareNetAsset: number;
}

export interface SimilarListedComparisonInput {
  /** 평가대상 비상장법인의 1주당 경상이익 (원) — §22① (직전·직전전 사업연도 평균) */
  targetPerShareOrdinaryIncome: number;
  /** 평가대상 비상장법인의 1주당 순자산가액 (원) — §22⑤ (직전 사업연도말 재무상태표) */
  targetPerShareNetAsset: number;
  /** 선정된 유사상장법인 (1~4개) — 직접 입력 방식. 자동 선정 방식이면 반드시 빈 배열 */
  companies: SimilarListedCompany[];
  /** 있으면 「후보에서 자동 선정」 방식 — 운영규정 §19·§20 (similar-listed-selection.ts) */
  selection?: SimilarListedSelectionInput;
}

export interface SimilarListedComparisonRow extends SimilarListedCompany {
  /** 비교평가비율 × 100 (소수점 둘째 자리까지 반올림한 값의 정수 표현 — 10.06 → 1006) */
  ratioHundredths: number;
  /** 법인별 비교평가액 = 1주당 가액 × 비교평가비율 (원 미만 절사) */
  comparisonValue: number;
}

export interface SimilarListedComparisonResult {
  rows: SimilarListedComparisonRow[];
  /** 경상이익 가중치 (본칙 3 · 부동산과다보유법인 2) */
  incomeWeight: 3 | 2;
  /** 순자산 가중치 (본칙 2 · 부동산과다보유법인 3) */
  netAssetWeight: 2 | 3;
  /** 법인별 비교평가액 합계 */
  sum: number;
  /** 단순평균 (원 단위 이하 절사 = 10원 미만 절사, 작성요령 7) — §21①1호 */
  average: number;
  /** 영 §54② 1주당 순자산가치 — 하한 계산 기준 */
  netAssetValuePerShare: number;
  /** 최소 평가액 = 1주당 순자산가치 × 80% (원 미만 절사) — §21①2호 */
  minimumValue: number;
  /** 유사상장법인 주가 비교평가액 = MAX(평균, 최소 평가액) */
  comparisonValue: number;
  /** 최소 평가액이 적용됐는지 (평균 < 최소 평가액) */
  minimumApplied: boolean;
  /** 자동 선정 방식일 때의 선정 결과 (blocked이면 rows=[]·금액 0) */
  selection?: SimilarListedSelectionResult;
}

/** 계산기가 켜져 있는지 — 엔진·⑧·⑫·UI 공용 판정 (평가방법이 유사상장사례비교법일 때만) */
export function isSimilarListedActive(ec: {
  method: string;
  similarListed?: SimilarListedComparisonInput;
} | undefined): ec is { method: "clm"; similarListed: SimilarListedComparisonInput } {
  return !!ec && ec.method === "clm" && ec.similarListed !== undefined;
}

const isPositiveInt = (v: number) => Number.isInteger(v) && v > 0;

/**
 * 계산기 입력 오류 — ⑧(validate)·⑫(Zod)가 같은 판정·문구를 쓴다. 없으면 null.
 * 운영규정 §18①3호·§19①1호바목: 1주당 경상이익·1주당 순자산가액이 양수일 것 · §20② 최대 4개.
 */
export function similarListedInputError(sl: SimilarListedComparisonInput): string | null {
  if (!isPositiveInt(sl.targetPerShareOrdinaryIncome) || !isPositiveInt(sl.targetPerShareNetAsset)) {
    return "유사상장법인 비교평가 — 평가대상 법인의 1주당 경상이익·1주당 순자산가액을 양수로 입력하세요. (평가심의위원회 운영규정 §18①3호)";
  }
  if (sl.selection) {
    if (sl.companies.length > 0) {
      return "유사상장법인 비교평가 — 「직접 입력」과 「후보에서 자동 선정」은 함께 쓸 수 없습니다. 한쪽 입력을 비우세요. (평가심의위원회 운영규정 §20)";
    }
    const sel = selectSimilarListedCompanies(sl.selection);
    if (sel.status === "blocked") return sel.blockedMessage ?? "유사상장법인 비교평가 — 자동 선정 불가";
    for (let i = 0; i < sel.selectedCompanies.length; i++) {
      const c = sel.selectedCompanies[i];
      if (!isPositiveInt(c.avgClosingPrice)) {
        return `유사상장법인 비교평가 — 선정된 ${i + 1}번째 유사상장법인${c.name.trim() ? `(${c.name.trim()})` : ""}의 2개월 종가평균액을 양수로 입력하세요. (평가심의위원회 운영규정 §21③)`;
      }
    }
    return null;
  }
  if (sl.companies.length < 1 || sl.companies.length > SIMILAR_LISTED_MAX_COMPANIES) {
    return `유사상장법인 비교평가 — 유사상장법인을 1개 이상 ${SIMILAR_LISTED_MAX_COMPANIES}개 이하로 입력하세요. (평가심의위원회 운영규정 §20②)`;
  }
  for (let i = 0; i < sl.companies.length; i++) {
    const c = sl.companies[i];
    if (
      !isPositiveInt(c.avgClosingPrice) ||
      !isPositiveInt(c.perShareOrdinaryIncome) ||
      !isPositiveInt(c.perShareNetAsset)
    ) {
      return `유사상장법인 비교평가 — ${i + 1}번째 유사상장법인${c.name.trim() ? `(${c.name.trim()})` : ""}의 2개월 종가평균액·1주당 경상이익·1주당 순자산가액을 양수로 입력하세요. (평가심의위원회 운영규정 §19①1호바목·§21③)`;
    }
  }
  return null;
}

/**
 * 비교평가비율 ×100 — {(Te/Ce)×wI + (Tn/Cn)×wN} ÷ 5 를 소수점 둘째 자리로 반올림.
 * 정수 산식: (Te×Cn×wI + Tn×Ce×wN) × 100 / (5×Ce×Cn) — BigInt로 반올림(half-up).
 */
function ratioHundredths(
  te: number,
  tn: number,
  ce: number,
  cn: number,
  wI: number,
  wN: number,
): number {
  const num = (BigInt(te) * BigInt(cn) * BigInt(wI) + BigInt(tn) * BigInt(ce) * BigInt(wN)) * 100n;
  const den = 5n * BigInt(ce) * BigInt(cn);
  return Number((num * 2n + den) / (2n * den));
}

/**
 * 유사상장법인 주가 비교평가액 계산.
 * 입력값(경상이익·순자산·종가평균)은 모두 양의 정수여야 한다 — ⑧·⑫가 계산 전에 차단한다
 * (운영규정 §18①3호·§19①1호바목: 1주당 경상이익·순자산가액이 양수일 것).
 */
export function calcSimilarListedComparison(
  input: SimilarListedComparisonInput,
  opts: { isRealEstateHeavy: boolean; netAssetValuePerShare: number },
): SimilarListedComparisonResult {
  const incomeWeight = opts.isRealEstateHeavy ? 2 : 3;
  const netAssetWeight = opts.isRealEstateHeavy ? 3 : 2;

  const selection = input.selection ? selectSimilarListedCompanies(input.selection) : undefined;
  const companies = selection ? selection.selectedCompanies : input.companies;
  const rows: SimilarListedComparisonRow[] = companies.map((c) => {
    const r = ratioHundredths(
      input.targetPerShareOrdinaryIncome,
      input.targetPerShareNetAsset,
      c.perShareOrdinaryIncome,
      c.perShareNetAsset,
      incomeWeight,
      netAssetWeight,
    );
    return {
      ...c,
      ratioHundredths: r,
      comparisonValue: safeMultiplyThenDivide(c.avgClosingPrice, r, 100),
    };
  });

  const sum = rows.reduce((s, r) => s + r.comparisonValue, 0);
  const average = rows.length > 0 ? Math.floor(sum / (rows.length * 10)) * 10 : 0;
  const netAssetValuePerShare = opts.netAssetValuePerShare;
  const minimumValue =
    netAssetValuePerShare > 0 ? safeMultiplyThenDivide(netAssetValuePerShare, 80, 100) : 0;
  // 자동 선정이 막히면(blocked) 비교평가액을 내지 않는다 — 최소 평가액으로 채우지 않음
  const blocked = selection?.status === "blocked";
  const minimumApplied = !blocked && average < minimumValue;

  return {
    rows,
    incomeWeight,
    netAssetWeight,
    sum,
    average,
    netAssetValuePerShare,
    minimumValue,
    comparisonValue: blocked ? 0 : minimumApplied ? minimumValue : average,
    minimumApplied,
    ...(selection ? { selection } : {}),
  };
}
