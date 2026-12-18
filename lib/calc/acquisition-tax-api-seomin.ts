/**
 * ④ 서민주택 면제(지특법 §33②) — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4)
 *
 * 메인 `acquisition-tax-api.ts`는 `seominHouseReductionBody` 호출 1줄만 갖는다. 카드가 보이고 토글이 켜진 경우만 싣고,
 * 칸이 화면에 보이는 경로만 body에 싣는다(⑤·⑧과 같은 `seominFieldFlags`). 전용면적은 메인 body(주택 `areaSqm`)가 싣는다.
 * 빈 값은 보내지 않는다 — 엔진이 미입력을 「(확인 필요) 불성립」으로 읽는다.
 */
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { seominFieldFlags } from "@/lib/calc/acquisition-seomin-fields";
import type { FormState } from "@/components/calc/acquisition/shared";

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 칸 노출을 정한다 */
export function seominHouseReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (!form.isSeominHouseReduction) return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const f = seominFieldFlags(form, date);
  if (!f.visible) return {};
  const out: Record<string, unknown> = { isSeominHouseReduction: true };
  if (f.household && form.seominHousehold) out.seominHousehold = form.seominHousehold;
  if (f.priorSaleDate && form.seominPriorSaleDate.trim()) out.seominPriorSaleDate = form.seominPriorSaleDate.trim();
  if (f.resideIntent && form.seominResideIntent) out.seominResideIntent = true;
  return out;
}
