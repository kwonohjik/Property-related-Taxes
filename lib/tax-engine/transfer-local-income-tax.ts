/**
 * 양도소득분 개인지방소득세(본세) — **단일 소스**.
 *
 * 「지방세법」 §103의2: 1호 과세표준(§103②) × 세율(§103의3) = 산출세액, 2호 − 감면(§103의4) = 결정세액,
 * 3호 결정세액 + §103의9② 가산분 = 총결정세액.
 *
 * §103의9②는 신축·증축 건물을 5년 이내에 양도하면서 감정가액·환산취득가액을 쓴 경우
 * 「해당 건물분 감정가액 또는 환산취득가액의 **1천분의 5**에 해당하는 금액」을 결정세액에 **따로** 더한다.
 * 그래서 끝수도 따로 자른다: `결정세액 × 10%`(원 미만 절사) + 건물별 `가액 × 0.5%`(원 미만 절사).
 * 종전 `(결정세액 + §114조의2 가산세) × 10%` 한 번 절사는 두 끝수가 합쳐져 1원 많을 수 있었다
 * (교재 석관동 사례 2026: 74,687,839 + 15,231,531 → 8,991,937, 법문대로 7,468,783 + 1,523,153 = 8,991,936).
 *
 * 건물 하나의 「소득세법」 §114조의2 가산세 P는 ⌊가액 × 5%⌋이므로 ⌊P ÷ 10⌋ = ⌊가액 × 0.5%⌋다
 * (정수 n에 대해 ⌊⌊x⌋ ÷ n⌋ = ⌊x ÷ n⌋). 그래서 가액 대신 **건물별 가산세**를 받아 각각 10%를 절사한다.
 * 여러 건물의 가산세를 합친 뒤 10%를 자르면 이 등식이 깨진다 — 반드시 건물(자산)별로 넘긴다.
 *
 * 국세기본법 §47의2~§47의4 가산세는 §103의2 3호 열거에 없어 넣지 않는다(지방세기본법 §53~§55는 별도 산정).
 */
import { applyRate, truncateToWon } from "./tax-utils";

export function localIncomeTaxOf(determinedTax: number, section114_2Penalties: readonly number[]): number {
  return section114_2Penalties.reduce(
    (sum, p) => sum + (p > 0 ? applyRate(p, 0.1) : 0),
    applyRate(determinedTax, 0.1),
  );
}

/** 「지방세법」 세율로 구한 값이 「소득세의 10%」와 **다를 때만** 결과에 싣는 산출 내역 (원 단위 지방소득세) */
export interface LocalIncomeTaxDetail {
  /** 지방 산출세액 = 과세표준(§103②) × 세율(§103의3) */
  calculatedTax: number;
  /** 지방 감면세액 = 산출세액 − 결정세액 (국세 최종 감면세액의 10% — 지방세특례제한법 §167의2①) */
  reductionAmount: number;
  /** 지방 결정세액 — §103의9② 가산분 제외 */
  determinedTax: number;
  /** 참고 — 「소득세의 10%」로 구한 지방소득세(가산분 포함). 신고 금액이 아니다 */
  tenPercentReference: number;
  /** 국세 눈금 차이 = 지방 기준 결정세액(×10) − 국세 결정세액. 가산세 · 수정신고 · 예정신고가 읽는다 */
  basisDelta: number;
}

export interface LocalIncomeTaxOutcome {
  localIncomeTax: number;
  basisDelta: number;
  detail?: LocalIncomeTaxDetail;
}

/**
 * 지방 기준 산출세액(국세 눈금 — `CalcTaxResult.localBasisTax`)에서 지방소득세를 낸다.
 *
 * 10%는 **마지막에 한 번만** 자른다. 산출 · 감면을 따로 자르거나 누진분 · 가산분을 따로 자르면 세율이 같은 양도에서도 1원씩 갈린다.
 * 감면은 국세 **최종** 감면세액을 뺀다 — 산출세액을 한도로 한다. 이 감면의 근거(지방세특례제한법 §167의2①)는 유효기간이
 * 2026.12.31.까지다. 연장 여부가 확인되면 이 함수의 감면 차감만 고친다(계획서 V-3).
 */
export function resolveLocalIncomeTax(a: {
  localBasisTax: number;
  /** 국세 결정세액 = 산출세액 − 감면세액 */
  determinedTax: number;
  /** 국세 최종 감면세액 */
  reductionAmount: number;
  section114_2Penalties?: readonly number[];
}): LocalIncomeTaxOutcome {
  const penalties = a.section114_2Penalties ?? [];
  const determinedBasis = truncateToWon(Math.max(0, a.localBasisTax - a.reductionAmount));
  const localIncomeTax = localIncomeTaxOf(determinedBasis, penalties);
  const basisDelta = determinedBasis - a.determinedTax;
  if (basisDelta === 0) return { localIncomeTax, basisDelta };
  const calculatedTax = applyRate(a.localBasisTax, 0.1);
  const determinedTax = applyRate(determinedBasis, 0.1);
  return {
    localIncomeTax,
    basisDelta,
    detail: {
      calculatedTax,
      reductionAmount: calculatedTax - determinedTax,
      determinedTax,
      tenPercentReference: localIncomeTaxOf(a.determinedTax, penalties),
      basisDelta,
    },
  };
}

/** 결과 키 — 갈리지 않으면 아무것도 싣지 않는다(옛 결과 · 2026년 이전 결과와 모양이 같다). */
export function localIncomeTaxDetailEcho(o: LocalIncomeTaxOutcome): { localIncomeTaxDetail?: LocalIncomeTaxDetail } {
  return o.detail ? { localIncomeTaxDetail: o.detail } : {};
}

/** 산출근거 산식 — 갈리지 않으면 종전 「× 10%」 문구 그대로다. */
export function localIncomeTaxFormula(o: LocalIncomeTaxOutcome, determinedTax: number, penaltyTax = 0): string {
  const won = (n: number) => n.toLocaleString("ko-KR");
  const penalty = penaltyTax > 0 ? ` + 가산세 ${won(penaltyTax)} × 10%` : "";
  if (!o.detail) return `${won(determinedTax)} × 10%${penalty}`;
  const d = o.detail;
  return (
    `지방세법 세율을 과세표준에 직접 적용한 산출세액 ${won(d.calculatedTax)}` +
    `${d.reductionAmount > 0 ? ` − 감면 ${won(d.reductionAmount)}` : ""}${penalty}` +
    ` (참고: 소득세의 10%는 ${won(d.tenPercentReference)} — 2026.12.22. 개정은 소득세 세율만 바꿨다)`
  );
}
