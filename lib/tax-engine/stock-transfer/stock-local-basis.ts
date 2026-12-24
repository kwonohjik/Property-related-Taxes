/**
 * §104①9호 주식(비사업용 토지 과다보유 법인)의 지방 기준 산출세액 — 「지방세법」 §103의3①.
 *
 * 주식 지방소득세는 산출세액의 10%로 구한다. 9호는 국세 표(`NBL_HEAVY_CORP_BRACKETS`)의 가산율이 2028년 +20%p로 오르지만
 * 지방세법의 9호 가산율은 그대로라(국세 눈금 +10%p) 10%로 구하면 지방소득세가 많아진다.
 *
 * 국세 9호 표와 지방 9호 표로 구한 세액의 **차이만** 종전 산출세액에 더한다 — 두 표가 같으면 차이가 0이라 종전 값과 같다.
 */
import { LOCAL_NON_BUSINESS_ADDON_RATE } from "@/lib/tax-engine/data/local-surcharge-rate-history";
import { NBL_HEAVY_CORP_CATEGORIES } from "./stock-rate-tables";
import { basicProgressiveBracketsFor, nblHeavyCorpBracketsFor, type ProgressiveBrackets } from "./stock-basic-progressive-era";
import { applyClause168_2, floorTen } from "./stock-transfer-helpers";
import { calcProgressiveTaxFromBrackets } from "./stock-transfer-rate-calc";
import type { StockTransferResult } from "./types/stock-transfer.types";

/** 지방 9호 표(국세 눈금) = 기본세율 + 지방 가산율. 세율은 소수 2자리라 정수(%p)를 거쳐 오차를 없앤다. */
const localNblHeavyCorpBrackets = (transferDate: Date): ProgressiveBrackets =>
  basicProgressiveBracketsFor(transferDate).map((b) => ({
    max: b.max,
    rate: Math.round(b.rate * 100 + LOCAL_NON_BUSINESS_ADDON_RATE * 100) / 100,
    deduction: b.deduction,
  }));

/** 과세표준에 지방 9호 표를 적용한 세액 − 국세 9호 표를 적용한 세액. 9호가 아니면 0. 국세 산출세액과 **같은 함수**로 구한다(끝수 처리가 다르면 10원 어긋난다). */
export function clause9LocalDelta(taxBase: number, taxCategory: StockTransferResult["taxCategory"], transferDate: Date): number {
  if (!NBL_HEAVY_CORP_CATEGORIES.has(taxCategory)) return 0;
  const taxOf = (b: ProgressiveBrackets) => floorTen(calcProgressiveTaxFromBrackets(taxBase, b).tax);
  return taxOf(localNblHeavyCorpBrackets(transferDate)) - taxOf(nblHeavyCorpBracketsFor(transferDate));
}

/**
 * 종목 1건의 지방 기준 산출세액 — 국세와 갈릴 때만 값을 낸다.
 *
 * 영 §168② 차감은 국세와 같은 금액을 지방 기준 산출세액 한도로 다시 적용한다. 지방세법에는 이 차감의 대응 조항이 없어
 * 종전 계산(국세 차감 뒤 금액의 10%)을 그대로 따른 것이다.
 */
export function stockLocalBasisOf(a: {
  taxBase: number;
  taxCategory: StockTransferResult["taxCategory"];
  grossCalculatedTax: number;
  transferDate: Date;
  clause168_2Applicable: boolean;
  priorMajorShareholderTax: number | undefined;
}): NonNullable<StockTransferResult["localBasis"]> | undefined {
  const delta = clause9LocalDelta(a.taxBase, a.taxCategory, a.transferDate);
  if (delta === 0) return undefined;
  const r = applyClause168_2(Math.max(0, a.grossCalculatedTax + delta), a.clause168_2Applicable, a.priorMajorShareholderTax);
  return { calculatedTax: r.calculatedTax, clause168_2Deducted: r.deducted };
}

/**
 * 합산 신고의 지방 기준 산출세액 합계 — 국세 합계(`totalCalculatedTax`)와 같은 식을 지방 값으로 돌린다.
 *
 * 기타자산이 2건 이상이면 비교과세(「지방세법」 §103의3⑥)를 지방 세액끼리 한다. 갈리는 종목이 없으면 국세 합계를 그대로 돌려준다.
 */
export function totalLocalBasisTax(a: {
  items: readonly StockTransferResult[];
  /** 세율표를 고르는 양도일 — 한 과세기간이라 어느 종목의 것이어도 같다 */
  transferDate: Date;
  totalCalculatedTax: number;
  comparative?: { itemSumTax: number; clause1Tax: number; clause2Tax: number; aggregatedTax: number; clause9TaxBase: number };
  /** 비교과세 뒤에 뺀 영 §168② 차감액 합계(국세) */
  clause168_2Total: number;
}): number {
  const diverged = a.items.filter((r) => !r.isExempt && r.localBasis);
  if (diverged.length === 0) return a.totalCalculatedTax;
  const itemDelta = diverged.reduce((s, r) => s + r.localBasis!.calculatedTax - r.calculatedTax, 0);
  if (!a.comparative) return Math.max(0, a.totalCalculatedTax + itemDelta);
  // 종목 합은 비교과세 식에서 상쇄된다 — 9호 버킷(합산 과세표준)의 차이만 2호에 넣고 다시 비교한다.
  const localClause2 = a.comparative.clause2Tax + clause9LocalDelta(a.comparative.clause9TaxBase, diverged[0].taxCategory, a.transferDate);
  const localAggregated = Math.max(a.comparative.clause1Tax, localClause2);
  const localDeducted = a.items.reduce((s, r) => s + (r.localBasis?.clause168_2Deducted ?? r.clause168_2Credit?.deducted ?? 0), 0);
  return Math.max(0, floorTen(a.totalCalculatedTax + (localAggregated - a.comparative.aggregatedTax) - (localDeducted - a.clause168_2Total)));
}
