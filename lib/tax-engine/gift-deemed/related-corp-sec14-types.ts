/**
 * §45의3 일감몰아주기 — 상증령 §34의3⑭ 2호·4호 + 다층 소유 그래프의 **공개 타입** (타입 전용 파일).
 *
 * 입력 타입(`RcSec14Link`·facts)은 `gift-deemed-input-phase3.ts`가 import해 `RcSalesPartner`에 붙이고,
 * 결과 echo 타입(`Sec14Item`·`Sec18ClassificationItem`·`Sec14NotApplied`)은 `types.ts`가 import한다.
 * 비율은 전부 분수(`{numer, denom}`)다 — 부동소수 금지.
 */

import type { RcExclusionType } from "./types";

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
  | "stake_missing"
  /** 선언·비율·사슬 판정은 통과했으나 그 법인을 경유하는 «계산 대상 출자관계»가 없음(⑬ 1/1000 미만 제외 또는 ⑱ 비해당) */
  | "via_relationship_not_calculated";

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
  /** 그 매출처의 ⑩ 과세제외 금액(⑩ 미해당이면 0, 옛 저장 결과에는 없음) — 이 금액을 뺀 `remainderSales`에 ⑭가 적용된다(재산세제과-228) */
  commonExcludedAmount?: number;
  /** ⑭의 기준 매출액 = 매출액 − ⑩ 금액 */
  remainderSales?: number;
  /** ⑩ 호가 선택돼 있을 때 그 호(값 그대로, 예 `sec10_3`) */
  commonClause?: string;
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

/**
 * ⑮ 배당공제 구성값 — 별지 제10호의3서식 부표5 마(㉔~㉟) 표시용. **계산에 실제로 쓴 값**을 그대로 싣는다
 * (입력 재조회가 아니다 — 다층에서 `holdingInBeneficiary`는 입력만으로 안 보이는 경로합이다). 배당소득이 없으면 붙지 않는다.
 *   1호(직접 출자관계 행): ㉕ income · ㉖ distributable · ㉗ directRatio — 공제액 ㉘은 `RcRelationRow.dividendDeduction`
 *   2호(«수증자가 직접 보유한 법인» 묶음의 첫 간접 행): ㉚ income · ㉛ corpDistributable · ㉜ beneficiaryDistributable ·
 *       ㉝ holdingInBeneficiary · ㉞ ownerRatio — 공제액 ㉟은 `dividendDeduction`
 * `holdingInBeneficiary`는 약분 후에도 안전정수를 넘으면 생략한다(JSON·표시 정밀도 보호 — 이 경우 서식 ㉝은 빈칸).
 */
export interface RcDividendEcho {
  clause1?: { income: number; distributable: number; directRatio: Ratio };
  clause2?: {
    income: number;
    corpDistributable: number;
    beneficiaryDistributable: number;
    holdingInBeneficiary?: Ratio;
    ownerRatio: Ratio;
  };
}

/**
 * 별지 제10호의3서식 **부표4** 1행 — 한 출자관계에서의 특수관계법인(`isRelated`) 매출처 1건. 입력 순서.
 *   ④ salesAmount · ⑥ excluded10(영 §34의3⑩ 과세제외) · ⑦ additional14(⑭ 추가 과세제외) · ⑨ adjusted = ④ − ⑥ − ⑦ (≥ 0)
 * ⑥ 호·⑦ 호는 «더 큰 금액에 해당하는 호»(부표4 작성방법 4)이고, **동액이면 전부** 싣는다(서식에 동액 규칙이 없어 표시층이 정한다).
 * 호가 없는 금액 0 칸은 빈 배열. ⑦은 ⑩3호 잔여 매출액에 ⑭를 적용한 금액이다(기획재정부 재산세제과-228) — 그래서 ⑥과 ⑦이 한 행에 공존할 수 있다.
 * Σ⑥ = `commonExclusion` · Σ⑦ = `sec14Exclusion` (불변식 — 계산을 바꾸지 않는 echo).
 */
export interface RcSalesRowEcho {
  /** ① 법인명 — 표시명 */
  partnerName: string;
  /**
   * 입력 행 id — 시트 사이에서 같은 매출처를 잇는 join용(「외 n」·대표증여자 합집합). **화면·PDF에 그리지 않는다**(내부 id).
   */
  key: string;
  /** ④ 매출액 */
  salesAmount: number;
  /** ⑥ 과세제외매출액 = `exclusionAmount(p)` */
  excluded10: number;
  /** ⑥의 호 — 영 §34의3⑩ 호 중 금액이 최대인 호 전부(호 번호 오름차순). ⑥ = 0이면 빈 배열 */
  excluded10Clauses: RcExclusionType[];
  /** ⑦ 추가 과세제외매출액 = 이 출자관계의 ⑭ 채택 금액(`max(1호, 3호, 2호, 4호)`) */
  additional14: number;
  /** ⑦의 호 — ⑭ 호 중 금액이 최대인 호 전부(오름차순). ⑦ = 0이면 빈 배열 */
  additional14Clauses: (1 | 2 | 3 | 4)[];
  /** ⑨ 조정후 매출액 = ④ − ⑥ − ⑦ (≥ 0) */
  adjusted: number;
}

/**
 * 수증자 1명의 «출자관계» 1개(직접 1 + 간접 경로마다 1)의 계산 명세 — 영 §34의3⑬ 「출자관계별로 각각 구분하여 계산」.
 * ⑭ 추가 과세제외매출액이 출자관계마다 달라질 수 있어(⑭1호·2호·4호는 해당 법인을 경유하는 출자관계에만) 과세매출비율·
 * 거래비율·세후영업이익·이익이 관계마다 다르다. 표시명만 쓴다(내부 id 금지).
 */
export interface RcRelationRow {
  kind: "direct" | "indirect";
  /** 개인에 가까운 법인부터 수혜법인 직전까지의 표시명. 직접 출자관계는 [] */
  viaCorpNames: string[];
  /** 이 관계의 주식보유비율(한계보유비율 차감 전) */
  ownershipRaw: Ratio;
  /** 한계보유비율 초과분(⑬ 후단 «작은 것부터 차감» 반영 후) */
  ownershipOver: Ratio;
  /** 간접보유비율 1천분의 1 미만이라 이익 계산에서 제외된 관계 */
  sec13Excluded?: true;
  commonExclusion: number;
  sec14Exclusion: number;
  totalExclusion: number;
  /** 과세매출비율 = (총매출 − 과세제외) ÷ 총매출 — 영 §34의3⑫3호 */
  taxableSalesRatio: Ratio;
  /** 이익 계산용 특수관계법인거래비율(정상거래비율 차감 전) = (특수관계매출 − 과세제외) ÷ (총매출 − 과세제외) */
  tradeRatioForGain: Ratio;
  tradeRatioOver: Ratio;
  pretaxProfit: number;
  gain: number;
  /** ⑮ 배당공제 — ⑮1호는 직접 행, ⑮2호는 «수증자가 직접 보유한 법인» 묶음의 첫 행에 귀속(표시용, 합계 불변) */
  dividendDeduction: number;
  /** gain − dividendDeduction (Σ net === subtotal) */
  net: number;
  sec14Items: Sec14Item[];
  /** 부표4 행 — 특수관계법인 매출처마다 1건(입력 순서). 옛 저장 결과에는 없다 */
  salesRows?: RcSalesRowEcho[];
  /** ⑮ 배당공제 구성값 — 배당소득이 있는 관계에만. 옛 저장 결과에는 없다 */
  dividend?: RcDividendEcho;
  /**
   * 간접 관계의 «수증자가 직접 보유한 법인»(첫 단계) 묶음 키 — 같은 값이면 같은 묶음. 표시 전용 echo(별지 제10호의3 부표5 마 ㉙~㉟를
   * 묶음 안 관계별로 나눌 때만 쓴다). 직접 관계·`sec13Excluded` 관계는 없다. 옛 저장 결과에는 없다.
   */
  hop?: number;
}
