/**
 * ④ 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 — 폼 → API body 변환
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §4)
 *
 * 메인 `acquisition-tax-api.ts`는 `localReductionBody` 호출 1줄만 갖는다. 카드가 보이고 토글이 켜진 경우만 싣고,
 * 칸이 화면에 보이는 경로만 body에 싣는다(⑤·⑧과 같은 `*Flags` — 원인·물건이 바뀌어 카드가 숨으면 키가 빠진다).
 * 면적·금액은 「미입력」("")을 보내지 않고, 「예·아니오」 미응답("")도 보내지 않는다(엔진은 undefined=미입력). 조례율은 % → 비율.
 * 소재지 시군구 코드(`regionCode`)는 §75의5·§33의3 카드가 켜졌을 때만 싣는다 — 주소 검색 코드 우선, 없으면 카드에서 고른 코드(`effectiveRegionCode`).
 */
import { hasAcquisitionDateInput } from "@/lib/calc/acquisition-cause-group";
import { acquisitionDateFromBody } from "@/lib/calc/acquisition-date-from-body";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { effectiveRegionCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { ordinanceRateOf } from "@/lib/calc/acquisition-local-reduction-fields";
import { popDeclineFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { ruralHousingFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { unsoldAptFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { vacantHouseFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import type { FormState } from "@/components/calc/acquisition/shared";
import type { YesNo } from "@/components/calc/acquisition/form-state-local-reductions";

const yesNo = (v: YesNo): boolean | undefined => (v === "yes" ? true : v === "no" ? false : undefined);

/** `body`는 취득 시기 칸이 채워진 뒤의 메인 body — 엔진과 같은 §20 취득일로 칸 노출을 정한다 */
export function localReductionBody(form: FormState, body: Record<string, unknown>): Record<string, unknown> {
  if (!form.isPopDeclineReduction && !form.isUnsoldAptReduction && !form.isRuralHousingReduction && !form.isVacantHouseReduction) return {};
  const date = hasAcquisitionDateInput(form) ? acquisitionDateFromBody(form.acquisitionCause, body) : acquisitionTimingToday();
  const out: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => { if (v !== undefined) out[k] = v; };

  const pd = popDeclineFlags(form, date);
  if (pd.on) {
    out.isPopDeclineReduction = true;
    if (form.popDeclineHousehold === "no_house" || form.popDeclineHousehold === "one_house" || form.popDeclineHousehold === "other") out.popDeclineHousehold = form.popDeclineHousehold;
    if (pd.existingSame) set("popDeclineExistingSameSigungu", yesNo(form.popDeclineExistingSameSigungu));
    set("popDeclineOrdinanceRate", ordinanceRateOf(form.popDeclineOrdinanceOn, form.popDeclineOrdinanceRate));
  }

  const ua = unsoldAptFlags(form, date);
  if (ua.on) {
    out.isUnsoldAptReduction = true;
    out.unsoldAptIsApartment = form.unsoldAptIsApartment;
    out.unsoldAptConfirmed = form.unsoldAptConfirmed;
    out.unsoldAptFirstFromBuilder = form.unsoldAptFirstFromBuilder;
    out.unsoldAptOccupiedUnderYear = form.unsoldAptOccupiedUnderYear;
    set("unsoldAptOrdinanceRate", ordinanceRateOf(form.unsoldAptOrdinanceOn, form.unsoldAptOrdinanceRate));
  }
  const regionCode = effectiveRegionCode(form);
  if ((pd.on || ua.on) && regionCode) out.regionCode = regionCode;

  const rh = ruralHousingFlags(form, date);
  if (rh.on) {
    out.isRuralHousingReduction = true;
    out.ruralHousingSelected = form.ruralHousingSelected;
    out.ruralHousingResideIntent = form.ruralHousingResideIntent;
    // 연면적 칸 — 150㎡ 판정 전용(1단계 면적은 농특세용 주거전용면적). 칸을 안 보내면 엔진이 1단계 면적을 연면적으로 읽는다
    const gross = parseFloat(form.ruralHousingGrossArea);
    if (Number.isFinite(gross) && gross > 0) out.ruralHousingGrossArea = gross;
    if (rh.existingArea && form.ruralHousingExistingArea.trim() && Number.isFinite(parseFloat(form.ruralHousingExistingArea))) {
      out.ruralHousingExistingArea = parseFloat(form.ruralHousingExistingArea);
    }
    set("ruralHousingOvercrowded", yesNo(form.ruralHousingOvercrowded));
    if (rh.resided1Year) set("ruralHousingResided1Year", yesNo(form.ruralHousingResided1Year));
    if (rh.residentAtAcq) set("ruralHousingResidentAtAcq", yesNo(form.ruralHousingResidentAtAcq));
  }

  const vh = vacantHouseFlags(form, date);
  if (vh.on) {
    out.isVacantHouseReduction = true;
    out.vacantHouseConfirmed = form.vacantHouseConfirmed;
    if (form.vacantHouseDemolishDate.trim()) out.vacantHouseDemolishDate = form.vacantHouseDemolishDate.trim();
    out.vacantHouseDemolishDateKind = form.vacantHouseDemolishDateKind === "registry" ? "registry" : "actual";
    set("vacantHouseMultiUnit", yesNo(form.vacantHouseMultiUnit));
    if (vh.allUnits) set("vacantHouseAllUnitsVacant", yesNo(form.vacantHouseAllUnitsVacant));
    set("vacantHouseOrdinanceRate", ordinanceRateOf(form.vacantHouseOrdinanceOn, form.vacantHouseOrdinanceRate));
  }
  return out;
}
