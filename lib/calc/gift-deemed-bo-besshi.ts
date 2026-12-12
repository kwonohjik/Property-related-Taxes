/**
 * 별지 제10호의4서식(§45의4 사업기회 증여의제 신고용) 본표 ㉓~㉞ 세액 칸 — 표시 전용 파생값.
 * 계획: docs/02-design/features/gift-45-4-besshi10-4.plan.md §2.2.
 *
 * - 당초(개시사업연도) 신고: 증여세 마법사 결과의 합산배제 스트림(§55①2호)에서 읽는다. §45의4 항목 하나만 있는 계산에서만 채운다.
 * - 정산(2년경과연도) 신고: 사업기회 결과의 정산 echo에서 읽는다. ㉗ 개시사업연도 산출세액을 빼고 ㉘ 신고세액공제는
 *   (㉖ − ㉗) × 공제율 — 국세청 2026 신고안내 사례 1 기재례(㉘ 1,425,600 = (902,060,000 − 854,540,000) × 3%).
 */
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { DEFAULT_INHERITANCE_GIFT_BRACKETS } from "@/lib/tax-engine/inheritance-gift-common";
import type { BoRosterEcho } from "@/lib/tax-engine/gift-deemed/types";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { BusinessOpportunitySettlementDetail } from "@/lib/tax-engine/gift-deemed/types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface BoBesshiTaxCells {
  /** ㉓ 증여세과세가액 */
  taxableValue: number;
  /** ㉔ 과세표준 */
  taxBase: number;
  /** ㉕ 세율(%) — 과세표준이 속한 §56 구간 */
  ratePct: number;
  /** ㉖ 산출세액 */
  computedTax: number;
  /** ㉗ 개시사업연도 산출세액 — 정산만 */
  initialComputedTax?: number;
  /** ㉘ 신고세액공제 */
  filingCredit: number;
  /** ㉙ 신고불성실가산세 · ㉚ 납부지연가산세 */
  underreportPenalty: number;
  latePaymentPenalty: number;
  /** ㉛ 차가감 자진납부할 세액 — 정산 환급(㉖ < ㉗)이면 undefined */
  payable?: number;
  /** ㉜ 연부연납 · ㉝ 분납 · ㉞ 신고납부 */
  installment?: number;
  split?: number;
  reportPay?: number;
}

/** ㉕ — 과세표준이 속한 §56 구간 세율(%) */
export function boBesshiRatePct(taxBase: number): number {
  const b = DEFAULT_INHERITANCE_GIFT_BRACKETS.find((br) => taxBase >= br.min && (br.max === null || taxBase <= br.max));
  return b ? +(b.rate * 100).toFixed(2) : 0;
}

/** 정산 신고 본표 — 엔진 정산 echo에서 파생. `mismatch`: ㉛이 엔진 추가 납부세액(정산세액 − 당초 납부세액)과 다르다 */
export function boSettlementTaxCells(s: BusinessOpportunitySettlementDetail): BoBesshiTaxCells & { refund: boolean; mismatch: boolean } {
  const diff = s.computedTax - s.initialComputedTax;
  const refund = diff < 0;
  const filingCredit = !refund && s.filingCredit > 0 ? applyRate(diff, s.filingCreditRate) : 0;
  const payable = refund ? undefined : diff - filingCredit;
  return {
    taxableValue: s.appliedValue,
    taxBase: s.appliedValue,
    ratePct: boBesshiRatePct(s.appliedValue),
    computedTax: s.computedTax,
    initialComputedTax: s.initialComputedTax,
    filingCredit,
    underreportPenalty: 0,
    latePaymentPenalty: 0,
    payable,
    reportPay: payable,
    refund,
    mismatch: payable !== undefined && payable !== s.additionalTax,
  };
}

/**
 * 정산 신고 본표 입력 — 사업기회 결과 화면(`BoBesshiDeemedSection`)과 정산 PDF(`BoBesshiSettlementPdfPages`)가 같은 값·같은 안내를 쓴다.
 * 본표 ⑲ = 개시~정산사업연도 이익 합계(부표3 ㉘), ㉑ = 정산 배당 공제, ㉒ = 정산증여의제이익.
 */
export function boSettlementSectionProps(s: BusinessOpportunitySettlementDetail) {
  const tax = boSettlementTaxCells(s);
  const notes = [
    "㉗ 개시사업연도 산출세액은 입력한 당초 증여의제이익에 세율을 적용한 금액이고, ㉘ 신고세액공제는 (㉖ − ㉗)에 공제율을 곱했습니다(국세청 2026 신고안내 사례 1 기재례).",
    ...(tax.refund ? ["정산 산출세액이 개시사업연도 산출세액보다 적어 ㉛을 비워 두었습니다 — 환급세액은 위 정산 카드를 보세요(법 §45의4③ 단서)."] : []),
    ...(tax.mismatch
      ? [`㉛(${tax.payable?.toLocaleString("ko-KR")}원)이 정산 카드의 추가 납부할 세액(${s.additionalTax.toLocaleString("ko-KR")}원)과 다릅니다 — 정산 카드는 입력한 당초 납부세액을 뺀 금액입니다. 당초 기한 후 신고 등으로 납부세액이 다르면 어느 쪽을 적는지 확인이 필요합니다.`]
      : []),
    ...(s.concurrent45_3Profit !== undefined ? ["㉓·㉔는 §45의3 동시적용연도 이익과 비교한 세액 계산 기준 금액입니다(기획재정부 재산세제과-882)."] : []),
  ];
  return {
    phase: "settlement" as const,
    profit: s.profitTotal,
    dividendDeduction: s.dividendDeduction,
    value: s.settlementValue,
    tax,
    notes,
  };
}

/**
 * 당초 신고 본표 — 증여세 결과의 합산배제 스트림(§55①2호 증여의제이익)이 유일한 과세분일 때만.
 * 다른 신고서 스트림이 섞이면 undefined(세액 칸 빈칸 — 이 서식은 수증자별·수혜법인별 신고서다).
 */
export function boInitialTaxCellsFromGift(r: GiftTaxResult): BoBesshiTaxCells | undefined {
  const a = r.aggregationExcludedDetail;
  if (!a || a.classes?.length !== 1 || a.classes[0] !== "deemed_profit") return undefined;
  // 일반분·특례분 등 다른 신고서 스트림이 함께 있으면 몫이 갈린다(gift-penalty-streams) — 호출부는 항목이 하나인지도 본다
  if (r.penaltyStreams !== undefined) return undefined;
  const installment = r.installmentPayment ?? 0;
  const split = r.cashDeferred ?? 0;
  const payable = r.totalPayableWithPenalty ?? r.finalTax;
  return {
    taxableValue: a.grossValue,
    taxBase: a.taxBase,
    ratePct: boBesshiRatePct(a.taxBase),
    computedTax: a.computedTax + a.generationSkipSurcharge,
    filingCredit: a.totalCredit,
    underreportPenalty: r.underreportPenalty ?? 0,
    latePaymentPenalty: r.latePaymentPenalty ?? 0,
    payable,
    installment,
    split,
    reportPay: Math.max(0, payable - installment - split),
  };
}

type Ratio = { numer: number; denom: number };

/**
 * 본표 ⑳·㉒ 직접·간접 행 — 간접보유비율을 입력했을 때만(없으면 undefined → 합계 한 칸).
 * ㉒ 직접분 = ㉒ × 직접비율 ÷ 직·간접 합계비율(원 미만 절사), 간접분 = ㉒ − 직접분 —
 * 국세청 2026 신고안내 사례 1 기재례(작성방법 「수증자의 직·간접 주식보유비율로 안분」):
 * 당초 2,536,350,000 → 직접 2,305,772,727 · 간접 230,577,273, 정산 2,655,150,000 → 직접 2,413,772,727 · 간접 241,377,273.
 */
export function boDirectIndirectSplit(
  total: Ratio,
  indirect: Ratio | undefined,
  value: number,
): { directRatio: Ratio; indirectRatio: Ratio; directValue: number; indirectValue: number } | undefined {
  if (!indirect || total.numer <= 0 || total.denom <= 0 || indirect.denom <= 0) return undefined;
  const totalScaled = BigInt(total.numer) * BigInt(indirect.denom);
  const directScaled = totalScaled - BigInt(indirect.numer) * BigInt(total.denom);
  if (directScaled < 0n) return undefined;
  const directValue = value > 0 ? Number((BigInt(value) * directScaled) / totalScaled) : 0;
  return {
    directRatio: { numer: Number(directScaled), denom: total.denom * indirect.denom },
    indirectRatio: indirect,
    directValue,
    indirectValue: Math.max(0, value) - directValue,
  };
}

/** 부표2가 필요한 구조 — 법인주주가 둘 이상이거나 법인주주의 주주 중 법인이 있다(부표1 작성방법 4). 화면·PDF 공용 술어 */
export const boNeedsSchedule2 = (roster: BoRosterEcho): boolean =>
  roster.paths.some((p) => p.chain.length > 1) || new Set(roster.paths.map((p) => p.chain[0]?.name)).size > 1;

/** 증여세 결과 화면·PDF의 별지 제10호의4서식 본표(당초 신고) 입력 — 한 곳에서 파생해 화면과 PDF가 같은 값을 쓴다 */
export function boGiftSectionProps(
  detail: NonNullable<DeemedGiftResult["businessOpportunityDetail"]>,
  result: GiftTaxResult,
  singleItem: boolean,
) {
  const form = detail.form;
  const tax = singleItem ? boInitialTaxCellsFromGift(result) : undefined;
  return {
    phase: "initial" as const,
    profit: form?.years[0]?.profit ?? detail.profit,
    dividendDeduction: detail.dividendDeduction,
    value: detail.preDividendValue - detail.dividendDeduction,
    tax,
    notes: tax
      ? []
      : ["이 계산에는 사업기회 증여의제이익 말고 다른 증여도 있어 ㉓~㉞ 세액 칸을 비워 두었습니다 — 이 서식은 수증자별·수혜법인별로 따로 작성합니다."],
  };
}

/**
 * 부표1 라. ㉖ 「중소기업 또는 수혜법인이 50% 이상 출자한 법인여부」 — 사업기회를 제공한 특수관계법인(증여자)이 영 §34의4⑦(중소기업)·⑧(수혜법인이
 * 주식 50% 이상 보유)의 과세 제외 법인인지. 두 경우는 엔진이 `applied=false`로 제외하므로(`businessOpportunityEraBlock`·제외 사유 — 현행·2016 시행본 모두
 * 실측: 두 입력이 모두 꺼진 경우에만 과세) 이 서식이 나오는 건 항상 「해당 없음」이다. 서식 원문에 적는 값의 표기(여·부 등)는 정해져 있지 않아 뜻이 분명한 문구를 쓴다.
 * 화면(`BoBesshiSchedule1`)과 PDF(`GiftBoRosterBesshiPdf`)가 이 상수를 함께 쓴다.
 */
export const BO_PROVIDER_EXCLUSION_NONE = "해당 없음";

