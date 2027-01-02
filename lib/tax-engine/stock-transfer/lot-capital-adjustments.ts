/**
 * 분할 매수 모드 — lot별 자본조정(무상증자·형식감자) 전처리 (A-2)
 *
 * 법령:
 *   소득세법 §17②2호 가목 — 자본준비금 자본전입(무상증자) 의제배당 제외 → 양도세 처리(단가 희석)
 *   소득세법 §17②2호 본문 — 잉여금 자본전입(무상증자) 의제배당 → skip(배당소득 도메인)
 *   소득세법 §17②1호 — 자본환급 감자(금전 취득) 의제배당 → skip
 *   소득세법 시행령 §27② — 의제배당 아닌 무상주의 신·구주식 1주당 장부가액(무상주 1주당 환산)
 *   국세청 서면-2019-자본거래-1671 · 서면-2022-자본거래-3177 — 그 무상주의 취득일=원주 취득일·취득가액 0
 *   양도세 집행기준 97-163-10 — 무상감자 시 감자 전 취득가액 전액이 남은 주식의 취득가액
 *
 * 단일 모드(stock-capital-adjustments.ts)는 폼 전역에 적용·표시 전용(총원가 불변 → 차익 무영향).
 * 분할 모드는 **발생일에 남아 있던 주식만** 환산한다 → 매칭(allocateLots)이 매도일 순 커서
 * (`createLotCapitalCursor`)를 전진시키며 반영한다. 그 전에 판 주식의 취득원가는 바뀌지 않는다.
 *
 * 남아 있는 주식의 총취득원가 불변. 보유기간(§104②)은 lot.acquisitionDate 보존으로 원주 통산.
 */

import type { StockTransferInput, AcquisitionLot } from "./types/stock-transfer.types";
import { applyRatio } from "@/lib/tax-engine/tax-utils";

type CapitalAdjustment = NonNullable<StockTransferInput["capitalAdjustments"]>[number];

export interface LotCapitalAdjustmentDetail {
  lotId?: string;
  /** 이월과세 비교 단위인 매수 건의 번호 — 비교표가 조정 뒤 주식수·1주당 금액을 읽는다 */
  carryoverLotIndex?: number;
  /** 매수 건 취득일 (YYYY-MM-DD) — 화면의 매수 건 표시용 */
  acquisitionDate?: string;
  /** 발생일 (YYYY-MM-DD) — 반영한 발생이 없는 매수 건의 행에는 없다 */
  eventDate?: string;
  /** 발생일에 남아 있던 주식수 */
  beforeShares: number;
  afterShares: number;
  /** 남아 있던 주식의 총취득원가 (환산 전후 불변) */
  baseTotalCost: number;
  /** 환산 후 1주당 단가 = floor(baseTotalCost / afterShares) */
  adjustedPerShareCost: number;
  /**
   * §97의2①1호 이월과세 lot의 **증여자** 총취득원가 (남아 있던 주식 몫 · 불변).
   * `donorAcquisitionPrice`가 있는 lot에서만 채워진다 — 매칭이 실제로 쓰는 단가가 이쪽이라
   * 위 `baseTotalCost`(수증 당시 평가액 기준)만 표시하면 화면과 계산이 갈린다.
   */
  donorBaseTotalCost?: number;
  /** 환산 후 증여자 1주당 단가 = floor(donorBaseTotalCost / afterShares) */
  adjustedDonorPerShareCost?: number;
  /** 적용된(skip 아닌) 조정 유형 */
  appliedTypes: CapitalAdjustment["type"][];
  /** skip 사유 (의제배당·발생일≤취득일) */
  skippedReasons: string[];
}

/** 커서가 제자리에서 갱신하는 매수 건 — 잔여 수량을 함께 든다 */
export type CapitalCursorLot = AcquisitionLot & { remaining: number };

export interface LotCapitalCursor {
  /**
   * 매도일까지의 발생(`취득일 < 발생일 ≤ 매도일`)을 **남아 있는 주식에만** 반영한다(매수 건 제자리 갱신).
   * 매도일 오름차순으로 불러야 한다. 이번에 지나간 발생을 돌려준다.
   */
  advance(lots: CapitalCursorLot[], saleDate: Date): CapitalAdjustment[];
  /** echo·경고 — (매수 건 × 반영한 발생) 1행, 반영이 없는 매수 건도 1행 */
  result(): { perLotApplied: LotCapitalAdjustmentDetail[]; warnings: string[] };
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 의제배당 유형 — 배당소득 도메인이라 주식수·단가를 건드리지 않는다 */
const DEEMED_DIVIDEND_REASON: Partial<Record<CapitalAdjustment["type"], string>> = {
  bonus_retained_earnings: "이익잉여금 무상증자 — 의제배당 (소득세법 §17②2호 본문) — 배당소득 도메인 별도 처리",
  reduction_capital_return: "자본환급 무상감자 — 의제배당 (소득세법 §17②1호) — 배당소득 도메인 별도 처리",
};

/**
 * 매수 건 1개(= 기준 건)에 발생 목록을 순서대로 반영한다. 총취득원가 불변 — 1주당 단가는 마지막에 한 번만 절사한다.
 *
 * @param events 발생일 오름차순. 취득일 이전 발생·의제배당 유형은 건너뛴다.
 */
export function applyAdjustmentsToLot<T extends AcquisitionLot>(
  lot: T,
  events: CapitalAdjustment[],
): { lot: T; detail: LotCapitalAdjustmentDetail } {
  const baseTotalCost = lot.shareCount * lot.perShareAcquisitionPrice; // 불변 기준
  let shares = lot.shareCount;
  const appliedTypes: CapitalAdjustment["type"][] = [];

  for (const adj of events) {
    // ★ 경계: 발생일 이후 취득 lot은 이미 증자 후 주식 매입 → 미적용
    if (adj.eventDate.getTime() <= lot.acquisitionDate.getTime()) continue;
    if (adj.type === "bonus_capital_reserve") shares = shares + applyRatio(shares, adj.ratio);
    else if (adj.type === "reduction_proportional") shares = shares + applyRatio(-shares, adj.ratio);
    else continue;
    appliedTypes.push(adj.type);
  }

  const adjustedPerShareCost = shares > 0 ? Math.floor(baseTotalCost / shares) : 0;

  /**
   * §97의2①1호 승계 단가도 **같은 희석**을 받는다.
   *
   * 매칭 3종은 이월과세 lot의 1주당 단가로 `resolveLotAcquisitionPrice`(= `donorAcquisitionPrice`)를
   * 쓴다. 주식수만 늘리고 이 값을 그대로 두면 「희석 후 주식수 × 희석 전 증여자 단가」가 되어
   * 증여자 총취득원가가 배율만큼 어긋난다 — 무상증자는 과소, 형식감자는 과대(불리)로 갈린다.
   * 무상주 환산(소득세법 시행령 §27②)의 「총취득원가 불변」은 승계 원가에도 그대로 적용된다.
   *
   * `donorGiftTaxableValue`·`donorCapitalExpenditure`는 **총액** 필드라 대상이 아니다
   * (`accrueLotCarryoverExpense`가 `matchedShares / lot.shareCount`로 안분한다).
   */
  const donorBaseTotalCost =
    lot.donorAcquisitionPrice !== undefined ? lot.shareCount * lot.donorAcquisitionPrice : undefined;
  const adjustedDonorPerShareCost =
    donorBaseTotalCost !== undefined ? (shares > 0 ? Math.floor(donorBaseTotalCost / shares) : 0) : undefined;

  /**
   * §97의2④ 가업상속 lot의 **피상속인 1주당 취득가액**도 같은 희석을 받는다 — `donorAcquisitionPrice`와 같은 이유다
   * (총액 보존 · ⌊총액 ÷ 희석 후 주식수⌋). 상속개시일 평가액은 lot 자신의 단가(`adjustedPerShareCost`)가 이미 희석되고,
   * 자본적지출은 **총액** 필드라 건드리지 않는다. 계획서 §7.7 L-e.
   */
  const fbInput = lot.familyBusinessInheritance;
  const adjustedFbDecedentPerShare =
    fbInput !== undefined
      ? shares > 0
        ? Number((BigInt(lot.shareCount) * BigInt(fbInput.decedentAcquisitionPricePerShare)) / BigInt(shares))
        : 0
      : undefined;

  const detail: LotCapitalAdjustmentDetail = {
    lotId: lot.id,
    ...(lot.carryoverLotIndex === undefined ? {} : { carryoverLotIndex: lot.carryoverLotIndex }),
    acquisitionDate: formatDate(lot.acquisitionDate),
    beforeShares: lot.shareCount,
    afterShares: shares,
    baseTotalCost,
    adjustedPerShareCost,
    donorBaseTotalCost,
    adjustedDonorPerShareCost,
    appliedTypes,
    skippedReasons: [],
  };
  if (appliedTypes.length === 0) return { lot, detail }; // 무영향 lot — 원본 그대로
  return {
    lot: {
      ...lot,
      shareCount: shares,
      perShareAcquisitionPrice: adjustedPerShareCost,
      ...(adjustedDonorPerShareCost !== undefined ? { donorAcquisitionPrice: adjustedDonorPerShareCost } : {}),
      ...(fbInput !== undefined && adjustedFbDecedentPerShare !== undefined
        ? { familyBusinessInheritance: { ...fbInput, decedentAcquisitionPricePerShare: adjustedFbDecedentPerShare } }
        : {}),
    },
    detail,
  };
}

/**
 * 이동평균 단가 풀용 — 1주당 금액을 잔고의 전후 수량 비율(`from ÷ to`)로 환산한다. 총원가 = 잔고 × 단가가 보존된다.
 * 주식수는 바꾸지 않는다(풀 지분은 가중치가 든다). 건 총액인 피상속인 자본적지출은 1주당 몫이 같은 비율로 바뀌도록 함께 환산한다.
 */
export function scaleLotUnitCosts(lot: AcquisitionLot, from: bigint, to: bigint): AcquisitionLot {
  const scale = (v: number) => Number((BigInt(v) * from) / to);
  const fb = lot.familyBusinessInheritance;
  return {
    ...lot,
    perShareAcquisitionPrice: scale(lot.perShareAcquisitionPrice),
    ...(lot.donorAcquisitionPrice !== undefined ? { donorAcquisitionPrice: scale(lot.donorAcquisitionPrice) } : {}),
    ...(fb !== undefined
      ? {
          familyBusinessInheritance: {
            ...fb,
            decedentAcquisitionPricePerShare: scale(fb.decedentAcquisitionPricePerShare),
            ...(fb.decedentCapitalExpenditure !== undefined
              ? { decedentCapitalExpenditure: scale(fb.decedentCapitalExpenditure) }
              : {}),
          },
        }
      : {}),
  };
}

/**
 * 남아 있는 주식만의 기준 건 — 직전 반영 뒤에 판 수량이 있을 때 다시 잡는다.
 * 건 총액 항목(자본적지출)은 남은 몫만 가져간다. 증여세는 매도 가액에 비례하므로 그대로다.
 */
function rebaseToRemaining<T extends CapitalCursorLot>(lot: T): T {
  const share = (total: number) => Number((BigInt(total) * BigInt(lot.remaining)) / BigInt(lot.shareCount));
  const fb = lot.familyBusinessInheritance;
  return {
    ...lot,
    shareCount: lot.remaining,
    ...(lot.donorCapitalExpenditure !== undefined
      ? { donorCapitalExpenditure: share(lot.donorCapitalExpenditure) }
      : {}),
    ...(fb?.decedentCapitalExpenditure !== undefined
      ? { familyBusinessInheritance: { ...fb, decedentCapitalExpenditure: share(fb.decedentCapitalExpenditure) } }
      : {}),
  };
}

/** 매도일 순 자본조정 커서 — 계산 1회에 1개 (상태를 가진다) */
export function createLotCapitalCursor(adjustments: CapitalAdjustment[]): LotCapitalCursor {
  const sorted = [...adjustments].sort((a, b) => a.eventDate.getTime() - b.eventDate.getTime());
  let next = 0;
  let registered: CapitalCursorLot[] = [];
  /** 매수 건별 기준 건 + 기준 건 이후 발생 */
  const bases = new Map<CapitalCursorLot, { base: CapitalCursorLot; events: CapitalAdjustment[] }>();
  const rows = new Map<CapitalCursorLot, LotCapitalAdjustmentDetail[]>();
  const skipped = new Map<CapitalCursorLot, string[]>();
  const warnings: string[] = [];
  const skip = (lot: CapitalCursorLot, reason: string) => {
    const list = skipped.get(lot);
    if (list) list.push(reason);
    else skipped.set(lot, [reason]);
  };

  function apply(lot: CapitalCursorLot, event: CapitalAdjustment): void {
    if (event.eventDate.getTime() <= lot.acquisitionDate.getTime()) {
      skip(lot, `${formatDate(event.eventDate)}: 발생일 ≤ 매수 lot 취득일 — 종전 보유자에게만 영향 (미적용)`);
      return;
    }
    if (lot.remaining <= 0) return; // 발생일 전에 다 판 매수 건
    const deemed = DEEMED_DIVIDEND_REASON[event.type];
    if (deemed) {
      const reason = `${formatDate(event.eventDate)}: ${deemed}`;
      skip(lot, reason);
      warnings.push(reason);
      return;
    }
    let state = bases.get(lot);
    if (!state || lot.remaining < lot.shareCount) state = { base: rebaseToRemaining(lot), events: [] };
    const before = lot.remaining;
    state.events.push(event);
    bases.set(lot, state);
    const { lot: adjusted, detail } = applyAdjustmentsToLot(state.base, state.events);
    Object.assign(lot, adjusted, { remaining: adjusted.shareCount });
    if (adjusted.shareCount <= 0) {
      warnings.push(`매수 #${registered.indexOf(lot) + 1} 자본조정 후 주식수 ${adjusted.shareCount}주 — 비율을 확인하세요.`);
    }
    const row: LotCapitalAdjustmentDetail = {
      ...detail,
      eventDate: formatDate(event.eventDate),
      beforeShares: before,
      appliedTypes: [event.type],
    };
    const own = rows.get(lot);
    if (own) own.push(row);
    else rows.set(lot, [row]);
  }

  return {
    advance(lots, saleDate) {
      if (registered.length === 0) registered = [...lots];
      const passed: CapitalAdjustment[] = [];
      while (next < sorted.length && sorted[next].eventDate.getTime() <= saleDate.getTime()) {
        const event = sorted[next];
        for (const lot of lots) apply(lot, event);
        passed.push(event);
        next += 1;
      }
      return passed;
    },
    result() {
      const late = registered.length === 0 ? [] : sorted.slice(next);
      const perLotApplied = registered.flatMap((lot) => {
        const reasons = skipped.get(lot) ?? [];
        const own = rows.get(lot);
        if (own) return own.map((row, i) => (i === 0 ? { ...row, skippedReasons: reasons } : row));
        return [{ ...applyAdjustmentsToLot(lot, []).detail, skippedReasons: reasons }];
      });
      return {
        perLotApplied,
        warnings: [
          ...warnings,
          ...late.map(
            (e) => `${formatDate(e.eventDate)}: 마지막 매도일 뒤에 발생한 자본조정 — 이 양도의 취득가액에 반영하지 않았습니다`,
          ),
        ],
      };
    },
  };
}
