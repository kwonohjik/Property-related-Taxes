/**
 * STEP 10: 영리법인 사전증여 §28 증여세액공제. inheritance-tax.ts에서 800줄 정책 분리 (2026-06-09).
 *
 * 사전증여 영리법인은 §3의2① 면제가 아니라 §28 증여세액공제다(§3의2①·②는 특별연고자·수유자만 —
 * 상속증여세과-544·재산세과-7·서면4팀-662, 계획서 inheritance-corporate-prior-gift-section28.plan.md).
 * 그래서 부표 5(④ = 분여·유증 재산가액)·주주 ⑪ 지분상당액을 만들지 않는다.
 * "§13에 따라 가산된" 증여재산만 대상 — isWithin13Cutoff로 aggregatePriorGiftsForInheritance와 단일 진실.
 * §28① 단서 후단: 상속세 과세가액 5억원 이하면 공제하지 않는다 — 2016.1.1. 이후 상속개시분만
 *   (isGiftCreditExcludedByEstateThreshold — calcGiftTaxCredit·상속인별 배부와 같은 판정).
 * §28① 단서 전단: 증여세 부과제척기간 만료 증여(PriorGift.giftTaxTimeBarred)는 공제 합계에서만 뺀다 — 한도 분자
 *   (§28② 「가산한 증여재산의 과세표준」)에는 남긴다(calcGiftTaxCredit·상속인별 배부와 같은 판정). §13 가산(corporateGiftTaxBase)도 그대로.
 *   영리법인 행에도 적용한다 — 사용자 결정(2026-12-13): 집행기준 28-0-2 ②가 사전증여재산 전체에 대한 문장이고
 *   영리법인 제외 서술이 없다.
 *
 * 유증도 받은 영리법인(수유자)의 사전증여는 STEP 10에 넣지 않는다 — 배부 엔진이 §28② 후단 한도로 계산하고
 *   addCorporateLegateeGiftCredit(STEP 13.0)이 합산한다(사용자 결정 2026-12-28 Q-3).
 *
 * STEP 13.2 mergeCorporateBequestExemption: 유증 영리법인 §3의2① 면제 + 부표 5.
 */

import {
  calcCorporateExemption,
  buildPerCorporateDetail,
} from "./inheritance-corporate-exemption";
import { isWithin13Cutoff } from "./inheritance-gift-common";
import {
  filterCreditableGifts,
  isGiftCreditExcludedByEstateThreshold,
} from "./inheritance-gift-credit-proviso";
import {
  corporateExemptionArticleLabel,
  corporateExemptionLawRef,
  corporateShareholderEra,
  shareholderFormulaGapWarning,
} from "./inheritance-corporate-shareholder-era";
import { INH, TAX_CREDIT } from "./legal-codes";
import { bigIntRoundDiv } from "./inheritance-allocation-corporate";
import { filedPortionOfGifts } from "./credits/inheritance-filing-credit";
import { netShareClause } from "./inheritance-allocation-net-share";
import type {
  PriorGift,
  Heir,
  CalculationStep,
  HeirAllocationResult,
  CorporateExemptionResult,
  PerCorporateExemptionDetail,
  ShareholderInfo,
} from "./types/inheritance-gift.types";

export interface CorporateExemptionStepResult {
  corporateExemption: CorporateExemptionResult | undefined;
  corporateGiftTaxBase: number;
  breakdown: CalculationStep[];
  appliedLaws: string[];
}

export function computeCorporateExemptionStep(
  preGifts: PriorGift[],
  deathDate: string,
  computedTax: number,
  taxBase: number,
  taxableEstateValue: number,
): CorporateExemptionStepResult {
  const breakdown: CalculationStep[] = [];
  const appliedLaws: string[] = [];

  const corporateGifts = (preGifts ?? []).filter(
    (g) => g.beneficiaryType === "corporate" && isWithin13Cutoff(g, deathDate),
  );
  const corporateGiftTaxBase = corporateGifts.reduce(
    (s, g) => s + (g.giftTaxBase ?? g.giftAmount),
    0,
  );
  // §28① 단서 전단 — 제척기간 만료 영리법인 증여는 공제 합계(⑩a)에서만 뺀다. 한도 분자(⑩b)·가산(corporateGiftTaxBase)은 유지.
  const creditableGifts = filterCreditableGifts(corporateGifts);
  const barredGifts = corporateGifts.filter((g) => g.giftTaxTimeBarred === true);
  const barredComputedTax = barredGifts.reduce((s, g) => s + (g.corporateGiftComputedTax ?? 0), 0);
  const corporateGiftComputedTax = creditableGifts.reduce(
    (s, g) => s + (g.corporateGiftComputedTax ?? 0),
    0,
  );
  const barredNote: CalculationStep[] =
    barredComputedTax > 0
      ? [
          {
            label: `영리법인 사전증여 중 증여세 부과제척기간 만료분 — 공제 제외 (증여세 산출세액 상당액 ${barredComputedTax.toLocaleString("ko-KR")}원, §13 가산·한도 분자는 유지)`,
            amount: 0,
            lawRef: `${TAX_CREDIT.GIFT_TAX_CREDIT} ① 단서`,
          },
        ]
      : [];
  if (corporateGifts.length === 0 || corporateGiftComputedTax <= 0) {
    if (barredNote.length > 0) {
      appliedLaws.push(TAX_CREDIT.GIFT_TAX_CREDIT);
      breakdown.push(...barredNote);
    }
    return { corporateExemption: undefined, corporateGiftTaxBase, breakdown, appliedLaws };
  }

  appliedLaws.push(TAX_CREDIT.GIFT_TAX_CREDIT);
  if (isGiftCreditExcludedByEstateThreshold(taxableEstateValue, deathDate)) {
    breakdown.push({
      label: `영리법인 사전증여 증여세액공제 배제 — 상속세 과세가액(${taxableEstateValue.toLocaleString("ko-KR")}) ≤ 5억원`,
      amount: 0,
      lawRef: `${TAX_CREDIT.GIFT_TAX_CREDIT} ① 단서`,
    });
    return { corporateExemption: undefined, corporateGiftTaxBase, breakdown, appliedLaws };
  }
  breakdown.push(...barredNote);

  // 영리법인(doneeId)별 합산 — 배부표 ⑩c 열의 법인별 금액. doneeId 없는 증여는 집계에만 들어간다.
  const byCorporateId = new Map<string, { inheritedAmount: number; taxBase: number; computedTax: number }>();
  //   만료 증여는 그 법인의 한도 분자(taxBase)에만 들어가고 산출세액 상당액·가액(④)에는 넣지 않는다.
  for (const g of corporateGifts) {
    if (!g.doneeId) continue;
    const barred = g.giftTaxTimeBarred === true;
    const prev = byCorporateId.get(g.doneeId) ?? { inheritedAmount: 0, taxBase: 0, computedTax: 0 };
    byCorporateId.set(g.doneeId, {
      inheritedAmount: prev.inheritedAmount + (barred ? 0 : g.giftAmount),
      taxBase: prev.taxBase + (g.giftTaxBase ?? g.giftAmount),
      computedTax: prev.computedTax + (barred ? 0 : (g.corporateGiftComputedTax ?? 0)),
    });
  }
  // 만료 증여만 있는 법인은 공제할 세액이 없어 법인별 행을 만들지 않는다(종전과 같은 행 집합).
  const perCorporateInputs = [...byCorporateId.entries()]
    .filter(([corporateId]) => creditableGifts.some((g) => g.doneeId === corporateId))
    .map(([corporateId, agg]) => ({
      corporateId,
      ...agg,
      shareholders: [], // §28 공제 — 주주 지분상당액 없음
    }));

  const calc = calcCorporateExemption(
    {
      corporateGiftComputedTax,
      corporateGiftTaxBase, // 한도 분자 — 가산한 영리법인 증여 과세표준 전부(제척기간 만료분 포함 — §28② 문언)
      totalComputedTax: computedTax, // 할증 미포함 — PDF 책 1866
      totalTaxBase: taxBase,
    },
    perCorporateInputs.length > 0 ? { perCorporateInputs } : {},
  );
  breakdown.push(...calc.breakdown);
  const priorGiftCreditByCorporate = calc.perCorporateBreakdown
    ? Object.fromEntries(calc.perCorporateBreakdown.map((d) => [d.corporateId, d.exemptionAmount]))
    : undefined;

  return {
    corporateExemption: {
      amount: calc.amount,
      limit: calc.limit,
      breakdown: calc.breakdown,
      priorGiftCreditAmount: calc.amount,
      ...(priorGiftCreditByCorporate ? { priorGiftCreditByCorporate } : {}),
    },
    corporateGiftTaxBase,
    breakdown,
    appliedLaws,
  };
}

// ────────────────────────────────────────────────────
// STEP 13.0: 유증받은 영리법인(수유자)의 사전증여 — §28② 후단 공제 합산
// ────────────────────────────────────────────────────

/**
 * 배부 엔진이 낸 유증받은 영리법인의 사전증여분(공제 + 공제를 넘는 산출세액)을 영리법인 차감에 더한다.
 *   넘는 산출세액을 다른 사람에게 옮기지 않는 근거: inheritance-allocation-corporate.ts 머리말. 해당 법인이 없으면 입력 그대로.
 */
export function addCorporateLegateeGiftCredit(
  prior: CorporateExemptionResult | undefined,
  allocation: HeirAllocationResult,
  heirs: Heir[],
  opts: { deathDate: string; hasOtherCredits: boolean },
): { corporateExemption: CorporateExemptionResult | undefined; breakdown: CalculationStep[]; warnings: string[] } {
  const rows = heirs
    .map((h) => ({ heir: h, row: allocation.perHeir[h.id] }))
    .filter((x) => x.row?.corporateLegateeGiftTaxShare !== undefined);
  if (rows.length === 0) return { corporateExemption: prior, breakdown: [], warnings: [] };

  const sum = (f: (r: (typeof rows)[number]["row"]) => number | undefined) => rows.reduce((s, x) => s + (f(x.row) ?? 0), 0);
  const limit = sum((r) => r.corporateLegateeGiftTaxShare);
  const credit = sum((r) => r.corporateLegateeGiftCredit);
  const excess = sum((r) => r.corporateLegateeGiftExcess);
  const breakdown: CalculationStep[] = [
    {
      label: "유증받은 영리법인의 사전증여분 산출세액 — 공제 한도(§28② 후단)",
      amount: limit,
      lawRef: INH.TAXPAYER_SHARE_RATIO,
    },
    {
      label: "유증받은 영리법인의 사전증여 증여세액공제 — 증여세 산출세액 상당액과 한도 중 작은 금액",
      amount: credit,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    },
    ...(excess > 0
      ? [{
          label: "유증받은 영리법인의 사전증여분 산출세액 중 증여세액공제를 넘는 금액 (납부의무자 없음 — 확인 필요)",
          amount: excess,
          lawRef: INH.TAXPAYER_SHARE,
        }]
      : []),
  ];
  const over = rows.filter((x) => (x.row.corporateLegateeGiftExcess ?? 0) > 0);
  const names = over.map((x) => x.heir.name?.trim() || "이름 없는 영리법인").join("·");
  const overShare = over.reduce((s, x) => s + (x.row.corporateLegateeGiftTaxShare ?? 0), 0);
  const { payers } = corporateShareholderEra(opts.deathDate);
  const hasShareholderPayer = over.some((x) => (x.heir.shareholders ?? []).some((sh) => payers.includes(sh.relation)));
  return {
    corporateExemption: {
      ...prior,
      amount: (prior?.amount ?? 0) + credit + excess,
      limit: (prior?.limit ?? 0) + limit,
      breakdown: [...(prior?.breakdown ?? []), ...breakdown],
      priorGiftCreditAmount: (prior?.priorGiftCreditAmount ?? 0) + credit,
      priorGiftCreditByCorporate: {
        ...prior?.priorGiftCreditByCorporate,
        ...Object.fromEntries(rows.map((x) => [x.heir.id, x.row.corporateLegateeGiftCredit ?? 0])),
      },
      ...(excess > 0 ? { legateeGiftExcess: excess } : {}),
    },
    breakdown,
    warnings:
      excess > 0
        ? [
            `영리법인 ${names}은(는) 유증도 받아 수유자이므로, 사전증여 과세표준을 상속인별 배부 분모에서 빼지 않았습니다(${INH.TAXPAYER_SHARE_RATIO}2호). 사전증여분 산출세액 ${overShare.toLocaleString("ko-KR")}원 중 증여세액공제를 넘는 ${excess.toLocaleString("ko-KR")}원은 영리법인에 납부의무가 없고(${INH.TAXPAYER_SHARE}) 다른 상속인·수유자는 각자의 비율만큼만 납부하므로 결정세액에서 뺐습니다. 국세청 서일46014-11596(2003.11.12.)도 영리법인이 받았거나 받을 재산 비율의 세액을 면제한다고 회신했지만 개정 전 법령에 대한 것이고, 현행 법령에서 이 금액을 누가 부담하는지 직접 다룬 해석례는 찾지 못해 확인 필요입니다.${
              hasShareholderPayer
                ? ` 주주인 상속인 등이 내는 지분상당액(${INH.TAXPAYER_CORPORATE_SHAREHOLDER})은 유증분만으로 계산했고 이 금액은 넣지 않았습니다(확인 필요).`
                : ""
            }${
              opts.hasOtherCredits
                ? " 외국납부·단기재상속세액공제를 빼기 전 산출세액으로 계산했습니다. 위 회신은 부과된 상속세를 기준으로 하므로 그 공제를 먼저 빼는지에 따라 금액이 달라집니다(확인 필요)."
                : ""
            }`,
          ]
        : [],
  };
}

/** 과소신고 — 신고 때 빠뜨린 유증 영리법인 사전증여의 산출세액 몫(공제 + 넘는 금액). 신고분 §69 기준에서 빼지 않는다. */
export function omittedCorporateLegateeGiftTax(
  gifts: readonly PriorGift[],
  legateeIds: ReadonlySet<string>,
  allocation: Pick<HeirAllocationResult, "perHeir">,
): number {
  const baseOf = (list: readonly PriorGift[]) => list.reduce((s, g) => s + (g.giftTaxBase ?? g.giftAmount), 0);
  let total = 0;
  for (const id of legateeIds) {
    const own = gifts.filter((g) => g.beneficiaryType === "corporate" && g.doneeId === id);
    const base = baseOf(own);
    const omitted = base - baseOf(filedPortionOfGifts(own));
    // 실제로 뺀 금액을 과세표준 비율로 — 가목이 음수면 배부가 줄어 있어 증여 과세표준으로 다시 계산하면 뺀 금액보다 커진다
    const deducted = allocation.perHeir[id]?.corporateLegateeGiftTaxShare ?? 0;
    if (omitted > 0 && base > 0) total += bigIntRoundDiv(BigInt(deducted) * BigInt(omitted), BigInt(base));
  }
  return total;
}

// ────────────────────────────────────────────────────
// STEP 13.2: 영리법인 유증분 §3의2① 면제 합산 (계획서 inheritance-corporate-bequest-exemption.plan.md)
// ────────────────────────────────────────────────────

export interface CorporateBequestMergeResult {
  /** 사전증여분(§28) + 유증분(§3의2①) 합산 결과. 유증분이 없으면 입력 그대로. */
  corporateExemption: CorporateExemptionResult | undefined;
  /** 유증분 면제세액 합 (0이면 변경 없음) */
  bequestExemptionTotal: number;
  breakdown: CalculationStep[];
  warnings: string[];
}

/**
 * 배부 엔진이 산정한 영리법인 유증분 §3의2① 면제(perHeir.corporateBequestExemption)를 부표 5로 만들고,
 *   사전증여분 §28 공제(prior)와 금액만 합산한다(amount — §69 기준·결정세액 단일 값).
 *   부표 5는 영리법인별 1장(작성방법 1) — ④ = 유증 재산가액, ⑤ = 유증 면제세액(작성방법 2·3). 사전증여분은 넣지 않는다.
 *   ⑪은 buildPerCorporateDetail 단일 소스 — 상속개시일에 납부의무가 있는 관계의 주주만 넘긴다(시기 표).
 */
export function mergeCorporateBequestExemption(
  prior: CorporateExemptionResult | undefined,
  allocation: HeirAllocationResult,
  heirs: Heir[],
  deathDate: string,
): CorporateBequestMergeResult {
  const era = corporateShareholderEra(deathDate);
  const rows = heirs
    .filter((h) => h.relation === "corporate")
    .map((h) => ({ heir: h, row: allocation.perHeir[h.id] }))
    .filter((x) => (x.row?.corporateBequestExemption ?? 0) > 0);
  if (rows.length === 0) {
    return { corporateExemption: prior, bequestExemptionTotal: 0, breakdown: [], warnings: [] };
  }

  const perCorporate: PerCorporateExemptionDetail[] = [];
  let bequestExemptionTotal = 0;
  const warnings: string[] = [];
  const relationPayments: { relation: ShareholderInfo["relation"]; paymentAmount: number }[] = [];
  for (const { heir, row } of rows) {
    const bequestTax = row.corporateBequestExemption ?? 0;
    const bequestValue = row.directEstateAmount + row.presumedAmount;
    bequestExemptionTotal += bequestTax;
    const payers = (heir.shareholders ?? []).filter((s) => era.payers.includes(s.relation));
    const detail = buildPerCorporateDetail(heir.id, bequestValue, bequestTax, payers);
    perCorporate.push(detail);
    detail.shareholderPayments.forEach((p, i) =>
      relationPayments.push({ relation: payers[i].relation, paymentAmount: p.paymentAmount }),
    );
    if (row.debtShare > 0) {
      warnings.push(
        `영리법인 ${heir.name ?? heir.id}이(가) 채무·공과금·장례비를 분담했습니다. 부담부 유증의 「유증 등 재산가액」(부표 5 ④)을 총액과 순액 중 무엇으로 볼지는 확인 필요 — 총액 ${bequestValue.toLocaleString("ko-KR")}원으로 계산했습니다.`,
      );
    }
  }

  const amount = (prior?.amount ?? 0) + bequestExemptionTotal;
  const paymentTotal = perCorporate.reduce(
    (s, d) => s + d.shareholderPayments.reduce((t, p) => t + p.paymentAmount, 0),
    0,
  );
  const lawRef = corporateExemptionLawRef(deathDate);
  const breakdown: CalculationStep[] = [
    {
      label: `영리법인 유증분 면제세액 — 유증 재산 기준 ${era.ratioDecree ? `${era.ratioDecree} ` : ""}비율 세액`,
      amount: bequestExemptionTotal,
      lawRef,
    },
    {
      label: `영리법인 관련 산출세액 차감 합계 (사전증여 §28 공제 + 유증 ${corporateExemptionArticleLabel(deathDate)} 면제${prior?.legateeGiftExcess ? " + 사전증여분 공제 초과액" : ""})`,
      amount,
      lawRef,
    },
  ];
  const formulaGap = shareholderFormulaGapWarning(deathDate, relationPayments);
  if (formulaGap) warnings.push(formulaGap);
  if (paymentTotal > 0) {
    warnings.push(
      `영리법인 주주인 상속인 등의 면제분 납부세액(지분상당액) 합계 ${paymentTotal.toLocaleString("ko-KR")}원은 결정세액과 별도로 납부하며 신고세액공제를 적용하지 않습니다 — 상증법 §69①의 공제 대상은 상속세산출세액이고, 별지 제9호서식(2026.3.20. 개정) ㊲은 세액공제 계(㉘)를 뺀 뒤 면제분 납부세액(㊱)을 더합니다.`,
    );
  }
  // 면제세액이 달라지는 문제라 배부표 고지(heir-allocation-notices.ts)와 별도로 결과 경고에도 남긴다
  if ((allocation.negativeNetShareTotal ?? 0) > 0) {
    const clause = netShareClause(deathDate);
    warnings.push(
      `채무·공과금·장례비 등 분담이 받은 재산보다 큰 사람의 몫${clause ? `(${clause})` : ""}을 0원으로 보고, 넘는 금액 ${allocation.negativeNetShareTotal!.toLocaleString("ko-KR")}원을 영리법인을 포함한 나머지 사람에게 받은 순재산 비율로 나눴습니다 — 영리법인 유증분 면제세액이 이 방식에 따라 달라집니다. 국세청 재삼46014-434(1997.2.25., 구 상속세법 §18① 회신)는 순재산의 점유비율로 보지만 순재산이 0인 사례이고, 순재산이 음수인 경우를 정한 규정·직접 해석례는 찾지 못해 확인 필요입니다.`,
    );
  }
  if ((allocation.corporateBequestOverflowCapped ?? 0) > 0) {
    warnings.push(
      `상속인별로 나누지 못한 채무·공과금·장례비 등이 있어(법정상속인이 없으면 협의분할하지 않은 금액을 나눌 사람이 없습니다) 영리법인 유증 몫을 ${allocation.corporateBequestOverflowCapped!.toLocaleString("ko-KR")}원 줄여 산출세액 안으로 맞췄습니다. 이 금액을 누구의 몫에서 빼는지 정한 규정·직접 해석례는 찾지 못해 확인 필요입니다.`,
    );
  }

  return {
    corporateExemption: {
      ...prior,
      amount,
      limit: prior?.limit ?? 0,
      breakdown: [...(prior?.breakdown ?? []), ...breakdown],
      perCorporateBreakdown: perCorporate,
    },
    bequestExemptionTotal,
    breakdown,
    warnings,
  };
}
