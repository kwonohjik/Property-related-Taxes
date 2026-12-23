/**
 * 인구감소지역 주택(§75의5④)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 취득세 감면 입력·결과 타입
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §4)
 *
 * 모두 optional — 토글이 꺼져 있으면 후보를 만들지 않는다. 필수값 미입력은 엔진이 불성립 + 「…입력 필요」 사유로 처리한다
 * (차단은 화면 ⑧·Zod ⑫ 몫). 빈칸을 0·false로 메꾸거나 면적·시점으로 안분하지 않는다.
 */

/** 영 §35의6③ — no_house: 무주택 · one_house: 1가구 1주택(부속토지만·입주권·분양권도 주택) · other: 그 밖 */
export type PopDeclineHousehold = "no_house" | "one_house" | "other";

export interface RegionalHousingReductionInput {
  /** 소재지 시군구 코드(5자리 이상 — 주소검색 PNU 앞자리). §75의5·§33의3 지역 판정 */
  regionCode?: string;

  // ─── §75의5④~⑥ 인구감소지역 주택 ───
  isPopDeclineReduction?: boolean;
  popDeclineHousehold?: PopDeclineHousehold;
  /** one_house일 때 필수 — 기존 주택이 같은 시·군·구에 있으면 불성립(영 §35의6④ 같은 시·군·구 제외) */
  popDeclineExistingSameSigungu?: boolean;
  /** §75의5⑤ 조례 추가 경감율(0~0.25) — 없으면 법률분만 */
  popDeclineOrdinanceRate?: number;

  // ─── §33의3④⑤ 지방 준공 후 미분양 아파트 ───
  isUnsoldAptReduction?: boolean;
  /** 사용검사·사용승인 후 분양되지 아니한 아파트 */
  unsoldAptConfirmed?: boolean;
  /** 사업주체로부터 최초로 유상거래로 직접 취득 */
  unsoldAptFirstFromBuilder?: boolean;
  /** 실제 입주한 기간 1년 미만(임차인 입주 기간 제외) */
  unsoldAptOccupiedUnderYear?: boolean;
  /** 아파트 여부(취득세 입력에는 주택 유형 칸이 없다) */
  unsoldAptIsApartment?: boolean;
  unsoldAptOrdinanceRate?: number;

  // ─── §16 농어촌 주택개량 ───
  isRuralHousingReduction?: boolean;
  /** 생활환경정비사업(영 §7) 주택개량 대상자로 선정 */
  ruralHousingSelected?: boolean;
  /** 본인·가족 상시 거주 목적 */
  ruralHousingResideIntent?: boolean;
  /** 증축일 때 기존 주거용 건축물 연면적(㎡) — 신규 취득 연면적과 합산해 150㎡ 판정 · 농어촌특별세 국민주택 규모도 합산 면적으로 판정(Q-1) */
  ruralHousingExistingArea?: number;
  /**
   * §16 연면적(㎡) — 150㎡ 판정 전용 칸(1단계 `areaSqm`은 농특세 판정용 주거전용면적이라 분리 · 계획서 §15 Q10).
   * 증축이면 증축분 연면적(기존 연면적 `ruralHousingExistingArea`와 합산). 미전송이면 `areaSqm`을 연면적으로 읽고 「확인 필요」를 고지한다(직접 API 하위호환)
   */
  ruralHousingGrossArea?: number;
  /** 과밀억제권역 여부 — 해당하면 취득일 현재 해당 시·군·구 1년 이상 계속 거주 필요 */
  ruralHousingOvercrowded?: boolean;
  ruralHousingResided1Year?: boolean;
  /** 2019.1.1.~2021.12.31. 취득만: 취득일 현재 해당 시·군·구 거주 */
  ruralHousingResidentAtAcq?: boolean;

  // ─── §75의6 빈집 정비 ───
  isVacantHouseReduction?: boolean;
  /** 빈집이 사실상 철거된 날(모르면 공부상 철거된 날) YYYY-MM-DD */
  vacantHouseDemolishDate?: string;
  vacantHouseDemolishDateKind?: "actual" | "registry";
  /** 빈집 정의 해당(빈집법 §2①1호 · 농어촌정비법 §2 12호) */
  vacantHouseConfirmed?: boolean;
  /** 철거한 빈집이 공동주택·오피스텔인지 — 미입력이면 불성립(입력 필요) */
  vacantHouseMultiUnit?: boolean;
  /** 공동주택·오피스텔은 모든 세대가 빈집이어야 한다 — `vacantHouseMultiUnit`이 true면 필수, false면 불성립 */
  vacantHouseAllUnitsVacant?: boolean;
  vacantHouseOrdinanceRate?: number;
}

/** 결과 — 결과 카드(⑦) 표시용. 4종이 같은 모양이다 */
export interface RegionalHousingDetail {
  isEligible: boolean;
  /** 취득세 감면세액(조례 추가분 포함 · 한도 반영) — 불성립 0 */
  amount: number;
  /** 법률분 25% 경감액(한도 반영 전은 baseUncapped) */
  baseAmount?: number;
  /** 한도 반영 전 법률분(세액 × 25%) — 한도에 걸렸는지 표시용 */
  baseUncapped?: number;
  /** 조례 추가 경감액 */
  ordinanceExtra?: number;
  /** 한도(75만원·150만원) 적용으로 줄었는지 */
  capApplied?: boolean;
  /** 지방교육세 연동 감면율(법정 25% + 조례율 · §16 면제 구간 1) — 정액 공제면 undefined */
  reductionRate?: number;
  formula?: string;
  warnings: string[];
  ineligibleReasons: string[];
  legalBasis: string[];
}
