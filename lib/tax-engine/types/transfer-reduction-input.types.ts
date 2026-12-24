/**
 * 양도세 감면 입력 union — TransferReduction
 *
 * transfer.types.ts 800줄 정책 분리 (2026-06-11).
 * 외부 import 호환을 위해 transfer.types.ts에서 re-export 유지.
 */

import type { TransferReductionStub } from "./transfer-reductions-stub.types";

export type TransferReduction =
  | {
      type: "self_farming";
      /** 상속인 본인이 해당 농지를 직접 경작한 기간(년). */
      farmingYears: number;
      /**
       * 피상속인의 경작기간(년) — 선택.
       * 본인 자경기간이 조특법 §69 요건(8년)에 미달할 때 조특령 §66⑪ 1호에 따라 합산.
       * 본인 자경기간만으로 요건 충족 시 무시된다.
       */
      decedentFarmingYears?: number;
      /**
       * 주거·상업·공업지역 편입일 — 선택.
       * 2002.1.1 이후 편입인 경우 법 §69①단서 + 영 §66⑦에 따라 부분감면 적용:
       *   - 편입일까지의 양도소득(기준시가 증가분 비율)만 감면 대상
       *   - 편입일부터 3년 내 양도해야 감면 적용 (경과 시 감면 상실)
       */
      incorporationDate?: Date;
      /** 편입 지역 유형 (표시·판정용) */
      incorporationZoneType?: "residential" | "commercial" | "industrial";
      /** 양도일 현재 소재지 구분 — 조특령 §66④1호 3년 배제의 소재지 요건 */
      /** 조특령 §66⑪ 본문 — 상속받은 농지를 1년 이상 계속 경작 */
      heirContinuedFarming1Year?: boolean;
      /** 조특령 §66⑫ 대체요건 — 상속일부터 3년 내 양도·수용 + 택지개발지구·산업단지 등 지정 */
      meetsDecedentAggregationAlt?: boolean;
      /** 조특령 §66⑭ — 거주자 본인의 결격 과세기간 수(년) */
      disqualifiedTaxPeriodsSelf?: number;
      /** 조특령 §66⑭ — 피상속인(배우자 포함)의 결격 과세기간 수(년) */
      disqualifiedTaxPeriodsDecedent?: number;
      incorporationLocationType?: "metro_or_city" | "gun_or_eup_myeon";
      /** 조특령 §66④1호 단서 해당 (목 구성 가·나·다는 2008.2.22.~ — `selfFarmingProvisoLabel`) */
      hasIncorporationProvisoException?: boolean;
      /**
       * 편입일 당시 기준시가 (원, 총액 또는 ㎡당 단가).
       * `standardPriceAtAcquisition`·`standardPriceAtTransfer`(TransferTaxInput 기본)와 같은 단위여야 한다.
       */
      standardPriceAtIncorporation?: number;
      /**
       * 취득시 기준시가 (원) — 편입 부분감면 전용 입력. 미제공 시 엔진이 자산-수준
       * TransferTaxInput.standardPriceAtAcquisition(환산 모드)로 fallback. 실지 모드는 본 필드로 입력.
       */
      standardPriceAtAcquisition?: number;
      /** 양도시 기준시가 (원) — 편입 부분감면 전용 입력. 미제공 시 자산-수준 standardPriceAtTransfer fallback. */
      standardPriceAtTransfer?: number;
    }
  | { type: "long_term_rental"; rentalYears: number; rentIncreaseRate: number }
  | { type: "new_housing"; region: "metropolitan" | "non_metropolitan" }
  | { type: "unsold_housing"; region: "metropolitan" | "non_metropolitan" }
  | {
      type: "public_expropriation";
      cashCompensation: number;
      bondCompensation: number;
      bondHoldingYears?: 3 | 5 | null;
      businessApprovalDate: Date;
    }
  | {
      // 조특법 §77의3 — 개발제한구역 지정에 따른 매수대상 토지 감면 (40%/25%)
      type: "gb_designated_land";
      branch: "in_zone" | "released";
      /**
       * ① 매수 경로 — 「개발제한구역법」 §17 토지매수 청구 / §20 협의매수.
       * **감면율은 가르지 않는다**(호(1호/2호)가 정한다) — 가르는 것은 **대상 범위**다:
       * §17①은 「매수대상토지」(토지만), §20①은 「토지와 그 토지의 정착물」.
       * 그래서 일반건물 route가 카드 단위로 이 값을 보고 건물 파트에서 제외한다
       * (`general-building-route-cards.ts` `reductionsForCard`). ②는 미전달.
       */
      purchaseRoute?: "claim" | "negotiated";
      designationDate: Date;
      /** ①매수청구·협의매수일 / ②사업인정고시일 */
      triggerDate: Date;
      /** ②해제일 (branch="released" 시 필수) */
      releasedDate?: Date;
      /** ②경제자유구역 등 지정 → 해제~고시 허용 5년 */
      freeEconZone?: boolean;
      /** 취득일~triggerDate 소재지 거주 요건 충족 */
      residedFromAcqToTrigger: boolean;
    }
  | ({
      // 조특법 §97의10 — 공공매입임대주택 건설 목적 토지 (15% / 종전 10%)
      type: "public_rental_land";
    } & import("../public-rental-land-reduction").PublicRentalLandFacts)
  | {
      // 조특법 §77의2 — 대토보상 과세특례 (40% 세액감면 모드, P3a)
      type: "replacement_land_comp";
      cashCompensation: number;
      replacementLandComp: number;
      /** 사업인정고시일 — §77의2① 소급 2년 취득요건. 자산-수준 expropriationNoticeDate 재사용(고시일 미상 시 undefined → 요건 미검증) */
      businessApprovalDate?: Date;
      /**
       * 양도원인 — §77의2① 「해당 공익사업의 시행자에게 양도」 요건. `public_expropriation`(수용·협의매수)만 성립하고,
       * "general"은 불성립, 미입력은 «모름»이라 불성립 + 확인 필요(NBL2611-C11).
       * 고시일(`businessApprovalDate`)과 같이 ④가 자산-수준 값을 이 행에 싣는다 — 행이 모든 경로(일반건물 카드·겸용 파트 카드·컴패니언)를 지나므로
       * 최상위 `transferCause`가 닿지 않는 카드에서도 같은 사실을 본다.
       */
      transferCause?: "general" | "public_expropriation";
    }
  // Phase 1 (2026-05-06): 23개 조문 인벤토리 stub union — 별도 파일 분리 (800줄 정책)
  | TransferReductionStub;
