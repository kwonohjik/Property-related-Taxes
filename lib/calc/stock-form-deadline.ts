/**
 * 화면의 예정신고 기한(3단계 기한 상자·납부기한 hint) — 감면 판정·기한 내 차단과 **같은 분류 기준**
 * (`stockDeadlineClause`)을 쓴다. 사실은 ④ 전송 body에서 읽으므로 §94② 주식·회원권도 §105①1호가 된다.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { stockDeadlineFactsOf } from "@/lib/api/stock-late-filing-refine";
import {
  stockDeadlineClause,
  stockStatutoryDeadline,
  type StockDeadlineClause,
} from "@/lib/tax-engine/stock-transfer/stock-late-filing";
import { effectiveTransferDate } from "./stock-effective-transfer-date";
import { buildStockTransferApiBody } from "./stock-transfer-tax-api";

export interface StockFormPreliminaryDeadline {
  /** 국외주식(`110-1`)은 예정신고가 없어 여기 오지 않는다 */
  clause: Exclude<StockDeadlineClause, "110-1">;
  /** 역상 기한 `YYYY-MM-DD` — 휴일 연장은 `displayDueDate`가 붙인다 */
  deadline: string;
}

/** 양도일이 없거나 예정신고 대상이 아니면 `undefined` */
export function stockFormPreliminaryDeadline(
  form: StockTransferFormData,
): StockFormPreliminaryDeadline | undefined {
  // 국외전출세는 신고 축이 다르다(§118의15)
  if (form.marketType === "exit_tax") return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveTransferDate(form))) return undefined;
  const facts = stockDeadlineFactsOf(buildStockTransferApiBody(form));
  if (!facts) return undefined;
  const clause = stockDeadlineClause(facts);
  if (clause === "110-1") return undefined;
  return { clause, deadline: stockStatutoryDeadline(clause, facts.transferDate).toISOString().slice(0, 10) };
}
