/**
 * 재산세 — 전세사기피해주택 경감(지방세특례제한법 §36의4②) 입력·결과 타입.
 * property.types.ts가 800줄 정책 직하라 별도 파일로 두고 `PropertyTaxInput`·`PropertyTaxResult`가 extends 한다.
 */

/** 입력 3필드 — 주택 전용. 토글 ON이면 나머지 2칸이 필수(미입력은 ⑧이 차단 · 엔진은 불성립 + «확인 필요»). */
export interface PropertyJeonseFraudInput {
  /** 전세사기피해자가 보유한 전세사기피해주택 여부 (지방세특례제한법 §36의4②) */
  isJeonseFraudVictimHouse?: boolean;
  /** 전용면적 (㎡) — round2 후 60 이하 50% · 초과 25% */
  jeonseFraudExclusiveArea?: number;
  /** 재산세 납세의무가 최초로 성립한 과세기준일(6월 1일)의 연도 — 이 해부터 3개 과세연도가 경감기간 */
  jeonseFraudFirstLiabilityYear?: number;
}

/** 결과 echo — 입력 토글이 ON일 때만 존재(불성립이어도 사유를 보여 준다) */
export interface PropertyJeonseFraudReductionEcho {
  /** 경감 적용 여부 */
  applied: boolean;
  /** 경감률 (0.5 | 0.25) — 불성립이면 undefined */
  reductionRate?: number;
  /** 입력 전용면적 (㎡, round2) */
  exclusiveArea?: number;
  /** 최초 납세의무 성립 연도 */
  firstLiabilityYear?: number;
  /** 경감기간 마지막 과세연도 (최초 + 2) */
  periodEndYear?: number;
  /** 경감 전 재산세 본세 (원) — 세부담상한 적용 후 */
  determinedTaxBeforeReduction?: number;
  /** 경감액 — 본세분 (원) */
  reductionAmount?: number;
  /** 경감 전 도시지역분 (원) — 도시지역분 부과 시 */
  urbanAreaTaxBeforeReduction?: number;
  /** 경감액 — 도시지역분 (원) */
  urbanReductionAmount?: number;
  /**
   * 1세대 1주택 특례세율과 겹쳐 하나만 고른 비교(지방세법 §111의2④) — 금액은 본세 + 도시지역분.
   * `applied=true`면 경감을, `false`면 특례세율을 적용했다.
   */
  duplicate?: {
    oneHouseSpecialTax: number;
    jeonseReductionTax: number;
    /** 경감 후보의 세부담상한에 쓴 직전 본세(표준세율 재계산) — 직전 본세·직전 공시가격 입력 시 */
    priorStandardBaseTax?: number;
    /** 직전 연도 고지액이 경감 후라 특례 후보의 직전 본세를 특례세율로 다시 계산한 경우 */
    priorSpecialBaseTax?: number;
  };
}

export interface PropertyJeonseFraudResultFields {
  /** 전세사기피해주택 경감 결과 (입력 토글 ON일 때만) */
  jeonseFraudReduction?: PropertyJeonseFraudReductionEcho;
}
