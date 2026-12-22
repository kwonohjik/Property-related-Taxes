/**
 * 한 물건을 파트(토지·건물·증축·비사업용 토지)로 나눠 장기보유특별공제를 계산할 때의 원 미만 처리.
 *
 * 파트마다 `floor(양도차익 × 공제율)`을 하고 더하면 합이 `floor(양도차익 합 × 공제율)`보다 1~2원 작아진다
 * (실측: 374,331,551 × 8% + 25,668,449 × 8% = 31,999,999 ↔ 400,000,000 × 8% = 32,000,000).
 * ⇒ 공제율이 같고 양도차익이 난 파트끼리는 누계 기준으로 공제액을 정해 뒤 파트가 절사 잔액을 받는다(사용자 결정 2026-12-22 —
 *    `docs/00-pm/house-to-commercial-findings-fix.plan.md` §1). 공제율이 다르거나 차손인 파트는 서로 영향을 주지 않는다.
 *
 * ⚠️ 지분별 카드(축 B)끼리는 묶지 않는다 — 별개 결정이다(2026-11-09). 묶음 키는 `sameGbPieceKey`(카드 접미사 전체).
 */
import { applyFairMarketRatio } from "./tax-utils";
import { GB_CARD_BASE_IDS, SHARE_ID_SEPARATOR, baseCardId } from "./general-building-share-id";

export interface SameRateGain {
  /** 장기보유특별공제율(소수) */
  rate: number;
  /** 과세대상 양도차익 */
  taxableGain: number;
}

/** 공제율 비교 — 보유분·거주분을 double로 더한 율이 섞이므로 `applyFairMarketRatio`와 같은 만분율 정수로 비교한다. */
const rateKey = (rate: number) => Math.round(rate * 10000);

/** 앞 파트(`prior`) 다음에 오는 파트의 공제액. 앞에 같은 율의 차익이 없으면 `floor(양도차익 × 공제율)` 그대로다. */
export function lthdAfterSameRateParts(prior: readonly SameRateGain[] | undefined, taxableGain: number, rate: number): number {
  const priorGain = (prior ?? []).reduce((s, p) => (p.taxableGain > 0 && rateKey(p.rate) === rateKey(rate) ? s + p.taxableGain : s), 0);
  if (priorGain === 0 || taxableGain <= 0) return applyFairMarketRatio(taxableGain, rate);
  return applyFairMarketRatio(priorGain + taxableGain, rate) - applyFairMarketRatio(priorGain, rate);
}

/** 한 함수 안에서 파트를 모두 아는 경로(토지·건물 분리 취득)용 — 입력 순서대로 공제액을 돌려준다. 차손 파트는 0. */
export function lthdOfSamePieceParts(parts: readonly SameRateGain[]): number[] {
  return parts.map((p, i) => lthdAfterSameRateParts(parts.slice(0, i), Math.max(p.taxableGain, 0), p.rate));
}

/** 일반건물 파트 카드의 물건 묶음 키 — 접미사 전체(`#자산`·`#지분`·`#자산.지분`). 일반건물 파트 카드가 아니면 `undefined`(묶지 않는다). */
export function sameGbPieceKey(propertyId: string): string | undefined {
  if (!GB_CARD_BASE_IDS.has(baseCardId(propertyId))) return undefined;
  const i = propertyId.indexOf(SHARE_ID_SEPARATOR);
  return i < 0 ? "" : propertyId.slice(i);
}

/** 「양도차익 × 율」 바로 뒤에 붙는 문구 — 공제액이 `floor(양도차익 × 공제율)`보다 1원 크면 절사 잔액을 밝힌다(적힌 곱셈이 값을 재현하게). */
export function lthdRemainderText(taxableGain: number, ratePct: number, deduction: number): string {
  const plain = applyFairMarketRatio(taxableGain, ratePct / 100);
  if (deduction - plain !== 1) return "";
  return ` = ${plain.toLocaleString("ko-KR")} + 절사 잔액 1`;
}
