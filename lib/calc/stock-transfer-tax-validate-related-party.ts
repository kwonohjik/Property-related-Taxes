/**
 * 주식 양도세 ⑧ — 특수관계인 등 고가양도·저가양수 가격 조정 검증 (소득세법 §96③ · 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.2 · §5.2 (PR-6)
 *
 * 판정은 `evaluateStockRelatedPartyForm`(= ④ body + `evaluateStockRelatedPartyPrice`) 하나다 — ⑫ Zod refine · 엔진 훅과
 * 같은 함수라 「UI는 통과, 서버는 400」 모순이 없다. 숨은 섹션(국외·분할·상장 정규장)은 ④가 키를 싣지 않으므로 여기서도 막지 않는다.
 * 오류 `field`는 API 본문 키(`rpSaleMarketValue` 등)이고 입력 칸의 `data-field`와 같다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import { evaluateStockRelatedPartyForm, isStockRelatedPartyRequested } from "./stock-related-party-price-form";
import { STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE } from "./stock-related-party-price-scope";

/** Step 2 — 상대방을 고른 쪽의 범위 밖·필수 미입력 */
export function validateStockRelatedParty(form: StockTransferFormData): StockValidationError[] {
  // 상대방을 고르지 않았으면 ④가 아무 키도 싣지 않는다(3중 패턴 `|| "none"`) — body를 만들 필요도 막을 것도 없다
  if ((form.transferRelatedKind || "none") === "none" && (form.acqRelatedKind || "none") === "none") return [];
  const view = evaluateStockRelatedPartyForm(form);
  if (!view.evaluation) return [];
  return view.evaluation.issues.map((i) => ({ field: i.path, message: i.message, severity: "error" as const }));
}

/**
 * 다종목 합산 — 확정 종목이 2건 이상이면 한 신고(`items[]`)로 가는데, 그 route는 가격 조정 입력을 거부한다(400).
 * 계산 전에 순번으로 지목해 막는다(서버 400의 사유 없는 실패 방지).
 */
export function validateStockRelatedPartyFiling(forms: StockTransferFormData[]): StockValidationError[] {
  if (forms.length < 2) return [];
  const errors: StockValidationError[] = [];
  forms.forEach((form, i) => {
    // 상대방을 고르지 않은 종목은 ④가 키를 싣지 않는다 — body를 만들지 않고 건너뛴다
    if ((form.transferRelatedKind || "none") === "none" && (form.acqRelatedKind || "none") === "none") return;
    if (!isStockRelatedPartyRequested(form)) return;
    const label = form.securityName?.trim() ? `${i + 1}번째 종목 「${form.securityName.trim()}」` : `${i + 1}번째 종목`;
    errors.push({
      field: (form.transferRelatedKind || "none") !== "none" ? "rpSaleCounterparty" : "rpAcqCounterparty",
      message: `${label}: ${STOCK_RELATED_PARTY_NOT_SINGLE_MESSAGE}`,
      severity: "error",
    });
  });
  return errors;
}
