/**
 * 농업용 시설(지특법 §6②)·귀농인(§6④) 감면 — 카드·조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4·§7)
 *
 * 시점·구간은 엔진 `acquisition-agri-era.ts`(`resolveAgriFacilityRegime`·`resolveReturnFarmerRegime`)를 그대로 쓴다 — 여기서 구간을 재정의하지 않는다.
 * 자경농민 자격·소재지·면적 칸은 §6①·§6②·§6④가 공유한다(같은 폼 칸 · 엔진도 같은 입력). 카드가 하나라도 켜지고 그 시점·물건에 기준이 있으면 칸이 보인다.
 * 숨은 칸의 남은 값은 ④ body에 싣지 않고 ⑧도 막지 않는다(3중 패턴).
 * 날짜는 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘). ④가 body 조립 도중 부를 때는 `acquisitionDate`를 넘겨 폼 body 재조립 순환을 피한다.
 */
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isDeemedAcquisitionCause, isSelfCultivationVisible, resolveSelfCultivationLandKind } from "@/components/calc/acquisition/shared";
import type { FormState } from "@/components/calc/acquisition/shared";
import { resolveAgriFacilityRegime, resolveReturnFarmerRegime } from "@/lib/tax-engine/acquisition-agri-era";
import type { AgriFacilityRegime, ReturnFarmerRegime } from "@/lib/tax-engine/acquisition-agri-era";
import { NON_FARMLAND_ACQUISITION_CAUSES } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import type { SelfCultivationLandKind } from "@/lib/tax-engine/types/acquisition.types";

/** 영 §3④2호 단서 「소재지에 관한 제한을 받지 않는다」 — 고정식 온실·축산 시설. 엔진 `isLocationExemptKind`와 같은 규약(Q-2 (가): 주소지 거리만 면제) */
export const isAgriLocationExemptKind = (kind: string) => kind === "greenhouse" || kind === "livestock";

export interface AgriFieldFlags {
  /** 판정에 쓴 취득일 */
  acquisitionDate: string;
  facilityRegime: AgriFacilityRegime;
  returnRegime: ReturnFarmerRegime;
  /** 카드 노출 — §6① 자경농지(기존 술어) · §6② 농업용 시설 · §6④ 귀농인 */
  selfCultCard: boolean;
  facilityCard: boolean;
  returnCard: boolean;
  /** 카드 켬(시점 범위 안) — 칸·body·⑧의 기준 */
  selfCult: boolean;
  facility: boolean;
  returnFarmer: boolean;
  /** 카드는 켜졌으나 취득일이 판정 범위(2011.1.1.~일몰) 밖 — 칸 없이 엔진이 사유를 알린다 */
  facilityOutOfRange: boolean;
  returnOutOfRange: boolean;
  /** §6④ 대상 — 건물=시설 · 농지 · 임야(물건 유형 「토지」) */
  returnTarget: "facility" | "farmland" | "forest" | undefined;
  /** 칸 문구의 대상 */
  subject: "농지" | "임야" | "시설";
  landKind: SelfCultivationLandKind;
  /** 자경농민 자격 블록(후계농업경영인·영농 연수·소득) — §6①·§6② */
  qualification: boolean;
  /** §6② 영 §3①2호 */
  nearOwnFarmland: boolean;
  /** 시설 종류 — §6② 또는 §6④(시설, 2022.1.1.~) */
  facilityKind: boolean;
  /** 소재지·면적 블록 */
  outsideUrban: boolean;
  residence: boolean;
  farmArea: boolean;
  promotion: boolean;
  /** 엔진이 `selfCultivationLandKind`를 읽는 경로(§6①·§6④ 농지·임야) */
  landKindUsed: boolean;
  /** §6①과 §6④가 함께 켜짐 — §180 배너 */
  selfCultAndReturn: boolean;
}

export function agriFieldFlags(form: FormState, acquisitionDate?: string): AgriFieldFlags {
  const date = acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday();
  const facilityRegime = resolveAgriFacilityRegime(date);
  const returnRegime = resolveReturnFarmerRegime(date, form.returnFarmDate || undefined);
  const individual = form.acquiredBy === "individual";
  const cause = form.acquisitionCause;
  const deemed = isDeemedAcquisitionCause(cause);
  const building = form.propertyType === "building";

  const selfCultCard = isSelfCultivationVisible(form);
  const facilityCard = individual && building && !deemed;
  const farmLand = form.propertyType === "land_farmland" || form.propertyType === "land";
  const returnCard = individual && !deemed && (
    (farmLand && !NON_FARMLAND_ACQUISITION_CAUSES.includes(cause)) || (building && returnRegime.facilityAllowed)
  );

  const selfCult = selfCultCard && form.isSelfCultivatedFarmer;
  const facility = facilityCard && form.isAgriFacilityReduction && !facilityRegime.outOfRange;
  const returnFarmer = returnCard && form.isReturnFarmerReduction && !returnRegime.outOfRange;
  const returnTarget = !returnCard ? undefined : building ? "facility" : form.propertyType === "land" ? "forest" : "farmland";

  const kindExempt = isAgriLocationExemptKind(form.agriFacilityKind);
  // 영 §3④ 시설 기준 — §6②는 2019.1.1.~, §6④(시설)는 2022.1.1.~ (둘 다 엔진 era 헬퍼의 `criteriaApplies`)
  const facilityCriteria = (facility && facilityRegime.criteriaApplies) || (returnFarmer && returnTarget === "facility" && returnRegime.criteriaApplies);
  // 영 §3② 기준 — §6①은 항상, §6④(농지·임야)는 2022.1.1.~
  const farmCriteria = selfCult || (returnFarmer && returnTarget !== "facility" && returnRegime.criteriaApplies);
  const landKind = resolveSelfCultivationLandKind(form);
  const farmArea = farmCriteria;

  return {
    acquisitionDate: date, facilityRegime, returnRegime,
    selfCultCard, facilityCard, returnCard,
    selfCult, facility, returnFarmer,
    facilityOutOfRange: facilityCard && form.isAgriFacilityReduction && !!facilityRegime.outOfRange,
    returnOutOfRange: returnCard && form.isReturnFarmerReduction && !!returnRegime.outOfRange,
    returnTarget,
    subject: building ? "시설" : landKind === "forest" ? "임야" : "농지",
    landKind,
    qualification: selfCult || facility,
    nearOwnFarmland: facility,
    facilityKind: facility || (returnFarmer && returnTarget === "facility"),
    outsideUrban: facilityCriteria || farmCriteria,
    residence: farmCriteria || (facilityCriteria && !kindExempt),
    farmArea,
    promotion: farmArea && landKind === "field",
    landKindUsed: selfCult || (returnFarmer && returnTarget !== "facility"),
    selfCultAndReturn: selfCult && returnFarmer,
  };
}
