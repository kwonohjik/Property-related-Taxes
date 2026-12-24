/** 회원권 취득(양도) 당시 기준시가 산정 — 입력과 결과 내역. 산식은 `stock-facility-std-price.ts` */

/**
 * 산식 종류.
 *   first_notice      M1 소칙 §81③1호 — 취득 당시 시가표준액만 없음(2009.2.4. 이후 취득)
 *   sale_price        M2 소칙 §81③2호 — 취득·양도 당시 모두 없음(2009.2.4. 이후 취득)
 *   nts_ratio         M3 영 부칙(제21301호) §22① — 골프, 취득 당시 국세청장 고시가액 있음(2009.2.4. 전 취득)
 *   non_golf_2009     M4 같은 조 ② — 골프 외(2009.2.4. 전 취득)
 *   nts_first_notice  M5 같은 조 ③ — 골프, 취득 당시 국세청장 고시가액 없음(2009.2.4. 전 취득)
 */
export type FacilityStdPriceMethod =
  | "first_notice"
  | "sale_price"
  | "nts_ratio"
  | "non_golf_2009"
  | "nts_first_notice";

/** 산정 입력. 필드가 모두 선택인 이유: 빠진 값의 판정과 문구를 ⑧·⑫ 공용 leaf가 맡는다 */
export interface FacilityStdPriceSource {
  method?: FacilityStdPriceMethod;
  /** M1 최초 고시 시가표준액 · M2 분양가 · M3·M4 2009.2.4. 당시 시가표준액 · M5 국세청장 최초 고시 기준시가 */
  baseAmount?: number;
  /** M1 최초 고시일 · M2 분양일 · M4 그 시가표준액의 고시일 · M5 국세청장 최초 고시일 */
  baseDate?: Date;
  /** M3 취득 당시 국세청장이 고시한 가액 */
  ntsAtAcquisition?: number;
  /** M3 2009.2.4. 당시 국세청장이 고시한 가액 */
  ntsAt2009?: number;
  /** 필요한 달 중 하나라도 지수 표에 없을 때만 — 이때는 필요한 달 전부를 직접 받는다(기준년이 섞이지 않게) */
  manualIndexBase?: number;
  manualIndexAcquisition?: number;
  manualIndexTransfer?: number;
}

/** 산정 내역 — 결과 화면의 산식과 신고서 주석이 읽는다 */
export interface FacilityStdPriceDetail {
  method: FacilityStdPriceMethod;
  /** 누구의 취득 당시인가 — donor = 이월과세(법 §97의2①)의 증여자 */
  subject: "self" | "donor";
  baseAmount: number;
  /** "YYYY-MM" — M3에는 없다 */
  baseMonth?: string;
  acquisitionMonth: string;
  /** M2를 환산에 쓸 때만 */
  transferMonth?: string;
  indexSource?: "table" | "manual";
  indexBase?: number;
  indexAcquisition?: number;
  indexTransfer?: number;
  ntsAtAcquisition?: number;
  ntsAt2009?: number;
  /** 산정한 취득 당시 기준시가 */
  atAcquisition: number;
  /** 산정한 양도 당시 기준시가 — M2를 환산에 쓸 때만 */
  atTransfer?: number;
}
