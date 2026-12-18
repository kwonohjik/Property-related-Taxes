/**
 * 국가유공자 대부금(지특법 §29①)·천재지변 피해(§92①⑤) 감면 — 폼 칸 · 초기값
 * (계획: docs/00-pm/acquisition-veteran-calamity-29-92.plan.md §4·§7)
 *
 * `form-state.ts`가 700줄을 넘지 않도록 나눴다 — `FormState`가 이 인터페이스를 확장하고 `INITIAL_FORM`이 초기값을 펼친다.
 * 칸 가시성은 `lib/calc/acquisition-veteran-calamity-fields.ts`(⑤ 카드·④ 변환·⑧ 검증의 단일 술어).
 * 금액·면적·날짜는 문자열 — 미입력 ""과 "0"을 구분한다(엔진은 undefined=미입력).
 */
import type { CalamityBereavedRelation } from "@/lib/tax-engine/types/acquisition-veteran-calamity.types";

export interface VeteranCalamityFormFields {
  // ─── 국가유공자 등 대부금(§29①) ───
  /** 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isVeteranLoanReduction: boolean;
  /** 대부금(원) — 전용 85㎡ 이하 주택(1호)이 아닐 때만 받는다 */
  veteranLoanAmount: string;
  /** 대부금 수령일(YYYY-MM-DD) */
  veteranLoanReceiptDate: string;

  // ─── 천재지변 등 피해(§92①⑤) ───
  /** 카드 토글 — 켜지 않으면 후보를 만들지 않는다 */
  isCalamityReduction: boolean;
  /** ①: 멸실일 또는 파손일(YYYY-MM-DD) */
  calamityLossDate: string;
  /** ①: 종전·새 건축물 연면적(㎡) */
  calamityOldFloorArea: string;
  calamityNewFloorArea: string;
  /** ① 매매·공매·경매·교환: 과세표준 중 건축물분(원) — 토지가 없으면 과세표준 전액 */
  calamityBuildingValue: string;
  /** ⑤: 사망자와 상속인의 관계 — 미선택 "" */
  calamityBereavedRelation: "" | CalamityBereavedRelation;
  /** ⑤: 특별재난지역 선포 재난으로 사망한 사람 소유 부동산 상속 확인 */
  calamityDeathConfirmed: boolean;
}

export const INITIAL_VETERAN_CALAMITY: VeteranCalamityFormFields = {
  isVeteranLoanReduction: false,
  veteranLoanAmount: "",
  veteranLoanReceiptDate: "",
  isCalamityReduction: false,
  calamityLossDate: "",
  calamityOldFloorArea: "",
  calamityNewFloorArea: "",
  calamityBuildingValue: "",
  calamityBereavedRelation: "",
  calamityDeathConfirmed: false,
};
