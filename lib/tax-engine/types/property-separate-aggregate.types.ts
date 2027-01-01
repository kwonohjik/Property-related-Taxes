/**
 * 재산세 별도합산 단일 필지 입력 타입 — `property.types.ts` 800줄 정책 분리.
 */
import type { PropertyDemolishedKind, PropertyRequirementFact } from "../property-separate-requirements";

/**
 * 별도합산 단일 필지 데이터 — landTaxType==="separate_aggregate" 시 필수
 * 복수 필지 인별 합산은 API Orchestrator에서 직접 calculateSeparateAggregateTax() 호출
 */
export interface PropertySeparateAggregateItemInput {
  id: string;
  jurisdictionCode: string;
  landArea: number;
  officialLandPrice: number;
  /**
   * 용도지역 — 「지방세법 시행령」 §101② 적용배율 결정. `ZoningDistrict`와 동일 집합.
   * 배율을 읽을 때만 필수(비철거 — 허가 «예» 또는 허가 칸이 없는 시행본(`propertyBuildingChain().areaInputs`, PSA-S2) · 철거 건축물 ∧ 2024.6.1.~ ∧ 앞 요건 통과 — `propertyDemolishedChain().asked.buildingFloorArea`) — 주택·그 전 시행본·앞 답이 접힘을 확정한 철거는 요구 0(PSA-E2 Q-8 · PSA-S1).
   */
  zoningDistrict?:
    | "exclusive_residential"
    | "semi_residential"
    | "commercial"
    | "general_residential"
    | "industrial"
    | "green"
    | "unplanned"
    | "management"
    | "agricultural"
    | "nature_preserve";
  buildingFloorArea?: number;
  isFactory?: boolean;
  factoryStandardArea?: number;
  demolished?: boolean;
  demolishedDate?: string;
  /** 철거된 것의 종류(PSA-E2) — 사슬이 읽을 때(철거일이 가장 긴 한시 기간 안일 때)만 필수(⑧·⑫가 막는다). 빈집 3년은 주택, 바닥면적 × 배율 범위는 건축물에만 */
  demolishedKind?: PropertyDemolishedKind;
  /** 철거 사실 칸 5종 — 사슬 걷기(`propertyDemolishedChain`)가 읽는 칸만 엔진이 읽는다(앞 답이 접힘을 확정한 뒤 칸 등 그 밖의 값은 무시) */
  demolishedPermit?: PropertyRequirementFact;
  demolishedOtherUse?: PropertyRequirementFact;
  demolishedVacantHouse?: PropertyRequirementFact;
  demolishedPublicUse?: PropertyRequirementFact;
  demolishedPublicUsePaid?: PropertyRequirementFact;
  /**
   * 본 경로(비철거) 건축물의 허가·사용승인 요건(PSA-E3 · 영 §101① 단서 — 과세기준일 2011.6.1.~) — `propertyBuildingPermitRequired(s)`일 때만 읽는다.
   * `yes` = 단서에 걸리지 않음 · `no` = 허가 등 미취득 또는 사용승인 없이 사용 중 · `unknown` = 모름. `yes`가 아니면 별도합산에서 접어 종합합산으로 이관한다 — 이 접힘은 용도지역·바닥면적 읽기보다 앞이라 그 칸이 비어 있어도 같다(PSA-S2).
   */
  buildingPermit?: PropertyRequirementFact;
  /** 건축물 시가표준액(원) — 영 §101①2호 나목·다목(부속토지 시가표준액의 2%·5%). 비철거 · 바닥면적 밖 토지가 있을 때 요구(공업지역 밖 공장용지 제외) */
  buildingStandardValue?: number;
  /** 토지가 법인 소유인지 — 2% 이상 5% 미만일 때만 요구(다목 · 2027~). `unknown`은 혜택 불성립 */
  corporateOwned?: PropertyRequirementFact;
  /** 그 건축물을 사업장(법 §85①10호)으로 사용하는지 — 법인(또는 «모름»)일 때만 요구 */
  usedAsWorkplace?: PropertyRequirementFact;
}
