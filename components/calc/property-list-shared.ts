/**
 * property-list-shared — 종부세 주택 목록 테이블·모달 공용 상수/헬퍼
 *
 * 합산배제 유형 라벨, 고급 옵션 설정 배지를 단일 출처로 제공한다.
 * 테이블(PropertyListTableView)의 "옵션" 컬럼과 모달(PropertyCardEditor)의
 * 고급 옵션 접힘 헤더 "설정됨" 배지가 동일 술어를 쓰도록 한다 (dual-truth 회피).
 */

import { isSpecialActHouse } from "@/lib/tax-engine/comprehensive-special-act-house";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

// §8④ 1세대1주택자 의제 특례 유형
export type { Section8Para4Type } from "@/lib/tax-engine/types/comprehensive-deemed-house.types";

// ============================================================
// 합산배제 유형 레이블
// ============================================================

export const EXCLUSION_TYPE_OPTIONS: [string, string][] = [
  ["none", "합산배제 미신청"],
  // 키는 ExclusionType·Zod exclusionTypeSchema와 같아야 한다(없는 키는 계산 400). 조문 번호는 종부령 §3① 현행 호.
  ["private_purchase_rental_long", "민간매입임대 장기일반 (시행령 §3①8호)"],
  ["private_purchase_rental_short", "민간매입임대 2018.3.31. 이전 등록 (단기·장기 공통 5년, 시행령 §3①2호)"],
  ["private_construction_rental", "민간건설임대 (시행령 §3①1호)"],
  ["public_support_construction_rental", "공공지원·장기일반민간임대 건설 (시행령 §3①7호)"],
  ["public_support_purchase_rental", "공공지원민간임대 매입 (시행령 §3①8호)"],
  ["public_construction_rental", "공공건설임대 (시행령 §3①1호)"],
  ["public_purchase_rental", "공공매입임대 (시행령 §3①2호)"],
  ["existing_rental", "기존임대주택 2005.1.5. 이전 임대 (시행령 §3①3호)"],
  ["private_short_term_rental_6y_construction", "민간건설 단기민간임대 6년 (시행령 §3①10호)"],
  ["private_short_term_rental_6y_purchase", "민간매입 단기민간임대 6년 (시행령 §3①11호)"],
  ["unsold_purchase_rental", "미분양매입임대 (시행령 §3①6호)"],
  ["vacant_construction_rental", "미임대 민간건설임대 (시행령 §3①4호)"],
  ["reit_purchase_rental", "부동산투자회사 2008 매입임대 (시행령 §3①5호)"],
  ["public_conversion_pending_rental", "분양전환공공임대 만료 후 2년 (시행령 §3①9호)"],
  ["unsold_housing", "미분양주택 (시행령 §4①3호)"],
  ["daycare_housing", "가정어린이집용 (시행령 §4①4호)"],
  ["employee_housing", "사원용 주택 (시행령 §4①1호)"],
  ["cultural_heritage", "등록문화유산 (시행령 §4①8호)"],
  ["senior_welfare", "노인복지주택 (시행령 §4①12호)"],
  ["dormitory", "기숙사 (시행령 §4①2호)"],
  ["in_kind_unsold", "공사대금으로 받은 미분양주택 (시행령 §4①5호)"],
  ["research_staff_housing", "정부출연연구기관 연구원용 (시행령 §4①7호)"],
  ["gyohyang_land", "향교 소유 주택의 부속토지 (시행령 §4①13호)"],
  ["power_line_purchase", "송·변전설비 주택매수청구 주택 (시행령 §4①18호)"],
  ["slb_reit_purchase", "세일앤리스백 리츠 등 매입 주택 (시행령 §4①19호)"],
  ["land_lease_land", "토지임대부 분양주택의 부속토지 (시행령 §4①20호)"],
  ["land_lease_public_purchase", "토지임대부 분양주택 공공매입 (시행령 §4①20의2호)"],
  ["demolition_planned", "멸실 예정 주택 (시행령 §4①21호)"],
  ["public_rental_land", "공공임대주택의 부속토지 (시행령 §4①22호)"],
  ["long_term_rental_land", "장기일반민간임대주택등의 부속토지 (시행령 §4①23호)"],
  ["temple_land", "전통사찰보존지 내 주택의 부속토지 (시행령 §4①24호)"],
  ["equity_accumulation", "지분적립형 분양주택 (시행령 §4①25호)"],
  ["reit_unsold_after_completion", "기업구조조정 리츠 미분양주택 (시행령 §4①26호)"],
  ["airport_noise_purchase", "공항소음 매수청구 취득 주택 (시행령 §4①27호)"],
];

// 선택지에서는 뺐지만 이미 저장된 값의 이름은 남긴다(③ normalize가 화면 상태에서는 바꾼다)
const EXCLUSION_LABEL_MAP = new Map<string, string>([
  ...EXCLUSION_TYPE_OPTIONS,
  ["developer_unsold", "미분양주택 (시행령 §4①3호)"],
  ["religious", "종교단체 (시행령 §4①6호 — 2012.2.2. 삭제)"],
]);

/** 합산배제 유형 전체 라벨 (조문 괄호 포함) */
export function exclusionTypeLabel(type: string): string {
  return EXCLUSION_LABEL_MAP.get(type) ?? type;
}

/** 합산배제 짧은 라벨 (테이블 표시용 — 끝의 조문 괄호 제거). 미신청은 "" */
export function exclusionTypeShortLabel(type: string | undefined): string {
  if (!type || type === "none") return "";
  return exclusionTypeLabel(type).replace(/\s*\(.*\)\s*$/, "");
}

// ============================================================
// 고급 옵션 설정 배지 (테이블 "옵션" 컬럼 · 모달 고급옵션 접힘 헤더 공용)
// ============================================================

/**
 * 주택에 설정된 고급 옵션 라벨 배열 (입력 순서 고정).
 * 합산배제는 테이블에서 별도 컬럼으로 표시하므로, 옵션 컬럼에서는 호출부가 필터링한다.
 */
export function advancedOptionBadges(property: PropertyEntry): string[] {
  const badges: string[] = [];
  if (property.appurtenantSplitEnabled) badges.push("소유자 분리");
  if (property.multiFamilyEnabled) badges.push("다가구");
  if (property.exclusionType && property.exclusionType !== "none") badges.push("합산배제");
  if (isSpecialActHouse(property.section8para4Type)) badges.push("조특법 의제");
  else if ((property.section8para4Type ?? "none") !== "none") badges.push("§8④ 의제");
  return badges;
}
