/**
 * 결과 맨 위 금액(헤드라인) — 세목·결과 모양별 **정본 정의** (RO2612 A1).
 *
 * 결과 PDF 헤드라인(`ResultPdfDocument`)·이력 카드(`HistoryClient`)·이력 드로어(`HistoryDetailDrawer`)가
 * 이 한 곳을 함께 쓴다. 종전에는 세 곳이 각자 필드를 골라 화면과 어긋났다.
 *  - 상속: 별지9호 ㊶ 납부할 세액(`inheritanceForm9TotalPayable` — 결정세액 − §74 징수유예 + 면제분 납부세액 + 가산세)
 *    — 화면 과세 요약·PDF 과세 요약·별지9호와 같은 값
 *  - 증여: 가산세가 있으면 결정세액 + 가산세(`totalPayableWithPenalty`) — 화면 G-07 B1·IG-068과 같은 축
 *  - 취득세: 감면 후 최종 납부세액(`totalTaxAfterReduction`) — `totalTax`는 감면 전
 *  - 양도 수정신고·경정청구: `AmendmentResultCard`와 같은 축(추가 납부세액 / 환급 청구세액)
 *  - 양도 다건(연간 합산): 예정신고 기납부세액 정산(소득세법 §111③) 후 「납부할 세액」
 *  - 종부세: `grandTotal`(별도 고지 재산세 포함) — 화면 라벨 「종합 납부 합계」
 *  - 주식(이력): 결과 화면 「총 납부세액」과 같은 지방소득세 포함 값 — 단건 `finalTax + localIncomeTax`,
 *    다종목 `totalFinalTax + totalLocalIncomeTax`(가산세는 엔진이 finalTax에 이미 넣는다 · history-restore-04 사용자 결정)
 */
import type { AmendmentDetail } from "@/lib/tax-engine/types/transfer-amendment.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { ADDITIONAL_LOCAL_TAX_LABEL } from "@/lib/tax-engine/transfer-tax-amendment";
import { REFUND_LOCAL_TAX_LABEL } from "@/lib/tax-engine/transfer-tax-amendment";
import { inheritanceForm9TotalPayable } from "@/lib/calc/filing-form-9-data";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";

type R = Record<string, unknown>;

export type HeadlineTax =
  | { kind: "exempt" }
  | {
      kind: "amount";
      /** 결과 화면 맨 위 금액의 라벨 */
      label: string;
      amount: number;
      /** 수정신고·경정청구 축이면 그 정정 상세 — 이력 라벨·PDF 보조 줄이 쓴다 */
      amendment?: AmendmentDetail;
    };

export const DEFAULT_HEADLINE_LABEL = "총 납부세액";

const n = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);
const amount = (label: string, value: number, amendment?: AmendmentDetail): HeadlineTax => ({
  kind: "amount",
  label,
  amount: value,
  ...(amendment ? { amendment } : {}),
});

/**
 * 다건(연간 합산) 「납부할 세액」 = §111③ 정산 후 국세·지방세(`settlementTotalDue`)
 * + 정산 축 밖의 농어촌특별세 + 농특세 납부지연가산세 + 지방소득세 가산세.
 * 화면 `MultiTransferTaxSummaryCard`의 맨 아래 금액과 같은 식이다(그 카드도 이 함수를 쓴다).
 */
export function multiTransferFinalDue(r: {
  settlementTotalDue: number;
  ruralSurtax?: number;
  ruralSurtaxDelayedPenalty?: number;
  localIncomePenalty?: number;
}): number {
  return r.settlementTotalDue + (r.ruralSurtax ?? 0) + (r.ruralSurtaxDelayedPenalty ?? 0) + (r.localIncomePenalty ?? 0);
}

/**
 * 다건(연간 합산) §111③ 정산 구성 — 「납부할 세액」이 세액 합계에서 어떻게 나왔는지(세액 합계 − 기납부 + 환급).
 * 예정신고 기납부세액(국세·지방소득세)이 **있을 때만** 값이 있다 — 없으면 납부할 세액 = 세액 합계(정산 항등)라 보조 정보가 없다.
 * 결과 PDF 헤드라인 보조 줄과 이력 드로어 요약이 같은 조건·같은 값을 쓴다(RO2612 A1 후속).
 */
export function multiTransferSettlementBreakdown(
  r: R,
): { totalBeforePrior: number; priorPaid: number; refund: number } | undefined {
  const total = n(r.totalTax);
  if (n(r.settlementTotalDue) === undefined || total === undefined) return undefined;
  const priorPaid = (n(r.priorPaidTax) ?? 0) + (n(r.priorPaidLocalTax) ?? 0);
  if (priorPaid <= 0) return undefined;
  return { totalBeforePrior: total, priorPaid, refund: (n(r.settlementRefund) ?? 0) + (n(r.settlementLocalRefund) ?? 0) };
}

/** 수정신고·경정청구 맨 위 금액의 라벨·값 — 결과 화면 `AmendmentResultCard` 히어로도 이 함수를 쓴다. */
export function amendmentHeadlineOf(d: AmendmentDetail): { label: string; amount: number } {
  const scope = d.ruralSurtax ? " (양도소득세)" : "";
  return d.correctionKind === "refund_claim"
    ? { label: `환급 청구세액${scope}`, amount: d.refundTax ?? 0 }
    : { label: `수정신고 추가 납부세액${scope}`, amount: d.totalPayable };
}

/** 수정신고·경정청구의 지방소득세 줄 — 정정 방향이 국세와 다르면 지방 쪽 방향대로 쓴다. 결과 카드와 PDF가 함께 쓴다. */
export function amendmentLocalTaxRow(d: AmendmentDetail): { label: string; amount: number } {
  const refund = d.refundLocalIncomeTax ?? 0;
  const isRefund = d.correctionKind === "refund_claim" ? !(d.additionalLocalIncomeTax > 0) : refund > 0;
  return isRefund ? { label: REFUND_LOCAL_TAX_LABEL, amount: refund } : { label: ADDITIONAL_LOCAL_TAX_LABEL, amount: d.additionalLocalIncomeTax };
}

/** 수정신고·경정청구 — `AmendmentResultCard` 맨 위 금액과 같은 라벨·값. */
function amendmentHeadline(r: R): HeadlineTax | undefined {
  const d = r.amendmentDetail as AmendmentDetail | undefined;
  if (!d || typeof d !== "object") return undefined;
  const h = amendmentHeadlineOf(d);
  return amount(h.label, h.amount, d);
}

/**
 * 상속 — 별지9호 ㊶(`inheritanceForm9TotalPayable`). 화면 과세 요약 「총 납부세액 (…)」 행(`InheritanceTaxSummaryCard`)이
 * 이 라벨·값을 그대로 쓴다. PDF 과세 요약(`buildInheritanceSummaryRows`)도 같은 구성이다. ㉗·㊱·가산세가 모두 없으면 ㊶ = 결정세액이라 기본 라벨.
 */
function inheritanceHeadline(r: R): HeadlineTax | undefined {
  if (n(r.finalTax) === undefined) return undefined;
  const result = r as unknown as InheritanceTaxResult;
  const deferred = n(r.culturalHeritageDeferredTax) ?? 0;
  const exempted = bequestCorporateExemptedPayable(result);
  const penalty = (n(r.underreportPenalty) ?? 0) + (n(r.latePaymentPenalty) ?? 0);
  const total = inheritanceForm9TotalPayable(result);
  if (deferred <= 0 && exempted <= 0 && penalty <= 0) return amount(DEFAULT_HEADLINE_LABEL, total);
  const label =
    "총 납부세액 (결정세액" +
    (deferred > 0 ? " − 징수유예" : "") +
    (exempted > 0 ? " + 면제분 납부세액" : "") +
    (penalty > 0 ? " + 가산세" : "") +
    (deferred > 0 || exempted > 0 ? " · 별지9호 ㊶" : "") +
    ")";
  return amount(label, total);
}

const isRefundClaim = (r: R) =>
  (r.amendmentDetail as AmendmentDetail | undefined)?.correctionKind === "refund_claim";

/**
 * 엔진 결과(래핑 없는 결과 객체)의 헤드라인. `taxType`은 결과 PDF의 세목 키다
 * (`transfer_multi` = 다건 `AggregateTransferResult`).
 */
export function resolveHeadlineTax(taxType: string, r: R): HeadlineTax | undefined {
  // 비과세 경정청구는 🎉 대신 환급 카드가 먼저다(화면 TransferTaxResultView [F13]).
  if (r.isExempt === true && !isRefundClaim(r)) return { kind: "exempt" };
  const pick = (v: number | undefined, label = DEFAULT_HEADLINE_LABEL) =>
    v === undefined ? undefined : amount(label, v);
  switch (taxType) {
    case "transfer":
    case "transfer_foreign":
      return amendmentHeadline(r) ?? pick(n(r.totalTax));
    case "transfer_multi": {
      const amend = amendmentHeadline(r);
      if (amend) return amend;
      const due = n(r.settlementTotalDue);
      return due === undefined
        ? pick(n(r.totalTax))
        : amount("납부할 세액", multiTransferFinalDue({
            settlementTotalDue: due,
            ruralSurtax: n(r.ruralSurtax),
            ruralSurtaxDelayedPenalty: n(r.ruralSurtaxDelayedPenalty),
            localIncomePenalty: n(r.localIncomePenalty),
          }));
    }
    case "acquisition":
      return pick(n(r.totalTaxAfterReduction) ?? n(r.totalTax));
    case "inheritance":
      return inheritanceHeadline(r) ?? pick(n(r.totalTax));
    case "gift": {
      const withPenalty = n(r.totalPayableWithPenalty);
      if (withPenalty !== undefined) return amount("총 납부세액 (결정세액 + 가산세)", withPenalty);
      return pick(n(r.finalTax) ?? n(r.totalTax));
    }
    case "property":
      return pick(n(r.totalPayable) ?? n(r.totalTax));
    case "comprehensive_property":
      return pick(n(r.grandTotal) ?? n(r.totalTax), n(r.grandTotal) !== undefined ? "종합 납부 합계" : DEFAULT_HEADLINE_LABEL);
    default:
      return pick(n(r.totalTax));
  }
}

/**
 * 이력(IndexedDB `resultData`)에 저장된 결과의 헤드라인. 이력은 세목별로 래핑 모양이 달라
 * 키로 가른다 — 양도 단건·겸용 `{result}`, 일괄 `{aggregated}`, 다건은 `AggregateTransferResult` 최상위,
 * 취득·재산·종부·상속·증여·주식은 결과 객체 최상위.
 */
export function resolveStoredHeadlineTax(resultData: R | null | undefined): HeadlineTax | undefined {
  if (!resultData) return undefined;
  const inner = resultData.result as R | undefined;
  if (inner) {
    if (inner.isExempt && !isRefundClaim(inner)) return { kind: "exempt" };
    const amend = amendmentHeadline(inner);
    if (amend) return amend;
    if (typeof inner.totalTax === "number") return amount(DEFAULT_HEADLINE_LABEL, inner.totalTax);
    if (typeof inner.finalTax === "number") return amount(DEFAULT_HEADLINE_LABEL, inner.finalTax);
    // 겸용주택(mode:"mixed-use") — 납부세액이 result.total 한 단계 깊음
    const mixedTotal = n((inner.total as R | undefined)?.totalPayable);
    if (mixedTotal !== undefined) return amount(DEFAULT_HEADLINE_LABEL, mixedTotal);
  }
  const agg = resultData.aggregated as R | undefined;
  if (agg && typeof agg === "object") {
    const amend = amendmentHeadline(agg);
    if (amend) return amend;
    if (typeof agg.totalTax === "number") return amount(DEFAULT_HEADLINE_LABEL, agg.totalTax);
  }
  if (resultData.isExempt && !isRefundClaim(resultData)) return { kind: "exempt" };
  // 상속 — 별지9호 ㊶(징수유예·면제분 납부세액·가산세 반영). grossEstateValue는 상속 결과에만 있는 키다.
  if (typeof resultData.grossEstateValue === "number" && typeof resultData.finalTax === "number") {
    return resolveHeadlineTax("inheritance", resultData);
  }
  // 다건 양도(AggregateTransferResult 최상위). 주식 다종목(totalFinalTax)은 정산을 `settlement` 객체 안에만 실어
  // 최상위 settlementTotalDue가 없다 — 아래 totalFinalTax 가드는 방어용이다.
  if (
    typeof resultData.totalTax === "number" &&
    typeof resultData.settlementTotalDue === "number" &&
    resultData.totalFinalTax === undefined
  ) {
    return resolveHeadlineTax("transfer_multi", resultData);
  }
  // 취득세 — 감면 후 최종 납부세액(이 키는 취득세 결과에만 있다)
  if (typeof resultData.totalTaxAfterReduction === "number") return resolveHeadlineTax("acquisition", resultData);
  if (typeof resultData.totalTax === "number") return amount(DEFAULT_HEADLINE_LABEL, resultData.totalTax);
  // 주식 다종목 합산 — StockTransferAggregateResult는 최상위에 totalFinalTax를 싣는다.
  // finalTax보다 **먼저** 본다: 종전에는 합산 이력이 마지막 종목 per-item 결과로 저장돼
  // 차손 종목이 마지막이면 「납부세액 0」이 떴다(계획서 §2 G-B).
  // 값은 화면 「합계 납부세액」 카드의 「합계」 = 결정세액(가산세 포함) + 지방소득세(history-restore-04).
  if (typeof resultData.totalFinalTax === "number") {
    return amount(DEFAULT_HEADLINE_LABEL, resultData.totalFinalTax + (n(resultData.totalLocalIncomeTax) ?? 0));
  }
  // 증여 — 가산세가 있으면 결정세액 + 가산세(주식 단건 finalTax는 이 키가 없어 아래로 간다)
  if (typeof resultData.totalPayableWithPenalty === "number") return resolveHeadlineTax("gift", resultData);
  // 주식 단건 — 화면 「총 납부세액 (양도세 + 지방세)」 = finalTax(가산세 포함) + localIncomeTax(history-restore-04).
  // 증여는 localIncomeTax 키가 없어 결정세액 그대로다.
  if (typeof resultData.finalTax === "number") {
    return amount(DEFAULT_HEADLINE_LABEL, resultData.finalTax + (n(resultData.localIncomeTax) ?? 0));
  }
  // 재산세(totalPayable) · 종부세(grandTotal) — 결과 객체를 최상위에 직접 저장(래핑 없음)
  if (typeof resultData.totalPayable === "number") return amount(DEFAULT_HEADLINE_LABEL, resultData.totalPayable);
  if (typeof resultData.grandTotal === "number") return resolveHeadlineTax("comprehensive_property", resultData);
  return undefined;
}

/** 이력 카드·드로어 「납부세액」 자리의 표시값 — 비과세는 「비과세」, 값이 없으면 「-」. */
export function extractTotalTax(resultData: R): string {
  const h = resolveStoredHeadlineTax(resultData);
  if (!h) return "-";
  return h.kind === "exempt" ? "비과세" : h.amount.toLocaleString("ko-KR");
}

/**
 * 이력 카드·드로어 헤드라인 라벨 — 정정(수정신고·경정청구)이면 화면 정정 카드와 같은 라벨, 그 밖에는 「납부세액」.
 * 동시증여 추가 건이 함께 저장된 증여 이력은 헤드라인 금액이 건 0(화면 맨 위 카드)뿐이라 「주 건(건 0) 납부세액」 —
 * 화면 「수증자 총 납부세액 합계」 카드의 「건 0」 행과 같은 이름이다(합계는 드로어 요약 행).
 */
export function historyHeadlineLabel(resultData: R): string {
  const h = resolveStoredHeadlineTax(resultData);
  if (h?.kind === "amount" && h.amendment) return h.label;
  const extra = resultData.simultaneousResults;
  return Array.isArray(extra) && extra.length > 0 ? "주 건(건 0) 납부세액" : "납부세액";
}

/** 주식 평가 이력 — 총 평가액 표시값(카드·드로어 공용). */
export function extractStockValuationTotal(resultData: R): string {
  const total = resultData?.totalValuationAmount;
  return typeof total === "number" ? total.toLocaleString("ko-KR") : "-";
}
