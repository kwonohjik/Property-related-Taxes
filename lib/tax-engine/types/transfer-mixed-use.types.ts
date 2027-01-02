import type { ZoneType } from "../non-business-land/types";
import type { PreHousingDisclosureInput, PreHousingDisclosureResult, TransferTaxInput } from "./transfer.types";
import type { AmendmentDetail } from "./transfer-amendment.types";
import type { DeemedBusinessExcess, SplitPartResult } from "./transfer-split-gain.types";
import type { ExprTotalValuationDetail } from "../transfer-tax-expropriation-valuation";
import type { InheritedAcquisitionDetail } from "../transfer-tax-mixed-use-inheritance";
import type {
  MultiHouseSurchargeInput,
  MultiHouseSurchargeResult,
} from "./multi-house-surcharge.types";
import type {
  MixedSeparateAcquisition,
  MixedUseSeparateAcquisitionEcho,
} from "./transfer-mixed-use-part-acq.types";
import type { MixedSaleSplitResult, MixedUseSaleSplitEcho, MixedUseSaleSplitFields } from "./transfer-mixed-use-sale-split.types";

/** §164⑨1호 겸용주택 공익수용 특례 산출근거 (계획 P7/D8) — 주택분·상가분 각 목별. */
export interface MixedUseExpropriationDetail {
  /** 주택분(라목 개별주택가격 총액) */
  housing?: ExprTotalValuationDetail;
  /** 상가분(가목 토지 기준시가) */
  commercialLand?: ExprTotalValuationDetail;
}

/**
 * 겸용주택(1세대 1주택 + 상가) 양도소득세 분리계산 타입
 *
 * 소득세법 시행령 §160 ① 단서 — 2022.1.1 이후 양도분부터 주택연면적 ≥ 상가연면적이라도 강제 분리.
 * 설계 문서: docs/02-design/features/transfer-tax-mixed-use-house.engine.design.md
 */

// ──────────────────────────────────────────
// 입력 타입
// ──────────────────────────────────────────

/**
 * 양도시 또는 취득시 기준시가 (주택부분 + 상가부분 구분)
 *
 * - 주택부분 = 개별주택공시가격 (주택건물 + 주택부수토지 일괄 단일값)
 * - 상가부분 = (개별공시지가 × 상가부수토지 면적) + 상가건물 기준시가
 */
export interface MixedUseStandardPrice {
  /** 개별주택공시가격 — 주택건물+주택부수토지 일괄 */
  housingPrice: number;
  /** 상가건물 기준시가 — 토지 제외, 국세청 고시 */
  commercialBuildingPrice: number;
  /** 개별공시지가 (원/㎡) — 상가부수토지 산정용 */
  landPricePerSqm: number;
  /**
   * 주택건물 기준시가(나목) — 국세청 고시 건물 기준시가를 **주택 건물**에 적용한 값(건축물대장 연면적 기준).
   * 개별주택가격(결합 공시)을 가목(개별공시지가 × 주택부수토지 면적):나목 비례로 토지·건물로 나눌 때 쓴다(S3-2).
   * 필수 조건은 런타임 술어 `isHousingBuildingStdAtTransferRequired`·`isHousingBuildingStdAtAcqRequired`
   * (`mixed-use-housing-std.ts`) — 해당 시 없음/0이면 엔진 throw·⑫ 400. 아니면(PHD 등) 무시.
   * 취득측은 토지·건물 취득일이 다르면(B0) **건물 취득일** 기준 값이다.
   */
  housingBuildingPrice?: number;
}

/**
 * 주택분 기준시가 토지·건물 분할 echo (S3-2) — 결과 카드가 이 유무로 「개별주택가격 × 가목 ÷ (가목 + 나목)」
 * 산식을 풀어쓴다(계산 재도출 금지). JSON 직렬화 가능(Map 없음).
 *
 * - `proportional`: `landBasis = floor(H × landStd ÷ (landStd + buildingStd))`, `buildingBasis = H − landBasis`.
 * - `separate_date_converted`(B0 — 토지·건물 취득일 상이, 집행기준 99-164-9): `landStd`·`buildingStd` = **건물 취득일**
 *   가목·나목, `convertedHousingTotal = floor(H × (landStdAtLandAcq + buildingStd) ÷ (landStd + buildingStd))`,
 *   `landBasis = floor(convertedHousingTotal × landStdAtLandAcq ÷ (landStdAtLandAcq + buildingStd))`, `buildingBasis` = 잔액.
 * - `raw_ratio`(H 없음 — 상속·증여 신고가액만 입력): `housingTotal = 0`, `landBasis = landStd`·`buildingBasis = buildingStd`
 *   (가목:나목 원값 비율로 취득가액을 나눈다).
 */
export interface MixedUseHousingStdSplitDetail {
  /** 개별주택가격(결합 공시). `raw_ratio`이면 0. */
  housingTotal: number;
  /** 가목 — 개별공시지가 × 주택부수토지 면적 */
  landStd: number;
  /** 나목 — 주택건물 기준시가 */
  buildingStd: number;
  /** 그 파트의 기준시가 값(토지분) — 개산공제·취득가액·양도가액 안분의 base */
  landBasis: number;
  /** 그 파트의 기준시가 값(건물분) */
  buildingBasis: number;
  /**
   * `separate_date_converted`(토지·건물 취득일 상이 · 집행기준 99-164-9) 전용 — 이때 `housingTotal`·`landStd`·
   * `buildingStd`는 **건물 취득일** 개별주택가격·가목·나목이고, 아래 둘이 추가된다.
   */
  /** 토지 취득일 가목 */
  landStdAtLandAcq?: number;
  /** 취득당시 주택가격 = 개별주택가격 × (토지일 가목 + 나목) ÷ (건물일 가목 + 나목) — 토지분 + 건물분 */
  convertedHousingTotal?: number;
  kind: "proportional" | "separate_date_converted" | "raw_ratio";
}

/**
 * 겸용주택 자산-수준 입력.
 * AssetForm.assetType === "mixed-use-house" 일 때 활성화.
 */
export interface MixedUseAssetInput extends MixedUseSaleSplitFields {
  /** 겸용주택 분리계산 플래그 */
  isMixedUseHouse: true;

  /**
   * **부담부증여(소령 §159)** — 존재 = 부담부증여 모델 (B1 `separateAcquisition`과 같은 «존재 = 모델» 규약).
   * 있으면 엔진이 `calcMixedUseTransferTax`의 `transferPrice` 인자를 **무시**하고 인수 채무 B를 양도가액으로 쓰며,
   * 증여자의 취득 경로·12억 판정·부분별 채무비율을 `mixed-use-burdened-gift*.ts`가 정한다.
   * 설계: docs/02-design/features/transfer-burdened-gift-mixed-use.engine.design.md
   */
  burdenedGift?: import("./transfer-burdened-gift.types").BurdenedGiftInfo;
  /**
   * 부담부증여가 **함께 양도(여러 물건) 묶음 안**의 겸용인가(⑭ 컴패니언·묶음 주 자산 어댑터만 켠다 — PR-B). 켜면 엔진이 채무를 신고 단위 재배분값
   * (`burdenedGift.assumedDebtOverride`)으로 두고 귀속을 전부 「구분 불분명」으로 보며 보충적평가 승만 계산한다(MB-19~21). 증여세는 자산별로 계산하지 않는다.
   */
  burdenedGiftInBundle?: boolean;
  /** 부담부증여 수증자의 세대 echo — 단건 `TransferTaxInput.doneeHousehold`와 같은 뜻(엔진 진입부가 `burdenedGift`에서 싣는다). */
  doneeHousehold?: TransferTaxInput["doneeHousehold"];
  /**
   * 부담부증여가 **지분 분할 취득(축 B — 같은 물건의 지분 여럿) 묶음 안**의 겸용인가(⑭ 묶음 어댑터가 `burdenedGiftInBundle`과 함께 켠다 — PR-C).
   * 켜면 함께 양도의 재배분 모델(MB-19~21)을 쓰지 않고 단건 규칙(④가 ×r한 채무·귀속 · 모든 승자)으로 계산한다. 증여세는 자산별로 계산하지 않는다.
   */
  burdenedGiftAxisB?: boolean;
  /**
   * 증여자의 취득원인 echo(route `data.acquisitionCause`) — 부담부증여 가드(MB-8 상속×K-5/6/7 · MB-9 이월과세 · MB-15 신축)와
   * 조특법 §99·§99의3 중과 배제 선판정의 취득 원인 게이트(`transfer-tax-mixed-use-reduction-surcharge.ts`)가 읽는다.
   * 취득가액 경로는 읽지 않는다(아래 `acquisitionBy*`·`use*` 플래그가 정한다).
   */
  acquisitionCause?: "purchase" | "inheritance" | "gift" | "carryover_gift" | "newConstruction" | "burdened_gift";
  /** US-07 — 상속 자산 §98의3·§98의5·§98의7: 상속 당시 분양권 + 상속인 잔금 취득(중과 배제 선판정의 취득 원인 게이트만 읽는다). 컴패니언은 `undefined`. */
  inheritedPresaleCompletedByHeir?: "yes" | "no" | "unknown";
  /** 주택분이 중과 가산율 완화 대상인가(§104⑧) — 단건 `TransferTaxInput.surchargeReliefHouse`와 같다 */
  surchargeReliefHouse?: import("../data/multi-house-surcharge-rate-history").SurchargeReliefAnswer;
  /** 2027.1.1. 이후 예정신고 · 확정신고하는가 — 단건과 같다(부칙 §14②) */
  filedFrom2027?: import("../data/multi-house-surcharge-rate-history").SurchargeReliefAnswer;
  /** SR1225-58 — 엔진 내부 플래그 · 단건 `TransferTaxInput.assumeLocalCrisisSurcharge`와 같다(주택분 지방 가산율만) */
  assumeLocalCrisisSurcharge?: true;

  // ── 면적 (㎡, 건축물대장) ──
  /** 주택 연면적 (4·5층 단독주택 등 거주용 합계) */
  residentialFloorArea: number;
  /** 비주택(상가·사무·근린·주차장) 연면적 합계 */
  nonResidentialFloorArea: number;
  /** 건물 정착면적 = 1층 면적. 부수토지 배율 초과 판정 기준 */
  buildingFootprintArea: number;
  /** 전체 토지 면적 */
  totalLandArea: number;
  /**
   * [신규] 주택 부수토지 면적 수동 지정 (㎡) — PHD OFF(일반 §97) 전용.
   * ⚠️ 취득·양도 양시점 공통 필지 면적(용도변경 없으면 acqDerived=derived). 시점 무관.
   * 미제공(undefined) 시 `totalLandArea × 주택연면적비율`로 자동 산출. 0은 적법(three-state).
   * PHD ON 경로는 preHousingDisclosure.landArea가 담당하므로 배타 —
   * API 변환에서 usePreHousingDisclosure=false일 때만 주입.
   */
  residentialLandAreaOverride?: number;

  /**
   * [신규] 상가 부수토지 면적 수동 지정 (㎡) — PHD OFF(일반 §97) 전용.
   * ⚠️ 취득·양도 양시점 공통 필지 면적. `residentialLandAreaOverride`와 동일 축.
   * 미제공(undefined) 시 `residualArea(totalLandArea, 주택부수토지)` 잔액. 0은 적법(three-state).
   * 주택·상가 **둘 다 제공** 시 각 값을 그대로 사용(잔액 미적용) → 합계 불일치 가능 → validate가 차단.
   */
  commercialLandAreaOverride?: number;

  /**
   * [신규] 주택 정착면적 수동 지정 (㎡) — §168의12 배율초과 NBL 판정에 사용.
   * 미제공(undefined) 시 `buildingFootprintArea × 주택연면적비율`. 0은 적법(three-state).
   * 상가 정착면적은 항상 잔액이며 별도 필드가 없다(엔진 소비처 0건 — UI 표시 전용).
   */
  residentialFootprintOverride?: number;

  /**
   * 보유 중 **주택 부분 증축** — 늘어난 주택부수토지는 증축일부터 1세대1주택 보유요건(「소득세법 시행령」 제154조 제1항)을 따진다
   * (국세청 재일46014-2028 · 재일46014-1298 — 계획서 `docs/00-pm/house-extension-appurtenant-land-holding.plan.md` §11).
   * 면적은 `mixedUseExtensionAddedLandArea`(`house-extension-land.ts`). 현재 면적 칸(`residentialFloorArea`·`buildingFootprintArea`)은 증축 후 값이다.
   */
  houseExtension?: {
    /** 증축 부분 취득일(사용승인일 등 — 「소득세법 시행령」 제162조 제1항 제4호) */
    extensionDate: Date;
    /** 증축 전 주택 연면적(㎡) — 현재 주택 연면적보다 작다 */
    preExtensionResidentialFloorArea: number;
    /** 증축 전 건물 정착면적(㎡) — 층만 올렸으면 현재와 같다 */
    preExtensionFootprintArea: number;
  };

  // ── 분리 취득일 ──
  /** 토지 취득일. 사례14 = 1992-01-01 */
  landAcquisitionDate: Date;
  /** 건물 취득일·신축일. 사례14 = 1997-09-12 */
  buildingAcquisitionDate: Date;
  /**
   * 상속받은 겸용주택의 피상속인 취득일 — 상속이 아니면 undefined.
   * 「소득세법」 §104②1호(단기보유 세율 보유기간)와 「조세특례제한법」 §77⑨·§77의3③(감면 취득 시기 요건)이 이 날을 취득일로 본다.
   * 장기보유특별공제 보유기간은 상속개시일 기산 그대로다(「소득세법」 §95④).
   * 상속개시일(`buildingAcquisitionDate`)과 같은 날 취득한 파트에만 쓴다 — 토지를 다른 날 취득했으면 그 원인을 알 수 없다.
   */
  decedentAcquisitionDate?: Date;
  /**
   * 상속인이 아닌 수유자(유증·사인증여) — §104②1호 세율 보유기간을 피상속인 취득일로 통산하지 않는다(서면4팀-3304).
   * 조특법 §77⑨·§77의3③ 취득 시기 소급과 §69 피상속인 경작기간 합산도 하지 않는다(계획서 `sp69-77-non-heir-bequest.plan.md`).
   */
  nonHeirBequest?: boolean;

  /** 양도시 기준시가 */
  transferStandardPrice: MixedUseStandardPrice;
  /** 취득시 기준시가. housingPrice 미제공 시 PHD 환산 경로로 분기 */
  acquisitionStandardPrice: Omit<MixedUseStandardPrice, "housingPrice"> & {
    housingPrice?: number;
    /**
     * 주택부수토지 ㎡당 개별공시지가 — **건물 취득일 기준** (B0).
     * 개별주택가격(건물 취득일 공시)을 가목:나목 비례로 나눌 때 **비례 분모의 가목**(S3-2 — 종전엔 H에서 빼는 감수).
     * `landPricePerSqm`(토지 취득일 기준 — 토지 파트용)과 **다른 값**이며 서로 대체하지 않는다.
     * 필수 조건: `isBuildingDayLandPriceRequired`(`mixed-use-acq-date.ts`) — 해당 시 없음/0이면 엔진 throw,
     * 아니면 무시.
     */
    landPricePerSqmAtBuildingAcq?: number;
  };

  /** PHD 3-시점 자동 환산 옵션 (1992~2005 개별주택가격 미공시 케이스) */
  usePreHousingDisclosure?: boolean;
  /**
   * PHD 3-시점 환산 입력 — usePreHousingDisclosure=true 시 필수.
   * landArea: 미제공 시 엔진이 양도시 주택부수토지 면적으로 자동 주입.
   * 최초 공시 당시 전체가 주택이었던 경우 등 사용자가 직접 지정 가능.
   */
  preHousingDisclosure?: Omit<PreHousingDisclosureInput, "landArea"> & { landArea?: number };
  /**
   * 실거주 연수. 표2 활성 시 **거주분 공제율**(거주연수×4%, 최대 40%)에 사용.
   * 표2 게이트(대상 판정)는 `table2ResidencePeriodYears`(통산) 우선 — 미제공 시 이 값으로 fallback.
   */
  residencePeriodYears: number;
  /**
   * 토지를 건물보다 **나중에** 취득한 겸용주택 — 구간 입력에서 ④가 거주 구간과 [토지 취득일, 양도일]의 겹침 개월을 `floor(÷12)`한 연수(토지 보유기간 중 거주).
   * 주택분 **토지** 거주분 공제율에만 쓴다(표2 대상 판정·건물분은 `residencePeriodYears` 그대로). 직접 입력(없음)이면 엔진이 `min(거주 연수, 토지 보유 연수)`로 상한하고 고지한다.
   * 게이트·검증: `transfer-land-holding-residence.ts`(엔진·⑫ 공유) — 토지가 나중 취득이 아니면 보내지 않는다.
   */
  landHoldingResidencePeriodYears?: number;

  /**
   * §154⑧3호 표2 '대상 판정'용 통산 거주 연수 (상속개시 후 실거주 + 상속개시 전 동일세대 통산 거주).
   * 표2 게이트(`useTable2`)만 이 값을 사용하고, 표2 거주분 공제율은 `residencePeriodYears`(실거주)를 별도 사용
   * (사전법령해석재산 2021-202: 대상 판정=통산, 공제율=상속개시일 기산). 두 기간은 disjoint.
   * 미제공 시 `residencePeriodYears`로 fallback(비상속·별도세대 = 실거주) → 기존 회귀 0.
   */
  table2ResidencePeriodYears?: number;

  /**
   * 건물의 구분 — 「지방세법」 §106②1호(1동) · 2호(1구)가 정하는 **비사업용 토지의 주택부속토지 범위**(법 §104의3①5호).
   * `"gu"` && 주거 연면적 ≥ 주택 외 연면적이면 건물 전체를 주택으로 보아 전체 토지 × 건물 전체 정착면적 한도로 배율 초과를 잰다.
   * `"dong"`·미제공 = 종전(주택 부수토지 면적비율 안분). 영 §154③(비과세 — 「초과」)과 경계가 다르므로 `wholeBuildingDeemedHouse`와 독립이다.
   * 판정은 사용자 선언이다(점유 독립성은 사실판단 — 자동 판정 없음). 계획서 `docs/02-design/features/mixed-use-nbl-building-unit-106-2.plan.md`.
   */
  buildingUnit?: "dong" | "gu";

  /**
   * 건물 전체의 **바닥면적**(㎡) — 상가 부수토지의 비사업용 판정용(「지방세법 시행령」 §101①2호 · 건축법 시행령 §119①3호: 지하층을 포함한 각 층의 바닥면적 중 가장 넓은 것).
   * 정착면적(`buildingFootprintArea` = 건축면적)·연면적과 다른 값이다(서면-2018-부동산-3849). 상가 몫은 연면적 비율로 안분한다(「소득세법 시행령」 §168의11⑥1호 — 정면 해석례 없음, 확인 필요).
   * 판정 경로(상가 부수토지가 있고 1구(주거 ≥ 비주거)가 아닌 경로)에서는 **필수**다 — 미제공이면 가드(`assertMixedCommercialSiteInputs`)·⑧·⑫가 막는다(자동 안분·판정 생략 fallback 금지). OH-17 · 1동도 읽는다(PR-A3 · 계획서 Q-C ⓐ — OH-17 · 1구는 판정 경로가 아니다). 계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4.
   */
  commercialBuildingBaseArea?: number;
  /** 허가·사용승인을 받지 않은 건축물 — 부속토지는 별도합산 대상이 아니라 상가 부수토지 전부가 비사업용이다(「지방세법 시행령」 §101① 단서). 바닥면적을 읽지 않는다. */
  commercialUnapprovedBuilding?: boolean;
  /**
   * 상가 부분 **건축물 시가표준액**(원) — 「지방세법」 §4②(지방자치단체의 장이 결정한 가액)·양도일 이전 마지막 재산세 과세기준일(6월 1일) 현재.
   * 국세청 상가건물 기준시가(`transferStandardPrice.commercialBuildingPrice`)와 다른 값이다 — 대체하지 않는다.
   * 「지방세법 시행령」 §101①2호 나목: 상가 부수토지 시가표준액(양도시 개별공시지가 × 상가 부수토지 면적, 「지방세법」 §4①)의 100분의 2에 미달하면
   * 바닥면적을 넘는 상가 부수토지는 별도합산과세대상이 아니다(기준면적 = 상가 몫 바닥면적 × 1). 미제공이면 나목을 판정하지 않는다(계획서 `mixed-use-commercial-site-2pct.plan.md`).
   */
  commercialBuildingLocalStdPrice?: number;

  /** 수도권 여부 — 배율 판정용 (미제공 시 true로 보수 처리) */
  isMetropolitanArea?: boolean;
  /** 도시지역 용도지역 — 배율 판정용 (non-business-land ZoneType과 동일) */
  zoneType?: ZoneType;

  /**
   * 1세대 1주택 비과세 요건 충족 여부.
   * - true: 주택분 양도가액 12억 이하 비과세, 거주 2년+ 시 표2 거주공제 (최대 80%)
   * - false: 다주택자·2년 미거주 등으로 1세대 1주택 비과세 미적용 → 12억 안분 X, 표1 적용
   *
   * AssetForm.isOneHousehold(L235) 값을 그대로 전달.
   * 미주입 시 true (기존 겸용주택 사례14 등 backward compat).
   */
  isOneHouseExempt?: boolean;
  /**
   * §155의3 **상생임대주택** — 거주기간 제한 면제 사실 (P5-c).
   *
   * 🔴 **한 필드가 겸용 경로의 두 지점을 동시에 연다.** 법문이 면제 대상으로 세 조문을
   *    열거하기 때문이다(시행령 MST 286211 실독) — 「제154조제1항, 제155조제20항제1호 및
   *    **제159조의4**를 적용할 때 … 거주기간의 제한을 받지 않는다」:
   *
   *    | 지점 | 조문 | 겸용 경로 소비처 |
   *    |---|---|---|
   *    | 비과세 거주요건 | §154① | `exemptionReqInput` → `meetsOneHouseHoldingResidence` |
   *    | 장특 표2 게이트 | §159의4 | `buildHousingPart` → `meetsTable2ResidenceRequirement` |
   *
   *    둘 중 하나만 배선하면 「비과세는 되는데 표2는 안 열리는」(또는 그 반대) 축 어긋남이
   *    조용히 생긴다. **두 술어 모두 이 필드 하나를 읽는다** — 판정을 여기서 다시 하지 않는다.
   *
   * 🔴 **§155의2(장기저당담보)는 여기에 오지 않는다.** 그 조문 ①②는 「**제154조제1항**의
   *    규정을 적용함에 있어」만 면제하고 §159의4를 열거하지 않는다. §159의4 본문 괄호가
   *    §155의2를 포함하는 것은 「**1주택**」 개념에 넣는다는 뜻이지 거주요건 면제가 아니다
   *    (단건 경로 anchor `one-house-155-2-155-3-special`가 같은 구분을 고정한다).
   *    그리고 §155의2의 §154① 면제는 **공용 술어에 일부러 넣지 않은** 축이다 —
   *    호출부 2곳에서만 주입한다(`qualifiesLongTermMortgageResidenceExemption` 주석:
   *    공용에 넣으면 일시적 2주택·혼인 합가 같은 다른 의제 경로로 면제가 **샌다**).
   *    ⇒ 겸용 × §155의2는 별개 축이며 이 필드로 해결되지 않는다.
   */
  winWinRentalHouse?: TransferTaxInput["winWinRentalHouse"];
  /**
   * 증여받은 겸용주택의 「증여자와 계속 같은 세대」 사실 — 단건 `TransferTaxInput.giftHouseholdBasis`와 **같은 값**(route `engineInput` 변환본).
   *
   * §154① 보유 기산·「취득 당시」 조정대상지역·거주요건 경과규정 기준일(`exemptionReqInput` → 정본 `meetsOneHouseHoldingResidence`)과
   * §99의4·§98의9 일반주택 취득일(D4-05 `resolveHouseCountExclusionDate`)만 읽는다 — 날짜를 이 엔진이 따로 고르지 않는다
   * (`one-house/gift-household-basis.ts`). 장기보유특별공제·세율 보유기간은 건물 취득일(증여일) 그대로다(단건과 같다).
   * 미전달이면 종전 동작(건물 취득일 기산).
   */
  giftHouseholdBasis?: TransferTaxInput["giftHouseholdBasis"];
  /**
   * 증여를 받은 **당시** 증여자와 같은 세대였는가 — 위기 취득 특례(부칙 제14조①)의 취득 경위 배제(집행기준 104-0-10). 단건 `TransferTaxInput.giftDonorHouseholdAtGift`와 같은 값.
   * 명부 없는 fallback(`mixedSurchargeFallbackFacts`)만 읽는다 — 정밀 경로는 양도 행(`HouseInfo`)이 같은 사실을 싣는다. 미전달 = 종전 판정 유지.
   */
  giftDonorHouseholdAtGift?: TransferTaxInput["giftDonorHouseholdAtGift"];
  /**
   * 동일세대로 상속받은 겸용주택 — 「소득세법 시행령」 §154⑧3호 「상속개시 전에 상속인과 피상속인이 동일세대로서 거주하고 보유한 기간」의
   * 보유 개시일. 상속 · 상속개시 당시 동일세대 · 개시일이 모두 있을 때만 싣는다(`sameHouseholdInheritanceOf`).
   *
   * §154① 보유 기산 · 「취득 당시」 조정대상지역 · 거주요건 경과규정 기준일(`exemptionReqInput` → 정본
   * `sameHouseholdInheritanceHoldingStart`)만 읽는다. **거주 통산은 싣지 않는다** — API가 `table2ResidencePeriodYears`에
   * 이미 더했다(`lib/calc/transfer-tax-api-mixed-use.ts`). 장기보유특별공제 · 세율 보유기간은 건물 취득일(상속개시일) 그대로다.
   * 미전달이면 종전 동작(건물 취득일 기산).
   */
  sameHouseholdInheritance?: { holdingStartDate: Date };
  /**
   * §89①3호 **주택수 제외** 판정용 세대 보유 주택 수 (양도하는 겸용주택 자신을 포함) — D4-02.
   *
   * 겸용 경로는 `calculateTransferTax`를 타지 않아 `runHouseCountExclusionStep`이 한 번도
   * 실행되지 않았다. 그래서 §99의4(농어촌·고향주택)·§98의9(준공후미분양)·보유 감면주택
   * (§98의2④ 등)·§155②③ 상속주택 제외가 **통째로 건너뛰어졌고**, 경고조차 없었다
   * (겸용 경로의 미반영 고지는 소득차감형 11 ID 전용이라 이 셋을 포섭하지 못한다).
   *
   * ⑭가 폼-전역 값을 전달하고, 엔진이 `resolveHouseCountExclusion`·
   * `resolveSpecialHouseExclusions` **정본 함수**로 제외 수를 구해 `isOneHouseExempt`에 반영한다.
   * 미전달이면 종전 동작(호출부의 `isOneHouseExempt`를 그대로 신뢰)을 유지한다.
   */
  householdHousingCountForExclusion?: number;
  /**
   * 「소득세법 시행령」 §155②③ 상속주택 주택 수 제외의 **양도 주택(일반주택) 사실** — 폼-전역(route 주입, E-14d).
   *
   * 상속주택 행 자체(`isInherited`·`inheritedDate`·`isCoInherited` 등)는 `multiHouse.houses`로 들어온다.
   * 여기에는 §155② 괄호 판정용 세 사실만 담는다 — 정본 `resolveInheritedHouseExclusionFromInput`에 그대로 넘긴다.
   * 겸용주택의 주택 부분은 §154③(「법 제89조제1항제3호를 적용할 때」)상 「주택」이므로 §155②의 일반주택이다.
   *
   * 🔑 **미전달(undefined)이면 이 제외를 판정하지 않는다**(종전 동작). 컴패니언 겸용은 aggregate item이 명부를
   *    싣지 않아 주택 카드가 §155②를 재판정하지 못하므로, 서브엔진만 제외하면 두 판정이 갈린다 — 그래서 미전달.
   * 🔑 키를 **필수**로 둔 매핑 타입이다 — route가 셋 중 하나를 빠뜨리면 컴파일이 실패한다(값은 undefined 가능).
   */
  inheritedHouseExclusion?: {
    [K in
      | "generalHouseGiftedFromDecedentWithin2yr"
      | "generalHouseGiftDate"
      | "generalHouseRightAtInheritance"]: TransferTaxInput[K];
  };
  /**
   * 「소득세법 시행령」 §155⑥1호·⑦·⑧ 특례 주택(문화유산 · 농어촌 · 수도권 밖 부득이한 사유) **세대 선언** — 폼-전역(route 주입, S08-3).
   *
   * 특례 주택과 일반주택을 각각 1개씩 소유한 1세대가 일반주택을 양도하면 「1개의 주택을 소유하고 있는 것으로 보아
   * 제154조제1항을 적용」한다. 겸용주택의 주택 부분은 §154③상 §89①3호의 「주택」이라 일반주택이다(일반주택에서 겸용을
   * 빼는 문언 없음 — 정면 해석례는 미확보, 확인 필요). 엔진이 단건 `checkExemption`(E-3.6~E-3.8)과 **같은 술어**
   * (`qualifiesCulturalHeritageHouse`·`qualifiesRuralHouse`·`qualifiesUnavoidableOutsideCapital`)로 판정해
   * **비과세 주택 수 축**에만 반영한다.
   *
   * 중과 15호 ① 요소는 `culturalOrUnavoidableDeemingBasis`(#16)가 같은 선언으로 판정한다 — 상속·조특법 제외로 2주택이 된
   * 세대의 ⑥·⑧만이고, 제외 없는 단독 2주택은 종전대로 4호·10호 몫이다(⑦ 농어촌의 중과 전달은 별건).
   * ⚠️ `multiHouse.unavoidableOutsideCapitalHouse`(**boolean** — 중과 4호 슬롯)와 같은 사실의 다른 층위다. 이 값은 **원값**이다.
   * 🔑 미전달(undefined)이면 판정하지 않는다(종전 동작). 컴패니언 겸용은 카드 item이 이 선언을 싣지 않아 서브엔진만
   *    의제하면 카드 판정과 갈리므로 미전달이다(`inheritedHouseExclusion` 전례).
   * 🔑 키를 **필수**로 둔 매핑 타입이다 — route가 셋 중 하나를 빠뜨리면 컴파일이 실패한다(값은 undefined 가능).
   */
  article155SpecialHouses?: {
    [K in "ruralHouse" | "culturalHeritageHouse" | "culturalHeritageHouseId" | "unavoidableOutsideCapitalHouse"]: TransferTaxInput[K];
  };
  /**
   * §155⑳ 거주주택·§155④⑤ 합가 상대 쪽 임대 판정용 **단건 입력** — route가 주입한다(`engineInput`, Date 변환본).
   * 판정은 단건과 같은 함수(`judgeRentalHousingEligibility` 등)가 이 입력으로 한다 — 사실 하나마다 필드를 새로 만들면 경로가 갈린다.
   * 🔑 미전달(undefined)이면 판정하지 않는다. 컴패니언 겸용은 ⑳을 선언할 수 없어 미전달이다(`canDeclareRentalHousingException`).
   */
  rentalResidenceInput?: TransferTaxInput;
  /**
   * 「소득세법」 §89② 판정용 **세대 사실**(보유 조합원입주권·분양권 · 예외 선언 · 합가 · 명부 등) — route 주입(E-7).
   *
   * 겸용주택의 주택 부분은 「소득세법 시행령」 §154③상 §89①3호를 적용할 때의 「주택」이므로, 주택과 권리를 함께
   * 보유한 세대의 양도에는 §89②가 걸린다. 엔진이 단건 주택 경로와 **같은 leaf**(`resolveArticle89Clause2`)로
   * 판정한다 — 자산 값(자산 종류·건물 취득일·양도일·주택 수·§154① 요건 입력)은 엔진이 채운다.
   *
   * 🔑 **미전달(undefined)이면 §89②를 판정하지 않는다**(종전 동작). `multiHouse.presaleRights`는 명부가 있을 때만
   *    조립되는 중과 입력이라 여기 쓰지 않는다 — 명부 없이 권리만 입력한 세대도 판정해야 한다.
   */
  article89Clause2Facts?: import("../transfer-tax-89-2-consequences").Article89Clause2HouseholdFacts;
  /**
   * §155④⑤ 합가 「먼저 양도하는 주택」 사용자 선언 — **폼-전역** 값이라 route가 주입한다.
   *
   * 겸용 서브엔진이 이것과 `multiHouse.marriageMerge`·`parentalCareMerge`로 합가 의제를
   * 선판정해(`resolveDeemedOneHouseBy155` → `resolveMergeDeeming`) 중과 배제(영 §167의10①15호)에
   * 넘긴다. 미주입이면 합가 의제 불성립 — 단건과 같은 규칙(먼저 양도는 선언 필수).
   */
  isFirstTransferredInMerge?: boolean;
  /** P5 모드 2 — 보유 감면주택 주택수 제외 (⑭가 폼-전역 값을 전달) */
  specialHouseExclusions?: import("./transfer.types").TransferTaxInput["specialHouseExclusions"];
  /**
   * 자산-수준 매매계약일 — §97 시리즈 시한 판정 기준일 (CB-05).
   *
   * 겸용 여부와 무관하게 폼이 전송·Date 변환하는 값인데 겸용 분기가 전달하지 않아,
   * `period-check.ts`가 `contractDate ?? acquisitionDate`로 **취득일에 후퇴**했다.
   * 조특법 §97의2①2호(1999.8.20~2001.12.31 매매계약+계약금)·§97의5①1호(2018.12.31까지
   * 매매계약 체결+계약금 납부 포함)처럼 **계약일이 기준**인 조문에서 계약일은 시한 내인데
   * 취득일이 시한 외인 사안이 침묵 차단됐다(납세자 불리).
   */
  assetContractDate?: Date;

  /**
   * §155① 일시적 2주택 — 종전·신규주택 취득일. **폼-전역** 값이라 route가 주입한다.
   *
   * 겸용 서브엔진이 이것으로 §155① 의제 성립을 선판정해(`resolveDeemedOneHouseBy155`)
   * 중과 배제(영 §167의10①15호 ① 요소)에 넘긴다. 미주입 시 의제 미성립 — 종전 동작 불변.
   * 단건과 **같은 타입**이다 — 두 날짜로 좁혀 두면 §155⑯·⑱ 필드를 서브엔진이 읽지 않아도 컴파일러가 알리지 않는다
   * (구 8호 ⑯ 5년 누락 — 2026-11-12 리뷰 E-2).
   */
  temporaryTwoHouse?: TransferTaxInput["temporaryTwoHouse"];
  /**
   * SR1225-04 — 권리 취득 3년 경과 예외 선언(영 §156의2④ · 시행규칙 §75①). **폼-전역** 값이라 route가 주입한다(완성일은 Date 변환본).
   * 신규 주택이 승계 입주권 등 권리로 완공된 주택이면 위 `temporaryTwoHouse`의 의제가 이 선언으로 갈린다.
   */
  rightThreeYearException?: TransferTaxInput["rightThreeYearException"];
  /**
   * 1세대 여부 — **폼-전역** 값(route 주입). §155 의제(①·④⑤)를 비과세 주택 수 축에 반영할 때
   * 정본 `resolveDeemedOneHouseBy155`가 첫 게이트로 본다(OH-09). `multiHouse`(명부가 있을 때만 조립)에
   * 같은 값이 있지만, 비과세 축은 명부 유무와 무관하게 판정해야 하므로 자산-수준으로 따로 받는다.
   * 미주입이면 의제를 판정하지 않는다(종전 동작 — 호출부 `isOneHouseExempt`만 신뢰).
   */
  isOneHousehold?: boolean;

  // ── 영 §154① 요건 판정 입력 (Phase A — 거주요건 + 단서 각호 면제) ──
  // 셋 다 **폼-전역(top-level)** 값이다. 클라이언트는 `mixedUse` 객체가 아니라 body 최상위로
  // 보내므로(⑫ Zod는 이미 정의됨) route가 `mixedAsset` 조립 시 명시 주입한다
  // — `ownershipRatio`·`isUnregistered`와 같은 경로.

  /**
   * 취득 당시 조정대상지역 여부 (영 §154① 본문 후단) — **거주 2년** 요건 게이트.
   * 미주입(undefined) 시 false 취급 → 거주요건 면제(종전 동작 불변).
   */
  wasRegulatedAtAcquisition?: boolean;

  /**
   * 법정동코드 10자리. 제공 시 **건물 취득일 기준** `isRegulatedByBjdCode()` 정밀 판정,
   * 미제공 시 위 `wasRegulatedAtAcquisition` boolean fallback.
   */
  regionCode?: string;
  /** 지정 지구 안인가 — `TransferTaxInput.regionInDesignatedDistrict`와 같은 규약. */
  regionInDesignatedDistrict?: boolean;
  /** **토지** 취득일 기준 조정대상지역 여부 — `TransferTaxInput.landWasRegulatedAtAcquisition`과 같은 규약(법정동코드가 없을 때만). */
  landWasRegulatedAtAcquisition?: boolean;

  /**
   * 영 §154① **단서** 각호 면제 사유.
   * 1~3호 = 보유·거주 **둘 다** 면제 / 5호 = 거주만 면제 (법문 실측 2026-07-31).
   * ⚠️ 날짜 필드는 **Date 변환 완료본**만 주입할 것 — Zod 출력(string)을 그대로 넘기면
   *    `addYears`·`>=` 비교가 침묵 오작동한다(`lib/api/date-coerce.ts` 규약).
   */
  oneHouseExemptionProviso?: TransferTaxInput["oneHouseExemptionProviso"];

  /**
   * 법 §104⑦ 다주택 중과 판정 입력 — 정본 `determineMultiHouseSurcharge`에 그대로 넘긴다.
   *
   * `houses`·`presaleRights`·`isOneHousehold`·`isRegulatedArea`·`gracePeriod` 등은 전부
   * **폼-전역(top-level)** 값이라 `data.mixedUse`에 없다 → route가 조립해 주입한다.
   * 미주입(undefined)이면 중과 판정 자체를 건너뛴다(종전 경로 완전 불변).
   *
   * ⚠️ `deemedOneHouseBy155`(§167의10①15호 ① 요소)는 담지 않는다 — 겸용 서브엔진이
   *    §155① 정본(`resolveDeemedOneHouseBy155`)으로 **자체 선판정**한다(Phase B2).
   *    폼-전역 `temporaryTwoHouse`는 `MixedUseAssetInput.temporaryTwoHouseSpecial`로 이미 들어온다.
   */
  multiHouse?: Omit<
    MultiHouseSurchargeInput,
    // `deemedOneHouseSource`는 `deemedOneHouseBy155`의 표시용 짝이다(E-14c) — 같은 이유로 담지 않는다.
    | "transferDate"
    | "sellingHouseMeetsOneHouseRequirements"
    | "deemedOneHouseBy155"
    | "deemedOneHouseSource"
    // #16 — ⑥·⑦·⑧ 2중첩 고지 플래그도 서브엔진이 의제와 함께 판정한다.
    | "deemedRestsOnInheritedExclusion"
    | "mergeRestsOnInheritedExclusion" // SR1225-61 — 위와 같다(서브엔진이 의제와 함께 판정)
    | "deemedRestsOnInventoryExclusion" // SR1225-45 — 위와 같다
    // E-14e·f — 구 8호·구 §167의11①1호 판정도 엔진이 한다(겸용 서브엔진이 `asset.temporaryTwoHouse`로 판정).
    | "oldClause8TemporaryTwoHouse"
    | "rightDeemingCitedByOldClause1"
    // MHS2612-MS-14 — 반사실 재계산 전용 엔진 내부 옵션(⑫·⑭에 없다). 외부 입력으로 닿지 않는다.
    | "counterfactual"
  > & {
    /** 양도 당시 조정대상지역 boolean fallback (`regulatedAreaHistory` 미매칭 시). */
    isRegulatedArea: boolean;
  };

  /**
   * 🔴 법 §104⑦ 중과 **원시 플래그 fallback** — `multiHouse`(정밀)가 없을 때만 쓴다.
   *
   * ## 왜 필요한가 (2026-08-25)
   *
   * `multiHouse`는 `houses[]`가 있어야 조립된다(`route.ts` — 「`houses` 미전송이면 undefined →
   * 엔진이 중과 판정을 건너뛴다」). 그래서 사용자가 **세대 보유 주택 목록을 채우지 않으면
   * 겸용주택에는 중과가 통째로 미적용**됐다 — 실측 505,484,136원 과소과세
   * (조정지역·2주택: 세율 0.65→0.45 · 주택분 장특공제 0→445,655,171).
   *
   * 일반 주택(`housing`)·재개발APT는 같은 상황에서 `SURCHARGE_FALLBACK_PROPERTY_TYPES`로
   * 중과가 걸린다. **겸용만 달랐다** — 자산 종류가 세액을 가르는 좌우 불일치였다.
   *
   * ⚠️ **fallback은 근사다.** 주택 수 제외(영 §167의3① 각 호)·상속 5년 배제·혼인 합가 차감을
   *    반영하지 못한다. 그래서 정밀 판정이 있으면 **재판정하지 않고** 그것을 쓰고,
   *    fallback으로 계산했을 때는 결과에 경고를 남긴다(`warnings`).
   *
   * 🔑 `householdHousingCount`는 **양도하는 겸용주택 자신을 포함한** 세대 보유 주택 수다.
   *    §104⑦ 각 호의 「1세대 2주택」이 세대 소유분 전체를 세므로 +1 보정을 하지 않는다.
   *    일반 주택 경로(`transfer-tax-surcharge-predicate.ts`)도 같은 규약이다.
   */
  surchargeFallback?: {
    isRegulatedArea: boolean;
    householdHousingCount: number;
  };

  // ── §164⑨1호 공익수용 특례 (계획 P7/D8, 일반 §97 전용) ──
  // 목별 독립 적용: 주택분(라목 개별주택가격 총액) + 상가분(가목 토지 기준시가). 상가 건물분·모든
  // 안분은 원값(§80⑧·§166⑥·D16-GB). 차감은 각 부분 환산 분모에만. PHD·4부분은 미적용(후속).
  /** 양도원인 — "public_expropriation" 시 §164⑨1호 게이트 */
  transferCause?: "general" | "public_expropriation";
  /**
   * NBL2611-C5 — 주택 부수토지 배율 초과분(비사업용 토지 파트)을 비사업용으로 보지 않는 사유의 사실(C4 `TransferTaxInput.appurtenantExcessFacts`와 같은 모양·같은 판정 leaf).
   * 고시일은 `transferCause === "public_expropriation"`일 때만 읽고, 유예 구간은 영 §168의14① 주택 초과분 유예다. 상가분 부수토지는 이 사실을 읽지 않는다(Q-8 (가)).
   * 이월과세는 겸용이 지원하지 않아(`mixed-use-carryover-scope.ts`) 증여자 취득일 소급이 없다.
   */
  appurtenantExcessFacts?: TransferTaxInput["appurtenantExcessFacts"];
  /** 주택분 보상액 총액 (원) — min(개별주택가격, 보상액, 보상기초) 후보 */
  housingCompensationTotal?: number;
  /** 주택분 보상액 산정 기초 기준시가 총액 (원) */
  housingCompensationBasisTotal?: number;
  /** 상가분 토지 보상액 총액 (원) — min(상가 토지 기준시가, 보상액, 보상기초) 후보 */
  commercialLandCompensationTotal?: number;
  /** 상가분 토지 보상액 산정 기초 개별공시지가 총액 (원) */
  commercialLandCompensationBasisTotal?: number;

  /**
   * 보유 중 일부 용도변경 옵션 — 양도시 겸용이지만 취득시 단일 용도였던 경우.
   *
   * - house_to_commercial: 취득시 전체 주택 → 양도시 일부 상가화 (PDF 갑氏)
   * - commercial_to_house: 취득시 전체 상가 → 양도시 일부 주택화 (미러). 취득 때 이미 주택 부분이 있던 건물(`acqResidentialArea` > 0)은
   *   주택 일부 · 상가 → 상가 일부 주택화다(SR1225-136 — 바꾼 부분 판정 `transfer-tax-mixed-use-usage-change.ts`).
   *
   * 시행령 §166⑥ + 집행기준 99-164-10 (재산-1384, 2009.7.8.)
   */
  partialUsageChange?: {
    direction: "house_to_commercial" | "commercial_to_house";
    /** 취득시 주택연면적 — 미주입 시 양도시 합계로 자동 도출 */
    acqResidentialArea?: number;
    /** 취득시 상가연면적 — 미주입 시 양도시 합계로 자동 도출 */
    acqCommercialArea?: number;
    /**
     * 용도변경일 — 주택 → 상가는 §164⑦ 3-시점 환산(PHD)에서 최초고시일과의 선후로 Case A/B를 가른다(`transfer-tax-mixed-use-housing-acq.ts`).
     * 상가 → 주택은 1세대1주택 비과세 보유기간 · §155① 순서를 이 날로 판정한다(SR1225-136 · 영 §154⑤ 단서 — `transfer-tax-mixed-use-usage-change.ts`).
     * 장기보유특별공제는 두 방향 모두 취득일~양도일이다(LTHD 시간 비례 분할은 2026-08-10 폐지 · Q-54 (4)).
     */
    usageChangeDate?: Date;
  };

  // ── 상속 취득가액 엔진 정합 (소령 §163⑨) ──

  /**
   * 상속 취득 게이트 — true면 취득가액을 환산이 아닌 상속개시일 평가액(직접)으로 산정.
   * 소령 §163⑨. API 변환에서 `asset.acquisitionCause === "inheritance"`로 단일 소스 파생
   * (display fallback·API fallback·validate 3중 미러 — mirror-pattern 스킬).
   * undefined/false → 기존 환산 경로 완전 불변(A-regression).
   */
  acquisitionByInheritance?: boolean;

  /**
   * 주택분 상속개시일 평가액(원) — 상속세 신고 시 시가·감정가로 신고한 경우 그 금액.
   * 미제공 시 `acquisitionStandardPrice.housingPrice`(보충적평가, 상증법 §61)를
   * **그대로**(fallback, ??) 사용 — §163⑨ 본문은 단일 값이지 두 후보의 max가 아님.
   * `usePreHousingDisclosure` 활성 시엔 §164⑦ 환산값과 **max** 비교(§163⑨2호).
   * acquisitionByInheritance=false면 무시.
   */
  housingInheritedValue?: number;

  /**
   * 상가분(토지+건물 합계) 상속개시일 평가액(원) — 신고가액.
   * 미제공 시 `acquisitionStandardPrice.landPricePerSqm × 상가부수토지면적 + commercialBuildingPrice`
   * (보충적평가 합계)를 그대로 사용.
   * acquisitionByInheritance=false면 무시.
   */
  commercialInheritedValue?: number;

  /**
   * 주택분·상가분 상속·증여 취득세 등 부대비용(원, 지분분 — ④가 평가액과 같은 `share()`) — 소득세법 시행령 §163①1호 → §89①3호.
   * 그 몫의 §163⑨ 취득가액(평가액 · 미공시 주택은 영 §164⑦ 가액과 큰 금액) **뒤**에 더한다(`transfer-tax-mixed-use-inheritance.ts`).
   * §163⑨ 자산 합계 비교(`mixed-use-sec163-9-compare.ts`)는 이 값을 뺀 합계로 ①②와 ③을 겨룬다(3차 V-4). 상속·증여 플래그가 꺼진 경로(③ 환산)는 무시.
   */
  housingInheritanceIncidentalCost?: number;
  commercialInheritanceIncidentalCost?: number;

  /**
   * 주택분 실제 필요경비(자본적지출+양도비, 원) — 개산공제 대체.
   * 상속(실지거래가액 의제) 모드는 개산공제(§163⑥) 적용 대상이 아니므로, 실제 지출이 있으면
   * 이 필드로 입력. **취득시 토지/건물 기준시가 비율로 안분**(splitDeemedExpense — 개산공제 슬롯과
   * 동일 기준, 취득시 기준시가 합 0이면 전액 건물분). 미제공 시 0(공제 없음 → 순수 실가만).
   * acquisitionByInheritance=false면 무시.
   */
  housingInheritedExpense?: number;

  /** 상가분 실제 필요경비(원) — 위와 동일 원리(상가부분 전용, 취득시 토지/건물 기준시가 비율 안분). */
  commercialInheritedExpense?: number;

  /**
   * 소득세법 시행령 §163⑨ 단서 — 상속·증여 취득가액 후보를 **자산 합계로 비교**하는 구간(PR-6 · 계획서
   * `inheritance-pre-deemed-clause-b-revisit.plan.md` §17). ④가 상속개시일·증여일로 파생한다.
   * · `pre_deemed`: 의제취득일(1985.1.1.) 전 — max(Σ① 평가액, Σ② §164 가액, Σ③ 환산취득가액 §176조의2④). ④는 상속·증여 플래그를
   *   보내지 않는다(③ 경로 = 종전 경로).
   * · `clause`: 1985.1.1. 이후 개별주택가격 최초공시(2005-04-30) 전 — max(Σ①, Σ②).
   * 동점이면 ① > ② > ③(Q-5). ①은 주택분·상가분 두 칸이 다 있을 때만 후보다(Q-19). 이긴 후보의 파트 값을 그대로 쓴다(Q-20).
   * 없으면 종전 동작(① ?? ② — PHD 주택분만 max).
   * `commercialOutsideClause`: `clause` 구간에서 상가분이 단서 밖(상가 건물 기준시가 고시 2001-01-01 이후 취득 — Q-22)이면 참.
   *   그때 ② 후보의 상가분은 §164 가액이 아니라 ①(없으면 보충적 평가)이다 — 주택분만 ①②를 가른다.
   */
  sec163_9Compare?: { era: "pre_deemed" | "clause"; cause: "inheritance" | "gift"; commercialOutsideClause?: boolean };

  /**
   * 엔진 내부 전용(⑫ 스키마에 없다) — `sec163_9Compare` 비교가 후보 하나로 다시 계산할 때 켠다.
   * 주택 PHD 분기의 파트별 max를 끄고 받은 값을 그대로 쓰며(자산 합계 비교의 결과를 존중), 상가분의 상속·증여 × 공익수용
   * 거부를 푼다(①②는 환산이 아니라 특례 분모가 닿을 곳이 없다 — Q-17).
   */
  inheritedValuesAsIs?: boolean;

  /**
   * 엔진 내부 전용(⑫ 스키마에 없다) — 부담부증여 × 의제취득일(1985.1.1.) 전 상속·증여(시가)의 ③ 후보(환산취득가액)로 다시 계산할 때 켠다.
   * prepare가 취득 경로를 `converted_pre_deemed`로 정한다 — ③ = 증여가액의 파트 몫(C_h·C_c) × 의제취득일 기준시가 ÷ 양도시 기준시가(Q-36 · PR-7b-7b).
   */
  bgPreDeemedConverted?: boolean;

  /**
   * 증여 취득가액 직접 산정 게이트(소령 §163⑨) — 순수 증여(§34~§42의3 증여의제 제외).
   * true면 상속과 **동일하게** reported 필드(housingInheritedValue 등)를 소비 —
   * 증여일 상증법 §60~66 평가액을 취득당시 실지거래가액으로 직접 사용(환산·개산공제 배제).
   * API에서 `acquisitionCause === "gift" && 취득일 ≥ 1985-01-01`로 파생. acquisitionByInheritance와 상호배타.
   * undefined/false → 기존 환산 경로 완전 불변(A-regression).
   */
  acquisitionByGift?: boolean;

  /**
   * 겸용 매매 취득 실거래가 직접 사용 게이트(법 §97①1호가목·§100²).
   * true면 `acquisitionActualTotalPrice`(총 취득 실거래가)를 법 §100② 취득시 기준시가 비율로
   * 주택분/상가분·토지/건물에 안분해 취득가액으로 직접 사용(환산·§163⑥ 개산공제 배제).
   * API에서 `acquisitionCause === "purchase" && !환산 && !감정 && !매매사례`로 파생.
   * acquisitionByInheritance·acquisitionByGift와 **상호배타**(취득원인 단일).
   * undefined/false → 기존 환산 경로 완전 불변(A-regression).
   * ⚠️ 미공시(PHD)·보유중용도변경·공익수용 조합은 미지원(엔진 throw).
   */
  useActualAcquisition?: boolean;
  /**
   * 겸용 총 취득 실거래가(원) — useActualAcquisition=true일 때만 소비.
   * 법 §100② 취득시 기준시가 비율로 주택분/상가분 안분 후 각 토지/건물 안분.
   */
  acquisitionActualTotalPrice?: number;

  /**
   * 겸용 감정가액·매매사례가액 취득가액 게이트(법 §97①1호나목·§176의2②③ 추계).
   * true면 acquisitionActualTotalPrice(감정가액 또는 매매사례가액 총액)를 법 §100² 비율로 안분해
   * 취득가액으로 사용하되, 개산공제(§163⑥, 취득시 기준시가×3%)는 적용(실거래가와 달리 추계라 개산공제 유지).
   * API에서 acquisitionCause==="purchase" && (isAppraisal || isSalesCase)로 파생.
   * useActualAcquisition·byInheritance·byGift와 상호배타. PHD·용도변경·공익수용 조합 미지원(throw).
   */
  useAppraisalSalesAcquisition?: boolean;
  /**
   * 🔴 B1 — **별개 취득 파트 모델**: 토지·건물 파트가 각각 {실거래가·환산·감정·매매사례}를 고른다.
   * **존재 = 파트 모델 / 부재 = 총액 모델**(구 이력 무영향). 토지·건물 취득일이 달라야 하고(X-5),
   * 위 총액 플래그(`useActualAcquisition`·`useAppraisalSalesAcquisition`·`acquisitionActualTotalPrice`)와 동시 지정할 수 없다(X-4).
   * 판정·분할·가드: `lib/tax-engine/mixed-use-part-acq.ts` — 설계 `mixed-use-separate-acq-per-part.engine.design.md`.
   * 파트 실제 필요경비는 기존 `housingInheritedExpense`·`commercialInheritedExpense`(주택분·상가분)와 자산 단위
   * `capitalExpenditure`·`transferExpense`를 읽는다(actual 파트만 가산).
   */
  separateAcquisition?: MixedSeparateAcquisition;
  /**
   * 공유지분율 (0 < r ≤ 1, 미전달 시 1). **개산공제(소득령 §163⑥) base 축소**와 상속·증여 직접 경로의 **② 기준시가 후보 지분분**
   * (`transfer-tax-mixed-use-inheritance.ts` `stdShare` — 기준시가를 취득가액 금액으로 쓰는 유일한 곳 · PR-6 리뷰 F1).
   *
   * 기준시가·면적은 물건 전체(100%) 값을 유지한다 — 환산 산식에서 분자·분모로 함께 나타나 상쇄되고,
   * §166⑥ 안분 비율도 100% 스케일을 전제하기 때문이다. 호출부가 `TransferTaxInput.ownershipRatio`를
   * 그대로 내려준다(서브엔진 재판정 금지).
   *
   * 설계: docs/02-design/features/transfer-fractional-lump-sum-deduction.engine.design.md §2.1
   */
  ownershipRatio?: number;
  /**
   * **물건 전체(100%) 양도가액** — §89①3호 고가주택(12억) 판정·안분 분모 전용(영 §156①·②).
   *
   * 🔴 지분 양도에서 이 값을 주지 않으면 12억 판정이 **내 지분분 기준**이 되어
   *    문턱이 `1/지분율`만큼 올라간다. 단독 소유면 미지정(= 양도가액과 동일)이 정상이다.
   *
   * ⚠️ `ownershipRatio`(개산공제 base 축소)와 **다른 축**이다 — 그쪽은 필요경비, 이쪽은 비과세다.
   */
  totalPropertyTransferPrice?: number;
  /**
   * 미등기양도자산 여부(소득세법 §104③) — §163⑥ 개산공제율 3/100 → **3/1000** 전환.
   * 호출부가 `TransferTaxInput.isUnregistered`를 그대로 내려준다(서브엔진 재판정 금지).
   * 율 산출은 `estimatedDeductionRate()` 단일 경유.
   */
  isUnregistered?: boolean;

  /**
   * 🔴 **조특법 감면·가산세** (F17-B, 2026-08-23) — 종전에는 이 축이 **통째로 없었다**.
   *
   * 클라이언트는 자산 종류와 무관하게 `reductions`·`filingPenaltyDetails`를 body에 싣고
   * Zod·⑧도 통과시키는데, 겸용 분기가 엔진에 넘기지 않아 **세액이 1원도 안 움직였다**
   * (실측 `totalPayable` 60,853,408 → 60,853,408). 호출부가 `TransferTaxInput`의 같은 이름
   * 필드를 그대로 내려준다(서브엔진 재판정 금지 — `ownershipRatio`·`isUnregistered`와 같은 경로).
   */
  reductions?: import("./transfer.types").TransferReduction[];
  filingPenaltyDetails?: import("./transfer.types").TransferTaxInput["filingPenaltyDetails"];
  delayedPaymentDetails?: import("./transfer.types").TransferTaxInput["delayedPaymentDetails"];
  /** 조특법 §133 5년 누적 한도 판정용 과거 이력 */
  priorReductionUsage?: { year: number; type: string; amount: number }[];
  /**
   * 같은 과세기간의 다른 양도에서 이미 쓴 양도소득기본공제(소득세법 §103① — 연 한도에서 뺀 나머지만 공제한다).
   * 함께 양도 묶음의 파트 카드는 집계 엔진이 묶음 전체에서 한 번 빼므로 여기에 싣지 않는다.
   */
  annualBasicDeductionUsed?: number;
  /** 장기거주 1세대1주택 기본공제(§103① 단서) 판정 사실 — 호출부가 `TransferTaxInput`에서 만든다(`mixedLongResidenceOf`). 없으면 판정하지 않는다. */
  longResidence?: import("../transfer-tax-mixed-use-long-residence").MixedLongResidence;
  /** §77 농특세 비과세 — 「직접 경작한 토지」(농특세령 §4①1호) */
  isSelfCultivatedExpropriatedLand?: boolean;

  /**
   * 🔴 **자산 단위 공통 자본적지출**(「소득세법」 제97조 제1항 제2호) — 2026-08-07 신설(W-3).
   *
   * 종전에는 겸용주택에 필요경비를 넣을 **경로 자체가 없었다**(UI가 칸을 숨기고
   * `CompanionAssetCard.tsx:350`, 엔진도 소비하지 않았다) ⇒ 자본적지출이 있는 겸용주택
   * 보유자는 계산기를 쓸 수 없었다. **실측: 비용을 어떻게 넣어도 세액 Δ=0.**
   *
   * 주택분↔상가분 안분 근거는 「소득세법」 제100조 제2항 **후문**:
   * 「이 경우 **공통되는 취득가액과 양도비용**은 **해당 자산의 가액에 비례하여** 안분계산한다」.
   * 자본적지출은 취득에 부수하므로 **취득시** 기준시가 축(`apportionAcquisitionPrice`)이다.
   *
   * ⚠️ **파트별 직접 입력이 우선한다** — `housingInheritedExpense`·`commercialInheritedExpense`가
   *    있으면 그 파트는 안분하지 않는다. 후문이 안분하라는 것은 「**공통되는**」 것뿐이다.
   * ⚠️ **환산 모드에서는 무시된다** — §97②2호 **본문**이 개산공제로 갈음한다.
   *    (같은 항 2호 **단서**의 가목·나목 택일은 겸용에 미구현 — 비교 단위를 정해야 해 별건.)
   */
  capitalExpenditure?: number;

  /**
   * 🔴 **자산 단위 공통 양도비**(「소득세법」 제97조 제1항 제3호) — 2026-08-07 신설(W-3).
   *
   * 양도에 부수하므로 **양도시** 기준시가 축(`apportionTransferPrice`)으로 안분한다
   * (`capitalExpenditure`와 **시점이 다르다** — P-2·W-5에서 확립한 교리).
   */
  transferExpense?: number;
}

// ──────────────────────────────────────────
// 파생값 (엔진 자동 산출)
// ──────────────────────────────────────────

/** 면적 비율로 자동 산출되는 파생값 */
export interface MixedUseDerivedAreas {
  /** 주택연면적 비율 = residential / (residential + nonResidential) */
  residentialRatio: number;
  /** 주택부수토지 면적 = totalLandArea × residentialRatio */
  residentialLandArea: number;
  /** 상가부수토지 면적 = totalLandArea × (1 − residentialRatio) */
  commercialLandArea: number;
  /** 주택 정착면적 = buildingFootprintArea × residentialRatio */
  residentialFootprintArea: number;
}

// ──────────────────────────────────────────
// 출력 타입
// ──────────────────────────────────────────

/** 양도가액 안분 결과 */
export interface MixedUseApportionment {
  /** 주택부분 기준시가 = 개별주택공시가격 */
  housingStandardPrice: number;
  /** 상가부분 기준시가 = (공시지가 × 상가부수토지 면적) + 상가건물 기준시가 */
  commercialStandardPrice: number;
  /** 주택비율 = housingStandardPrice / 합계 */
  housingRatio: number;
  /** 주택 양도가액 */
  housingTransferPrice: number;
  /** 상가 양도가액 */
  commercialTransferPrice: number;
  /**
   * **물건 전체(100%) 기준 주택분 양도가액** — §89①3호 고가주택(12억) 판정·안분 **분모 전용**.
   *
   * 🔑 공유지분 양도에서 `housingTransferPrice`는 **내 지분분**이라 12억 문턱이
   *    `1/지분율`만큼 올라간다(지분 60%면 물건 전체 20억까지 비과세로 빠져나간다 — 실측).
   *
   * [「소득세법 시행령」 제156조 제1항] "1주택 및 이에 딸린 토지의 일부를 양도하거나 **일부가
   * 타인 소유인 경우**로서 실지거래가액 합계액에 양도하는 부분(**타인 소유부분을 포함한다**)의
   * 면적이 전체 주택면적에서 차지하는 비율을 나누어 계산한 금액이 12억원을 초과하는 경우에는
   * 고가주택으로 본다."
   * [같은 조 제2항] 겸용주택은 "제154조제3항 본문에 따라 **주택으로 보는 부분**(이에 부수되는
   * 토지를 포함한다)에 해당하는 실지거래가액을 포함한다" ⇒ **주택분**으로 판정한다.
   *
   * ⇒ 분모 = (물건 전체 양도가액) × 주택 기준시가 비율. 단독 소유(지분 100%)면
   *   `housingTransferPrice`와 같아 동작이 바뀌지 않는다.
   *
   * 일반 주택 경로가 `TransferTaxInput.totalPropertyTransferPrice`로 이미 같은 규약을 쓴다
   * (`transfer-tax-helpers.ts` `calcOneHouseProration`). 겸용만 그 축이 없었다.
   */
  wholeHousingTransferPrice?: number;
}

/** 주택부분 계산 결과 */
export interface MixedUseHousingPart {
  /** 주택부분 환산취득가액 (§97 또는 §164⑦ PHD) */
  estimatedAcquisitionPrice: number;
  /**
   * §97 직접 환산에서 **분자로 쓴 취득시 개별주택공시가격** — 산식 표시 전용 echo.
   * 상가분의 `acqStandardTotal`과 같은 층위다. 0이면 「미공시」를 함께 표시한다(#077).
   */
  acqHousingStandardPrice?: number;
  /** PHD로 역산된 취득시 개별주택가격 (PHD 모드 한정) */
  phdEstimatedAcqHousingPrice?: number;
  /**
   * PHD 3-시점 산식 상세 (UI 표시용). ⚠️ 양도가액 구분 기재·감정 안분(`saleSplit`)이 적용되면 이 안의 양도·취득 가액
   * (`landTransferPrice`·`landAcquisitionPrice`·`totalEstimatedAcquisitionPrice` 등)은 주택 합계 기준 값이라 실제 계산과 다르다 —
   * 그 값은 이 파트의 `landTransferPrice`·`landAcqPrice` 등을 읽는다. 취득시·최초공시·양도시 성분은 그대로 쓸 수 있다.
   */
  phdResult?: PreHousingDisclosureResult;
  /** 주택부분 양도차익 합계 */
  transferGain: number;
  /** 토지분 양도차익 */
  landTransferGain: number;
  /** 건물분 양도차익 */
  buildingTransferGain: number;
  /** 토지분 양도가액 (안분) — 산식 표시용 */
  landTransferPrice: number;
  /** 토지분 환산취득가액 (안분) — 산식 표시용 */
  landAcqPrice: number;
  /** 토지분 개산공제 (취득시 토지분 기준시가 × 3%, §163⑥) — 산식 표시용 */
  landAppraisalDed: number;
  /** 취득시 토지분 기준시가 — 개산공제 산식 표시용 */
  landStdPriceAtAcq?: number;
  /** 건물분 양도가액 (안분) — 산식 표시용 */
  buildingTransferPrice: number;
  /** 건물분 환산취득가액 (안분) — 산식 표시용 */
  buildingAcqPrice: number;
  /** 건물분 개산공제 (취득시 건물분 기준시가 × 3%, §163⑥) — 산식 표시용 */
  buildingAppraisalDed: number;
  /** 취득시 건물분 기준시가 — 개산공제 산식 표시용 */
  buildingStdPriceAtAcq?: number;
  /**
   * 주택분 기준시가 토지·건물 분할 echo (S3-2) — 비-PHD·비-4부분 경로에만 존재(PHD·4부분·구 resultData는 없음).
   * `acq`는 상가→주택 용도변경이면 없다(취득시 주택 합계를 양도시 비율로 나눈다 — 그 비율은 `transfer`).
   */
  housingStdSplit?: { acq?: MixedUseHousingStdSplitDetail; transfer?: MixedUseHousingStdSplitDetail };
  /** 12억 이하 → 전액 비과세 */
  isExempt: boolean;
  /**
   * 1세대1주택 비과세 근거(표시 전용 echo · 세액 불변) — 일반 경로 `exemptReason`에 해당한다. 비과세 판정(12억 이하·초과 안분 모두)일 때만 있다.
   * 예: 「1세대1주택」 · 「일시적 2주택 (§155①)」 · 「혼인 합가 (§155⑤)」 · 결론을 가른 §154① 단서는 「 · §154① 단서 … — 근거」로 붙는다.
   */
  exemptBasis?: string;
  /** [echo] §89② 예외(영 §156의2·§156의3)로 받은 비과세의 표시 줄 — 「근거:」 줄 아래에 그린다(단건 `TransferTaxResult`와 같은 모양 · 세액 불변). */
  article89ExceptionApplied?: { label: string; legalBasis: string[] };
  /** 아래 `laterLandExemptExcluded`의 원인 — 보유요건 미달(`holding`) · 거주요건 미달(`residence`). 둘 다면 `holding`. */
  laterLandExclusionCause?: "holding" | "residence";
  /**
   * 주택보다 나중에 취득한 부수토지가 보유·거주요건(「소득세법 시행령」 §154①) 미만이라 **토지분은 비과세에서 뺐다**(#2141).
   * 그 토지분은 12억 비과세·안분 없이 전액 과세되고 건물분만 비과세·안분된다. §154③ 본문으로 주택이 된 상가 부분도
   * 토지분은 과세(`commercialPart.incomeAmount`). 결과 화면·신고서가 「전액 비과세」로 그리지 않도록 싣는다.
   */
  laterLandExemptExcluded?: true;
  /**
   * [echo] 주택 부분 증축으로 늘어난 한도 내 주택부수토지가 증축일부터 보유요건 미만 — 그 몫(`gain`)은 비과세에서 빼 12억 안분 없이 전액 과세했다
   * (재일46014-2028 · 재일46014-1298 — 계획서 §11). 면적은 ㎡, `gain` = 한도 내 주택 토지분 양도차익 × 늘어난 면적 ÷ 한도 내 면적(원 미만 절사).
   */
  extensionLandPart?: { addedArea: number; withinLimitArea: number; gain: number };
  /**
   * SR1225-136 — 일부가 이미 주택이던 겸용에서 상가를 주택으로 바꾼 부분이 바꾼 날부터 1세대1주택 비과세 요건(보유 · 거주)에 못 미쳐 비과세에서 뗀 몫
   * (부동산거래관리과-1405). 면적은 ㎡, 양도차익은 주택 토지분(배율 초과분 · 증축 증가분 뺀 뒤)과 건물분에 `changedArea / residentialFloorArea`를 곱한 값(원 미만 절사).
   * 전액 과세 · 표1 — `landRate`·`buildingRate`·`landDeduction`·`buildingDeduction`은 그 표1 공제율과 공제액이다(`longTermDeductionAmount`에 들어 있다 ·
   * 보유 기간분 echo에 더하고 거주 기간분에는 넣지 않는다 — D2-V9). 이 네 값을 싣기 전 결과에는 없다.
   * 조특법 §97의3 · §97의4 · §98의2 특례는 당초 주택분에만 붙고 바꾼 부분은 이 표1 공제 그대로다(사용자 결정 15 · `assembleMixedHousingPart`).
   * 결정 15 전(D2-V13) 특례 결과에는 네 값이 없다 — 그때는 특례가 바꾼 부분까지 다시 썼다.
   */
  usageChangePart?: {
    changedArea: number;
    residentialFloorArea: number;
    landGain: number;
    buildingGain: number;
    landRate?: number;
    buildingRate?: number;
    landDeduction?: number;
    buildingDeduction?: number;
    /** SR1225-136(사용자 결정 14) — 바꾼 부분에 다주택 중과가 걸려 장특을 배제했다(「소득세법」 §95② 괄호 · 위 공제율 · 공제액 0) */
    surchargeLthdExcluded?: true;
  };
  /**
   * 고가주택(12억 초과 부분과세) + 배율 초과 부수토지 — 기획재정부 재산세제과-915(2011.10.27.) 회신 방식을 적용했을 때만 존재하는 echo(세액 불변 · 표시 전용).
   * 기준면적 이내 토지분 과세 양도차익 = 전체 부수토지 양도차익(`wholeLandGain` — 이내분 + 초과분)의 안분값(`wholeLandProrated`) − 초과분 양도차익
   * (`nonBusinessTransferredGain`, 음수면 0). 건물분은 안분값. 표시 지점은 이 값을 읽고 다시 만들지 않는다(「집계·표시가 엔진 산식 재작성」 방지).
   */
  highValueExcessRuling?: {
    wholeLandGain: number;
    wholeLandProrated: number;
    landTaxableGain: number;
    buildingTaxableGain: number;
    /** 위 두 과세 양도차익에 각 파트 보유연수의 공제율을 곱한 장기보유특별공제 — 신고서 4열이 합계 장특을 양도차익 비율로 나누지 않고 읽는다. */
    landLongTermDeduction: number;
    buildingLongTermDeduction: number;
  };
  /** 12억 초과 안분 후 과세대상 양도차익 */
  proratedTaxableGain: number;
  /** 장기보유공제 표 (1 또는 2) */
  longTermDeductionTable: 1 | 2;
  /**
   * 조특법 §98의2①1호 — 표2 보유기간별 공제율로 주택분 장특을 **전부** 계산했다(거주분 없음). `longTermDeductionTable`은 소득세법 판정(표1) 그대로다.
   * 1세대1주택 표2 대상이라 토지에만 적용했으면 없다 — 파트별 적용은 `partLthd.*.unsold982Lthd`가 정본이다.
   */
  lthd982Applied?: true;
  /** 장기보유공제율 */
  longTermDeductionRate: number;
  /** 장기보유공제액 */
  longTermDeductionAmount: number;
  /**
   * echo — 장특공제 보유/거주 기간분 분리 표시용(산식·세액 불변).
   * 표2: 거주분 = 각 부분 거주율 직접 산정, 보유분 = 총액 − 거주분(잔액 흡수·합 불변식).
   * 표1: 거주분 0, 보유분 = 총액. 대표 연수·율은 건물 기준(longTermDeductionRate와 동일 관례).
   */
  holdingDeductionAmount?: number;
  residenceDeductionAmount?: number;
  holdingYears?: number;
  residenceYears?: number;
  holdingDeductionRate?: number;
  residenceDeductionRate?: number;
  /**
   * 소득세법 기본통칙 95-0…1 적용 echo(표시 전용 · 세액은 `longTermDeductionAmount`가 정본) — 1세대1주택 표2 대상이고
   * 토지가 건물(주택)보다 보유기간이 오래된 경우에만 존재한다. 토지분 공제율을 표1(토지 전체 보유기간)과
   * 표2(주택 부수토지로서의 보유기간 = 건물 보유연수) 중 큰 것으로 정했다는 사실이다. 형태는 일반 경로
   * `SplitPartResult["appurtenantLthd"]`와 같고 표시 계층은 이 값을 그대로 읽는다(재계산 금지).
   */
  appurtenantLthd?: SplitPartResult["appurtenantLthd"];
  /** 토지를 건물보다 나중에 취득해 직접 입력 거주를 토지 보유 개월로 상한했고 그 상한이 토지 공제율을 바꾼 경우의 사실(표시 전용 — 고지 게이트). 분리취득 `holdingResidenceCap`과 같은 모양·같은 고지 */
  landHoldingResidenceCap?: SplitPartResult["holdingResidenceCap"];
  /** 토지를 건물보다 나중에 취득해 토지 거주를 토지 보유기간 중 거주로 센 경우, 그 연수가 공제율에 쓰였는가(표시 게이트 — 분리취득 `holdingResidenceRateUsed`와 같은 뜻). 역방향이 아니면 없다 */
  landHoldingResidenceRateUsed?: boolean;
  /** 파트별(토지·건물) 장특 echo(표시 전용 — 합계 보유/거주분 echo는 이 파트 합). 옛 결과(`resultData`)에는 없다. */
  partLthd?: MixedPartLthd;
  /** 양도소득금액 */
  incomeAmount: number;
  /** 주택 토지분 양도차익 중 비사업용으로 이전된 비율 */
  nonBusinessTransferRatio: number;
  /** 비사업용으로 이전된 양도차익 */
  nonBusinessTransferredGain: number;

  /**
   * 상속 취득가액 산정 상세 — `calculationRoute.acquisitionConversionRoute`가
   * "inheritance_direct" | "inheritance_phd_max"일 때만 존재. 비상속 시 undefined.
   */
  inheritedAcquisitionDetail?: InheritedAcquisitionDetail;
  /**
   * OH-61 — 12억 초과 **안분 산식**(영 §160①)에 **실제로 쓴 분모**(공유지분이면 물건 전체 주택분 — 영 §156①).
   * 산식 표시 전용 echo(세액 불변). 표시가 `housingTransferPrice`로 다시 만들면 지분·요건 미충족에서
   * 값과 산식이 어긋난다. 비과세 미적용·12억 이하 여부는 `calculationRoute.highValueRule`이 정본이다.
   * 판정 분모가 이와 다를 때(아래 `highValueJudgmentBase`)는 판정이 아니라 **산식 전용**이다.
   */
  highValueBase?: number;
  /**
   * L-10 — 고가주택 **판정**에 쓴 실지거래가액 — 주택 연면적 > 주택 외 연면적(영 §154③ **본문**)일 때만 존재.
   * 영 §156②가 「제154조제3항 본문에 따라 주택으로 보는 부분」을 포함하라고 하므로 **건물 전체**
   * (공유지분이면 물건 전체 — 영 §156①)다. 단서(주택 ≤ 주택 외)면 undefined — 판정 분모 = `highValueBase`.
   */
  highValueJudgmentBase?: number;
}

/** 상가부분 계산 결과 */
/**
 * 겸용 파트(토지 또는 건물) 1개의 장기보유특별공제 echo — **표시 전용**(세액은 파트 합계 `longTermDeductionAmount`가 정본).
 * 엔진은 토지·건물을 각자의 공제율로 계산해 더한다. 신고서 토지·건물 열은 이 값을 그대로 읽는다(양도차익 비율로 다시 나누지 않는다).
 * 보유·거주 분해는 일반 분리취득 경로(`SplitPartResult`)와 같은 정수 % 규약이다 — `보유분 + 거주분 = longTermDeduction`.
 */
export interface MixedPartLthdEcho {
  /** 장특을 곱한 과세 양도차익(주택분: 12억 초과 안분 후 · 배율 초과 비사토 제외 · 음수 0) */
  taxableGain: number;
  longTermRate: number;
  longTermDeduction: number;
  holdingDeductionRate: number;
  residenceDeductionRate: number;
  holdingDeductionAmount: number;
  residenceDeductionAmount: number;
  /** 그 파트 자신의 보유연수(취득일 → 양도일) — 상세명세서 산식 문구용. #2247 이후·이 필드 추가 전 결과에는 없다. */
  holdingYears?: number;
  /**
   * 그 파트의 거주기간별 공제율 산정 거주 연수 — 주택분만(상가분은 표1이라 없다). 토지를 건물보다 나중에 취득했으면 토지는 토지 보유기간 중 거주 연수라 건물과 다르다.
   * 상세명세서·신고서가 이 값을 읽는다(자산 단위 연수를 두 파트에 찍지 않는다). 이 필드 추가 전 결과에는 없다 — 자산 단위 연수로 되돌아간다.
   */
  residenceYears?: number;
  /**
   * 조특법 §97의3·§97의4를 이 파트에 적용한 내역 — 주택분만. `SplitPartResult.rental97Lthd`와 같은 정의(`longTermRate`는 일반 공제율이다).
   */
  rental97Lthd?: SplitPartResult["rental97Lthd"];
  /** 조특법 §98의2①1호 공제율을 이 파트에 적용했다 — 주택분만. `SplitPartResult.unsold982Lthd`와 같은 정의. */
  unsold982Lthd?: SplitPartResult["unsold982Lthd"];
}
export interface MixedPartLthd {
  land: MixedPartLthdEcho;
  building: MixedPartLthdEcho;
}

export interface MixedUseCommercialPart {
  /** 파트별 장특 echo(표시 전용 — 표1이라 거주분 0). 옛 결과(`resultData`)에는 없다. */
  partLthd?: MixedPartLthd;
  /**
   * [echo] §154③ 본문으로 주택이 된 상가 부분의 토지 중 주택 부분 증축으로 늘어난 주택부수토지 몫 — 보유요건 미만이라 비과세에서 빼 과세했다
   * (`exemptCommercialPartAsHouse` · 계획서 §11 Q-11 a). 장기보유특별공제는 그 상가 토지분의 종전 공제율이다.
   */
  extensionLandGain?: number;
  /**
   * [echo] 「지방세법」 §106②2호(1구·주거 ≥ 50%)로 상가 토지분 중 배율 초과 몫을 비사업용 토지 파트로 옮긴 양도차익(`carveCommercialLandForUnit`).
   * `transferGain`·`landIncomeAmount`·`incomeAmount`·장특은 **옮기고 남은 값**이고, `landTransferGain`·가액·취득가 echo는 옮기기 전 총액이다(산식 표시용).
   * 비과세 전용 `deemedHouseBy154_3Main`과 다르다 — 상가 건물·잔여 토지는 그대로 과세한다.
   */
  nblCarvedLandGain?: number;
  /**
   * [echo] OH-17(비과세) · 1동(「지방세법」 §106②1호) — 상가 토지분 중 **비과세 한도(건물 전체 정착면적 × 배율, 소득세법 §89①3호)를 넘는 몫**. 한도 밖이라 과세하되 «주택 부속토지»가 아니므로
   * 비사업용 토지가 아니다(+10%p 없음) — 상가 토지로 일반 과세하고 장특은 상가 토지 종전 공제율이다(`landIncomeAmount`·`incomeAmount`·장특에 포함). 비사업용 파트로 옮기지 않는다.
   * 상가 부수토지 기준면적(「지방세법 시행령」 §101①2호·②)을 판정했으면 그 기준도 넘는 몫은 비사업용 파트로 옮기고(`nonBusinessLandPart.commercialSite.oh17Dong`) **남은 몫만** 싣는다 —
   * 남은 몫이 0이면 없다(PR-A3 · 계획서 Q-C ⓐ).
   */
  limitExcessTaxableLandGain?: number;
  /** 상가부분 환산취득가액 */
  estimatedAcquisitionPrice: number;
  /** 상가부분 양도차익 합계 */
  transferGain: number;
  /**
   * 파트별 양도소득금액 — 「소득세법」 제104조 제1항 제2·3호 단기세율은 토지·건물 **각각의**
   * 보유기간으로 갈린다. 장특이 이미 파트별(`buildCommercialPart`의 landDedRate·buildingDedRate)
   * 이므로 같은 축으로 노출한다(재도출 금지).
   */
  landIncomeAmount?: number;
  buildingIncomeAmount?: number;
  /** 토지분 양도차익 */
  landTransferGain: number;
  /** 건물분 양도차익 */
  buildingTransferGain: number;
  /** 토지분 양도가액 (안분) — 산식 표시용 */
  landTransferPrice: number;
  /** 토지분 환산취득가액 (안분) — 산식 표시용 */
  landAcqPrice: number;
  /** 토지분 개산공제 — 산식 표시용 */
  landAppraisalDed: number;
  /** 취득시 토지분 기준시가 — 개산공제 산식 표시용 */
  landStdPriceAtAcq?: number;
  /** 건물분 양도가액 (안분) — 산식 표시용 */
  buildingTransferPrice: number;
  /** 건물분 환산취득가액 (안분) — 산식 표시용 */
  buildingAcqPrice: number;
  /** 건물분 개산공제 — 산식 표시용 */
  buildingAppraisalDed: number;
  /** 취득시 건물분 기준시가 — 개산공제 산식 표시용 */
  buildingStdPriceAtAcq?: number;
  /** 장기보유공제율 (표1, 최대 30%) */
  longTermDeductionRate: number;
  /** 장기보유공제액 */
  longTermDeductionAmount: number;
  /** echo — 보유연수(표1 대표값·거주 개념 없음). 장특공제 분리 표시용(세액 불변). */
  holdingYears?: number;
  /** 양도소득금액 */
  incomeAmount: number;
  /**
   * 취득시 상가부분 기준시가 산출 근거 — 결과 카드 산식 분기 표시용.
   *
   * - "user_input": 사용자가 취득시 상가건물 기준시가 + 개별공시지가를 직접 입력
   *                 (일반 겸용주택, commercial_to_house, house_to_commercial 모든 경로 동일)
   *
   * 참고: 과거에 존재하던 "fallback_apportion"(개별주택공시가격 면적비율 자동 안분) 분기는
   * 세법상 부정확하여 2026-05-01 제거됨. 모든 경로에서 직접 입력만 허용.
   */
  acqStandardSource: "user_input";
  /** 취득시 상가부분 기준시가 합계 (acqLandStd + acqBuildingStd) — 산식 표시용 */
  acqStandardTotal: number;
  /** 취득시 상가부수토지 기준시가 — 산식 표시용 */
  acqStandardLand: number;
  /** 취득시 상가건물 기준시가 — 산식 표시용 */
  acqStandardBuilding: number;

  /**
   * 상속 취득가액 산정 상세 — `calculationRoute.acquisitionConversionRoute`가
   * "inheritance_direct" | "inheritance_phd_max"일 때만 존재. 비상속 시 undefined.
   */
  inheritedAcquisitionDetail?: InheritedAcquisitionDetail;
  /**
   * OH-17 — 「소득세법 시행령」 §154③ **본문**(주택 연면적 > 주택 외 연면적)으로 건물 전부를 주택으로 보아
   * 1세대1주택 비과세(전체 실지거래가액 12억 이하 — §156②)가 이 부분에도 미쳤다. 이때 양도소득금액은 0이고,
   * 배율 초과 토지분은 `nonBusinessLandPart`로 옮겨 과세한다. 표시 전용 echo(세액은 위 금액이 이미 반영).
   */
  deemedHouseBy154_3Main?: true;
  /**
   * echo — 주택으로 본 상가 부분에 남은 장특(`longTermDeductionRate`)이 토지 파트의 것일 때 그 토지 보유연수.
   * `holdingYears`(상가 대표값 — 긴 보유연수)와 다를 수 있어 상세명세서가 이 값을 적는다.
   */
  taxedLandHoldingYears?: number;
}

/** 비사업용토지 부분 계산 결과 (배율초과 면적이 있을 때만 생성) */
export interface MixedUseNonBusinessLandPart {
  /** [echo] 2028.1.1. 이후 §95④3호로 공제를 배제했다 */
  lthdExcluded2028?: true;
  /** 초과 면적 (㎡) */
  excessArea: number;
  /** 적용 배율 */
  appliedMultiplier: 3 | 5 | 10;
  /** 비사업용 양도차익 (주택 토지분에서 이전) */
  transferGain: number;
  /** 장기보유공제율 (표1) */
  longTermDeductionRate: number;
  /** 장기보유공제액 */
  longTermDeductionAmount: number;
  /** 양도소득금액 */
  incomeAmount: number;
  /**
   * 비사업용토지 가산율 — 기본 0.10(+10%p, 「소득세법」 §104①8호). 2009.3.16.~2012.12.31. 취득 토지는 0
   * (「소득세법」 부칙 제9270호 §14① — §104①1호 세율). NBL2611-V4-HS01: 종전에는 0.10 리터럴이라 위기취득도 가산됐다.
   */
  additionalRate: number;
  /** 가산이 배제된 사유 — 배제가 아니면 없다(단건·다건 `nblSurchargeExcludedBy`와 같은 값 집합). */
  surchargeExcludedBy?: "crisis_acquisition" | "transfer_deferral";
  /**
   * NBL2611-C5 — 영 §168의14③3호(공익수용 무조건 의제)·①(유예)로 **비사업용 토지로 보지 않는** 초과분. 파트는 그대로 두고(비과세 범위 밖이라 분리·전액 과세) 가산율만 0이다.
   * 위기취득 배제(`surchargeExcludedBy`)와 달리 «비사업용 토지가 아니다»라는 판정이라 두 사유가 겹치면 이 쪽만 싣는다.
   */
  deemedBusiness?: DeemedBusinessExcess;
  /**
   * 한도 비교의 대상이 된 토지·정착면적 echo — **결과 산식 표시 전용**(NBL2611-V10-BX09).
   * 단서 경로는 주택 부수토지 × 주택 정착면적, OH-17(`wholeBuildingDeemedHouse`)은 **전체 토지 × 건물 전체 정착면적**이라
   * 표시가 한 가지 문구로 고정되면 값과 어긋난다.
   */
  excessBasis?: {
    landArea: number;
    footprintArea: number;
    wholeBuildingDeemedHouse: boolean;
    /** `"unit_gu_106_2"` = 「지방세법」 §106②2호(1구의 건물, 주거 ≥ 50%)로 건물 전체를 주택으로 본 경로 — 영 §154③이 아니다. 없으면 `wholeBuildingDeemedHouse`로 가른다. */
    basis?: "unit_gu_106_2" | "unit_dong_106_2";
  };
  /** OH-17 — 상가 부수토지분 양도차익 중 이 파트로 옮긴 몫(`transferGain`에 이미 포함). OH-17이 아니면 없다. */
  commercialLandTransferredGain?: number;
  /**
   * 상가 부수토지의 기준면적 판정 echo(「지방세법 시행령」 §101①2호 — 계획서 `mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4). 상가 몫이 옮겨 온 경우에만 있다.
   * `transferGain`에는 `carvedGain`이 이미 포함돼 있다. 주택 배율 초과분이 없어도(`excessArea` 0) 이 판정만으로 파트가 생길 수 있다.
   */
  commercialSite?: {
    /** 입력한 건물 전체 바닥면적 · 상가 몫으로 안분한 바닥면적(연면적비) · 상가 토지분 면적 */
    buildingBaseArea: number;
    allocatedBaseArea: number;
    landArea: number;
    /** §101② 적용 배율(허가·사용승인 미이행이면 0 · 「지방세법 시행령」 §101①2호 나목 미달이면 1) · 인정 기준면적 = 안분 바닥면적 × 배율 */
    multiplier: number;
    allowedLandArea: number;
    excessArea: number;
    nonBusinessRatio: number;
    unapprovedBuilding: boolean;
    /** 상가 토지분 양도차익 중 이 파트로 옮긴 몫 */
    carvedGain: number;
    /**
     * OH-17 · 1동(비과세 성립 · 12억 이하 · 주거 > 비주거)에서만 있다 — 비과세 한도(건물 정착면적 × 주택 배율, 소득세법 §89①3호) 밖의 상가 토지분 중
     * 기준면적(§101①2호·②)도 넘는 몫만 옮긴다(계획서 Q-C ⓐ — 비과세 몫을 기준면적 안쪽에 먼저 둔다).
     * `limitExcessRatio` = 상가 토지분 중 비과세 한도 초과 비율 · `appliedRatio` = 실제로 옮긴 비율 = min(`limitExcessRatio`, `nonBusinessRatio`).
     */
    oh17Dong?: { limitExcessRatio: number; appliedRatio: number };
    /**
     * 「지방세법 시행령」 §101①2호 나목 판정 — 상가 건물 시가표준액을 입력했을 때만 있다. `below`면 기준면적이 상가 몫 바닥면적 × 1(`multiplier` 1)이다.
     * `landStdPrice` = floor(양도시 개별공시지가 × 상가 부수토지 면적) · 미달 = 50 × `buildingStdPrice` < `landStdPrice`(«100분의 2에 미달»을 정수로).
     */
    stdPriceTest?: { buildingStdPrice: number; landStdPrice: number; below: boolean };
  };
}

/**
 * 겸용 세율 파트 — 주택분은 보통 `housing` 하나다. 토지를 건물보다 나중에 취득해 토지에만 단기세율이 걸리고 두 파트의 확정 세율이 다르면
 * `housing_land` · `housing_building` 둘로 갈린다(SR1225-23 · `transfer-tax-mixed-use-rate-parts.ts`). 두 형태가 함께 나오지는 않는다.
 */
export type MixedUseRatePartKind =
  | "housing"
  | "housing_land"
  | "housing_building"
  /** SR1225-136(사용자 결정 14) — 비과세에서 뗀 «바꾼 부분»에만 다주택 중과가 걸릴 때 당초 주택분과 가른 세율 파트 */
  | "housing_usage_change"
  /** 위 바꾼 부분이 토지·건물 세율로 갈린 경우(SR1225-23 — 주택분이 `housing_land` · `housing_building`으로 갈릴 때 함께 가른다) */
  | "housing_usage_change_land"
  | "housing_usage_change_building"
  | "commercial_land"
  | "commercial_building"
  | "non_business_land";

/** 합산 세액 */
/** 겸용 파트별 적용 호 — 신고서 ③ 세율구분 코드 표시 전용 echo(`mixedPartRateClauses`). 세액 무영향. */
export interface MixedUsePartRateClause {
  kind: MixedUseRatePartKind;
  /** 그 파트에 적용된 §104 호. 주택 중과 파트인데 중과 판정 호가 없으면 undefined(빈 칸). */
  rateClause?: import("../transfer-tax-rate-clause").RateClause;
  /** §104⑦ 후단에서 단기세율이 이긴 주택 중과 파트의 중과 후보 호 */
  surchargeShortTermClause?: import("../transfer-tax-rate-clause").SurchargeRateClause;
  /** §104① 후단에서 단기세율이 이긴 비사업용 토지(배율 초과분) 파트 */
  nonBusinessLandShortTerm?: true;
  /** §104⑧ 완화 가산율이 적용된 주택분 — 개정 서식의 코드가 없어 ③을 비운다 */
  surchargeReliefRate?: number;
}

export interface MixedUseTotalTax {
  /** 합산 양도소득금액 */
  aggregateIncome: number;
  /**
   * 파트 차손 통산(「소득세법 시행령」 §167의2① 1호 → 2호) 행 — 차손 파트가 있을 때만. 「어느 파트 차손을 어느 파트에서 공제했나」.
   * 파트 소득금액(`housingPart.incomeAmount` 등)은 통산 **전** 값이고, `aggregateIncome`은 통산 후 합이다.
   */
  partLossOffset?: {
    from: MixedUseRatePartKind;
    to: MixedUseRatePartKind;
    amount: number;
    scope: "same_group" | "other_group";
  }[];
  /** 기본공제 — 연 한도(250만원)에서 같은 해 기사용분을 뺀 금액. 미등기는 0 */
  basicDeduction: number;
  /** 그중 장기거주 1세대1주택 초과분(§103① 단서) — 주택분에서만 뺀다. 있을 때만 */
  longResidenceBasicDeduction?: number;
  /** 주택분 소득(통산 뒤) 중 비과세 보유요건을 채우지 못한 토지의 몫 — 거기서는 초과분을 빼지 않았다. 고지용, 있을 때만 */
  longResidenceExcludedLandIncome?: number;
  /** 같은 해 다른 양도에서 이미 쓴 기본공제 — 0보다 클 때만(산식 표시용) */
  basicDeductionPriorUsed?: number;
  /** 과세표준 */
  taxBase: number;
  /** 기본세율 산출세액 */
  taxByBasicRate: number;
  /** 산출세액에 적용된 누진세율 (소수, 예: 0.40) */
  appliedRate: number;
  /** 산출세액에 적용된 누진공제액 */
  progressiveDeduction: number;
  /**
   * 비사업용토지 +10%p 가산세 — **총액에 별도로 가산되는 금액**.
   *
   * ⚠️ 배율 초과분이 §104⑤2호 파트(`kind: "non_business_land"`)로 들어가면 가산은 **그 파트
   * 세액 안에서** 계산되므로 이 값은 **0**이다(§104⑤ 본문 후단 — 별개 자산 의제).
   * `rateParts` 미전달 fallback 경로에서만 0이 아니다. 계획서 D-8 · P6.
   */
  nonBusinessSurcharge: number;
  /**
   * 채택된 세율 근거 — **표시-계산 drift 차단용 단일 소스**.
   *   "progressive"   §104⑤1호(합산 과세표준 누진) — `transferTax = taxByBasicRate + nonBusinessSurcharge`
   *                   (§104⑤ 경로에서는 `nonBusinessSurcharge = 0`이라 `= taxByBasicRate`)
   *   "clause2"       §104⑤2호(자산별 산출세액 합) — `transferTax ≠ taxByBasicRate`
   *   "unregistered"  §104①10호 70% 단일세율
   * 미주입(구 캐시 결과) 시 결과 카드는 값 비교로 fallback 추론한다.
   */
  rateBasis?: "progressive" | "clause2" | "unregistered";
  /** 파트별 적용 호(신고서 ③ — 열마다 코드) · 과세표준 0이면 없다 · 표시 전용(`mixedPartRateClauses`) */
  partRateClauses?: MixedUsePartRateClause[];
  /** 적용된 §104⑦ 다주택 중과 가산율(0.20·0.30 · 완화 대상이면 §104⑧ 값). 미적용 시 undefined. */
  surchargeAddon?: number;
  /** 위 가산율이 §104⑧ 완화 값이다 — 산식 문구의 조문 인용용 */
  surchargeRelief?: true;
  /**
   * §104⑤2호 자산별 산출세액의 항(R-c02-04) — **표시 전용 echo, 산식 불변**. `rateBasis === "clause2"`일 때만 있다.
   * 엔진 `clause2` 계산과 같은 단위다(누진 호 합산 1항 · 같은 단기세율 합산 1항 · 가산 파트 단독). `tax` 합 = `transferTax`.
   *   applied — 채택된 세율: "progressive"(§55① 누진) · "short_term"(§104①2·3호 단기세율) · "surcharge"(누진 + `addon`)
   *   shortTermRate·shortTermClause — 보유 2년 미만 단기세율 후보(채택 여부와 무관) · addon — 가산율(§104⑦·§104①8호)
   */
  clause2Terms?: {
    kinds: MixedUseRatePartKind[];
    taxBase: number;
    tax: number;
    applied: "progressive" | "short_term" | "surcharge";
    shortTermRate?: number;
    shortTermClause?: "104-1-2" | "104-1-3";
    addon?: number;
  }[];
  /** 양도소득세 **산출세액** (감면 차감 전) */
  transferTax: number;
  /**
   * 조특법 감면세액 (F17-B, 2026-08-23) — **세액감면형만**.
   *
   * 종전에는 이 필드 자체가 없어서 겸용주택에서 §77 공익수용을 골라도 세액이 1원도
   * 안 움직였다(실측 Δ 0 · `MixedUseAssetInput`에 감면 필드 0건).
   *
   * ⚠️ **차감형·하이브리드**(`ALL_INCOME_DEDUCTION_IDS` 11종)는 여기 들어오지 않는다 —
   *    양도소득금액을 차감하는 구조인데 겸용은 소득금액이 **주택분·상가분·비사토분**으로
   *    갈려 있어 어느 파트에서 빼야 하는지 정한 명문이 없다(§155⑳ 경로의 §161 안분과 같은
   *    성질의 미결). 그 사실은 `warnings`로 고지한다.
   *    **예외 — §99·§99의3(NH-33)**: 주택분 양도소득금액에서 차감한다(`incomeDeduction` — 산출세액 `transferTax`가 이미 차감 후 값이다).
   */
  reductionAmount: number;
  /**
   * 조특법 §99·§99의3 주택분 양도소득금액 차감 결과(NH-33) — 적용된 때만. `transferTax`는 차감 후 산출세액이고
   * 농특세(`ruralSurtax`)는 (차감 전 − 차감 후 산출세액) × 20%가 이미 들어 있다.
   */
  incomeDeduction?: {
    appliedId: string;
    /** 실제로 뺀 금액(통산 안분 후) — 주택분 + `excessLandReducible` */
    reducibleIncome: number;
    /** 그중 주택 부수토지 배율 초과분(비사업용 토지 부분)에서 뺀 금액 — §98의3·5·6·7·8만. 없으면 0 */
    excessLandReducible?: number;
    /** 차감하지 않았을 때의 산출세액 */
    taxBeforeDeduction: number;
    /** 차감으로 줄어든 산출세액 = 농특세 기초(감면세액) */
    taxReduction: number;
    /** 차감분 농특세(세액감면형 농특세와 별개로 `ruralSurtax`에 합산됨) */
    ruralSurtax: number;
  };
  /** 채택된 감면 유형 라벨 (표시용). 감면 없으면 undefined. */
  reductionType?: string;
  /**
   * 채택된 감면의 **식별자**(`public_expropriation` 등 — 라벨이 아니다).
   *
   * 종전에는 이 값이 어댑터에 실리지 않아 겸용 신고서 ⑲ 세액감면대상금액이 감면과 무관하게
   * **0**으로 찍혔고, 상세명세서 산식은 「감면 대상 없음」이라 같은 화면의 ⑮ 감면세액과
   * **자기모순**이었다(결과탭 코드리뷰 #049).
   */
  reductionTypeApplied?: string;
  /** 감면대상 소득금액 — ⑲의 default 경로 값. */
  reducibleIncome?: number;
  /** D8-01: M-8이 곱할 잔여 감면율(미설정=1). 빠뜨리면 겸용주택 다건 합산이 감면율을 잃는다. */
  aggregateReductionRate?: number;
  /**
   * 감면 산출근거 카드가 읽는 detail 묶음.
   *
   * 겸용 결과뷰에는 `ReductionDetailCards`가 아예 없었다 — 나머지 세 결과뷰는 모두 갖는다.
   * §77 요건 미충족으로 감면이 0이 된 경우에도 **사유를 알려주는 카드가 없어** 「왜 안 붙었는지」가
   * 화면에서 사라졌다.
   */
  reductionDetails?: import("./transfer-result.types").TransferReductionDetailSource;
  /** 결정세액 = 산출세액 − 감면세액 */
  determinedTax: number;
  /**
   * 신고불성실·납부지연 가산세 (국세기본법 §47의2~§47의4).
   * 국세기본법 §47의3④의 부적용 사유는 한정 열거이고 **자산 종류에 따른 예외가 없다**.
   */
  penaltyTax: number;
  /**
   * 🔴 G-43: 위 `penaltyTax`의 **산출근거** echo (표시 전용 — 세액은 penaltyTax가 정본).
   *
   * 종전에는 합계만 싣고 상세를 버려, 겸용 결과 화면에 가산세 금액만 뜨고
   * 세율·산정일수·기준금액 행이 하나도 생성되지 않았다. 다른 자산 종류는 모두 표시된다.
   */
  penaltyDetail?: import("../transfer-tax-penalty").TransferTaxPenaltyResult;
  /** 농어촌특별세 = 감면세액 × 20% (농특세법 §5①1호 · 비과세는 시행령 §4 열거) */
  ruralSurtax: number;
  /** NH-38 — 농특세 미납분 납부지연가산세(소득세분 `penaltyTax`와 별도 · Q-22). 납부지연 입력·미납 농특세가 있을 때만 */
  ruralSurtaxDelayedPenalty?: import("../transfer-tax-rural-surtax-penalty").RuralSurtaxDelayedPenaltyDetail;
  /** US-29 — 양도소득분 지방소득세의 가산세(지방세기본법 §53~§55 · 지방 법정기한 기준). `totalPayable`에 포함 · `localTax`(본세)에는 넣지 않는다 */
  localIncomePenalty?: import("../transfer-tax-local-income-penalty").LocalIncomePenaltyDetail;
  /** 지방소득세 — 「지방세법」 §103의3. 소득세와 가산율이 같으면 결정세액 × 10%와 같다 */
  localTax: number;
  /** 지방 기준 산출세액(국세 눈금) − 소득세 산출세액 — 갈릴 때만. 겸용 수정신고가 감면 전 산출세액을 비교하므로 그 축의 값이다. */
  localBasisDelta?: number;
  /** 지방소득세가 「소득세의 10%」와 다를 때만 — 직접 적용 내역과 10% 참고값. */
  localIncomeTaxDetail?: import("../transfer-local-income-tax").LocalIncomeTaxDetail;
  /** 총 납부세액 = 결정세액 + 지방소득세 + 가산세 + 농특세 + 농특세 납부지연가산세 + 지방소득세 가산세 */
  totalPayable: number;
}

/** 결과 카드용 단계별 표시 항목 */
export interface MixedUseStep {
  id: string;
  title: string;
  legalBasis: string;
  values: Array<{ label: string; value: number | string; isResult?: boolean }>;
}

/**
 * 계산 경로 메타 — 학습·검증용. 결과 카드 하단에 노출하여
 * "세액은 맞는데 왜 맞는지"를 설명할 수 있도록 함.
 */
export interface MixedUseCalculationRoute {
  /** 취득시 주택 기준시가 산정 방식 */
  housingAcqPriceSource: "direct_input" | "phd_auto" | "missing";
  /** 환산취득가액 산정 경로 — 상속 2개 값 추가(소령 §163⑨) */
  acquisitionConversionRoute:
    | "section97_direct"        // 비상속 §97 직접환산
    | "phd_corrected"           // 비상속 PHD §164⑦
    | "inheritance_direct"      // 상속·공시(§163⑨ 본문)
    | "inheritance_phd_max"     // 상속·미공시(§163⑨2호 max)
    | "gift_direct"             // 증여·공시(§163⑨ 본문, 상속과 동일)
    | "gift_phd_max"            // 증여·미공시(§163⑨2호/§176의2②2호 max)
    | "section97_actual"        // 매매 취득 실거래가 직접 안분(법 §100²·§97①1호가목)
    | "section176_2_appraisal_sales"; // 감정가액·매매사례가액 추계 안분(§176의2②③·§100²·개산공제 유지)
  /** 주택 장기보유공제 표 분기 사유 */
  housingDeductionTableReason: string;
  /** 부수토지 배율 적용 근거 (지역 + 배율값) */
  landMultiplierReason: string;
  /**
   * 12억 비과세 적용 결과
   * - below_threshold_exempt: 1세대1주택자 + 12억 이하 → 비과세
   * - above_threshold_prorated: 1세대1주택자 + 12억 초과 → 안분 과세 (L-10: 주택분 ≤ 12억이면 안분 결과 0)
   * - non_one_house_full_taxation: 다주택자 등 1세대1주택 미적용 → 전액 과세
   */
  highValueRule: "below_threshold_exempt" | "above_threshold_prorated" | "non_one_house_full_taxation";
  /** 보유 중 일부 용도변경 분기 사유 (사전 정의 템플릿) */
  partialUsageChangeReason?: string;
}

/** 겸용주택 §163⑨ 단서 자산 합계 비교 echo (PR-6). 각 후보는 그 후보로 계산한 주택분 + 상가분 취득가액이다. */
export interface MixedSec163_9Comparison {
  era: "pre_deemed" | "clause";
  cause: "inheritance" | "gift";
  /** 상가분이 단서 밖이라 ② 후보의 상가분도 ①(없으면 보충적 평가)이다(Q-22) */
  commercialOutsideClause?: boolean;
  /** Σ① 상증법 평가액 — 주택분·상가분 두 칸이 다 있을 때만, 아니면 null */
  reported: { housing: number; commercial: number; total: number } | null;
  /** Σ② §164 가액(PHD 주택은 §164⑦ 환산) */
  standard: { housing: number; commercial: number; total: number } | null;
  /** Σ③ 환산취득가액(의제취득일 전만) */
  converted: { housing: number; commercial: number; total: number } | null;
  selected: "reported" | "standard" | "converted";
  /** 비교하지 못하고 ③만 쓴 이유(보유 중 용도변경 — 상속·증여 분기 미지원) */
  uncomparedReason?: string;
}

/** 겸용주택 분리계산 최종 결과 */
export interface MixedUseGainBreakdown {
  /** §99의4 농어촌·고향주택 주택수 제외 상세 (D4-02) */
  new994Detail?: import("../transfer-reductions").New994Result;
  /** §98의9 준공후미분양 주택수 제외 상세 (D4-02) */
  unsold989Detail?: import("../transfer-reductions").Unsold989Result;
  /** §99의4·§98의9 선언 전건(행 id 포함) — 단건 결과와 같은 필드(`transfer-result.types.ts`). */
  houseCountExclusionDetails?: import("../transfer-reductions/unsold-98-9").HouseCountExclusionDetail[];
  /** 보유 감면주택 주택수 제외 상세 (모드 2 — D4-02) */
  specialHouseExclusionDetail?: import("../transfer-reductions").SpecialHouseExclusionResolution;
  /**
   * - "post-2022": 2022.1.1 이후 양도분, 강제 분리계산 완료
   * - "pre-2022-rejected": 2022.1.1 이전 양도분, 처리 불가
   */
  splitMode: "post-2022" | "pre-2022-rejected";

  /** §163⑥ 개산공제율 echo(미등기 0.003) — 결과 산식 표시용. 옛 저장 결과에는 없다. */
  lumpDeductionRate?: number;

  /** 소득세법 시행령 §163⑨ 단서 자산 합계 비교(`sec163_9Compare`) — 후보 합계와 채택. 비교 구간이 아니면 없다. */
  sec163_9Comparison?: MixedSec163_9Comparison;

  /**
   * 🔴 §97②2호 **단서** 판정 — **환산 경로 전용** (2026-08-07 W-8).
   *
   * · `estimatedSide` **가목** = (주택분 + 상가분) 환산취득가액 + 개산공제 = 필요경비 **전체**
   * · `directSide`    **나목** = 자산 단위 자본적지출 + 양도비
   *
   * 실비를 명시 입력하지 않았거나 실가·상속·증여 경로면 **undefined**(비교 자체를 하지 않는다).
   *
   * ⚠️ `chosen === "direct"`이면 각 파트의 `landAcqPrice`·`buildingAcqPrice`가 **0**이 된다 —
   *    가목이 「환산취득가액 **과** 개산공제의 **합계액**」이라 둘은 필요경비 전체를 놓고 겨루고,
   *    나목 채택 시 취득가액을 별도 차감하면 **이중차감**이기 때문이다.
   *
   * ⚠️ **비교 단위는 자산 단위**다 — 겸용의 취득모드 플래그가 전부 자산 단위라 파트별로
   *    갈리지 않는다(`general-building-swap.ts:144-148`의 확립된 규칙).
   */
  necessaryExpenseProviso?: {
    estimatedSide: number;
    directSide: number;
    chosen: "estimated" | "direct";
  };

  /** 양도가액 안분 결과 */
  apportionment: MixedUseApportionment;
  /**
   * 취득가액 총액 안분(법 §100②) echo — 실거래가·감정/매매사례 총액 경로에서만 있다. 결과 카드 산식이 이 값을
   * 그대로 그린다(종전에는 환산 산식 줄로 떨어져 「취득시 개별주택공시가격 0 (미공시)」가 나왔다). 세액 불변.
   */
  acquisitionApportionment?: { totalAcqPrice: number; housingStd: number; commercialStd: number };
  /** 주택부분 결과 */
  housingPart: MixedUseHousingPart;
  /** 상가부분 결과 */
  commercialPart: MixedUseCommercialPart;
  /** 비사업용토지 부분 결과 (배율초과 없으면 null) */
  nonBusinessLandPart: MixedUseNonBusinessLandPart | null;
  /** 합산 세액 */
  total: MixedUseTotalTax;
  /** 결과 카드용 단계별 값 */
  steps: MixedUseStep[];
  /** 계산 경로 메타 — 학습·검증용 결과 카드 하단 노출 */
  calculationRoute: MixedUseCalculationRoute;
  /** 경고 메시지 (PHD 적합성, 22.1.1 이전 양도일 등) */
  warnings: string[];
  /**
   * [echo] 2026.12.22. 공포 개정세법 중 이 결과에 닿지만 **아직 반영하지 않은** 항목(`data/amendment-2027-notice.ts`). 세액 불변.
   * 결과 「확인이 필요한 사항」·PDF가 그린다. 해당이 없으면 키가 없다.
   */
  lawChangeNotices?: import("../data/amendment-2027-notice").Amendment2027Notice[];
  /** 완화 대상인지 모르는 주택분을 «완화 대상»으로 본 세액(병기) — 단건과 같은 뜻 */
  surchargeReliefReference?: import("../transfer-surcharge-relief").SurchargeReliefReference;
  /** 장기거주 1세대1주택 기본공제 판정(§103① 단서) — 단건 결과와 같다 */
  longResidenceDeduction?: import("../long-residence-basic-deduction").LongResidenceOutcome;
  /**
   * [echo] §155⑳ 거주주택·0061 합가 상대 쪽 임대 고지 — `warnings`에도 같은 문장이 있다. 함께 양도 파트 카드(`mixed-use-part-cards.ts`)는
   * 서브엔진 `warnings`를 버리므로 이 값을 결과 경고로 옮긴다. 0061 문형은 판정 뒤 실제 근거로 고른다(D-72). 선언이 없으면 키가 없다.
   */
  rentalResidenceNotices?: string[];
  /** [echo] 주택분 장특 특례(조특법 §97의3·§97의4 미반영 사유 · §98의2 적용 범위) 고지 — `warnings`에도 같은 문장이 있다. 함께 양도 파트 카드가 결과 경고로 옮긴다. */
  lthdSpecialNotices?: string[];
  /**
   * 법 §104⑦ 다주택 중과 판정 결과 — `asset.multiHouse` 미주입 시 undefined.
   * 세율(§104⑦)·장특 배제(§95②)의 단일 근거이며 결과 카드 표시에도 그대로 쓴다
   * (계산-표시 drift 차단 — `feedback_engine_result_display_drift`).
   */
  multiHouseSurcharge?: MultiHouseSurchargeResult;
  /**
   * SR1225-22 — 중과 판정이 명부 양도 행에 쓴 «양도 당시 기준시가»(집행기준 104-167의10-6 — 건물 전체 또는 주택분)와 그 범위 고지.
   * 함께 양도 파트 카드가 자기 명부 양도 행에 같은 값을 싣는다(`mixed-use-roster-facts.ts`).
   */
  surchargeSellingStd?: { price: number; notices: string[] };
  /** SR1225-23 — 주택분을 토지·건물 세율 파트로 갈랐다. 함께 양도 파트 카드는 이 echo가 있을 때만 건물 카드의 세율 기산일을 건물 취득일로 둔다. */
  housingRatePartsSplit?: true;

  /**
   * 🔴 §95② 장기보유특별공제 **배제 판정 echo** — 표시가 계산을 **재도출하지 않게** 한다.
   *
   * ## 왜 필요한가 (2026-08-25)
   *
   * `MixedUseResultCard`는 「판정은 엔진 결과를 그대로 읽는다 — 재도출 금지」라 적어 두고도
   * 실제로는 `multiHouseSurcharge.surchargeType !== "none" && !isSurchargeSuspended`를
   * **다시 계산**했다. 그래서 원시 플래그 fallback으로 배제된 경우
   * (`multiHouseSurcharge`가 아예 없다) 화면이 **「장기보유공제 (표1, 0.0%)」**로 표시됐다 —
   * 공제는 0인데 **보유기간이 짧아서 0인 것처럼** 읽혔다.
   *
   * ⇒ 배제 여부·표시 문구에 필요한 값을 **엔진이 확정해 실어 보낸다**.
   *    미배제면 `undefined`(카드가 종전 산식 표시를 유지한다).
   */
  surchargeLthdExclusion?: {
    /** 표시 문구용 세대 주택 수 — 정밀은 `effectiveHouseCount`, fallback은 입력값 그대로. */
    houseCount: number;
    /** 원시 플래그 근사로 판정했는가 — 화면이 한계를 함께 말해야 한다. */
    fromFallback: boolean;
  };
  /**
   * SR1225-136(사용자 결정 14) — 비과세에서 뗀 «바꾼 부분»(`housingPart.usageChangePart`)의 다주택 중과 판정. 바꾼 부분은 영 §167의10①15호 등의
   * 「같은 항의 요건을 모두 충족하는 주택」이 아니라고 보아 §154① 요건 미충족으로 다시 판정했다(`transfer-tax-mixed-use-usage-change-surcharge.ts`).
   * 바꾼 부분을 떼지 않았으면 없다. 함께 양도 «바꾼 부분» 카드가 이 판정을 따른다(`usageChangeCardSurcharge`).
   */
  usageChangeSurcharge?: {
    /** 세율 가산 또는 장특 배제가 걸렸는가 */
    applied: boolean;
    /** 장특 배제(§95② 괄호) — 한시 유예 중이면 false */
    lthdExcluded: boolean;
    /** §104⑦ 가산율 — 세율 가산이 걸렸을 때만 */
    surchargeAddon?: number;
    houseCount: number;
    /** 정밀 판정(명부가 있을 때) — 결과 화면 판정 카드 */
    judgment?: MultiHouseSurchargeResult;
  };
  /**
   * 보유 중 일부 용도변경 메타 — 결과 카드 "취득시점 자산 구성" 섹션 표시용.
   * partialUsageChange 토글 OFF 시 undefined.
   */
  partialUsageChange?: {
    direction: "house_to_commercial" | "commercial_to_house";
    /** 취득시 주택연면적 (자동 또는 사용자 수정값) */
    acqResidentialArea: number;
    /** 취득시 상가연면적 */
    acqCommercialArea: number;
    /** 사용자가 면적을 수정했는지 여부 */
    isAreaCustomized: boolean;
    /**
     * PHD §164⑦ 환산 분기 (PHD ON + partialUsageChange ON 조합에서만 산출).
     *
     * - "case_a_whole_building": firstDisclosureDate < usageChangeDate.
     *   최초공시 시점에 건물 전체가 주택이었으므로 P_F 가 "전체 건물(미래 상가 부분 포함)"의
     *   가격을 의미. Sum_A·Sum_F 분모/분자에 전체 토지면적·전체 건물 기준시가 사용.
     * - "case_b_housing_only": firstDisclosureDate ≥ usageChangeDate.
     *   최초공시 시점에 이미 겸용 상태. P_F 가 주택분만의 가격이므로 Sum_A·Sum_F 도 주택분만.
     * - undefined: PHD 미사용 또는 일반 겸용주택 (분기 의미 없음).
     */
    phdScopeBranch?: "case_a_whole_building" | "case_b_housing_only";
  };

  /**
   * 🔴 2026-08-10 폐지 — `usagePeriodSplit`(용도변경 시간비례 LTHD 분할).
   *
   * 근거로 달려 있던 「집행기준 89-154-24」는 존재하는 문서이나 「점포를 주택으로 용도 변경한 경우 보유기간 계산」(주택으로 사용한 기간 통산)이다 — LTHD 시간비례 분할 근거가 아니며, 법문·예규는 분할과 반대다:
   *   「소득세법」 §95④(보유기간 = 취득일~양도일) · 사전-2021-법령해석재산-0333(겸용주택
   *   주택부분→상가 용도변경 시 **기산일 = 취득일**) · 사전-2022-법규재산-0427(고가 겸용주택
   *   보유기간 = 취득일~양도일 · 표2는 **주택 부분에 한정** ⇒ 나누는 축은 기간이 아니라 부분).
   * ❌ 이 필드를 되살리지 말 것. `partialUsageChange`는 **면적 안분·PHD Case A**용으로 남아 있다.
   */

  /**
   * 수정신고·경정청구 상세 (국세기본법 §45·§45의2).
   *
   * 기준값 = `total.transferTax`(본세 — 지방소득세 제외). 단건 finalize의 determinedTax와 동일 축.
   * `amendment` 미전달 시 undefined — 캐시된 구 결과(IndexedDB)도 안전 통과.
   * `splitMode === "pre-2022-rejected"`이면 amendment 전달 여부와 무관하게 항상 undefined
   * (계산 불가 상태에 부착하면 refundTax = 당초 전액 오표시).
   */
  amendmentDetail?: AmendmentDetail;
  /** §164⑨1호 공익수용 특례 산출근거 (계획 P7/D8) — 주택분·상가분. 적용 시만. */
  expropriationDetail?: MixedUseExpropriationDetail;

  /** 상속 취득 게이트 echo (asset.acquisitionByInheritance 그대로) — UI 재판정 방지용 단일 소스. */
  acquisitionByInheritance?: boolean;

  /**
   * B1 — 별개 취득 파트 모델 echo. 있으면 결과는 **이 유무로 분기하고 값을 재도출하지 않는다**.
   * 총액 모델·구 이력은 undefined.
   */
  separateAcquisition?: MixedUseSeparateAcquisitionEcho;
  /** 양도가액 안분 — 계약서 구분·감정가액 경로 echo(그 경로를 탔을 때만). 표시 계층은 재계산하지 않는다. */
  saleSplit?: MixedUseSaleSplitEcho;
  /** 안분 입력이 있었으나 현행 기준시가 경로로 넘긴 사유(§100③ 의제·감정 한쪽만). */
  saleSplitFallback?: Extract<MixedSaleSplitResult, { applies: false }>;
  /** 상가건물 감가상각비(§97③)·건물 귀속 양도비 입력 echo(입력이 있을 때만) — 결과 화면 안내용. 세액은 각 파트 값이 정본. */
  buildingExtras?: { commercialBuildingDepreciation: number; buildingDirectTransferExpense: number };

  /** 부담부증여(소령 §159) 명세 — `MixedUseAssetInput.burdenedGift`가 있을 때만. 결과뷰는 이 값의 존재로 분기한다. */
  burdenedGift?: import("./mixed-use-burdened-gift.types").MixedUseBurdenedGiftBreakdown;
}
