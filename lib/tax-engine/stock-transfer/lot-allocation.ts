/**
 * 주식 양도세 분할 매수·분할 양도 lot 매칭 엔진
 *
 * 법령 근거:
 *  - 소득세법 §104② — 보유기간 기산점 (lot별 cause 분기)
 *    1호: 상속 → 피상속인 취득일
 *    2호: §97의2① 이월과세 → 증여자 취득일 (`carryover_gift`).
 *         **2025.1.1. 이후 증여분부터** — 법률 제20615호로 §94①3호 주식등이 ①에 포섭됐다.
 *         단순 증여(`gift`)는 §97의2① 미해당이므로 수증일 = lot.acquisitionDate
 *    3호: 합병·분할 → 종전 주식 취득일
 *  - 소득세법 §104①11호 가목 1)·2) — 단기 30% / 누진 (대주주 + 비SME)
 *  - 소령 §163⑨ — 상속/증여 lot의 평가가액 (사용자 직접 입력)
 *
 * 산정방법 (KoreanLaw 검색 NOT_FOUND — 양도세 명문 부재):
 *  - 시행령 §162의2는 지하수개발권 조문 (FIFO와 무관)
 *  - 동일종목 분할매수의 취득가 산정 방법은 양도세 명문 규정 없음 — 납세자 입증책임
 *  - "이동평균법" 표준 정의: 법인세법 시행령 §74①1마(참조 — 법인 재고자산 평가,
 *    개인 양도세 직접 근거 아님). "취득할 때마다 장부시재금액÷장부시재수량 평균단가".
 *  - 본 모듈은 사용자 선택 3종 지원:
 *    1. specific (개별법) — 매도 lot당 매수 lot 명시 매칭 (입증 가능 시)
 *    2. fifo (선입선출법) — lot.acquisitionDate ASC 순차 차감
 *    3. moving_avg (이동평균법) — 각 매도 시점까지 취득분으로 평균단가 재계산 [B-3].
 *       단가는 매도 시점별 이동평균, 보유기간(§104②)은 FIFO lot startDate (하이브리드).
 *
 * 본 모듈은 helpers.ts의 calcHoldingPeriod()를 사용하지 않고 lot별 §104② 기산점을 자체 계산.
 * (single 모드는 stock-transfer-tax.ts에서 기존 calcHoldingPeriod() 사용 유지)
 */

import { differenceInDays } from "../utc-date";
import type {
  AcquisitionLot,
  TransferLot,
  SpecificMatching,
  MatchedSubLot,
  LotMatchingDetail,
} from "./types/stock-transfer.types";
import { isHeldUnderOneYear } from "./stock-transfer-helpers";
import { isStockCarryoverEra } from "../data/carryover-scope-era";
import { isCarryoverRelationExcluded } from "../carryover-donor-death";
import {
  addClause1,
  buildClause1Summary,
  newClause1Acc,
  resolveSubLotBuyPrice,
  subLotEcho,
  type Clause1Acc,
  type PreDeemedLotClause1Ctx,
} from "./stock-pre-deemed-lot-clause1";
import {
  FB_MOVING_AVG_NOTICE,
  addFb,
  buildFbSummary,
  fbSubLotCost,
  newFbAcc,
  type FbAcc,
} from "./stock-family-business-lot";
import {
  accrue,
  applySubLotRate,
  carryoverLotEcho,
  futureLotWarning,
  shortfallWarning,
  type CarryoverExpenseAcc,
  type RemainingAcqLot,
} from "./lot-allocation-common";
import { createSaleLedger } from "./lot-sale-amount";
import { matchMovingAvg } from "./lot-allocation-moving-avg";
import type { LotCapitalCursor } from "./lot-capital-adjustments";

// ============================================================
// §104② lot별 기산점 결정
// ============================================================

/**
 * lot별 §104② 보유기간 기산일.
 * - purchase: lot.acquisitionDate
 * - inheritance: lot.decedentAcquisitionDate ?? lot.acquisitionDate (fallback은 validate에서 차단되어야 함)
 * - gift: lot.acquisitionDate (수증일 — §97의2① **미해당 선언**)
 * - carryover_gift: lot.donorAcquisitionDate (§104②2) — **2025.1.1. 이후 증여 + 1년 이내 양도**만
 * - merger_split: lot.preMergerAcquisitionDate ?? lot.acquisitionDate
 *
 * ⚠️ **1년 요건(§97의2① 괄호)은 여기서 판정하지 않는다.** lot 기산일은 매도 매칭 **전에**
 * 확정되므로 양도일이 정해지지 않았고, 하나의 매수 lot이 여러 매도 lot에 걸릴 수도 있다.
 * 생략해도 **세율 결과는 같다** — 「증여 후 1년 초과」면 수증일 기산으로도 이미 1년 이상이라
 * §104①11호가목**2)**이고, 증여자 취득일로 소급해도 역시 가목2)다. 요건을 넘든 못 넘든
 * 귀결이 같으므로 세율 축에서는 무해하다(단건 경로 `calcHoldingPeriod`는 양도일을 알므로 판정한다).
 * 필요경비 축은 실제로 갈리므로 `resolveLotAcquisitionPrice`가 `saleDate`를 받아 판정한다.
 *
 * 🔑 **관계 요건(ⓔ)은 여기서 판정한다**. 직계존비속 사망 괄호의 기준일은 **양도일**이라(2025.12.23. 개정 부칙 제7조)
 * `transferDate`를 받는다 — 분할 매도는 한 과세기간 안이므로(`stock-split-sale-period-gate`) 가장 이른 매도일로 충분하다.
 * 종전에는 연혁 게이트만 보고 배우자 사별·직계존비속 사망·관계 부적격을 흘려보내
 * **소급 기산이 그대로 적용**됐다(P-9 — 단건 경로에서 고친 P-6과 같은 결함).
 */
export function resolveLotStartDate(lot: AcquisitionLot, transferDate: Date): Date {
  switch (lot.acquisitionCause) {
    case "inheritance":
      return lot.decedentAcquisitionDate ?? lot.acquisitionDate;
    case "merger_split":
      return lot.preMergerAcquisitionDate ?? lot.acquisitionDate;
    case "carryover_gift":
      // §104②2 — 증여자 취득일. 게이트: 증여일 ≥ 2025-01-01 (부칙 법률 제20615호 §8) + 관계 요건.
      return lot.donorAcquisitionDate &&
        isStockCarryoverEra(lot.acquisitionDate) &&
        !isCarryoverRelationExcluded(lot.donorRelation, lot.donorDeceased, transferDate)
        ? lot.donorAcquisitionDate
        : lot.acquisitionDate;
    case "gift":
    case "purchase":
    default:
      return lot.acquisitionDate;
  }
}

// ============================================================
// allocateLots — 산정방법별 매칭 엔진
// ============================================================

type AllocationMethod = "specific" | "fifo" | "moving_avg";

/**
 * 메인 진입점.
 * @param acquisitionLots 매수 lot 배열
 * @param transferLots 매도 lot 배열
 * @param method 산정방법
 * @param isMajorAndNonSME 단기 30% 게이트 (대주주 + 비SME)
 * @param isSME 중소기업 여부 (비대주주 분기 세율 결정)
 * @param specificMatchings 개별법 매칭 (specific 모드만)
 * @param preDeemedClause1 의제취득일 전 매수 lot ① 비교 ctx — 있으면 sub-lot 마다 max(①, ②)
 *   (영 §176의2④1호 · `stock-pre-deemed-lot-clause1.ts`). 없으면 종전 동작 그대로다.
 * @param capital 자본조정 커서 — 각 매도를 매칭하기 직전에 발생일까지 전진시킨다(남은 주식만 환산).
 *   있으면 개별법 배정 수량·매도 수량은 **그 매도 시점의 주식수**다.
 */
export function allocateLots(
  acquisitionLots: AcquisitionLot[],
  transferLots: TransferLot[],
  method: AllocationMethod,
  isMajorAndNonSME: boolean,
  isSME: boolean,
  specificMatchings?: SpecificMatching[],
  preDeemedClause1?: PreDeemedLotClause1Ctx,
  capital?: LotCapitalCursor,
): LotMatchingDetail {
  const warnings: string[] = [];
  const carryover: CarryoverExpenseAcc = { capex: 0, giftTax: 0 };
  const clause1Acc = preDeemedClause1 ? newClause1Acc(method === "moving_avg") : undefined;
  /** §97의2④ 가업상속 lot 배정 요약 — 활성 가업 lot이 없으면 비어 있다 */
  const fbAcc = newFbAcc(method === "moving_avg");

  // 분모 0 가드 (validate에서 차단되어야 하지만 방어 코드)
  const totalBuyShares = acquisitionLots.reduce((s, l) => s + l.shareCount, 0);
  if (totalBuyShares === 0 || transferLots.length === 0) {
    return {
      method,
      matched: [],
      totalTransferPrice: 0,
      totalAcquisitionPrice: 0,
      totalGain: 0,
      shortTermGain: 0,
      longTermGain: 0,
      carryoverDonorCapex: 0,
      carryoverGiftTaxApportioned: 0,
      warnings: ["매수 lot 또는 매도 lot이 비어 있습니다"],
    };
  }

  // 매수 lot에 §104② 기산일 + 잔여 수량 부착 — 관계 요건 기준일 = 가장 이른 매도일(같은 과세기간)
  const earliestSaleDate = transferLots.reduce(
    (min, t) => (t.transferDate < min ? t.transferDate : min),
    transferLots[0].transferDate,
  );
  const remainingAcqLots: RemainingAcqLot[] = acquisitionLots.map((lot) => ({
    ...lot,
    remaining: lot.shareCount,
    startDate: resolveLotStartDate(lot, earliestSaleDate),
  }));

  let matched: MatchedSubLot[] = [];
  // [B-3] moving_avg는 매도 시점별 이동평균 → matchMovingAvg가 echo용 최종 잔고 평균을 반환
  let weightedAvgPerShare: number | undefined;

  if (method === "specific") {
    if (!specificMatchings || specificMatchings.length === 0) {
      warnings.push("지정 매칭 방식인데 매칭이 비어 있습니다");
      return {
        method, matched: [], totalTransferPrice: 0, totalAcquisitionPrice: 0,
        totalGain: 0, shortTermGain: 0, longTermGain: 0,
        carryoverDonorCapex: 0, carryoverGiftTaxApportioned: 0, warnings,
      };
    }
    matched = matchSpecific(remainingAcqLots, transferLots, specificMatchings, isMajorAndNonSME, isSME, warnings, carryover, preDeemedClause1, clause1Acc, fbAcc, capital);
  } else if (method === "moving_avg") {
    // [B-3] 진정 이동평균법 — 단가는 매도 시점 이동평균, 보유기간은 FIFO lot startDate
    const r = matchMovingAvg(remainingAcqLots, transferLots, isMajorAndNonSME, isSME, warnings, carryover, preDeemedClause1, clause1Acc, fbAcc, capital);
    matched = r.matched;
    weightedAvgPerShare = r.finalMovingAvgPrice;
  } else {
    // fifo — lot.acquisitionDate ASC + 매도일 ASC FIFO 매칭 (lot 단가)
    matched = matchFifo(remainingAcqLots, transferLots, isMajorAndNonSME, isSME, warnings, carryover, preDeemedClause1, clause1Acc, fbAcc, capital);
  }

  // 합계 산출
  const totalTransferPrice = matched.reduce((s, m) => s + (m.saleAmount ?? m.saleShares * m.perShareSalePrice), 0);
  // 가업 lot sub-lot은 취득원가 **총액**(`buyCost`)이 정본이다 — 1주당으로 나누면 항별 절사가 사라진다.
  const totalAcquisitionPrice = matched.reduce((s, m) => s + (m.buyCost ?? m.buyShares * m.perShareBuyPrice), 0);
  const totalGain = totalTransferPrice - totalAcquisitionPrice;
  const shortTermGain = matched.filter((m) => m.isShortTerm).reduce((s, m) => s + m.perLotGain, 0);
  const longTermGain = matched.filter((m) => !m.isShortTerm).reduce((s, m) => s + m.perLotGain, 0);

  // ① 비교 집계 — 의제 lot(② 표지)이 하나라도 있을 때만
  const preDeemedClause1Summary =
    preDeemedClause1 && clause1Acc && remainingAcqLots.some((l) => l.preDeemedClause2PerShare !== undefined)
      ? buildClause1Summary(preDeemedClause1, clause1Acc, matched)
      : undefined;

  const familyBusinessSummary = buildFbSummary(fbAcc);
  if (familyBusinessSummary && method === "moving_avg") warnings.push(FB_MOVING_AVG_NOTICE);

  return {
    method,
    matched,
    totalTransferPrice,
    totalAcquisitionPrice,
    totalGain,
    shortTermGain,
    longTermGain,
    weightedAvgPerShare,
    carryoverDonorCapex: carryover.capex,
    carryoverGiftTaxApportioned: carryover.giftTax,
    ...(preDeemedClause1Summary ? { preDeemedClause1Summary } : {}),
    ...(familyBusinessSummary ? { familyBusinessSummary } : {}),
    warnings,
  };
}

// ============================================================
// specific 매칭
// ============================================================

function matchSpecific(
  acqLots: RemainingAcqLot[],
  trnLots: TransferLot[],
  matchings: SpecificMatching[],
  isMajorAndNonSME: boolean,
  isSME: boolean,
  warnings: string[],
  carryover: CarryoverExpenseAcc,
  ctx: PreDeemedLotClause1Ctx | undefined,
  clause1Acc: Clause1Acc | undefined,
  fbAcc: FbAcc,
  capital: LotCapitalCursor | undefined,
): MatchedSubLot[] {
  /** 매도일 순으로 처리하고, 출력은 배정 입력 순서로 되돌린다 */
  const done: { index: number; sub: MatchedSubLot }[] = [];
  const acqById = new Map(acqLots.map((l) => [l.id ?? "", l]));
  const trnById = new Map(trnLots.map((l) => [l.id ?? "", l]));
  /** 매도 lot별 실제 배정 수량 — 루프 종료 후 매도 수량과 대조한다 */
  const allocatedByTrn = new Map<string, number>();
  const takeSale = createSaleLedger();

  const saleTime = (m: SpecificMatching) =>
    trnById.get(m.transferLotId)?.transferDate.getTime() ?? Number.MAX_SAFE_INTEGER;
  const inSaleOrder = matchings.map((m, index) => ({ m, index })).sort((a, b) => saleTime(a.m) - saleTime(b.m));

  for (const { m, index } of inSaleOrder) {
    const acq = acqById.get(m.acquisitionLotId);
    const trn = trnById.get(m.transferLotId);
    if (!acq || !trn) {
      warnings.push(`매칭 참조 누락: trn=${m.transferLotId}, acq=${m.acquisitionLotId}`);
      continue;
    }
    if (m.shareCount <= 0) continue;
    capital?.advance(acqLots, trn.transferDate);
    if (m.shareCount > acq.remaining) {
      warnings.push(`매칭 수량(${m.shareCount}) > 매수 lot 잔여(${acq.remaining})`);
      continue;
    }
    if (acq.acquisitionDate.getTime() > trn.transferDate.getTime()) {
      warnings.push(futureLotWarning(acq.id, trn.transferDate));
      continue;
    }
    acq.remaining -= m.shareCount;
    allocatedByTrn.set(trn.id ?? "", (allocatedByTrn.get(trn.id ?? "") ?? 0) + m.shareCount);
    const holdingDays = differenceInDays(trn.transferDate, acq.startDate);
    const isShortTerm = isHeldUnderOneYear(acq.startDate, trn.transferDate);
    // §97의2①1호 — 이월과세 lot이면 증여자 취득단가로 승계한다(1년 요건은 **매도 시점** 기준).
    // 의제취득일 전 매수 lot 이면 max(① 의제일 현재, ② 실가+물가) (영 §176의2④ — 이월과세 seam 위)
    const sp = resolveSubLotBuyPrice(acq, trn, ctx);
    const fbc = fbSubLotCost(acq, m.shareCount, trn.transferDate); // §97의2④ 가업 lot — 총액 정본
    if (fbc) addFb(fbAcc, acq, m.shareCount, fbc);
    const perShareBuyPrice = fbc ? fbc.perShare : sp.perShare;
    addClause1(clause1Acc, sp, m.shareCount);
    accrue(carryover, acq, m.shareCount, trn.transferDate); // ①2호·①3호
    const sale = takeSale(trn, m.shareCount);
    const perLotGain = sale.amount - (fbc ? fbc.buyCost : perShareBuyPrice * m.shareCount);
    const { appliedRate, subLotTax } = applySubLotRate(perLotGain, isShortTerm, isMajorAndNonSME, isSME, trn.transferDate);
    done.push({ index, sub: {
      saleDate: trn.transferDate,
      saleShares: m.shareCount,
      ...sale.echo,
      acquisitionDate: acq.startDate,
      buyShares: m.shareCount,
      perShareBuyPrice,
      ...(fbc ? { buyCost: fbc.buyCost } : {}),
      holdingDays,
      isShortTerm,
      perLotGain,
      appliedRate,
      subLotTax,
      ...subLotEcho(acq, trn, sp),
      ...carryoverLotEcho(acq),
    } });
  }

  /**
   * 매도 lot별 배정 합계 = 매도 수량 대조 — `matchFifo`·`matchMovingAvg`에는 있고
   * 여기만 없었다. 부족분은 그만큼 **양도가액이 조용히 깎이므로**(총계가 matched에서
   * 나온다) 반드시 드러나야 한다. 소득세법 §96①(양도가액 = 실지거래가액)·§100①.
   */
  for (const trn of trnLots) {
    const allocated = allocatedByTrn.get(trn.id ?? "") ?? 0;
    if (allocated < trn.shareCount) {
      warnings.push(shortfallWarning(trn.shareCount - allocated));
    }
  }
  return done.sort((a, b) => a.index - b.index).map((d) => d.sub);
}

// ============================================================
// fifo / moving_avg 매칭
// ============================================================

function matchFifo(
  acqLots: RemainingAcqLot[],
  trnLots: TransferLot[],
  isMajorAndNonSME: boolean,
  isSME: boolean,
  warnings: string[],
  carryover: CarryoverExpenseAcc,
  ctx: PreDeemedLotClause1Ctx | undefined,
  clause1Acc: Clause1Acc | undefined,
  fbAcc: FbAcc,
  capital: LotCapitalCursor | undefined,
): MatchedSubLot[] {
  // lot.acquisitionDate ASC (실제 매수일 — §104② 기산일 아님)
  const sortedAcq = [...acqLots].sort(
    (a, b) => a.acquisitionDate.getTime() - b.acquisitionDate.getTime(),
  );
  const sortedTrn = [...trnLots].sort((a, b) => a.transferDate.getTime() - b.transferDate.getTime());

  const matched: MatchedSubLot[] = [];
  const takeSale = createSaleLedger();
  let acqIdx = 0;

  for (const trn of sortedTrn) {
    capital?.advance(acqLots, trn.transferDate);
    let remainingSaleShares = trn.shareCount;
    while (remainingSaleShares > 0 && acqIdx < sortedAcq.length) {
      const acq = sortedAcq[acqIdx];
      if (acq.remaining <= 0) {
        acqIdx += 1;
        continue;
      }
      // sortedAcq는 취득일 ASC — 여기서 걸리면 이후 lot도 전부 이 매도보다 나중이다.
      if (acq.acquisitionDate.getTime() > trn.transferDate.getTime()) {
        warnings.push(futureLotWarning(acq.id, trn.transferDate));
        break;
      }
      const matchedShares = Math.min(remainingSaleShares, acq.remaining);
      acq.remaining -= matchedShares;
      remainingSaleShares -= matchedShares;

      const holdingDays = differenceInDays(trn.transferDate, acq.startDate);
      const isShortTerm = isHeldUnderOneYear(acq.startDate, trn.transferDate);
      // §97의2①1호 — 이월과세 lot 승계(1년 요건은 **매도 시점** 기준)
      const sp = resolveSubLotBuyPrice(acq, trn, ctx); // 의제 lot — max(①, ②)
      const fbc = fbSubLotCost(acq, matchedShares, trn.transferDate); // §97의2④ 가업 lot — 총액 정본
      if (fbc) addFb(fbAcc, acq, matchedShares, fbc);
      const perShareBuyPrice = fbc ? fbc.perShare : sp.perShare;
      addClause1(clause1Acc, sp, matchedShares);
      accrue(carryover, acq, matchedShares, trn.transferDate); // ①2호·①3호
      const sale = takeSale(trn, matchedShares);
      const perLotGain = sale.amount - (fbc ? fbc.buyCost : perShareBuyPrice * matchedShares);
      const { appliedRate, subLotTax } = applySubLotRate(
        perLotGain,
        isShortTerm,
        isMajorAndNonSME,
        isSME,
        trn.transferDate,
      );
      matched.push({
        saleDate: trn.transferDate,
        saleShares: matchedShares,
        ...sale.echo,
        acquisitionDate: acq.startDate,
        buyShares: matchedShares,
        perShareBuyPrice,
        ...(fbc ? { buyCost: fbc.buyCost } : {}),
        holdingDays,
        isShortTerm,
        perLotGain,
        appliedRate,
        subLotTax,
        ...subLotEcho(acq, trn, sp),
      ...carryoverLotEcho(acq),
      });
      if (acq.remaining === 0) acqIdx += 1;
    }
    if (remainingSaleShares > 0) {
      warnings.push(shortfallWarning(remainingSaleShares));
    }
  }
  return matched;
}
