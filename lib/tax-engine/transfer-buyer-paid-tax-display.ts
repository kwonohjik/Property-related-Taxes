/**
 * 매수자 부담 양도소득세 합산 — 표시 문구·고지 정본 (결과 카드·신고서 주석·계산 내역서·PDF 공용)
 *
 * 계획서: `docs/00-pm/transfer-buyer-paid-tax.plan.md` §4.4 · §4.5. 값은 전부 echo(`buyerPaidTaxAddition`)이고 새로 계산하지 않는다.
 */
import { BUYER_PAID_TAX } from "./legal-codes/buyer-paid-tax";
import { relatedPartySaleDisplayPrice, type RelatedPartyPriceEcho } from "./related-party-price-display";
import type { BuyerPaidTaxAddition } from "./transfer-buyer-paid-tax";

const won = (n: number): string => n.toLocaleString("ko-KR");

export const BUYER_PAID_TAX_SCOPE_LABELS: Record<BuyerPaidTaxAddition["scope"], string> = {
  with_surtaxes: "양도소득세와 지방소득세 등 딸린 세금 전부",
  income_only: "양도소득세만",
};

/** 「양도가액 1,395,543,478 = 매매대금 500,000,000 + 매수자 부담세액 895,543,478」 */
export function buyerPaidTaxFormula(e: BuyerPaidTaxAddition): string {
  return `양도가액 ${won(e.adjustedTransferPrice)} = 매매대금 ${won(e.contractPrice)} + 매수자 부담세액 ${won(e.buyerPaidTax)}`;
}

export function buyerPaidTaxBasis(e: Pick<BuyerPaidTaxAddition, "mode">): string {
  return e.mode === "full" ? BUYER_PAID_TAX.RULING_FULL : BUYER_PAID_TAX.RULING_ONCE;
}

export function buyerPaidTaxMethodLine(e: BuyerPaidTaxAddition): string {
  if (e.buyerPaidTax === 0) return "매매대금으로 계산한 세액이 0원이라 더할 금액이 없습니다.";
  return e.mode === "full"
    ? "2024.11.7. 이후 양도 — 매수자가 부담하는 세액 전부를 양도가액에 더합니다."
    : "2024.11.7. 전 양도 — 매매대금으로 계산한 세액을 한 번만 양도가액에 더합니다.";
}

/** 확인 필요 고지 — 결과 `warnings`와 PDF가 같은 문장을 쓴다. */
export function buyerPaidTaxNotices(e: BuyerPaidTaxAddition): string[] {
  const out: string[] = [];
  if (e.largerSolution !== undefined)
    out.push(
      `매수자 부담세액이 ${won(e.buyerPaidTax)}원일 때와 ${won(e.largerSolution)}원일 때 모두 계산이 맞습니다. 양도가액이 가액 기준을 넘으면 세액이 크게 달라지기 때문입니다. ` +
        "매매대금에서 시작해 먼저 맞는 작은 금액을 적용했습니다. 어느 금액을 쓰는지 직접 다룬 해석은 찾지 못했으니 확인이 필요합니다.",
    );
  if ((e.ruralSurtaxIncluded ?? 0) > 0)
    out.push(
      `매수자 부담세액에 농어촌특별세 ${won(e.ruralSurtaxIncluded!)}원을 넣었습니다. 농어촌특별세를 양도가액에 더하는지 직접 다룬 해석은 찾지 못했으니 확인이 필요합니다.`,
    );
  if (e.longResidencePriceExceeded)
    out.push(
      "매매대금은 30억원 이하지만 매수자 부담세액을 더한 양도가액이 30억원을 넘어 장기거주 1세대1주택 기본공제 2,500만원의 대상이 아닙니다(소득세법 §103① 단서). " +
        "기본공제는 연 250만원으로 계산했습니다.",
    );
  return out;
}

/** 완화 여부 미응답 중과 주택의 병기 세액 — 그 조건의 부담세액을 따로 구한 값이라 양도가액이 본 결과와 다르다. */
export const BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE =
  "완화 대상으로 계산한 세액은 그 경우의 매수자 부담세액을 다시 구해 더한 금액입니다. 그래서 양도가액이 이 결과와 다릅니다.";

/** PDF 「계산 상세 주석」 — 확인 필요 고지는 문서의 「확인이 필요한 사항」에도 있으면 주석에서 빠진다(`PdfNoteSection`). 산식은 신고서 칸 주석에 이미 있으면 생략한다. */
export function buyerPaidTaxPdfLines(e: BuyerPaidTaxAddition | undefined, filingNotes: readonly string[]): string[] {
  if (!e) return [];
  const formula = buyerPaidTaxFormula(e);
  return [
    ...(filingNotes.some((n) => n.includes(formula)) ? [] : [`${formula} — ${buyerPaidTaxBasis(e)}`]),
    buyerPaidTaxMethodLine(e),
    ...buyerPaidTaxNotices(e),
  ];
}

/**
 * 신고서·계산 내역서가 읽는 양도가액 — 매수자 부담세액 합산 또는 특수관계인 가격 조정 뒤의 값, 없으면 폼 값(fallback).
 * 취득가액 칸은 이 값에서 역산하므로 매매대금이 남으면 취득가액까지 틀린다. 두 조정의 양도측은 함께 쓸 수 없다(⑧·⑫ 차단).
 */
export function saleDisplayPrice(
  r: { buyerPaidTaxAddition?: BuyerPaidTaxAddition; relatedPartyPriceAdjustment?: RelatedPartyPriceEcho },
  fallback: number,
): number {
  return r.buyerPaidTaxAddition?.adjustedTransferPrice ?? relatedPartySaleDisplayPrice(r.relatedPartyPriceAdjustment, fallback);
}
