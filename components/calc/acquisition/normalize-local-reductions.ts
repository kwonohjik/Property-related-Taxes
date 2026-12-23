/**
 * ③ 인구감소지역 §75의5·미분양 §33의3·농어촌 주택개량 §16·빈집 §75의6 감면 칸 — 저장본 정규화
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §6 · RA-3 선례)
 *
 * 문자열·enum 칸은 저장된 문자열을 그대로 보존한다(이상값은 ⑧·엔진이 미응답·불성립으로 읽는다) — 값을 바꾸거나 기본값으로 메꾸지 않는다.
 * 저장본에 없는 칸은 초기값이다.
 */
import { INITIAL_LOCAL_REDUCTIONS, type LocalReductionFormFields } from "./form-state-local-reductions";

type Legacy = Record<string, unknown>;

export function normalizeLocalReductions(legacy: Legacy): LocalReductionFormFields {
  const I = INITIAL_LOCAL_REDUCTIONS;
  const str = <K extends keyof LocalReductionFormFields>(k: K): LocalReductionFormFields[K] =>
    (typeof legacy[k] === "string" ? legacy[k] : I[k]) as LocalReductionFormFields[K];
  const bool = (k: keyof LocalReductionFormFields): boolean => legacy[k] === true;
  return {
    regionCode: str("regionCode"),
    regionCodeManual: str("regionCodeManual"),
    isPopDeclineReduction: bool("isPopDeclineReduction"),
    popDeclineHousehold: str("popDeclineHousehold"),
    popDeclineExistingSameSigungu: str("popDeclineExistingSameSigungu"),
    popDeclineOrdinanceOn: bool("popDeclineOrdinanceOn"),
    popDeclineOrdinanceRate: str("popDeclineOrdinanceRate"),
    isUnsoldAptReduction: bool("isUnsoldAptReduction"),
    unsoldAptIsApartment: bool("unsoldAptIsApartment"),
    unsoldAptConfirmed: bool("unsoldAptConfirmed"),
    unsoldAptFirstFromBuilder: bool("unsoldAptFirstFromBuilder"),
    unsoldAptOccupiedUnderYear: bool("unsoldAptOccupiedUnderYear"),
    unsoldAptOrdinanceOn: bool("unsoldAptOrdinanceOn"),
    unsoldAptOrdinanceRate: str("unsoldAptOrdinanceRate"),
    isRuralHousingReduction: bool("isRuralHousingReduction"),
    ruralHousingSelected: bool("ruralHousingSelected"),
    ruralHousingResideIntent: bool("ruralHousingResideIntent"),
    ruralHousingExistingArea: str("ruralHousingExistingArea"),
    ruralHousingGrossArea: str("ruralHousingGrossArea"),
    ruralHousingOvercrowded: str("ruralHousingOvercrowded"),
    ruralHousingResided1Year: str("ruralHousingResided1Year"),
    ruralHousingResidentAtAcq: str("ruralHousingResidentAtAcq"),
    isVacantHouseReduction: bool("isVacantHouseReduction"),
    vacantHouseConfirmed: bool("vacantHouseConfirmed"),
    vacantHouseDemolishDate: str("vacantHouseDemolishDate"),
    vacantHouseDemolishDateKind: str("vacantHouseDemolishDateKind"),
    vacantHouseMultiUnit: str("vacantHouseMultiUnit"),
    vacantHouseAllUnitsVacant: str("vacantHouseAllUnitsVacant"),
    vacantHouseOrdinanceOn: bool("vacantHouseOrdinanceOn"),
    vacantHouseOrdinanceRate: str("vacantHouseOrdinanceRate"),
  };
}
