/**
 * §45의3 일감몰아주기 — 상증령 §34의3⑭ 2호·4호 + 다층 소유 그래프의 **공개 타입** (타입 전용 파일).
 *
 * 입력 타입(`RcSec14Link`·facts)은 `gift-deemed-input-phase3.ts`가 import해 `RcSalesPartner`에 붙이고,
 * 결과 echo 타입(`Sec14Item`·`Sec18ClassificationItem`·`Sec14NotApplied`)은 `types.ts`가 import한다.
 * 비율은 전부 분수(`{numer, denom}`)다 — 부동소수 금지.
 */

type Ratio = { numer: number; denom: number };

/**
 * ⑭2호 사실 선언 — 입력으로 알 수 없는 사실. **전부 true일 때만** 적용한다(「모름」=불성립 — 키 누락·false 모두 미확인).
 *   holdingCompany                  「독점규제 및 공정거래에 관한 법률」 제2조제7호에 따른 지주회사(영 §34의3⑩4호)
 *   beneficiaryIsSubOrGrandchild    수혜법인이 그 지주회사의 자회사 또는 손자회사
 *   partnerIsOtherSubOrGrandchild   특수관계법인이 그 지주회사의 다른 자회사 또는 손자회사
 */
export interface RcSec14n2Facts {
  holdingCompany?: boolean;
  beneficiaryIsSubOrGrandchild?: boolean;
  partnerIsOtherSubOrGrandchild?: boolean;
}

/**
 * ⑭4호 사실 선언 — **전부 true일 때만** 적용한다.
 *   childCorpRelation       수혜법인과 특수관계법인이 그 간접출자법인의 자법인(= 간접출자법인이 각각의 최대주주등)
 *   noRulingHolding         가목 — 지배주주등 및 지배주주의 특수관계인(그 간접출자법인은 제외)이 특수관계법인의 주식등을 보유하지 않을 것
 *                           (수혜법인 쪽 보유는 엔진이 명부로 판정한다)
 *   noCrossHolding          나목 — 특수관계법인↔수혜법인 상호 주식 보유(직접·간접) 없음
 *   noInterveningHolding    다목 — 개재된 법인의 주식 보유 없음
 */
export interface RcSec14n4Facts {
  childCorpRelation?: boolean;
  noRulingHolding?: boolean;
  noCrossHolding?: boolean;
  noInterveningHolding?: boolean;
}

/** ⑭2호·4호 입력 — via = 지주회사(2호)·간접출자법인(4호)인 노드(`intermediaryCorps[].corpShareholderId`) */
export interface RcSec14Link<F> {
  viaCorpShareholderId: string;
  /** 그 법인(지주회사·간접출자법인)의 이 매출처(특수관계법인)에 대한 주식보유비율 — 법 §45의3① 정의어대로 직접+간접 합산값 */
  stakeInPartner: Ratio;
  facts: F;
}

/** 소유 그래프 오류 코드 — `validateOwnershipGraph`(⑧·⑫ 공용)가 돌려준다 */
export type RcGraphErrorCode = "G-1" | "G-2" | "G-3" | "G-4" | "G-5" | "G-6" | "G-7";

export interface RcGraphError {
  code: RcGraphErrorCode;
  /** `intermediaryCorps` 배열 인덱스(= ⑧ 폼 행 인덱스) */
  nodeIndexes: number[];
  detail?: {
    ownerIndex?: number;
    sumPct?: number;
    individualPct?: number;
    corpPct?: number;
    count?: number;
    limit?: number;
  };
}

/** ⑭2·4호 미적용 사유 코드 */
export type Sec14NotAppliedReason =
  | "unconfirmed"
  | "via_missing"
  | "recipient_not_through_via"
  | "via_not_sec18"
  | "era_before_filing"
  | "ruling_holds_beneficiary"
  | "other_sec18_holds_beneficiary"
  | "stake_missing";

/** 입력은 했으나 적용하지 못한 ⑭2·4호 — **표시명만**(내부 id 금지) */
export interface Sec14NotApplied {
  partnerName: string;
  clause: 2 | 4;
  viaCorpName?: string;
  recipientName?: string;
  reason: Sec14NotAppliedReason;
  text: string;
}

/** ⑭ 매출처 1건의 호별 후보 — 수증자별 */
export interface Sec14Item {
  partnerName: string;
  salesAmount: number;
  /** 채택된 호(더 큰 금액). 후보가 모두 0이면 undefined */
  appliedClause?: 1 | 2 | 3 | 4;
  appliedAmount: number;
  candidates: {
    clause: 1 | 2 | 3 | 4;
    amount: number;
    viaCorpName?: string;
    stake?: Ratio;
    notApplied?: string;
  }[];
}

/** ⑱ 간접출자법인 분류 echo — 법인별 1/2/3호 해당 여부 */
export interface Sec18ClassificationItem {
  corpName: string;
  /** 해당하는 가장 낮은 호 */
  clause: 1 | 2 | 3 | null;
  clauses: (1 | 2 | 3)[];
  basisPct?: string;
  reason: string;
  /** ⑱ 간접출자법인(간접보유비율 산입 대상) 여부 */
  counted: boolean;
}
