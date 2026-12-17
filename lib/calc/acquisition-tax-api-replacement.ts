/**
 * ④ 토지수용 등 대체취득 감면(지특법 §73) — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §4·§6)
 *
 * 메인 `acquisition-tax-api.ts`는 `replacementReductionBody` 호출 1줄만 갖는다. 카드가 보이고 토글이 켜진 경우만 싣고,
 * 칸이 화면에 보이는 경로만 body에 싣는다(숨은 칸의 남은 값이 엔진에 닿지 않게 — ⑤·⑧과 같은 `replacementFieldFlags`).
 * 금액은 「미입력」("")과 「0」을 구분한다 — 빈칸은 보내지 않고 "0"은 0으로 보낸다(엔진은 undefined=미입력).
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { replacementFieldFlags } from "@/lib/calc/acquisition-replacement-fields";
import type { FormState } from "@/components/calc/acquisition/shared";

const strOrUndef = (v: string) => (v.trim() ? v.trim() : undefined);
const amountOrUndef = (v: string) => (v.trim() ? parseAmount(v) : undefined);

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 2018 이전 칸 노출을 정한다 */
export function replacementReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (!form.isReplacementReduction) return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const f = replacementFieldFlags(form, date);
  if (!f.visible) return {};
  const out: Record<string, unknown> = { isReplacementReduction: true };
  if (form.replacementPath) out.replacementPath = form.replacementPath;
  if (!f.replacement) return out; // 환매권·미선택 — 대체취득 칸은 보내지 않는다

  const set = (k: string, v: unknown) => { if (v !== undefined) out[k] = v; };
  set("replacementStartKind", form.replacementStartKind || undefined);
  set("replacementStartDate", strOrUndef(form.replacementStartDate));
  set("replacementCompensationTotal", amountOrUndef(form.replacementCompensationTotal));
  set("replacementCompensationUsed", amountOrUndef(form.replacementCompensationUsed));
  set("replacementBasisKind", form.replacementBasisKind || undefined);
  set("replacementBasisDate", strOrUndef(form.replacementBasisDate));
  set("replacementContractDate", strOrUndef(form.replacementContractDate));
  if (f.presaleChoice) {
    out.replacementIsPresale = form.replacementIsPresale;
    if (f.presale) set("replacementPresaleDate", strOrUndef(form.replacementPresaleDate));
  }
  set("replacementRegion", form.replacementRegion || undefined);
  if (f.designatedAsk && form.replacementInDesignatedArea) out.replacementInDesignatedArea = form.replacementInDesignatedArea === "yes";
  if (f.selfFarmer) out.replacementIsSelfFarmer = form.replacementIsSelfFarmer;
  set("replacementAbsentee", form.replacementAbsentee || undefined);
  if (f.askPriceProven && form.replacementPriceProven) out.replacementPriceProven = form.replacementPriceProven === "yes";
  if (f.askStandardValues) set("replacementOldStandardValue", amountOrUndef(form.replacementOldStandardValue));
  return out;
}
