/**
 * 감정평가수수료 공제 (상속 §25①2호·시행령 §20의3 / 증여 §55①·시행령 §46의2 → §20의3 준용)
 *
 * 상속·증여 단일 진실. §46의2가 §20의3을 통째로 준용하므로 한도·요건 동일,
 * lawRef만 ctx.taxType으로 분기 (증여는 §46의2, 법문 "상속재산"인 §20의3 직접 인용 금지).
 *
 * 한도 (§20의3③):
 *   - 1호 부동산 등 / 3호 유형재산: 각 500만원
 *   - 2호 비상장주식 신용평가: 평가대상 법인·신용평가기관 조합마다 1천만원 (합계 한도가 아니다)
 *   - 1호는 그 감정가액으로 신고·납부한 경우에만 적용 (§20의3②)
 *
 * 정수 연산: 한도는 정액 — Math.min만 사용, 절사 불요.
 */
import type {
  AppraisalFeeInput,
  AppraisalFeeResult,
  AppraisalFeeBreakdownItem,
  GiftTaxInput,
} from "../types/inheritance-gift.types";
import { INH, GIFT, TAX_CREDIT } from "../legal-codes";
import { APPRAISAL_FEE_ERA_DATES, APPRAISAL_FEE_PRE_2006_COMBINED_LIMIT } from "../legal-codes/inheritance-gift";
import { resolveValuationMethod } from "../property-valuation";
import { TAX_BASE_MIN_500K_FROM } from "../gift-tax-helpers";

/**
 * 감정평가수수료 차감 규정(§25①2호·§55①)이 없던 시기의 상속개시·증여인가.
 * 두 규정은 법률 제7010호로 신설됐고 부칙 §2에 따라 2004.1.1. 시행 후 상속이 개시되거나 증여하는 분부터 적용한다 —
 * 같은 법률의 §55② 과세최저한 50만원 시기(`TAX_BASE_MIN_500K_FROM`)와 같은 날이다. 날짜가 비어 있으면 현행으로 본다.
 */
export function isBeforeAppraisalFeeDeductionEra(date: string | undefined): boolean {
  return !!date && date < TAX_BASE_MIN_500K_FROM;
}

/** 2호 지급액 합계(한도 적용 전) — 입력 유무 판정용 */
export function unlistedAppraisalFeeSum(fee: AppraisalFeeInput | undefined): number {
  return (fee?.unlistedStockAppraisalFees ?? []).reduce((a, b) => a + b, 0);
}

/** 2호 공제액 — 법인·기관 조합마다 1천만원 한도를 적용한 뒤 합한다(§20의3③) */
function cappedUnlistedFee(fee: AppraisalFeeInput | undefined): number {
  return (fee?.unlistedStockAppraisalFees ?? []).reduce(
    (a, b) => a + Math.min(b, APPRAISAL_FEE_LIMITS.UNLISTED_PER_UNIT),
    0,
  );
}

/** 수수료 입력이 하나라도 있는가 */
function hasAnyAppraisalFee(fee: AppraisalFeeInput | undefined): boolean {
  return (
    (fee?.realEstateAppraisalFee ?? 0) > 0 ||
    unlistedAppraisalFeeSum(fee) > 0 ||
    (fee?.tangibleAppraisalFee ?? 0) > 0
  );
}

/** 2004.1.1. 전 상속개시·증여분 — 수수료를 입력했지만 차감 규정이 없어 공제하지 않았다. */
export function appraisalFeePreEraNotice(taxType: "inheritance" | "gift"): string {
  const what = taxType === "gift" ? "증여" : "상속";
  const ref = taxType === "gift" ? GIFT.APPRAISAL_FEE : INH.APPRAISAL_FEE;
  return (
    `2004.1.1. 전 ${what}분은 과세표준에서 감정평가수수료를 빼는 규정이 없어 공제하지 않았습니다 ` +
    `(${ref} — ${INH.APPRAISAL_FEE_ERA_ADDENDA}: 2004.1.1. 이후 ${what}분부터 적용).`
  );
}

/**
 * 안내의 근거 표기 — 증여는 상증령 §46의2가 §20의3을 준용한다(파일 머리 주석: 증여에 §20의3을 직접 인용하지 않는다).
 */
function feeEnfRef(taxType: "inheritance" | "gift", para: string): string {
  return taxType === "gift"
    ? `${GIFT.APPRAISAL_FEE_ENF}에 따라 준용하는 ${INH.APPRAISAL_FEE_ENF}${para}`
    : `${INH.APPRAISAL_FEE_ENF}${para}`;
}

/** §20의3② — 1호 수수료를 입력했지만 감정가액으로 신고한 자산이 없어 공제하지 않았다. */
export function appraisalFeeNotAppraisedNotice(taxType: "inheritance" | "gift"): string {
  return `부동산 감정평가 수수료는 감정가액으로 신고·납부한 경우에만 공제됩니다 (${feeEnfRef(taxType, "②")}).`;
}

/** 담보채권액(§66)이 평가액이 된 감정 자산이 있는데 1호 수수료를 뺐다 — 직접 답한 해석례가 없어 알린다(상속세) */
export function securedClaimAppraisalFeeNotice(assetName: string | undefined, deducted: number): string {
  return `감정평가 수수료(확인 필요) — 「${assetName?.trim() || "이름 없음"}」은 감정가액보다 담보채권액(저당권·임대보증금 등)이 커서 담보채권액을 평가액으로 했습니다(상증법 §66). ${feeEnfRef("inheritance", "②")}은 부동산 감정평가 수수료(1호)를 그 감정으로 평가된 가액으로 신고·납부하는 경우에 한해 공제하도록 정합니다. 이 계산은 입력하신 수수료 중 ${deducted.toLocaleString("ko-KR")}원을 공제했습니다. 담보채권액으로 평가한 재산의 감정평가 수수료도 공제되는지 직접 답한 해석례는 찾지 못했습니다. 수수료가 감정가액으로 신고하는 다른 재산에 든 것이면 이 안내와 관계없습니다.`;
}

/** §20의3④ — 수수료를 공제했으면 지급사실 입증서류를 신고와 함께 내야 한다. */
export function appraisalFeeProofNotice(taxType: "inheritance" | "gift"): string {
  return `수수료 지급사실 입증서류를 과세표준 신고와 함께 제출해야 합니다 (${feeEnfRef(taxType, "④")}).`;
}

/**
 * 적격 조특법 특례(창업자금·가업승계)분과 다른 증여분이 함께 있어 수수료를 다른 스트림에서 뺐을 때.
 * 특례 과세표준도 §55① 수수료를 뺀다(조특법 §30의5⑬·§30의6⑤ 준용 — 배제 목록은 §53·§53의2·§56뿐, 별지 제10호의2서식 ㉔).
 * 그러나 폼 전역 수수료 1건을 두 신고서에 나누는 기준은 법령에 없다 — 사용자 결정(2026-12-18 A안): 수수료를 쓸 수 있는 쪽이
 * 특례분뿐일 때만 특례에서 빼고(`specialStreamAppraisalFeeInput`), 섞이면 종전대로 두고 이 안내를 낸다.
 */
export const SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE =
  `감정평가수수료는 일반 증여분에서 뺐습니다 — 특례(창업자금·가업승계) 증여분 자산에 든 수수료가 있다면 그 몫은 ` +
  `특례 과세표준(별지 제10호의2서식 ㉔)에서 빼야 하지만, 한 번 입력한 수수료를 두 신고서에 나누는 기준이 법령에 없어 ` +
  `확인이 필요합니다 (${TAX_CREDIT.STARTUP_FUND}·${TAX_CREDIT.FAMILY_BUSINESS} · ${GIFT.APPRAISAL_FEE}).`;

export const APPRAISAL_FEE_LIMITS = {
  REAL_ESTATE: 5_000_000,
  UNLISTED_PER_UNIT: 10_000_000,
  TANGIBLE: 5_000_000,
} as const;

/**
 * 증여 — 2006.2.9. 전 평가 신청분(2호)·2014.2.21. 전 감정분(3호)의 옛 규정을 수수료 입력에 먼저 반영한다.
 *
 * 스트림별 계산(`calcAppraisalFeeDeduction`)이 아니라 엔진 진입에서 한 번 자른다 — 일반·합산배제·특례 스트림이 1호·2호를
 * 나눠 맡으면 스트림별 한도로는 합산 1천만원을 넘는다. 1호가 차지하는 몫은 감정가액으로 신고한 재산이 있을 때만이다(§20의3②).
 * 반환 입력에는 두 날짜가 없다(다시 조정하지 않는다). 적용할 것이 없으면 null — 날짜가 없으면 현행 규칙이다(필수 입력은 ⑧·⑫).
 */
export function giftAppraisalFeeEraAdjust(input: GiftTaxInput): { input: GiftTaxInput; notices: string[] } | null {
  const fee = input.appraisalFee;
  if (!fee || isBeforeAppraisalFeeDeductionEra(input.giftDate)) return null;
  const { unlistedStockAppraisalApplicationDate: applied, tangibleAppraisalDate: appraised, ...rest } = fee;
  const oldUnlisted =
    !!applied && applied < APPRAISAL_FEE_ERA_DATES.UNLISTED_PER_UNIT_LIMIT_FROM && unlistedAppraisalFeeSum(fee) > 0;
  const oldTangible =
    !!appraised && appraised < APPRAISAL_FEE_ERA_DATES.TANGIBLE_FROM && (fee.tangibleAppraisalFee ?? 0) > 0;
  if (!oldUnlisted && !oldTangible) return null;

  const adjusted: AppraisalFeeInput = { ...rest };
  const notices: string[] = [];
  if (oldUnlisted) {
    const hasAppraisal = input.giftItems.some((i) => (i.valuationMethod ?? resolveValuationMethod(i)) === "appraisal");
    const share1 = hasAppraisal ? Math.min(fee.realEstateAppraisalFee ?? 0, APPRAISAL_FEE_LIMITS.REAL_ESTATE) : 0;
    // 합산 한도(≤1천만원)를 적용한 한 건으로 바꾼다 — 조합별 한도는 먼저 적용한다
    adjusted.unlistedStockAppraisalFees = [
      Math.min(cappedUnlistedFee(fee), APPRAISAL_FEE_PRE_2006_COMBINED_LIMIT - share1),
    ];
    notices.push(
      `2006.2.9. 전에 평가를 신청한 분은 1호·2호 감정평가수수료를 합해 1천만원(1호는 500만원)까지 공제합니다. ` +
        `2호는 평가심의위원회가 제시한 평가가액으로 신고·납부한 경우에만 공제하는데, 이 요건은 입력을 받지 않아 판정하지 않았으므로 ` +
        `확인 필요 (${INH.APPRAISAL_FEE_UNLISTED_ADDENDA_19333}).`,
    );
  }
  if (oldTangible) {
    adjusted.tangibleAppraisalFee = undefined;
    notices.push(
      `2014.2.21. 전에 감정평가를 한 유형재산(3호) 수수료는 공제 규정이 없어 공제하지 않았습니다 ` +
        `(${INH.APPRAISAL_FEE_TANGIBLE_ADDENDA_25195}).`,
    );
  }
  return { input: { ...input, appraisalFee: adjusted }, notices };
}

/**
 * 증여 2-스트림(일반 + 합산배제)에서 2·3호 수수료를 한 번만 공제하기 위한 배분.
 *
 * 수수료 입력은 폼 전역 1건이다. 1호는 감정가액 자산이 있는 스트림만 공제한다(§20의3② — M-2 가드).
 * 2·3호는 그런 요건이 없어 두 스트림이 각각 전액을 빼고 있었다(2026-12-18 실측: 2호 800만이 두 번 차감).
 * 규칙: 일반 스트림에 증여재산이 있으면 일반 스트림이, 없으면 합산배제 스트림이 2·3호를 공제한다.
 */
export function appraisalFee23GoesToMainStream(mainItemCount: number, excludedItemCount: number): boolean {
  return mainItemCount > 0 || excludedItemCount === 0;
}

/** 2·3호를 뺀 수수료 입력 — 2·3호를 공제하지 않는 스트림에 넘긴다. */
export function withoutAppraisalFee23(fee: AppraisalFeeInput | undefined): AppraisalFeeInput | undefined {
  if (!fee) return fee;
  return { ...fee, unlistedStockAppraisalFees: undefined, tangibleAppraisalFee: undefined };
}

/**
 * 적격 특례 스트림이 맡는 수수료 입력 — 수수료를 쓸 수 있는 쪽이 특례분뿐일 때만(사용자 결정 2026-12-18 A안):
 *   - 1호: 감정가액으로 신고한 자산이 특례분에만 있다(§20의3② 요건이 특례분에서만 선다)
 *   - 2·3호: 일반·합산배제 증여재산이 없다(그 스트림 자산이 없다)
 * 맡지 않은 호는 `rest`로 종전 배분(`mainStreamAppraisalFee` · 합산배제)에 넘긴다. 특례 미적격이면 특례 자산이 일반으로
 * 폴백하므로 맡지 않는다.
 */
export function specialStreamAppraisalFeeInput(
  fee: AppraisalFeeInput | undefined,
  p: {
    specialEligible: boolean;
    specialHasAppraisal: boolean;
    otherHasAppraisal: boolean;
    otherHasItems: boolean;
    /** 증여일 — 2004.1.1. 전이면 나눌 수수료가 없다(`isBeforeAppraisalFeeDeductionEra`) */
    baseDate: string;
  },
): { special: AppraisalFeeInput | undefined; rest: AppraisalFeeInput | undefined; splitUnresolved: boolean } {
  if (!fee || !p.specialEligible || isBeforeAppraisalFeeDeductionEra(p.baseDate)) {
    return { special: undefined, rest: fee, splitUnresolved: false };
  }
  const fee1 = (fee.realEstateAppraisalFee ?? 0) > 0;
  const fee23 = unlistedAppraisalFeeSum(fee) > 0 || (fee.tangibleAppraisalFee ?? 0) > 0;
  const take1 = fee1 && p.specialHasAppraisal && !p.otherHasAppraisal;
  const take23 = fee23 && !p.otherHasItems;
  const special: AppraisalFeeInput | undefined =
    take1 || take23
      ? {
          ...fee,
          realEstateAppraisalFee: take1 ? fee.realEstateAppraisalFee : undefined,
          unlistedStockAppraisalFees: take23 ? fee.unlistedStockAppraisalFees : undefined,
          tangibleAppraisalFee: take23 ? fee.tangibleAppraisalFee : undefined,
        }
      : undefined;
  const rest: AppraisalFeeInput = {
    ...fee,
    realEstateAppraisalFee: take1 ? undefined : fee.realEstateAppraisalFee,
    unlistedStockAppraisalFees: take23 ? undefined : fee.unlistedStockAppraisalFees,
    tangibleAppraisalFee: take23 ? undefined : fee.tangibleAppraisalFee,
  };
  // 특례분 몫이 있을 수 있는데 다른 스트림이 맡은 경우 — 1호는 특례분도 감정가 신고, 2·3호는 다른 증여재산이 있다
  const splitUnresolved = (fee1 && p.specialHasAppraisal && !take1) || (fee23 && !take23);
  return { special, rest, splitUnresolved };
}

/**
 * 일반 스트림 수수료 — 2·3호를 맡았더라도 일반 스트림 과세표준을 실제로 줄이지 못하는 몫(`carry23`)은
 * 합산배제 스트림으로 넘긴다. 넘기지 않으면 그 몫이 한 번도 효과를 내지 못한다
 * (예: 일반 현금 3천만 ≤ 증여재산공제 5천만 + 명의신탁 3억, 2호 800만).
 *
 * - 합산배제 스트림이 없으면(`excludedStreamExists` false) 넘기지 않는다 — 받을 곳이 없다(단일 스트림 표시 유지).
 * - 1호는 일반 스트림 감정가 자산의 수수료라 넘기지 않는다. `room = capacity − 1호`.
 * - 과세최저한(`taxBaseMinimum`): 과세표준이 그 미만이면 0이 되므로, 2·3호는 `room − 최저한 + 1`(과세표준을
 *   최저한 바로 아래로 내리는 금액)까지만 일반 스트림이 흡수한다. room이 최저한 미만이면 흡수할 몫이 없다.
 *
 * 반환 `result.total`은 일반 스트림이 실제로 뺀 금액(1호 + 흡수한 2·3호)이다.
 */
export function mainStreamAppraisalFee(
  fee: AppraisalFeeInput | undefined,
  ctx: { hasAppraisalValuation: boolean; taxType: "gift"; baseDate: string },
  opts: { fee23ToMain: boolean; excludedStreamExists: boolean; capacity: number; taxBaseMinimum: number },
): { result: AppraisalFeeResult; carry23: number } {
  const full = calcAppraisalFeeDeduction(opts.fee23ToMain ? fee : withoutAppraisalFee23(fee), ctx);
  if (!opts.fee23ToMain || !opts.excludedStreamExists) return { result: full, carry23: 0 };
  const fee1 = calcAppraisalFeeDeduction(withoutAppraisalFee23(fee), ctx).total;
  const fee23 = full.total - fee1;
  const room = opts.capacity - fee1;
  const absorbable = room <= 0 ? 0 : opts.taxBaseMinimum > 0 ? Math.max(0, room - opts.taxBaseMinimum + 1) : room;
  const carry23 = Math.max(0, fee23 - absorbable);
  if (carry23 <= 0) return { result: full, carry23: 0 };
  return {
    result: {
      ...full,
      total: full.total - carry23,
      breakdown: [
        ...full.breakdown,
        {
          label: "2·3호 중 일반 증여 과세표준을 줄이지 못하는 부분 — 합산배제 증여재산에서 공제",
          amount: -carry23,
          lawRef: GIFT.APPRAISAL_FEE_ENF,
        },
      ],
    },
    carry23,
  };
}

/**
 * 증여 결과 안내 — 일반·합산배제 두 스트림을 합쳐 한 번만 낸다.
 *
 * 스트림별 `warnings`를 그대로 합치면 틀린 안내가 나온다: 일반 스트림에 감정가 자산이 없고 합산배제 스트림에 있으면
 * 일반 쪽은 「1호는 공제되지 않는다」고 하는데 합산배제 스트림이 1호를 실제로 공제한다(2026-12-18 실측 −3,000,000).
 * 합산배제 스트림의 안내는 결과에 실리지도 않았다.
 *
 * @param anyStreamHasAppraisalValuation 일반·합산배제·적격 특례 스트림 중 감정가액으로 신고한 자산이 있다(1호를 공제한 스트림이 있다)
 * @param specialSplitUnresolved 특례분 몫이 있을 수 있는 수수료를 다른 스트림이 맡았다(`specialStreamAppraisalFeeInput`)
 * @param deductedTotal 세 스트림이 실제로 뺀 수수료 합계
 */
export function giftAppraisalFeeNotices(
  fee: AppraisalFeeInput | undefined,
  p: { anyStreamHasAppraisalValuation: boolean; deductedTotal: number; specialSplitUnresolved?: boolean; baseDate: string },
): string[] {
  if (isBeforeAppraisalFeeDeductionEra(p.baseDate)) {
    return hasAnyAppraisalFee(fee) ? [appraisalFeePreEraNotice("gift")] : [];
  }
  const out: string[] = [];
  if ((fee?.realEstateAppraisalFee ?? 0) > 0 && !p.anyStreamHasAppraisalValuation) {
    out.push(appraisalFeeNotAppraisedNotice("gift"));
  }
  if (p.specialSplitUnresolved) out.push(SPECIAL_STREAM_APPRAISAL_FEE_SPLIT_NOTICE);
  if (p.deductedTotal > 0) out.push(appraisalFeeProofNotice("gift"));
  return out;
}

/**
 * @param fee 감정평가수수료 입력 (미입력 시 0)
 * @param ctx.hasAppraisalValuation §20의3② — 감정가액으로 신고한 자산 존재 여부 (1호 eligibility)
 * @param ctx.taxType lawRef 분기 (상속 §20의3 / 증여 §46의2 준용)
 * @param ctx.baseDate 상속개시일·증여일 — 2004.1.1. 전이면 공제하지 않는다(`isBeforeAppraisalFeeDeductionEra`)
 */
export function calcAppraisalFeeDeduction(
  fee: AppraisalFeeInput | undefined,
  ctx: { hasAppraisalValuation: boolean; taxType: "inheritance" | "gift"; baseDate: string },
): AppraisalFeeResult {
  if (!fee) return { total: 0, breakdown: [], warnings: [] };
  if (isBeforeAppraisalFeeDeductionEra(ctx.baseDate)) {
    return { total: 0, breakdown: [], warnings: hasAnyAppraisalFee(fee) ? [appraisalFeePreEraNotice(ctx.taxType)] : [] };
  }

  const breakdown: AppraisalFeeBreakdownItem[] = [];
  const warnings: string[] = [];
  const enfRef = ctx.taxType === "inheritance" ? INH.APPRAISAL_FEE_ENF : GIFT.APPRAISAL_FEE_ENF;
  const refSuffix = ctx.taxType === "gift" ? " (§20의3 준용)" : "";

  // 1호 부동산 등 — §20의3②: 감정가액으로 신고·납부한 경우에만 공제
  const realEstateInput = fee.realEstateAppraisalFee ?? 0;
  let realEstate = 0;
  if (realEstateInput > 0) {
    if (ctx.hasAppraisalValuation) {
      realEstate = Math.min(realEstateInput, APPRAISAL_FEE_LIMITS.REAL_ESTATE);
      breakdown.push({
        label: "부동산 등 감정평가 수수료 (1호)",
        amount: realEstate,
        lawRef: `${enfRef} 1호${refSuffix}`,
      });
    } else {
      warnings.push(appraisalFeeNotAppraisedNotice(ctx.taxType));
    }
  }

  // 2호 비상장주식 신용평가 — 법인·기관 조합마다 1천만
  let unlisted = 0;
  if (unlistedAppraisalFeeSum(fee) > 0) {
    unlisted = cappedUnlistedFee(fee);
    breakdown.push({
      label: "비상장주식 등 신용평가 수수료 (2호)",
      amount: unlisted,
      lawRef: `${enfRef} 2호${refSuffix}`,
    });
  }

  // 3호 유형재산 (서화·골동품 등)
  const tangibleInput = fee.tangibleAppraisalFee ?? 0;
  let tangible = 0;
  if (tangibleInput > 0) {
    tangible = Math.min(tangibleInput, APPRAISAL_FEE_LIMITS.TANGIBLE);
    breakdown.push({
      label: "서화·골동품 등 유형재산 감정수수료 (3호)",
      amount: tangible,
      lawRef: `${enfRef} 3호${refSuffix}`,
    });
  }

  const total = realEstate + unlisted + tangible;
  if (total > 0) {
    warnings.push(appraisalFeeProofNotice(ctx.taxType));
  }
  return { total, breakdown, warnings };
}
