/**
 * 주식 — 「법정신고기한 이내인데 무신고」 차단 (⑫ route · ⑧ `stock-late-filing-validate.ts` 공용)
 *
 * 국세기본법 §47의2①은 법정신고기한까지 신고하지 않은 경우의 가산세다. 판단 단위는 **신고 1건**이다 —
 * 모든 종목의 기한 이내일 때만 막는다(한 종목이라도 지났으면 그 신고는 기한 후 신고다).
 *
 * 🔑 `addStockRefines`에 넣지 않는다 — 합산 `items`가 같은 refine을 타서, 앞 종목의 기한이 지난 신고까지
 *    종목 단위로 막게 된다.
 */
import { z } from "zod";
import { toOptionalDate } from "./date-coerce";
import {
  isLateFilingWithinDeadline,
  lateFilingWithinDeadlineMessage,
} from "@/lib/tax-engine/late-filing-reduction";
import {
  stockDeadlineClause,
  stockStatutoryDeadline,
  type StockDeadlineFacts,
} from "@/lib/tax-engine/stock-transfer/stock-late-filing";

/** 주식 화면의 기한 내 선택지 */
const STOCK_WITHIN_DEADLINE_CHOICE = "「해당 없음 (정상 신고)」 또는 「과소신고」";

/** 전송 body → 법정신고기한을 가르는 사실. 양도일이 없으면 `undefined`(⑧·⑫·화면 공용) */
export function stockDeadlineFactsOf(body: Record<string, unknown>): StockDeadlineFacts | undefined {
  const transferDate = toOptionalDate(body.transferDate);
  if (!transferDate) return undefined;
  return {
    ...body,
    transferDate,
    aggregationFirstTransferDate: toOptionalDate(body.aggregationFirstTransferDate),
  } as unknown as StockDeadlineFacts;
}

/**
 * 전송 body(④ 산출·⑫ 출력)로 판정한다. 신고축은 엔진(`pickFilingAxisInput`)과 같이 위반을 선언한 첫 종목이다.
 * @returns 막아야 하면 신고축 종목의 순번과 안내(가장 이른 기한)
 */
export function stockLateFilingWithinDeadline(
  bodies: readonly Record<string, unknown>[],
): { index: number; message: string } | undefined {
  const index = bodies.findIndex((b) => b.filingViolation !== undefined && b.filingViolation !== "none");
  const axis = bodies[index];
  if (axis?.filingViolation !== "non_report") return undefined;
  const filingDate = toOptionalDate(axis.filingDate);
  if (!filingDate) return undefined;

  let earliest: Date | undefined;
  for (const body of bodies) {
    const facts = stockDeadlineFactsOf(body);
    if (!facts) return undefined;
    const deadline = stockStatutoryDeadline(stockDeadlineClause(facts), facts.transferDate);
    if (!isLateFilingWithinDeadline(deadline, filingDate)) return undefined;
    if (!earliest || deadline < earliest) earliest = deadline;
  }
  return earliest
    ? { index, message: lateFilingWithinDeadlineMessage(earliest, STOCK_WITHIN_DEADLINE_CHOICE) }
    : undefined;
}

/** ⑫ superRefine 본문 — `pathOf`는 신고축 종목 순번을 오류 경로로 바꾼다 */
export function addStockLateFilingIssue(
  bodies: readonly Record<string, unknown>[],
  ctx: z.RefinementCtx,
  pathOf: (index: number) => (string | number)[] = () => ["filingViolation"],
): void {
  const issue = stockLateFilingWithinDeadline(bodies);
  if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: pathOf(issue.index), message: issue.message });
}
