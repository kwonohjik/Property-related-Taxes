/**
 * 상속인별 배부 — 영리법인 행(§3의2②) + 배부 합 보존(잔액 흡수·영리법인 유증 상한).
 * inheritance-allocation.ts에서 분리 (File Size Policy, 2026-11-30).
 *
 * 영리법인 행은 두 몫을 따로 담는다 (계획서 docs/00-pm/inheritance-corporate-bequest-exemption.plan.md Q-3):
 *   - 사전증여분(유증이 없는 영리법인): 배부에서 빠지고(distributableTax·분모에서 차감) 공제 = Min(증여세, 한도) (corporate-exemption-step).
 *   - 사전증여분(유증도 받은 영리법인): 수유자라 상증령 §3①2호의 차감 대상(「수유자가 아닌 자에게 증여한 재산」)이 아니다 — 배부에 남긴다
 *     (사용자 결정 2026-12-28 Q-3, 종전 분리 계산을 대신함). 그 몫의 산출세액에서 §28② 후단 한도로 증여세액을 공제하고, 남는 금액은
 *     다른 사람에게 옮기지 않는다: §3의2①이 영리법인을 납부의무자에서 빼고 나머지 사람은 「각자」 비율만큼만 납부한다. 구 §3① 회신
 *     (서일46014-11596·재재산-171)도 영리법인이 「받았거나 받을 재산」 비율의 세액 전부를 면제세액으로 봤다. 현행법의 직접 해석례는
 *     찾지 못했다(확인 필요 고지). 부표 5 ⑤·주주 지분상당액에는 넣지 않는다(④ = 유증 재산).
 *   - 유증분: 수유자와 같은 간접배부·산출세액 배부에 참여한다. 그 산출세액상당액이 곧 §3의2① 면제세액이다
 *     (별지 9호 부표 5 작성방법 3: ⑤ = ④를 기준으로 상증령 §3①에 따른 비율에 따라 계산된 세액).
 *     영리법인은 §3의2① 납부의무가 없으므로 finalTax 0·신고세액공제 0.
 *
 * Pure Engine.
 */

import type { HeirTaxBreakdown } from "./types/inheritance-gift.types";
import type { CategoryBreakdown } from "./inheritance-asset-category";

/** BigInt 안분 round-half-up (PDF 책 1864 안분식은 소수점 round 적용). */
export function bigIntRoundDiv(numer: bigint, denom: bigint): number {
  if (denom === 0n) return 0;
  const q = numer / denom;
  const r = numer - q * denom;
  return r * 2n >= denom ? Number(q) + 1 : Number(q);
}

/**
 * §28② 후단 상속인별 증여세액공제 한도 (⑫b) — 배부표·흡수자 재계산·요약 §28이 함께 쓴다.
 *   한도 = round-half-up(((배부대상 산출세액 × 과세표준상당액 / 분모) + 할증) × 일반 증여 과세표준 / 과세표준상당액)
 * ⑪(산출세액 배부)을 반올림 전 유리수로 두고 한 번만 반올림한다. 반올림한 ⑪로 다시 반올림하면 1원 어긋난다
 * (집행기준 28-20의4-2 사례: 9,500,000 × 7천만 / 9,500만 = 7,000,000인데 이중 반올림은 6,999,999).
 * ⑪ 표시값은 그대로 반올림값이다. 2001.1.1. 전 상속개시분(재산가액 비율)은 heirValueRatioLimit — 이 함수를 쓰지 않는다.
 * capAtTaxBaseShare: 음수 과세표준 상당액을 0 처리한 계산에서만 — 비율(부분 ÷ 전체)이 1을 넘지 않게 분자를 묶는다.
 * capAtTaxDue: 가목이 음수가 아닌 계산(비율 ≤ 1) — §28② 후단 「각자가 납부할 상속세액에서 공제한다」대로 한도는 확정
 *   ⑪(computedTaxShare) + 할증을 넘지 않는다. 잔액 흡수로 ⑪이 1원 내려가면 반올림 전 ⑪의 반올림이 ⑪보다 1원 커져
 *   ⑮가 −1이 된다. capAtTaxBaseShare도 같은 상한을 건다. 가목 음수를 문언대로 계산한 경우(비율 > 1)는 묶지 않는다.
 */
export function heirPriorGiftCreditLimit(p: {
  distributableTax: number;
  computedTaxShareDenominator: number;
  taxBaseShare: number;
  surcharge: number;
  giftTaxBase: number;
  capAtTaxBaseShare?: boolean;
  capAtTaxDue?: boolean;
  computedTaxShare?: number;
}): number {
  if (p.taxBaseShare <= 0 || p.giftTaxBase <= 0) return 0;
  const giftTaxBase = p.capAtTaxBaseShare ? Math.min(p.giftTaxBase, p.taxBaseShare) : p.giftTaxBase;
  const hasTax = p.computedTaxShareDenominator > 0; // 분모 0이면 ⑪ = 0 (배부 엔진과 같다)
  const den = hasTax ? BigInt(p.computedTaxShareDenominator) : 1n;
  const taxNumer = hasTax ? BigInt(p.distributableTax) * BigInt(p.taxBaseShare) : 0n;
  const limit = bigIntRoundDiv(
    (taxNumer + BigInt(p.surcharge) * den) * BigInt(giftTaxBase),
    den * BigInt(p.taxBaseShare),
  );
  return (p.capAtTaxBaseShare || p.capAtTaxDue) && p.computedTaxShare !== undefined
    ? Math.min(limit, p.computedTaxShare + p.surcharge)
    : limit;
}

export interface CorporateRowInput {
  heirId: string;
  categoryBreakdown: CategoryBreakdown;
  // 사전증여분
  giftAmount: number;
  /** ⑥ 직접배부 = 사전증여 과세표준 — 상속세 과세표준 0원이면 0(호출부가 넘긴다, 원래 값은 priorGiftTaxBase echo) */
  giftTaxBase: number;
  /** §3의2① 사전증여 면제 한도 echo = floor(산출세액 × 증여 과세표준 / 과세표준) */
  priorGiftLimit: number;
  priorGiftComputedTax: number;
  // 유증분 (협의분할 배분 — 자연인 상속인 분기와 같은 맵에서)
  directEstateAmount: number;
  presumedAmount: number;
  debtPrincipalShare: number;
  publicChargeShare: number;
  funeralShare: number;
  nonTaxableShare: number;
  notIncludedShare: number;
  // 배부 공통 분자·분모
  indirectNumerator: number;
  indirectDenominator: number;
  /** 음수 과세표준 상당액 재배분(net-share) 값 — 있으면 비율 계산 대신 이 값 */
  indirectOverride?: number;
  distributableTax: number;
  computedTaxShareDenominator: number;
  /**
   * 증여 과세표준 합이 과세표준보다 큰데 순재산이 없어(나목 ≤ 0) 음수 가목을 나눌 사람이 없을 때 — 직접배부 과세표준 합.
   * 이 합으로 나눠 영리법인 몫이 산출세액을 넘지 않게 한다. 그 밖에는 undefined
   */
  directTaxBaseTotal?: number;
  /** 유증받은 영리법인(수유자)만 — §28로 공제할 증여세 산출세액 상당액(§28① 단서 적용 후) */
  legateeCreditableGiftTax?: number;
}

/** 영리법인 행 — 사전증여분 echo + 유증분 배부(면제세액). */
export function buildCorporateRow(c: CorporateRowInput): HeirTaxBreakdown {
  const debtShare = c.debtPrincipalShare + c.publicChargeShare + c.funeralShare;
  const exemptShare = c.nonTaxableShare + c.notIncludedShare;
  // 유증분 과세가액상당액 (사전증여는 직접배부로 따로 — 간접배부 기준에서 제외)
  const bequestValue = Math.max(
    0,
    c.directEstateAmount + c.presumedAmount - debtShare - exemptShare,
  );
  const indirectTaxBaseShare =
    c.indirectOverride ??
    (c.indirectDenominator > 0 && bequestValue > 0
      ? bigIntRoundDiv(
          BigInt(c.indirectNumerator) * BigInt(bequestValue),
          BigInt(c.indirectDenominator),
        )
      : 0);
  const bequestTax =
    c.computedTaxShareDenominator > 0 && indirectTaxBaseShare > 0
      ? bigIntRoundDiv(
          BigInt(c.distributableTax) * BigInt(indirectTaxBaseShare),
          BigInt(c.computedTaxShareDenominator),
        )
      : 0;
  // 유증받은 영리법인의 사전증여분 산출세액 = §28② 후단 한도(각자의 산출세액 × 증여 과세표준 ÷ 각자의 과세표준 상당액)
  const isLegatee = c.legateeCreditableGiftTax !== undefined;
  const giftBaseInShare = Math.max(0, Math.min(c.giftTaxBase, c.giftTaxBase + indirectTaxBaseShare));
  //   음수 몫을 문언대로 두는 계산(조특법 특례 증여)에서는 비율이 1을 넘을 수 있다 — 배부대상 산출세액까지만
  const giftTaxShare =
    isLegatee && c.computedTaxShareDenominator > 0
      ? Math.max(
          0,
          Math.min(
            c.distributableTax,
            bigIntRoundDiv(
              BigInt(c.distributableTax) * BigInt(giftBaseInShare),
              BigInt(c.directTaxBaseTotal ?? c.computedTaxShareDenominator),
            ),
          ),
        )
      : 0;
  const giftCredit = Math.min(c.legateeCreditableGiftTax ?? 0, giftTaxShare);
  return {
    heirId: c.heirId,
    directEstateAmount: c.directEstateAmount,
    priorGiftAmount: c.giftAmount,
    presumedAmount: c.presumedAmount,
    debtShare,
    excludedFromTaxation: exemptShare,
    nonTaxableShare: c.nonTaxableShare,
    notIncludedShare: c.notIncludedShare,
    debtPrincipalShare: c.debtPrincipalShare,
    publicChargeShare: c.publicChargeShare,
    funeralShare: c.funeralShare,
    taxableValueShare: c.giftAmount + bequestValue,
    directTaxBaseShare: c.giftTaxBase,
    indirectTaxBaseShare,
    taxBaseShare: c.giftTaxBase + indirectTaxBaseShare,
    computedTaxShare: bequestTax + giftTaxShare, // 수유자가 아니면 유증분 0·사전증여분은 distributableTax 밖
    generationSkipSurcharge: 0, // 영리법인은 §27 무관
    priorGiftCredit: 0,
    preFilingCreditTax: 0,
    filingCredit: 0,
    finalTax: 0, // §3의2① 납부의무 제외
    categoryBreakdown: c.categoryBreakdown,
    grossInheritance:
      c.categoryBreakdown.financial +
      c.categoryBreakdown.realEstate +
      c.categoryBreakdown.stock +
      c.categoryBreakdown.other,
    priorGiftCreditLimit: isLegatee ? giftTaxShare : c.priorGiftLimit, // ⑩b 영리법인 적용값 (할증 미포함)
    priorGiftComputedTax: c.priorGiftComputedTax, // ⑩a
    isTaxPayer: false,
    ...(bequestTax > 0 ? { corporateBequestExemption: bequestTax } : {}),
    ...(isLegatee && c.giftAmount > 0
      ? {
          corporateLegateeGiftTaxShare: giftTaxShare,
          corporateLegateeGiftCredit: giftCredit,
          corporateLegateeGiftExcess: giftTaxShare - giftCredit,
        }
      : {}),
  };
}

/** 배부 분모에 남아 있는 영리법인의 과세표준 상당액 — 유증분 + (유증받은 영리법인이면) 사전증여분 */
export function corporateTaxBaseInAllocation(p: HeirTaxBreakdown): number {
  return p.corporateLegateeGiftTaxShare !== undefined
    ? Math.max(0, p.taxBaseShare)
    : Math.max(0, p.indirectTaxBaseShare);
}

export interface BalanceInput {
  perHeir: Record<string, HeirTaxBreakdown>;
  /** §3의2① 납부의무자(영리법인 외) id — 잔액 흡수 후보 */
  payerIds: string[];
  /** 유증 몫이 있는 영리법인(수유자) id — 사전증여분 산출세액(corporateLegateeGiftTaxShare)은 깎지 않는다 */
  corporateBequestIds: string[];
  indirectNumerator: number;
  indirectDenominator: number;
  distributableTax: number;
  computedTaxShareDenominator: number;
  /** 나목 ≤ 0인데 직접배부를 비율로 줄여 끝수가 생기는 구성 */
  directSharesScaled?: boolean;
  /** 판정용 호출 — 끝수를 옮기지 않는다 */
  legalRatioOnly?: boolean;
  isFiledOnTime: boolean;
  filingRatePct: number;
  /** §28 공제 대상 증여세 — §28① 단서 전단(제척기간 만료) 증여를 뺀 집계 */
  computedTaxByDonee: Map<string, number>;
  /** 조특법 특례 증여세(computedTaxByDonee의 부분집합) — §28② 후단 한도 배제 */
  specialTaxByDonee?: Map<string, number>;
  /** 같은 특례 증여의 과세표준 — §28② 후단 한도 분자에서 뺀다(inheritance-allocation.ts ⑫b와 같은 기준) */
  specialTaxBaseByDonee?: Map<string, number>;
  /** §28② 한도 분자용 가산 증여 과세표준(제척기간 만료분 포함 — 「가산한 증여재산」) — ⑫b 분자 = 이 값 − 특례 과세표준 */
  creditTaxBaseByDonee: Map<string, number>;
  /** §28① 단서 후단(과세가액 5억원 이하) — true면 흡수자 ⑫ 재계산 없음(상속인별 루프가 이미 0) */
  giftCreditExcludedByThreshold: boolean;
  /** 2001.1.1. 전 상속개시분(구 §28② 재산가액 비율) — 과세표준 비율로 흡수자 ⑫ 한도를 다시 내지 않는다 */
  giftCreditValueRatio: boolean;
  /** 흡수자 ⑫b 재계산도 상속인별 루프와 같은 100% 상한(heirPriorGiftCreditLimit) */
  capAtTaxBaseShare?: boolean;
  /**
   * 2001.1.1. 전 상속개시분 흡수자 ⑫b 재계산 — 한도 상한(각자가 납부할 상속세액 = ⑪ + 할증)이 ⑪을 따라가므로
   * 배부 엔진과 같은 heirValueRatioLimit로 다시 낸다(inheritance-allocation.ts가 넘긴다).
   */
  valueRatioLimitOf?: (h: HeirTaxBreakdown) => number;
}

/**
 * ⑪ 끝수(±N원)만 옮긴다. ⑫c가 한도(=⑪)에 걸린 사람에게 옮기면 증여세액공제가 같이 움직여 결정세액이 달라지므로,
 * 낸 증여세가 한도보다 작은 사람에게만 옮긴다 — 그런 사람이 없으면 그대로 둔다(합계 1원 경고).
 */
function moveRoundingRemainder(b: BalanceInput, payers: string[], corps: string[]): void {
  const { perHeir } = b;
  const residual = b.distributableTax - [...payers, ...corps].reduce((s, id) => s + perHeir[id].computedTaxShare, 0);
  if (residual === 0 || Math.abs(residual) > payers.length + corps.length) return;
  const uncapped = payers.filter((id) => {
    const paid = (b.computedTaxByDonee.get(id) ?? 0) - (b.specialTaxByDonee?.get(id) ?? 0);
    return paid <= 0 || paid <= (perHeir[id].priorGiftCreditLimit ?? 0) - Math.abs(residual);
  });
  if (uncapped.length === 0) return;
  const ab = perHeir[uncapped.reduce((a, c) => (perHeir[c].taxBaseShare > perHeir[a].taxBaseShare ? c : a))];
  ab.computedTaxShare += residual;
  ab.preFilingCreditTax += residual;
  ab.filingCredit = b.isFiledOnTime
    ? bigIntRoundDiv(BigInt(ab.preFilingCreditTax) * BigInt(b.filingRatePct), 100n)
    : 0;
  ab.finalTax = ab.preFilingCreditTax - ab.filingCredit;
}

/**
 * T10 (N4) 배부 총액 보존 + D-5 영리법인 유증 상한.
 *
 * 간접배부·산출세액 배부는 행별 독립 round라 Σ가 분자와 ±N원 어긋난다 → 최다 과세표준상당액 납부의무자가 흡수.
 * 순재산이 음수인 상속인을 0으로 자른 몫은 여기 오지 않는다 — 간접배부 분모에 더해 모두에게 비율로 나눈다
 * (inheritance-allocation-net-share.ts). 그래도 Σ가 분자를 **넘는** 경우는 반올림(±N원)이거나, 법정상속인이 없어 누구에게도
 * 배분되지 않은 채무·장례비 등이 있을 때다. 넘는 금액은 영리법인 유증 몫에서 먼저 깎는다(영리법인 비율 상한 100%).
 * 해석례 미확인 — 깎은 합을 반환하고, 호출부가 반올림이 아닌 경우만 경고 근거로 쓴다.
 *
 * 끝에서 영리법인 유증분 *5 비율을 확정 값으로 싣는다(`setCorporateBequestBurdenRatios`).
 *
 * @returns 영리법인 유증 몫에서 깎은 산출세액 합 (0이면 상한 미발동 · 반올림 차이 포함)
 */
export function balanceAllocationTotals(b: BalanceInput): number {
  const { perHeir } = b;
  const payers = b.payerIds.filter((id) => perHeir[id]);
  const corps = b.corporateBequestIds.filter((id) => perHeir[id]);
  if (b.computedTaxShareDenominator <= 0) return 0;
  // 나목 ≤ 0이면 나눌 비율이 없다(inheritance-allocation-residual.ts). 가목이 0이면 ⑪ 끝수만 옮긴다
  if (b.indirectDenominator <= 0 && !b.directSharesScaled) {
    if (b.indirectNumerator === 0 && !b.legalRatioOnly) moveRoundingRemainder(b, payers, corps);
    return 0;
  }
  if (payers.length === 0 && corps.length === 0) return 0;

  const sumOf = (ids: string[], f: (h: HeirTaxBreakdown) => number) =>
    ids.reduce((s, id) => s + f(perHeir[id]), 0);
  const corpsByShare = () =>
    [...corps].sort((a, c) => perHeir[c].indirectTaxBaseShare - perHeir[a].indirectTaxBaseShare);
  const giftPart = (h: HeirTaxBreakdown) => h.corporateLegateeGiftTaxShare ?? 0;
  const corpTaxBefore = sumOf(corps, (h) => h.computedTaxShare);

  // (1) 간접배부 초과분 → 영리법인 유증 과세표준상당액에서 차감 후 그 몫 산출세액 재계산
  let indirectResidual =
    b.indirectNumerator - sumOf([...payers, ...corps], (h) => h.indirectTaxBaseShare);
  if (indirectResidual < 0) {
    for (const id of corpsByShare()) {
      if (indirectResidual >= 0) break;
      const h = perHeir[id];
      const cut = Math.min(-indirectResidual, Math.max(0, h.indirectTaxBaseShare));
      if (cut === 0) continue;
      h.indirectTaxBaseShare -= cut;
      h.taxBaseShare -= cut;
      indirectResidual += cut;
      h.computedTaxShare =
        giftPart(h) +
        bigIntRoundDiv(
          BigInt(b.distributableTax) * BigInt(h.indirectTaxBaseShare),
          BigInt(b.computedTaxShareDenominator),
        );
    }
  }

  // (2) 산출세액 배부 초과분 → 영리법인 유증 몫에서 차감 (상한 = 배부대상 산출세액)
  let computedResidual =
    b.distributableTax - sumOf([...payers, ...corps], (h) => h.computedTaxShare);
  if (computedResidual < 0) {
    for (const id of corpsByShare()) {
      if (computedResidual >= 0) break;
      const h = perHeir[id];
      const cut = Math.min(-computedResidual, h.computedTaxShare - giftPart(h));
      h.computedTaxShare -= cut;
      computedResidual += cut;
    }
  }
  for (const id of corps) {
    const h = perHeir[id];
    const bequestTax = h.computedTaxShare - giftPart(h);
    if (bequestTax > 0) h.corporateBequestExemption = bequestTax;
    else delete h.corporateBequestExemption;
  }

  // (3) 남은 잔차(round ±N원) → 최다 과세표준상당액 납부의무자. 없으면 최대 영리법인.
  if (payers.length > 0) {
    const absorberId = payers.reduce((a, c) =>
      perHeir[c].taxBaseShare > perHeir[a].taxBaseShare ? c : a,
    );
    const ab = perHeir[absorberId];
    ab.indirectTaxBaseShare += indirectResidual;
    ab.taxBaseShare += indirectResidual;
    ab.computedTaxShare += computedResidual;

    // 흡수 상속인 하류 재계산 (preFiling → filing → final → burden → §28 한도 echo)
    //   한도 = (⑪ + *4) × 일반 증여 과세표준(가산 증여 − 특례 과세표준) / ⑥ — §28② 후단·조특법 §30의5⑩·§30의6⑤
    //   §28① 단서: 제척기간 만료 증여는 증여세에서만 빠지고(분자에는 남는다), 과세가액 5억원 이하면 다시 계산하지 않는다.
    const generalAb =
      (b.creditTaxBaseByDonee.get(absorberId) ?? 0) - (b.specialTaxBaseByDonee?.get(absorberId) ?? 0);
    if (!b.giftCreditValueRatio && !b.giftCreditExcludedByThreshold && ab.taxBaseShare > 0 && generalAb > 0) {
      const newLimit = heirPriorGiftCreditLimit({
        distributableTax: b.distributableTax,
        computedTaxShareDenominator: b.computedTaxShareDenominator,
        taxBaseShare: ab.taxBaseShare,
        surcharge: ab.generationSkipSurcharge,
        giftTaxBase: generalAb,
        capAtTaxBaseShare: b.capAtTaxBaseShare,
        capAtTaxDue: b.indirectNumerator >= 0,
        computedTaxShare: ab.computedTaxShare,
      });
      ab.priorGiftCreditLimit = newLimit;
      const specialAb = b.specialTaxByDonee?.get(absorberId) ?? 0;
      const giftTaxPaidAb = (b.computedTaxByDonee.get(absorberId) ?? 0) - specialAb;
      ab.priorGiftCredit = (giftTaxPaidAb > 0 ? Math.min(giftTaxPaidAb, newLimit) : 0) + specialAb;
    } else if (b.valueRatioLimitOf && !b.giftCreditExcludedByThreshold && (ab.priorGiftCreditValueRatioGiftValue ?? 0) > 0) {
      const newLimit = b.valueRatioLimitOf(ab);
      ab.priorGiftCreditLimit = newLimit;
      const specialAb = b.specialTaxByDonee?.get(absorberId) ?? 0;
      const giftTaxPaidAb = (b.computedTaxByDonee.get(absorberId) ?? 0) - specialAb;
      ab.priorGiftCredit = (giftTaxPaidAb > 0 ? Math.min(giftTaxPaidAb, newLimit) : 0) + specialAb;
    }
    ab.preFilingCreditTax = ab.computedTaxShare + ab.generationSkipSurcharge - ab.priorGiftCredit;
    ab.filingCredit = b.isFiledOnTime
      ? bigIntRoundDiv(BigInt(ab.preFilingCreditTax) * BigInt(b.filingRatePct), 100n)
      : 0;
    ab.finalTax = ab.preFilingCreditTax - ab.filingCredit;
    ab.burdenRatio =
      Math.floor((ab.taxBaseShare / b.computedTaxShareDenominator) * 10000) / 10000;
  } else if (corps.length > 0) {
    const top = perHeir[corpsByShare()[0]];
    top.indirectTaxBaseShare += indirectResidual;
    top.taxBaseShare += indirectResidual;
    top.computedTaxShare += computedResidual;
    const topBequestTax = top.computedTaxShare - giftPart(top);
    if (topBequestTax > 0) top.corporateBequestExemption = topBequestTax;
  }

  setCorporateBequestBurdenRatios(perHeir, corps, b.computedTaxShareDenominator);
  const corpTaxAfter = sumOf(corps, (h) => h.computedTaxShare);
  return Math.max(0, corpTaxBefore - corpTaxAfter);
}

/**
 * *5 영리법인 비율 — ⑪(computedTaxShare)과 같은 분자·분모(상증령 §3①). 잔액 흡수(balanceAllocationTotals — D-5 상한) 뒤에 부른다.
 * 유증받은 영리법인은 사전증여 과세표준도 분자에 넣는다(분모에 남으므로). 유증이 없으면 배부 밖이라 burdenRatio를 두지 않는다
 * (집계표 빈칸). 자연인과 같은 4자리 절사.
 */
export function setCorporateBequestBurdenRatios(
  perHeir: Record<string, HeirTaxBreakdown>,
  corporateIds: string[],
  computedTaxShareDenominator: number,
): void {
  if (computedTaxShareDenominator <= 0) return;
  for (const id of corporateIds) {
    const p = perHeir[id];
    const share = p ? corporateTaxBaseInAllocation(p) : 0;
    if (!p || share <= 0) continue;
    p.burdenRatio = Math.floor((share / computedTaxShareDenominator) * 10000) / 10000;
  }
}
