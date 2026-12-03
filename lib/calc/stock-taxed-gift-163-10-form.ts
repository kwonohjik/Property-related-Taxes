/**
 * 주식 양도세 — 과세받은 증여재산가액 가산·차감(소득세법 시행령 §163⑩1호) «폼 평가» (⑤ 노출·미리보기 · ⑥ 사이드바 · ⑧ validate)
 *
 * 판정은 **④ body**(`buildStockTransferApiBody`)에 엔진 leaf를 그대로 부른다 — ⑫(Zod refine)·엔진과 같은 함수이고
 * 입력도 서버가 받는 body와 같다. ④ appender(`stock-transfer-tax-api-taxed-gift.ts`)는 이 파일을 거치지 않는다(순환 없음).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { TaxedGiftAdjustmentInput } from "@/lib/tax-engine/stock-transfer/types/stock-taxed-gift-163-10.types";
import type { TaxedGiftAdjustmentDetail } from "@/lib/tax-engine/stock-transfer/types/stock-taxed-gift-163-10.types";
import type { TaxedGiftProvision } from "@/lib/tax-engine/stock-transfer/types/stock-taxed-gift-163-10.types";
import type { TaxedGiftIssue } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { calcTaxedGiftSignedDelta } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftBodyContext } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftBodyIssue } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftBodyScopeFacts } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { taxedGiftScopeIssue } from "@/lib/tax-engine/stock-transfer/stock-taxed-gift-163-10";
import { actualAcquisitionTotal } from "@/lib/tax-engine/stock-transfer/stock-actual-acquisition";
import { buildStockTransferApiBody } from "./stock-transfer-tax-api";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";
import type { StockValidationError } from "./stock-transfer-tax-validate";

/** ⑤ 라디오 · ⑦ 결과 카드 — 적용 조문 표시명 */
export const TAXED_GIFT_PROVISION_LABEL: Record<TaxedGiftProvision, string> = {
  s41_3_5: "§41의3·§41의5 상장이익",
  s35: "§35 저가양수 (직접 입력)",
  other: "그 밖의 1호 열거 조문",
};

/** ⑤ 미리보기 · ⑥ 사이드바 — 엔진과 같은 원 미만 절사. 취득가액을 아직 입력하지 않았으면 `acquisitionBefore`가 없다 */
export type StockTaxedGiftPreview = Omit<TaxedGiftAdjustmentDetail, "provision" | "acquisitionBefore" | "acquisitionAfter"> & {
  acquisitionBefore?: number;
  /** 가감 전 취득가액에 §35·§45의3~§45의5 자동 가산이 섞여 있는가 — 산식 라벨이 달라진다 */
  hasOtherAddBacks: boolean;
};

export interface StockTaxedGiftFormView {
  /** 카드를 띄우는가 — 국내 주식 · 매매·증여 · 실가 · 단건 */
  visible: boolean;
  /** 보이고 켜졌을 때만 — ⑫·엔진과 같은 판정 */
  issue: TaxedGiftIssue | null;
  preview: StockTaxedGiftPreview | null;
}

export function evaluateStockTaxedGiftForm(form: StockTransferFormData): StockTaxedGiftFormView {
  const body = buildStockTransferApiBody(form);
  const visible = taxedGiftScopeIssue(taxedGiftBodyScopeFacts(body)) === null;
  const issue = taxedGiftBodyIssue(body); // ④가 키를 싣지 않았으면(숨김·꺼짐) null
  const adj = body.taxedGiftAdjustment as TaxedGiftAdjustmentInput | undefined;
  const soldShares = parseIntOrUndef(form.shareCount); // body의 `?? 1` 대체값으로 미리보기를 만들지 않는다
  if (!adj || issue || !soldShares) return { visible, issue, preview: null };

  const context = taxedGiftBodyContext(body);
  const hasAcquisition = body.acquisitionTotalPrice !== undefined || body.perShareAcquisitionPrice !== undefined;
  const acquisitionBefore = hasAcquisition ? context.acquisitionBefore : undefined;
  return {
    visible,
    issue,
    preview: {
      direction: adj.direction,
      amount: adj.amount,
      targetShares: adj.targetShares,
      soldShares,
      signedDelta: calcTaxedGiftSignedDelta(adj.amount, adj.direction, soldShares, adj.targetShares),
      acquisitionBefore,
      hasOtherAddBacks:
        acquisitionBefore !== undefined && acquisitionBefore !== actualAcquisitionTotal(body as unknown as StockTransferInput),
    },
  };
}

/** ⑫ issue path → 폼 필드(⑤ `data-field`와 같은 값) */
const FORM_FIELD: Record<TaxedGiftIssue["path"], keyof StockTransferFormData> = {
  taxedGiftAdjustment: "taxedGiftOn",
  "taxedGiftAdjustment.provision": "taxedGiftProvision",
  "taxedGiftAdjustment.amount": "taxedGiftAmount",
  "taxedGiftAdjustment.targetShares": "taxedGiftTargetShares",
};

/** ⑧ — 켜져 있을 때만(숨었으면 ④가 키를 싣지 않아 판정도 없다) */
export function validateStockTaxedGift(form: StockTransferFormData): StockValidationError[] {
  if (form.taxedGiftOn !== true) return [];
  const { issue } = evaluateStockTaxedGiftForm(form);
  return issue ? [{ field: FORM_FIELD[issue.path], message: issue.message, severity: "error" }] : [];
}

/** ⑥ 사이드바 행 — 결과 전은 입력 미리보기, 결과 후는 엔진 echo(취득가액 행에 이미 반영된 금액). 0은 숨긴다. 차감은 음수 */
export function stockTaxedGiftSummaryRows(
  form: StockTransferFormData,
  result: Pick<StockTransferResult, "taxedGiftAdjustmentDetail"> | null,
): { label: string; value: number }[] {
  const delta = result
    ? result.taxedGiftAdjustmentDetail?.signedDelta
    : form.taxedGiftOn === true
      ? evaluateStockTaxedGiftForm(form).preview?.signedDelta
      : undefined;
  if (!delta) return [];
  const label = delta < 0 ? "△ 증여재산가액 차감 (§163⑩1호)" : "증여재산가액 가산 (§163⑩1호)";
  return [{ label: result ? `└ ${label}` : label, value: delta }];
}
