/**
 * ④ 국가유공자 대부금(§29①)·천재지변 피해(§92①⑤) 감면 — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §4)
 *
 * 메인 `acquisition-tax-api.ts`는 `veteranCalamityReductionBody` 호출 1줄만 갖는다. 카드가 보이고 토글이 켜진 경우만 싣고,
 * 칸이 화면에 보이는 경로만 body에 싣는다(⑤·⑧과 같은 `veteranLoanFlags`·`calamityFlags` — 원인·물건이 바뀌어 카드가 숨으면 키가 빠진다).
 * 금액·면적은 「미입력」("")과 「0」을 구분한다 — 빈칸은 보내지 않는다(엔진은 undefined=미입력).
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { calamityFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { veteranLoanFlags } from "@/lib/calc/acquisition-veteran-calamity-fields";
import type { FormState } from "@/components/calc/acquisition/shared";

const strOrUndef = (v: string) => (v.trim() ? v.trim() : undefined);
const amountOrUndef = (v: string) => (v.trim() ? parseAmount(v) : undefined);
const areaOrUndef = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : undefined; };

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 칸 노출을 정한다 */
export function veteranCalamityReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (!form.isVeteranLoanReduction && !form.isCalamityReduction) return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const out: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => { if (v !== undefined) out[k] = v; };

  const v = veteranLoanFlags(form, date);
  if (v.visible && form.isVeteranLoanReduction) {
    out.isVeteranLoanReduction = true;
    if (v.receiptDate) set("veteranLoanReceiptDate", strOrUndef(form.veteranLoanReceiptDate));
    if (v.loanAmount) set("veteranLoanAmount", amountOrUndef(form.veteranLoanAmount));
  }

  const c = calamityFlags(form, date);
  if (c.visible && form.isCalamityReduction) {
    out.isCalamityReduction = true;
    if (c.lossDate) set("calamityLossDate", strOrUndef(form.calamityLossDate));
    if (c.floorAreas) {
      set("calamityOldFloorArea", areaOrUndef(form.calamityOldFloorArea));
      set("calamityNewFloorArea", areaOrUndef(form.calamityNewFloorArea));
    }
    if (c.buildingValue) set("calamityBuildingValue", amountOrUndef(form.calamityBuildingValue));
    if (c.bereaved) {
      set("calamityBereavedRelation", form.calamityBereavedRelation || undefined);
      if (form.calamityDeathConfirmed) out.calamityDeathConfirmed = true;
    }
  }
  return out;
}
