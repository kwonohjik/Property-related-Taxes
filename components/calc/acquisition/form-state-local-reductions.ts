/**
 * 인구감소지역 주택(§75의5④~⑥)·지방 미분양 아파트(§33의3④⑤)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 — 폼 칸 · 초기값
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §4·§7)
 *
 * `form-state.ts`가 700줄을 넘지 않도록 나눴다 — `FormState`가 이 인터페이스를 확장하고 `INITIAL_FORM`이 초기값을 펼친다.
 * 칸 가시성은 `lib/calc/acquisition-local-reduction-fields.ts`(⑤ 카드·④ 변환·⑧ 검증의 단일 술어).
 * 금액·면적·날짜·율은 문자열 — 미입력 ""과 "0"을 구분한다(엔진은 undefined=미입력).
 * 「예·아니오」 질문은 `YesNo` — 미응답 ""과 「아니오」를 구분한다(토글 OFF를 「아니오」로 읽어 조용히 채우지 않는다).
 */
import type { PopDeclineHousehold } from "@/lib/tax-engine/types/acquisition-regional-housing.types";

/** 미응답 "" · 예 "yes" · 아니오 "no" */
export type YesNo = "" | "yes" | "no";

export interface LocalReductionFormFields {
  /** 소재지 시군구 코드(5자리) — Step0 주소 검색 결과의 PNU 앞 5자리. 주소를 지우거나 직접 입력하면 "" */
  regionCode: string;
  /**
   * 소재지 시군구 코드(5자리) — 주소를 직접 입력해 `regionCode`가 비었을 때 §75의5·§33의3 카드에서 고른 값.
   * 주소 검색 코드가 있으면 그것이 우선한다(`effectiveRegionCode`) — 검색 결과를 고르면 이 값은 쓰이지 않는다.
   */
  regionCodeManual: string;

  // ─── 인구감소지역 주택(§75의5④~⑥) ───
  isPopDeclineReduction: boolean;
  popDeclineHousehold: "" | PopDeclineHousehold;
  /** one_house일 때만 — 기존 1주택이 취득 주택과 같은 시·군·구에 있는가 */
  popDeclineExistingSameSigungu: YesNo;
  /** 조례 추가 경감(§75의5⑤) 토글 · 율(%, 0~25) */
  popDeclineOrdinanceOn: boolean;
  popDeclineOrdinanceRate: string;

  // ─── 지방 준공 후 미분양 아파트(§33의3④⑤) ───
  isUnsoldAptReduction: boolean;
  unsoldAptIsApartment: boolean;
  unsoldAptConfirmed: boolean;
  unsoldAptFirstFromBuilder: boolean;
  unsoldAptOccupiedUnderYear: boolean;
  unsoldAptOrdinanceOn: boolean;
  unsoldAptOrdinanceRate: string;

  // ─── 농어촌 주택개량(§16) ───
  isRuralHousingReduction: boolean;
  ruralHousingSelected: boolean;
  ruralHousingResideIntent: boolean;
  /** 증축일 때 기존 주거용 건축물 연면적(㎡) */
  ruralHousingExistingArea: string;
  /** 연면적(㎡) — 150㎡ 판정 전용(1단계 면적 칸은 농특세 판정용 주거전용면적). 증축이면 새로 증축한 연면적 */
  ruralHousingGrossArea: string;
  ruralHousingOvercrowded: YesNo;
  ruralHousingResided1Year: YesNo;
  /** 2019.1.1.~2021.12.31. 취득만 */
  ruralHousingResidentAtAcq: YesNo;

  // ─── 빈집 정비(§75의6) ───
  isVacantHouseReduction: boolean;
  vacantHouseConfirmed: boolean;
  vacantHouseDemolishDate: string;
  vacantHouseDemolishDateKind: "actual" | "registry";
  /** 공동주택·오피스텔인가 — 예일 때만 「모든 세대가 빈집」을 묻는다(엔진 입력이 아니라 질문 게이트) */
  vacantHouseMultiUnit: YesNo;
  vacantHouseAllUnitsVacant: YesNo;
  vacantHouseOrdinanceOn: boolean;
  vacantHouseOrdinanceRate: string;
}

export const INITIAL_LOCAL_REDUCTIONS: LocalReductionFormFields = {
  regionCode: "",
  regionCodeManual: "",
  isPopDeclineReduction: false,
  popDeclineHousehold: "",
  popDeclineExistingSameSigungu: "",
  popDeclineOrdinanceOn: false,
  popDeclineOrdinanceRate: "",
  isUnsoldAptReduction: false,
  unsoldAptIsApartment: false,
  unsoldAptConfirmed: false,
  unsoldAptFirstFromBuilder: false,
  unsoldAptOccupiedUnderYear: false,
  unsoldAptOrdinanceOn: false,
  unsoldAptOrdinanceRate: "",
  isRuralHousingReduction: false,
  ruralHousingSelected: false,
  ruralHousingResideIntent: false,
  ruralHousingExistingArea: "",
  ruralHousingGrossArea: "",
  ruralHousingOvercrowded: "",
  ruralHousingResided1Year: "",
  ruralHousingResidentAtAcq: "",
  isVacantHouseReduction: false,
  vacantHouseConfirmed: false,
  vacantHouseDemolishDate: "",
  vacantHouseDemolishDateKind: "actual",
  vacantHouseMultiUnit: "",
  vacantHouseAllUnitsVacant: "",
  vacantHouseOrdinanceOn: false,
  vacantHouseOrdinanceRate: "",
};
