/**
 * lot 매칭 3종(개별법·선입선출·이동평균) 공용 타입·helper
 *
 * `lot-allocation.ts`에서 옮겼다(800줄 정책 — 순수 이동).
 */

import type { AcquisitionLot, MatchedSubLot } from "./types/stock-transfer.types";
import {
  STOCK_SHORT_TERM_RATE,
  STOCK_NON_MAJOR_SME_RATE,
  STOCK_NON_MAJOR_NON_SME_RATE,
} from "@/lib/tax-engine/legal-codes/stock";
import { STOCK_MAJOR_PROGRESSIVE_BRACKETS } from "./stock-rate-tables";
import { resolveMajorStockFlatRate } from "./stock-major-rate-era";
import { accrueLotCarryoverExpense } from "./stock-carryover";
import { isLotCarryoverApplicable } from "./stock-carryover";

/**
 * §97의2①2호·3호 누적기 — 매칭 3종이 공유한다.
 * sub-lot이 만들어지는 **모든 지점**에서 한 번씩 호출되어야 한다(한 곳이라도 빠지면
 * 그 산정방법에서만 조용히 산입이 사라진다).
 */
export interface CarryoverExpenseAcc {
  capex: number;
  giftTax: number;
}

export interface RemainingAcqLot extends AcquisitionLot {
  /** 차감 가능 잔여 수량 (FIFO/avg 매칭 시 변동) */
  remaining: number;
}

/**
 * lot별 §104② 보유기간 기산일 — 매도 행마다 그 매도일로 구한다.
 * - purchase · gift: 취득일(수증일)
 * - inheritance: 피상속인 취득일 · merger_split: 종전 주식 취득일 (없으면 취득일 — 필수는 ⑧·⑫가 본다)
 * - carryover_gift: §97의2①이 이 매도에 걸릴 때만 증여자 취득일(§104②2호). 연혁·1년·관계 요건은
 *   취득단가가 쓰는 판정(`isLotCarryoverApplicable`)과 같다 — 한 증여 건이 1년 안팎의 두 매도에 걸치면 행마다 갈린다
 */
export function resolveLotStartDate(lot: AcquisitionLot, saleDate: Date): Date {
  switch (lot.acquisitionCause) {
    case "inheritance":
      return lot.decedentAcquisitionDate ?? lot.acquisitionDate;
    case "merger_split":
      return lot.preMergerAcquisitionDate ?? lot.acquisitionDate;
    case "carryover_gift":
      return lot.donorAcquisitionDate && isLotCarryoverApplicable(lot, saleDate)
        ? lot.donorAcquisitionDate
        : lot.acquisitionDate;
    default:
      return lot.acquisitionDate;
  }
}

/**
 * sub-lot 차익에 세율 적용 (taxBase 안분 시점 적용).
 * 본 함수는 lot-allocation.ts 내부에서 perLotGain 기반 미리 계산.
 * 실제 메인 엔진에서 sub-lot taxBase 안분 후 다시 계산해야 정확 — 본 echo는 참조용.
 *
 * @param perLotGain 양수 또는 음수 (양도손실 시 음수)
 * @param isShortTerm 1년 미만 보유(§104② 초일 산입 — `isHeldUnderOneYear`)
 * @param taxCategory 비대주주는 단일 세율
 * @param isMajorAndNonSME 대주주+비SME 게이트
 * @param isSME 중소기업 (비대주주 분기에서 단일 세율 결정용)
 * @param saleDate 대주주 연혁 단일세율(ST-10) 판정용 양도일
 */
export function applySubLotRate(
  perLotGain: number,
  isShortTerm: boolean,
  isMajorAndNonSME: boolean,
  isSME: boolean,
  saleDate: Date,
): { appliedRate: number; subLotTax: number } {
  if (perLotGain <= 0) {
    // 양도손실 sub-lot — 세율 적용 안 함 (taxBase 안분 시 0)
    return { appliedRate: 0, subLotTax: 0 };
  }
  if (isMajorAndNonSME) {
    // 대주주 + 비SME
    if (isShortTerm) {
      // §104①11호 가목 1) 단기 30%
      return {
        appliedRate: STOCK_SHORT_TERM_RATE,
        subLotTax: Math.floor(perLotGain * STOCK_SHORT_TERM_RATE),
      };
    }
    const flat = resolveMajorStockFlatRate(saleDate, isSME, false);
    if (flat) return { appliedRate: flat.rate, subLotTax: Math.floor(perLotGain * flat.rate) };
    // §104①11호 가목 2) 누진 — perLotGain 기반 미리 계산 (taxBase 안분 후 메인 엔진에서 정확 계산)
    const { rate, tax } = applyProgressive(perLotGain);
    return { appliedRate: rate, subLotTax: tax };
  }
  // 비대주주 — 단일 세율 (sub-lot별 분기 의미 없음, 결과 검산용)
  const rate = isSME ? STOCK_NON_MAJOR_SME_RATE : STOCK_NON_MAJOR_NON_SME_RATE;
  return { appliedRate: rate, subLotTax: Math.floor(perLotGain * rate) };
}

function applyProgressive(amount: number): { rate: number; tax: number; deduction: number } {
  for (const bracket of STOCK_MAJOR_PROGRESSIVE_BRACKETS) {
    if (bracket.max === undefined || amount <= bracket.max) {
      const tax = Math.floor(amount * bracket.rate - bracket.deduction);
      return { rate: bracket.rate, tax: Math.max(0, tax), deduction: bracket.deduction };
    }
  }
  // unreachable
  return { rate: 0, tax: 0, deduction: 0 };
}

/** 매도 수량을 다 배정하지 못했을 때의 경고 — 매칭 3종이 같은 문구를 쓴다. */
export function shortfallWarning(remainingSaleShares: number): string {
  return `매도 lot 수량 매칭 부족: 잔여 ${remainingSaleShares}주`;
}

/**
 * 매도일 이후 취득한 lot을 그 매도의 원가로 쓰려 할 때의 경고 — 매칭 3종 공통.
 *
 * 「매도일 현재 보유하지 않은 주식」을 취득원가로 삼는 산정방법은 없다(명문은 부재하나
 * 형제 경로가 이미 같은 규칙을 갖고 있다 — 부동산 `transfer-tax-validate-asset.ts`,
 * 주식 단건 `stock-transfer-tax-validate.ts`). 방치하면 보유일수가 음수가 되고
 * `isShortTerm`이 참이 되어 세율까지 갈린다.
 *
 * ⚠️ 엔진은 **차단하지 않는다** — 자본조정(무상증자)의 정당한 수량 불일치와 충돌한다.
 *    차단은 ⑧·⑫가 함께 쓰는 `checkHeldShares`(보유 수량·배정 날짜)가 맡는다.
 */
export function futureLotWarning(lotId: string | undefined, saleDate: Date): string {
  return `매도일(${saleDate.toISOString().slice(0, 10)}) 이후 취득한 매수 lot(${lotId ?? "?"})은 그 매도의 취득원가가 될 수 없습니다 — 매칭에서 제외했습니다.`;
}

/** 이월과세 비교 단위인 매수 건에서 온 행이면 그 번호를 싣는다(비교표의 건별 세율·주식수) */
export const carryoverLotEcho = (lot: AcquisitionLot): { carryoverLotIndex?: number } =>
  lot.carryoverLotIndex === undefined ? {} : { carryoverLotIndex: lot.carryoverLotIndex };

/** ①2호·①3호를 누적기에 더하고, 이월과세가 걸린 행이면 그 행의 금액을 돌려준다 — sub-lot 생성 지점마다 호출한다. */
export function accrue(
  acc: CarryoverExpenseAcc,
  lot: AcquisitionLot,
  matchedShares: number,
  saleDate: Date,
): Pick<MatchedSubLot, "carryoverExpense"> {
  const { capex, giftTax } = accrueLotCarryoverExpense(lot, matchedShares, saleDate);
  acc.capex += capex;
  acc.giftTax += giftTax;
  return isLotCarryoverApplicable(lot, saleDate) ? { carryoverExpense: { donorCapex: capex, giftTax } } : {};
}
