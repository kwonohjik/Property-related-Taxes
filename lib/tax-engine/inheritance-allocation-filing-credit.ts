/**
 * 상속인별 배부 — §69① 신고세액공제(⑭) 최종 배분. calcHeirAllocation 끝(징수유예 배부 뒤)에서 한 번 덮어쓴다.
 *
 * 법령: 상증법 §69① 「…상속세산출세액(…)에서 다음 각 호의 금액을 공제한 금액의 100분의 3에 상당하는 금액을 공제한다.」
 *   — 공제는 신고 1건의 총액에 율을 곱한 금액이다. 상속인별로 따로 율을 곱하라는 문언도, 원 미만 끝수 처리를 정한
 *   명문 규정도 없다(국고금 관리법 §47은 과세표준·수입 단계만). 상속인별 금액(§3의2①·상증령 §3①)은 그 총액을 나눈 몫이다.
 * 교재(상속세 계산 사례, 피상속인 문00) 책 1867쪽 = 총액 × 3% 원 미만 반올림(31,971,965.94 → 31,971,966),
 *   책 1859쪽 표 ⑭ = 상속인별 금액(합계 = 그 총액). 사용자 결정(2026-12-09): 총액 반올림 + 상속인별 최대잔여법.
 *
 * 규칙:
 *   - 기준_i = ⑬_i − 징수유예 몫_i(§69①1호). 목표 = round-half-up(Σ기준 × 율) — 요약(calcFilingCredit 반올림)과 같은 방식.
 *   - 각자 수학적 내림(음수는 −∞ 방향) 후 남는 원을 나머지가 큰 순 → 과세표준 상당액(⑥)이 큰 순 → 입력 순서로 1원씩.
 *     나머지가 0인 상속인은 받지 않는다. 동률 규칙은 법령이 정한 것이 아니라 설계상 선택이다.
 *   - 음수 ⑬ 상속인(일반 §28 공제가 ⑪ + 할증을 넘는 경우)은 종전처럼 음수 ⑭를 둔다(Σ⑬ 보존 — other-credits 헤더).
 *   - ⑮ = ⑬ − ⑭. 기한 내 신고가 아니면 전원 ⑭ 0.
 *   - 과소신고(filedPortion) — 총액이 신고분 기준 × 율로 줄면(상증령 §65의2) 기준_i를 모두 「신고분 기준 ÷ 결정 전체 기준」으로 줄여 나눈다.
 *     신고분을 상속인별로 나누는 방법을 정한 규정·해석례는 찾지 못했다(확인 필요 — 배부표 고지).
 * 앞 단계(기본 루프·잔차 흡수자·§29·§30 안분·징수유예)의 ⑭ 중간값은 이 함수가 덮어쓴다 — 그 사이에 ⑭를 읽는 소비자는 없다.
 *
 * Pure Engine.
 */

import type { HeirTaxBreakdown } from "./types/inheritance-gift.types";

export interface FilingCreditAllocationInput {
  perHeir: Record<string, HeirTaxBreakdown>;
  /** §3의2① 납세의무자 id — 입력(heirs) 순서 */
  payerIds: string[];
  isFiledOnTime: boolean;
  /** §69 연도율(정수 퍼센트) */
  filingRatePct: number;
  /** 과소신고 — 신고분 기준과 결정 전체 기준(credits/inheritance-filing-credit.ts). 신고분이 더 작을 때만 넘긴다(전체 기준 > 0). 없으면 전부 신고 */
  filedPortion?: { base: number; total: number };
}

/** 수학적 내림 나눗셈 (BigInt `/`는 0 쪽 절사라 음수에서 다르다) */
function floorDiv(n: bigint, d: bigint): bigint {
  const q = n / d;
  return n % d !== 0n && n < 0n !== d < 0n ? q - 1n : q;
}

export function allocateFilingCreditByLargestRemainder(i: FilingCreditAllocationInput): void {
  const payers = i.payerIds.filter((id) => i.perHeir[id]);
  if (!i.isFiledOnTime) {
    for (const id of payers) {
      const h = i.perHeir[id];
      h.filingCredit = 0;
      h.finalTax = h.preFilingCreditTax;
    }
    return;
  }

  const filed = i.filedPortion ?? { base: 1, total: 1 };
  const pct = BigInt(i.filingRatePct) * BigInt(filed.base);
  const den = 100n * BigInt(filed.total);
  const rows = payers.map((id, order) => {
    const h = i.perHeir[id];
    const scaled = BigInt(h.preFilingCreditTax - (h.culturalDeferralShare ?? 0)) * pct;
    const floor = floorDiv(scaled, den);
    return { h, order, scaled, floor, remainder: scaled - floor * den };
  });
  const target = floorDiv(2n * rows.reduce((s, r) => s + r.scaled, 0n) + den, 2n * den);
  const extra = Number(target - rows.reduce((s, r) => s + r.floor, 0n));
  const eligible = rows
    .filter((r) => r.remainder > 0n)
    .sort((a, b) =>
      a.remainder !== b.remainder
        ? (b.remainder > a.remainder ? 1 : -1)
        : b.h.taxBaseShare - a.h.taxBaseShare || a.order - b.order,
    );
  // 수학적으로 0 ≤ extra ≤ 나머지 > 0인 상속인 수 — 어긋나면 Σ⑭ = 총액이 깨지므로 조용히 넘기지 않는다
  if (extra < 0 || extra > eligible.length) {
    throw new Error(`§69 신고세액공제 상속인별 배분 잔여 범위 오류: ${extra} (대상 ${eligible.length}명)`);
  }
  const plusOne = new Set(eligible.slice(0, extra));
  for (const r of rows) {
    r.h.filingCredit = Number(r.floor) + (plusOne.has(r) ? 1 : 0);
    r.h.finalTax = r.h.preFilingCreditTax - r.h.filingCredit;
  }
}
