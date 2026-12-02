/**
 * 주식 양도세 — 특수관계인 가격 조정 «폼 평가» (⑤ 노출 · ⑥ 사이드바 · ⑧ validate의 단일 소스)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.2 · §5.2 (PR-6)
 *
 * 판정은 **④ body**(`buildStockTransferApiBody`)에 `evaluateStockRelatedPartyPrice`를 그대로 부른다 — ⑫(Zod refine) ·
 * 엔진 STEP 2.5 훅과 같은 함수이고 입력도 서버가 받는 body와 같다. 화면·검증·서버가 갈라질 수 없다
 * (⑧↔⑫ 격자 anchor: `__tests__/calc/stock-related-party-price-ui.anchor.test.ts`).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { RelatedPartyPriceAdjustment } from "@/lib/tax-engine/related-party-price-adjustment";
import { buildStockTransferApiBody } from "./stock-transfer-tax-api";
import { stockRelatedPartyFormScope, type StockRelatedPartyFormScope } from "./stock-transfer-tax-api-related-party";
import { isRelatedPartyPriceRequested } from "./related-party-price-scope";
import {
  evaluateStockRelatedPartyPrice,
  stockRelatedPartyAcquisitionStructureIssue,
  stockRelatedPartyCommonStructureIssue,
  stockRelatedPartySaleStructureIssue,
  type RelatedPartyPriceEvaluation,
  type StockRelatedPartyStructureIssue,
} from "./stock-related-party-price-scope";

export interface StockRelatedPartyFormView {
  scope: StockRelatedPartyFormScope;
  /** `hidden`이 아닐 때만 — 상대방을 고른 쪽의 평가(미리보기 echo · ⑧ issues). `listed_regular`(상장 + 양도 장내)면 양도측 키를 싣지 않아 취득측만 평가된다. 그 밖은 null */
  evaluation: RelatedPartyPriceEvaluation | null;
  /** `hidden`이 아닐 때만 — 상대방을 고르지 않아도 알 수 있는 구조 차단(교환 양도·lot 취득 등). 없으면 null. 취득 거래 장소(`rpAcqVenue`)는 포함하지 않는다 — `evaluation.issues`가 말한다 */
  saleStructure: StockRelatedPartyStructureIssue | null;
  acqStructure: StockRelatedPartyStructureIssue | null;
}

/** 입력 미완료로 생기는 일시적 차단 — «이 구조는 지원하지 않음» 안내로 보이면 안 된다 */
const TRANSIENT_CODES = new Set<StockRelatedPartyStructureIssue["code"]>(["price_not_integer", "acq_price_required"]);

export function evaluateStockRelatedPartyForm(form: StockTransferFormData): StockRelatedPartyFormView {
  const scope = stockRelatedPartyFormScope(form);
  if (scope === "hidden") return { scope, evaluation: null, saleStructure: null, acqStructure: null };
  const body = buildStockTransferApiBody(form);
  const common = stockRelatedPartyCommonStructureIssue(body);
  return {
    scope,
    evaluation: evaluateStockRelatedPartyPrice(body),
    saleStructure: common ?? stockRelatedPartySaleStructureIssue(body),
    acqStructure: common ?? stockRelatedPartyAcquisitionStructureIssue(body),
  };
}

/** 안내 한 줄로 보여 줄 구조 차단 — 입력 미완료(일시적) 코드는 제외 */
export function staticStructureIssue(issue: StockRelatedPartyStructureIssue | null): StockRelatedPartyStructureIssue | null {
  return issue && !TRANSIENT_CODES.has(issue.code) ? issue : null;
}

/** ④가 가격 조정 키를 싣는가 — 다종목 합산 route(`items[]`)가 거부하는 바로 그 조건 */
export function isStockRelatedPartyRequested(form: StockTransferFormData): boolean {
  return isRelatedPartyPriceRequested(buildStockTransferApiBody(form));
}

/** ⑥ 사이드바 행 — 컴포넌트(`WizardSidebarSummaryItem`)에 의존하지 않는 구조 */
export interface StockRelatedPartySummaryRow {
  label: string;
  value: number;
}

/**
 * ⑥ 사이드바 합계 — 가격 조정이 «적용된» 쪽만, 값이 0보다 클 때만(0원·조정 없음은 숨김).
 *
 * - 결과 도착 전: 입력으로 계산할 수 있는 «조정 후 가액»(④ body → 평가 echo).
 * - 결과 도착 후: 사이드바의 양도가액·취득가액 행이 이미 엔진의 조정 «후» 값이므로 «조정 전 거래대가»를 부기한다.
 * 다종목 합산·국외·분할은 `evaluation`이 null이라 행이 없다.
 */
export function stockRelatedPartySummaryRows(
  form: StockTransferFormData,
  result: Pick<StockTransferResult, "relatedPartyPriceAdjustment"> | null,
): { sale: StockRelatedPartySummaryRow[]; purchase: StockRelatedPartySummaryRow[] } {
  const echo = result ? result.relatedPartyPriceAdjustment : evaluateStockRelatedPartyForm(form).evaluation;
  const rows = (r: RelatedPartyPriceAdjustment | undefined, afterLabel: string, beforeLabel: string): StockRelatedPartySummaryRow[] => {
    if (!r?.applied) return [];
    const row = result
      ? { label: beforeLabel, value: r.contractPrice }
      : { label: afterLabel, value: r.adjustedPrice };
    return row.value > 0 ? [row] : [];
  };
  return {
    sale: rows(echo?.sale, "└ 조정 후 양도가액 (법 §96③)", "└ 조정 전 거래대가 (법 §96③)"),
    purchase: rows(echo?.purchase, "└ 조정 후 취득가액 (영 §163⑩)", "└ 가산 전 거래대가 (영 §163⑩)"),
  };
}
