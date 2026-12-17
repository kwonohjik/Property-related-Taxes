/**
 * ④ 주거환경개선·재개발 감면(지특법 §74④⑤) — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §4·§6)
 *
 * 메인 `acquisition-tax-api.ts`는 `urbanRedevReductionBody` 호출 1줄만 갖는다. 카드가 보이고 토글이 켜진 경우만 싣고,
 * 칸이 화면에 보이는 경로만 body에 싣는다(숨은 칸의 남은 값이 엔진에 닿지 않게 — ⑤·⑧과 같은 `urbanRedevFieldFlags`).
 * 금액은 「미입력」("")과 「0」을 구분한다 — 빈칸은 보내지 않고 "0"은 0으로 보낸다(엔진은 undefined=미입력).
 * 전용면적(`areaSqm`)은 메인 body(주택)가, §177의2 합산분은 민간임대와 같은 칸이라 여기서 싣되 이미 실렸으면 덮지 않는다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";
import type { FormState } from "@/components/calc/acquisition/shared";

const strOrUndef = (v: string) => (v.trim() ? v.trim() : undefined);
const amountOrUndef = (v: string) => (v.trim() ? parseAmount(v) : undefined);

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 경로·칸 노출을 정한다 */
export function urbanRedevReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (!form.isUrbanRedevReduction) return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const f = urbanRedevFieldFlags(form, date);
  if (!f.visible) return {};
  const out: Record<string, unknown> = { isUrbanRedevReduction: true };
  const set = (k: string, v: unknown) => { if (v !== undefined) out[k] = v; };
  set("urbanRedevProject", form.urbanRedevProject || undefined);
  set("urbanRedevClause", form.urbanRedevClause || undefined);
  if (f.planDate) set("urbanRedevPlanApprovalDate", strOrUndef(form.urbanRedevPlanApprovalDate));
  if (f.mgmtDate) set("urbanRedevMgmtPlanDate", strOrUndef(form.urbanRedevMgmtPlanDate));
  if (f.ownerStatus) set("urbanRedevOwnerStatus", form.urbanRedevOwnerStatus || undefined);
  if (f.improveMethod) set("urbanRedevImproveMethod", form.urbanRedevImproveMethod || undefined);
  if (f.household || f.reliefHousehold) set("urbanRedevHousehold", form.urbanRedevHousehold || undefined);
  if (f.oldScopeType && form.urbanRedevOldScopeType) out.urbanRedevOldScopeType = form.urbanRedevOldScopeType === "yes";
  if (f.successor && form.urbanRedevIsSuccessor) out.urbanRedevIsSuccessor = form.urbanRedevIsSuccessor === "yes";
  if (f.liquidation) set("urbanRedevLiquidationAmount", amountOrUndef(form.urbanRedevLiquidationAmount));
  if (f.successorPriorBase) set("urbanRedevSuccessorPriorBase", amountOrUndef(form.urbanRedevSuccessorPriorBase));
  if (f.minTaxPrior && body.minTaxSameOwnerPriorTax === undefined) {
    set("minTaxSameOwnerPriorTax", amountOrUndef(form.minTaxSameOwnerPriorTax));
  }
  return out;
}
