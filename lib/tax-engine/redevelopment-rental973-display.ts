/**
 * 조특법 §97의3 특례의 **공제 산식 표시 정본** — 순수 leaf (표시 전용 · 세액 불변). 재개발 분기와 일반 주택이 함께 쓴다.
 *
 * 분기 `lthdRate`는 특례율과 일반 공제율을 섞은 값이라 법정 공제율표에 없다(예 50%). 엔진 echo(`rental973Lthd`)로
 * 「임대분 × 특례율 + 그 밖 × 일반 공제율」 두 항을 적는다. 엔진 계산 단계·상세명세서·재개발 결과 카드가 함께 읽는다.
 * echo가 없는 분기(특례 미적용 · 옛 이력)는 `undefined` — 호출부가 종전 한 항 표기를 쓴다.
 * 일반 주택은 자산 결과 echo(`rental97LthdDetail`)를 `appliedRental973Echo`로 같은 모양에 맞춘다(`longTermHoldingRate`도 섞은 값이다).
 */
import { applyFairMarketRatio } from "./tax-utils";
import type { RedevelopmentBranchDetail } from "./types/transfer-redevelopment.types";
import type { Rental97Result } from "./transfer-reductions/types";

type Rental973Terms = Pick<NonNullable<RedevelopmentBranchDetail["rental973Lthd"]>, "rentalGain" | "nonRentalGain" | "overrideRate" | "baseRate">;
type BranchEcho = { rental973Lthd?: Rental973Terms };

const won = (n: number) => n.toLocaleString("ko-KR");
const pct = (rate: number) => Math.round(rate * 100);

/** 「임대기간 분 양도차익 A × 70% + 그 밖의 양도차익 B × 30%」 — 비임대분이 없으면 앞 항만. */
export function redevRental973Expr(b: BranchEcho): string | undefined {
  const r = b.rental973Lthd;
  if (!r) return undefined;
  return (
    `임대기간 분 양도차익 ${won(r.rentalGain)} × ${pct(r.overrideRate)}%` +
    (r.nonRentalGain > 0 ? ` + 그 밖의 양도차익 ${won(r.nonRentalGain)} × ${pct(r.baseRate)}%` : "")
  );
}

/** 공제율 칸 — 「임대분 70% · 그 밖 30%」. */
export function redevRental973RateText(b: BranchEcho): string | undefined {
  const r = b.rental973Lthd;
  if (!r) return undefined;
  return `임대분 ${pct(r.overrideRate)}%` + (r.nonRentalGain > 0 ? ` · 그 밖 ${pct(r.baseRate)}%` : "");
}

/**
 * 일반 주택 자산 결과의 특례 두 항 — 특례를 **실제로 적용한** 공제액일 때만 싣는다.
 * 미적용(일반 공제액이 큼)·§98의2로 대체·임대분 0원·옛 이력이면 비운다. 두 항의 합이 공제액과 다르면(다른 경로가 공제액을 고침) 산식으로 쓰지 않는다.
 */
export function appliedRental973Echo(detail: Rental97Result | undefined, deduction: number): BranchEcho {
  if (!detail?.isEligible || detail.effectCategory !== "long_term_holding_special") return {};
  if (detail.specialApplied === false || detail.replacedBy982Deduction !== undefined) return {};
  const { overrideRate, baseLthdRate: baseRate, rentalGainApplied: rentalGain, nonRentalGainApplied: nonRentalGain } = detail;
  if (overrideRate === undefined || baseRate === undefined || rentalGain === undefined || nonRentalGain === undefined || rentalGain <= 0) return {};
  if (applyFairMarketRatio(rentalGain, overrideRate) + applyFairMarketRatio(nonRentalGain, baseRate) !== deduction) return {};
  return { rental973Lthd: { rentalGain, nonRentalGain, overrideRate, baseRate } };
}
