/**
 * 겸용주택 분리계산 헬퍼 (순수 함수)
 *
 * transfer-tax-mixed-use.ts에서 사용하는 내부 헬퍼.
 * 소득세법 시행령 §160 ① 단서 / §164 / §168의12 / §95 ②
 */

import { areaTimes, judgeAreaLimit } from "./area-limit";
import { highValueExcessLandTaxableGain } from "./high-value-excess-land";
import { applyFairMarketRatio } from "./tax-utils"; // 장특 공제율 × 차익 — double 공제율(0.68 등)의 1원 과소 방지(일반 경로 `applyLthdRate`와 같은 leaf)
import { calculateProration } from "./tax-utils";
import { safeMultiplyThenDivide } from "./tax-utils";
import { houseExtensionLandGain } from "./house-extension-land";
import { toAreaMicro } from "./area-limit";
import type { HouseExtensionLandArea } from "./house-extension-land";
import { getHousingMultiplier } from "./non-business-land/urban-area";
import { resolveAppurtenantLandLthdRate, resolveAppurtenantLthdNoticeBasis } from "./appurtenant-land-lthd-rate";
import {
  calcLongTermHoldingPart,
  calcLongTermRate,
  buildHousingLthdEcho,
  mixedPartLthdEcho,
} from "./transfer-tax-mixed-use-inheritance";
import type { TransferTaxInput } from "./types/transfer.types";
/**
 * §159의4 표2 거주요건 — **단건과 같은 술어**. 겸용이 이것을 안 쓰던 것이 P5-c의 갭이었다.
 * 재수출 경로(`transfer-tax-exemption`)를 쓴다 — 5개 호출부 전부가 그 경로를 쓴다.
 */
import { meetsTable2ResidenceRequirement } from "./transfer-tax-exemption";
import { landResidenceCountsInRate } from "./transfer-land-holding-residence";
import type { CommercialGainSplit } from "./transfer-tax-mixed-use-commercial";
import type { HousingGainSplit } from "./transfer-tax-mixed-use-housing";
import type {
  MixedUseAssetInput,
  MixedUseDerivedAreas,
  MixedUseApportionment,
  MixedUseHousingPart,
  MixedUseCommercialPart,
} from "./types/transfer-mixed-use.types";
import { computeDerivedAreas } from "./mixed-use-derived-areas";
import { computeAcqDerivedAreas } from "./mixed-use-derived-areas";
import { multiplyByArea } from "./area-utils";

// ──────────────────────────────────────────────────────────────
// 1. 면적 파생값 계산
// ──────────────────────────────────────────────────────────────

// round2 · computeDerivedAreas 는 leaf 모듈 `./mixed-use-derived-areas` 로 추출되어
// UI·사이드바·bridge·엔진이 단일 소스를 공유한다. 여기서는 재export 하여 하위 호환 유지.
// `MixedUseAssetInput` 은 leaf 파라미터(residentialLandAreaOverride? 포함) 구조를 만족하므로
// 호출부 `computeDerivedAreas(asset)` 가 그대로 override 를 자동 전파한다 (취득·양도 양시점).
export { computeDerivedAreas };
export { computeAcqDerivedAreas };

// ──────────────────────────────────────────────────────────────
// 2. 양도가액 안분 (STEP 2)
//    주택부분 기준시가 = 개별주택공시가격 (토지+건물 일괄)
//    상가부분 기준시가 = (공시지가 × 상가부수토지 면적) + 상가건물 기준시가
// ──────────────────────────────────────────────────────────────

export function apportionTransferPrice(
  totalTransferPrice: number,
  asset: MixedUseAssetInput,
  derived: MixedUseDerivedAreas,
): MixedUseApportionment {
  const housingStdPrice = asset.transferStandardPrice.housingPrice;
  // 상가부수토지 기준시가 = 공시지가/㎡ × 상가부수토지 면적 — 원 단위 정수 보장
  const commercialLandPrice = multiplyByArea(asset.transferStandardPrice.landPricePerSqm, derived.commercialLandArea);
  const commercialStdPrice =
    commercialLandPrice + asset.transferStandardPrice.commercialBuildingPrice;

  const totalStd = housingStdPrice + commercialStdPrice;
  if (totalStd <= 0) {
    return {
      housingStandardPrice: 0,
      commercialStandardPrice: 0,
      housingRatio: 0,
      housingTransferPrice: 0,
      commercialTransferPrice: totalTransferPrice,
    };
  }

  const housingRatio = housingStdPrice / totalStd;
  const housingTransferPrice = safeMultiplyThenDivide(totalTransferPrice, housingStdPrice, totalStd);
  const commercialTransferPrice = totalTransferPrice - housingTransferPrice;

  return {
    housingStandardPrice: housingStdPrice,
    commercialStandardPrice: commercialStdPrice,
    housingRatio,
    housingTransferPrice,
    commercialTransferPrice,
    /**
     * §89①3호 고가주택 분모 — **물건 전체 주택분**(영 §156①·②). 지분 양도 전용이고,
     * 미지정(단독 소유)이면 `housingTransferPrice`가 그대로 분모가 된다.
     * 안분 비율은 위와 **같은 `housingRatio`** 를 쓴다 — 다른 비율을 쓰면 두 값이 어긋난다.
     */
    ...(asset.totalPropertyTransferPrice !== undefined
      ? {
          wholeHousingTransferPrice: Math.floor(
            asset.totalPropertyTransferPrice * housingRatio,
          ),
        }
      : {}),
  };
}

/**
 * 취득 실거래가 안분 (법 §100² — 매매 실가 모드 전용, R1).
 *
 * `apportionTransferPrice`(양도가액·양도시 기준시가)의 **취득시 미러** — 총 취득 실거래가를
 * 취득시 기준시가 비율로 주택분/상가분에 안분. 법 §100²("취득 또는 양도 당시의 기준시가 등을
 * 고려하여 안분")에 직접 근거. 오케스트레이터에서 useActualAcquisition=true일 때 1회 호출.
 *
 * ⚠️ 취득시 상가부수토지 면적은 `acqDerived.commercialLandArea`. house_to_commercial 등
 *    용도변경 조합은 실가 모드 미지원(엔진 throw)이라 여기 도달하지 않음.
 *
 * @param acqStdOverride 취득시 기준시가 축 **직접 주입** — §164⑦ 미공시(PHD) 전용(2026-08-13 F18).
 *   PHD 모드에서는 `acquisitionStandardPrice.housingPrice`가 **축이 아니다**(UI가 그 칸을 숨겨 비었거나
 *   남은 값이고, 값 자체를 PHD가 3시점으로 역산한다. §164⑧ 준용 가액을 직접 받은 경우도 P_A_est로 들어온다). 그대로 두면 분자가 0 → `housingRatio` 0 →
 *   자산 단위 공통 자본적지출의 **주택분 안분분이 통째로 소멸**하고 상가분이 전액을 흡수한다.
 *   PHD가 역산한 취득시 개별주택가격(P_A_est)·4부분 취득시 기준시가를 주입해 축을 복원한다.
 *   미전달 필드는 종전 `acquisitionStandardPrice` 기반 값으로 그대로 계산한다.
 */
export function apportionAcquisitionPrice(
  totalAcqPrice: number,
  asset: MixedUseAssetInput,
  acqDerived: MixedUseDerivedAreas,
  acqStdOverride?: { housingStd?: number; commercialStd?: number },
): { housingRatio: number; housingAcqPrice: number; commercialAcqPrice: number; housingStd: number; commercialStd: number } {
  const housingStd = acqStdOverride?.housingStd ?? (asset.acquisitionStandardPrice.housingPrice ?? 0);
  const commercialLandStd = multiplyByArea(asset.acquisitionStandardPrice.landPricePerSqm, acqDerived.commercialLandArea);
  const commercialStd =
    acqStdOverride?.commercialStd ??
    commercialLandStd + asset.acquisitionStandardPrice.commercialBuildingPrice;
  const totalStd = housingStd + commercialStd;
  // totalStd<=0은 validation(취득시 기준시가 3필드 필수)에서 선차단되어 실경로 도달 불가 — 방어적 균등 0.5.
  // (양도가액 apportionTransferPrice는 미러이나 이 극단 fallback만 0 반환으로 다름 — 도달 불가라 영향 없음.)
  const housingRatio = totalStd > 0 ? housingStd / totalStd : 0.5;
  const housingAcqPrice = totalStd > 0
    ? safeMultiplyThenDivide(totalAcqPrice, housingStd, totalStd)
    : safeMultiplyThenDivide(totalAcqPrice, 1, 2); // 균등 1/2 — 도달 불가 방어선(종전 0.5와 같은 값)
  return {
    housingRatio,
    housingAcqPrice,
    commercialAcqPrice: totalAcqPrice - housingAcqPrice, // 잔액 흡수
    housingStd,
    commercialStd,
  };
}

// 3. 주택부분 환산취득가액(STEP 3)은 800줄 정책에 따라 transfer-tax-mixed-use-housing-acq.ts 로 분리(2026-10-14).
//    기존 호출부의 import 경로 유지를 위해 재export 한다.
import type { HousingEstimatedAcqResult } from "./transfer-tax-mixed-use-housing-acq";
export { calcHousingEstimatedAcq, type HousingEstimatedAcqResult } from "./transfer-tax-mixed-use-housing-acq";

// STEP 4(주택부분 토지/건물 양도차익 분리)는 800줄 정책에 따라
// transfer-tax-mixed-use-housing.ts 로 분리(2026-07-28) — 상가부분과 대칭 구조.
// 재export 로 기존 호출부(transfer-tax-mixed-use.ts·fourpart·period-split·test) import 경로 유지.
export { calcHousingGainSplit, type HousingGainSplit } from "./transfer-tax-mixed-use-housing";

// STEP 5(상가부분 환산취득가액 + 양도차익 분리, STEP 7)는 800줄 정책에 따라
// transfer-tax-mixed-use-commercial.ts 로 분리(2026-07-20). 아래에서 재export 하여
// 기존 호출부(transfer-tax-mixed-use.ts 등)의 import 경로를 그대로 유지한다.
export { calcCommercialGainSplit, type CommercialGainSplit } from "./transfer-tax-mixed-use-commercial";

// 장기보유공제율(§95② 별표)은 buildHousingLthdEcho와 함께 transfer-tax-mixed-use-inheritance.ts 로
// 이관(800줄 정책). 기존 호출부(totals·period-split·test)의 import 경로 유지를 위해 재export.
export { calcLongTermRate } from "./transfer-tax-mixed-use-inheritance";

// ──────────────────────────────────────────────────────────────
// 7. 주택부수토지 배율초과 → 비사업용 이전 (STEP 6)
// ──────────────────────────────────────────────────────────────

export interface ExcessLandResult {
  multiplier: 3 | 5 | 10;
  excessArea: number;
  nonBizRatio: number;
}

export function calcExcessLandRatio(
  asset: MixedUseAssetInput,
  derived: MixedUseDerivedAreas,
  /** 양도일 — 영 §168의12 배율 경과조치(2022.1.1., 부칙 §39) 판정용. 미제공 시 현행 배율. */
  transferDate?: Date,
): ExcessLandResult {
  const zoneType = asset.zoneType ?? "residential";
  // NBL2611-V4-HS06 — 미선택(undefined)은 `assertMixedMetroSelected`가 «배율이 갈릴 때» 이미 막았다. 여기 도달한 미선택은 수도권 여부와 무관하게 같은 값이다.
  const isMetro = asset.isMetropolitanArea ?? true;
  const { multiplier: rawMultiplier } = getHousingMultiplier(zoneType, isMetro, transferDate);
  const multiplier = (rawMultiplier as 3 | 5 | 10);

  // NBL2611-V9-I — 한도·초과는 정수 정확 비교(`area-limit.ts` 단일 소스).
  const { excess: excessArea, ratio: nonBizRatio } = judgeAreaLimit(
    derived.residentialLandArea,
    areaTimes(derived.residentialFootprintArea, multiplier),
  );

  return { multiplier, excessArea, nonBizRatio };
}

// ──────────────────────────────────────────────────────────────
// 8. 부분별 양도소득금액·세액 조립 헬퍼
// ──────────────────────────────────────────────────────────────

/** 주택부분 조립
 *
 * 처리 순서 (계산 경계 명문화):
 *   ① 비사업용토지 이전 — 주택 토지차익 중 배율초과 면적 비율만큼 비사업용으로 분리.
 *      비사업용토지는 1세대1주택 비과세 대상이 아니므로 12억 안분 적용 X.
 *   ② 12억 초과 비과세 안분 — 비사업용 이전 후 남은 주택부분 양도차익(토지+건물)에만 적용.
 *      §89 ① 3호 단서, 시행령 §160.
 *   ③ 장기보유특별공제 — 12억 안분 후 과세대상 양도차익에 토지/건물 별 보유연수 기반 표율 적용.
 *      이 패턴은 transfer-tax-helpers.ts:382~406 (단일주택 분리계산)과 동일.
 *   ④ 양도소득금액 = 12억 안분 양도차익 - 장기보유공제액.
 */
export function buildHousingPart(
  apportionment: MixedUseApportionment,
  housingAcqResult: HousingEstimatedAcqResult,
  gainSplit: HousingGainSplit,
  excessResult: ExcessLandResult,
  residenceYears: number,
  // §154⑧3호 표2 '대상 판정'용 통산 거주 연수 (게이트 전용). 거주분 공제율은 residenceYears(실거주) 유지.
  table2ResidenceYears: number,
  isOneHouseExempt: boolean = true,  // 미주입 시 true (기존 겸용주택 사례14 등 backward compat)
  /** §95② 미등기양도자산 장기보유특별공제 배제 (자산 전체). */
  isUnregistered = false,
  /**
   * §95② **§104⑦ 각 호(다주택 중과) 자산** 장기보유특별공제 배제 — **주택분 전용**.
   * 상가분(`buildCommercialPart`)·비사토(`buildNonBusinessPart`)에는 넘기지 않는다:
   * §104⑦의 대상이 「주택(이에 딸린 토지 포함)」이라 상가는 그 자산이 아니다.
   */
  surchargeLthdExcluded = false,
  /**
   * §155의3 상생임대주택 — 표2의 **거주 2년 요건 면제** 사실 (P5-c).
   * 판정은 하지 않고 단건과 **같은 술어**(`meetsTable2ResidenceRequirement`)에 그대로 넘긴다.
   */
  winWinRentalHouse: TransferTaxInput["winWinRentalHouse"] | undefined,
  /** L-10 — 고가 **판정** 실지거래가액(영 §154③ 본문이면 건물 전체, 영 §156②). 미주입 = 산식 분모와 같음. */
  highValueJudgmentBase: number | undefined,
  /**
   * §155의3① 2026 개정(제36737호) — 상생임대주택 **양도기한** 판정에 필요한 양도일.
   * `meetsTable2ResidenceRequirement`에 그대로 넘긴다(단건과 같은 술어). 장특 공제율의 연혁 축이기도 하다.
   */
  transferDate: Date,
  /**
   * §155의3①1호 「취득한 후 체결」 날짜 하한용 취득일 — 단건과 같은 술어(`qualifiesWinWinRental`)가 읽는다.
   * 겸용주택은 건물 취득일이 주택 부분 취득일이다(`transfer-tax-mixed-use-exemption.ts`와 같은 값).
   */
  acquisitionDate?: Date,
  /** 나중에 취득한 부수토지가 보유요건 미만(`laterLandExemptExcluded`) — 토지분은 12억 비과세·안분 없이 전액 과세. */
  laterLandExemptExcluded = false,
  /**
   * 토지를 건물보다 나중에 취득한 주택분 토지의 거주 연수(토지 보유기간 중 거주 — `resolveMixedLandHoldingResidence`). 미주입 = 자산 단위 거주 연수(종전).
   * 건물분·표2 대상 판정(`table2ResidenceYears`)에는 쓰지 않는다. `cap`은 직접 입력 상한 사실 — 공제율이 실제로 바뀔 때만 echo한다.
   */
  landResidence?: { years: number; applies?: boolean; cap?: { directMonths: number; cappedMonths: number; landHoldingMonths: number } },
  /**
   * 주택 부분 증축으로 늘어난 한도 내 주택부수토지(보유요건 미만 확정분 — 오케스트레이터가 판정). 그 몫은 안분 전에 떼어 전액 과세한다
   * (1단계 `applyHousingLandExclusions` ①′와 같은 처리 · Q-6 a). 장특 공제율은 토지분 종전 공제율 그대로다(Q-7 a).
   */
  extensionLand?: HouseExtensionLandArea,
  /**
   * SR1225-136 — 일부가 이미 주택이던 겸용에서 상가를 주택으로 바꾼 부분이 바꾼 날부터 보유요건에 못 미친다(부동산거래관리과-1405).
   * 그 몫(양도 때 주택 연면적 중 바꾼 면적의 비율)을 안분 전에 떼어 전액 과세하고, 공제는 취득일부터 표1이다. 12억원 판정 가액은 그대로 주택 전체다(추가 결정 5).
   * `surchargeLthdExcluded` — 바꾼 부분에만 다주택 중과가 걸렸다(사용자 결정 14 — 장특 배제 · `transfer-tax-mixed-use-usage-change-surcharge.ts`).
   */
  usageChangeCarve?: { changedArea: number; residentialFloorArea: number; surchargeLthdExcluded?: boolean },
): MixedUseHousingPart {
  // 주택분에 걸리는 §95② 배제 사유 합집합 — 아래 4개 calcLongTermRate 호출의 단일 소스.
  const housingLthdExcluded = isUnregistered || surchargeLthdExcluded;
  const housingAcq = housingAcqResult.estimatedAcq;
  /**
   * G-5: 주택(§89①3호) 축의 고가주택 기준금액 정본은 양도일 시점 함수
   * (`one-house/threshold.ts` `resolveHighValueHouseThreshold` — 6억/9억/12억)다.
   *
   * 겸용 경로만 리터럴을 남긴 이유: `calcMixedUseTransferTax`가 **2022-01-01 이전 양도를
   * 거부한다**(`data/mixed-use-split-era.ts` `isMixedUseSplitTransfer`). 12억 시행일이
   * 2021-12-08이므로 이 경로에 도달하는 양도일은 **항상 12억 시대**다 — 시점 함수로 바꿔도
   * 값이 달라지는 입력이 없다(뮤테이션 실측: 구별력 0).
   *
   * ⚠️ 그 게이트를 완화해 2022-01-01 이전 양도를 계산하게 되면 **이 상수를 시점 함수로
   *    바꿔야 한다** — 판정(`checkExemptionCore`)은 이미 시점 함수를 쓰므로, 그대로 두면
   *    「9억 초과로 판정해 놓고 12억으로 안분」이 되어 안분이 통째로 빠진다.
   */
  const HIGH_VALUE_THRESHOLD = 1_200_000_000;
  // ─── 🚨 Critical (이슈 8-A): 다주택자 1세대1주택 비과세 미적용 분기 ───
  // - isOneHouseExempt === false: 다주택자·요건 미충족 → 12억 비과세 미적용 (전액 과세)
  // - isOneHouseExempt === true (기본): 12억 이하 비과세 + 표2 거주공제 가능
  /**
   * §89①3호 고가주택 **안분 산식 분모**(영 §160①) — 공유지분 축은 「소득세법 시행령」 제156조 제1항.
   *
   * ①은 "1주택 및 이에 딸린 토지의 일부를 양도하거나 **일부가 타인 소유인 경우**"에
   * "양도하는 부분(**타인 소유부분을 포함한다**)"의 비율로 나눈 금액으로 12억을 판정하라고 한다
   * ⇒ 공유지분이어도 **물건 전체 기준**이다. §160① 괄호가 고가주택 산식에서 「주택 외의 부분은
   * 주택으로 보지 않는다」고 하므로 산식 분모는 그 전체 중 **주택분**이다.
   *
   * ⚠️ **판정** 분모는 다를 수 있다(L-10) — §156②가 「제154조제3항 **본문**에 따라 주택으로 보는
   *    부분」의 가액을 포함하라고 하므로 주택 연면적 > 주택 외 연면적이면 **건물 전체**로 판정한다
   *    (법규과-3154 — 주택분 12억 이하·전체 13.2억을 고가주택으로 봄). 호출부가 `highValueJudgmentBase`로 준다.
   *
   * 🔴 종전에는 이 분모가 `housingTransferPrice`(= **내 지분분**)뿐이라 지분 60%면 물건 전체
   *    20억까지 12억 이하로 판정돼 **전액 비과세**가 됐다(실측: 세액 153,322,963 → 17,983,739).
   *    일반 주택 경로는 `totalPropertyTransferPrice`로 이미 총 물건가를 분모로 쓰고 있었고
   *    (`transfer-tax-helpers.ts` `calcOneHouseProration`) 겸용만 빠져 있었다.
   *
   * 단독 소유면 `wholeHousingTransferPrice`가 없어 종전과 완전히 같은 값이다.
   */
  const highValueBase =
    apportionment.wholeHousingTransferPrice ?? apportionment.housingTransferPrice;
  const isExempt =
    isOneHouseExempt && (highValueJudgmentBase ?? highValueBase) <= HIGH_VALUE_THRESHOLD;

  // ── ① 비사업용토지 이전 (안분 전 양도차익에서 분리) ──
  const nonBizRatio = excessResult.nonBizRatio;
  const nonBusinessTransferredGain = Math.floor(gainSplit.landGain * nonBizRatio);
  const housingLandGainAfterNB = gainSplit.landGain - nonBusinessTransferredGain;

  // ── ② 12억 초과 비과세 안분 (비사업용 제외 주택부분 양도차익에만 적용) ──
  // §89 ① 3호 단서 — 비사업용토지는 1세대1주택 비과세 대상이 아니므로 비사업용 이전 후 잔여 양도차익에만 안분
  // 🚨 Critical: 다주택자(isOneHouseExempt === false)는 12억 안분이 아니라 전액 과세 (proratio = 1)
  let proratio: number;
  if (!isOneHouseExempt) {
    proratio = 1;  // 다주택자: 전액 과세
  } else if (isExempt) {
    proratio = 0;  // 1세대1주택자 + 12억 이하: 전액 비과세
  } else {
    // 1세대1주택자 + 12억 초과: 안분 과세. 분모는 물건 전체 주택분(지분분 아님 — 「12억 초과로 판정해
    // 놓고 지분분으로 안분」 금지). L-10: 전체로 고가 판정됐어도 주택분 ≤ 12억이면 (주택분 − 12억) ≤ 0
    // → 0(음수 양도차익은 산식상 의미가 없다 — 직접 선례 미확보, 법규과-3154 전제 「주택분 12억 이하 비과세」와 같은 결과).
    proratio =
      highValueBase > HIGH_VALUE_THRESHOLD ? (highValueBase - HIGH_VALUE_THRESHOLD) / highValueBase : 0;
  }

  // 분리취득 G-3과 같다 — 보유요건 미만인 나중 토지분은 비과세 대상이 아니므로 안분하지 않고 전액 과세하고, 12억 초과면 건물분만
  // 안분한다(분모는 그대로 주택분 전체 — `split-part-rate.anchor` A-12c). 장특은 토지 자신의 보유연수로 아래에서 그대로 계산한다(보유요건 미달이면 3년 미만이라 0).
  const landProratio = laterLandExemptExcluded ? 1 : proratio;
  /**
   * 고가주택(일부 비과세) + 배율 초과 — 기획재정부 재산세제과-915(2011.10.27.) 회신 방식(단일 주택 `applyHousingLandExclusions`와 **같은 함수**).
   * 기준면적 이내 토지분 = 전체 부수토지 양도차익의 12억 안분값 − 초과분 양도차익(음수면 0), 초과분은 안분 전 전액 과세(위 ①이 비사업용으로 이전).
   * 종전에는 초과분을 먼저 떼어낸 «나머지»만 다시 안분해 초과분이 이중으로 빠졌다. 12억 이하(전액 비과세)·비과세 아님(proratio 1)·나중 취득 토지(G-3)는
   * 이 산식이 닿지 않는다 — 값 불변.
   */
  /**
   * 파트 차손은 **과세분만** 남긴다(계획서 `transfer-split-part-loss-offset-p3.plan.md` §1 A안 — 일반 경로 P2 Q-1과 같은 규칙).
   * 비과세 아님 → 차손 전액 · 전액 비과세 → 0(비과세분 차손은 통산하지 않는다 — 상속증여세과-209) · 일부 비과세(12억 초과) → 양도차익과 같은
   * 비율로 안분한 차손(조심2016부0323 — 고가주택 차손은 기준금액 초과분만 통산). 차손 안분은 일반 엔진(`calculateProration`)과 같은 함수라
   * 함께 양도 파트 카드와 원 단위로 같다. 종전에는 주택 토지·건물 차손을 0으로 잘라, 같은 물건이 함께 양도면 통산되고 단독이면 버려졌다.
   */
  const prorateTaxable = (gain: number, ratio: number) => {
    if (gain >= 0) return Math.floor(gain * ratio);
    if (ratio === 1) return gain;
    if (ratio === 0) return 0;
    return calculateProration(gain, highValueBase - HIGH_VALUE_THRESHOLD, highValueBase) || 0;
  };
  const proratePart = (gain: number) => prorateTaxable(gain, proratio);
  const rulingApplies =
    nonBusinessTransferredGain !== 0 && isOneHouseExempt && !isExempt && !laterLandExemptExcluded;
  // 증축 증가분 — 한도 내 토지분 중 늘어난 면적의 몫을 떼어 전액 과세하고, «전체 부수토지»(회신 산식)에서도 뺀다. 없으면 0이라 종전과 같다.
  const extGain = extensionLand ? houseExtensionLandGain(housingLandGainAfterNB, extensionLand) : 0;
  // SR1225-136 — 바꾼 부분 몫(면적 비율 · 마이크로㎡ 정수). 없으면 0이라 종전과 같다.
  const changedShare = (gain: number) =>
    usageChangeCarve ? safeMultiplyThenDivide(gain, toAreaMicro(usageChangeCarve.changedArea), toAreaMicro(usageChangeCarve.residentialFloorArea)) : 0;
  const changedLandGain = changedShare(housingLandGainAfterNB - extGain);
  const changedBuildingGain = changedShare(gainSplit.buildingGain);
  const wholeLandGain = housingLandGainAfterNB - extGain - changedLandGain + nonBusinessTransferredGain;
  const originalLandTaxable =
    extGain +
    (rulingApplies
      ? highValueExcessLandTaxableGain({ landGain: wholeLandGain, excessGain: nonBusinessTransferredGain, prorate: proratePart })
      : prorateTaxable(housingLandGainAfterNB - extGain - changedLandGain, landProratio));
  const originalBuildingTaxable = prorateTaxable(gainSplit.buildingGain - changedBuildingGain, proratio);
  const proratedLandGain = originalLandTaxable + changedLandGain;
  const proratedBuildingGain = originalBuildingTaxable + changedBuildingGain;
  const proratedTaxableGain = proratedLandGain + proratedBuildingGain;

  // ── ③ 장기보유특별공제 (안분 후 과세대상 양도차익에 표율 적용) ──
  // 🚨 Critical: 다주택자는 거주 2년+ 이어도 표1 적용 (1세대1주택 거주공제 미적용)
  // 표2 게이트는 통산(table2ResidenceYears), 거주분 공제율은 실거주(residenceYears) — §154⑧3호 / 2021-202.
  /**
   * ✅ **§155의3(상생임대) 거주요건 면제 — P5-c에서 닫았다.**
   *
   * 종전에는 `table2ResidenceYears >= 2`를 **손으로** 비교해, 상생임대주택인데도 거주 2년이
   * 안 되면 표1로 떨어뜨렸다(과다과세). P3가 이 줄을 미룬 이유는 「§155의3의 **입력 경로 자체가
   * 없어** 필드만 늘리면 도달하지 않는 배선이 생긴다」였는데, P5-a(판정 메뉴 → 계산기 전달)와
   * P5-b-2(판정 불러오기)가 그 경로를 만들어 **전제가 뒤집혔다**.
   *
   * 🔑 술어는 단건과 **같은 것 하나**다. 여기서 `qualifiesWinWinRental`을 다시 쓰면 요건 5개가
   *    두 벌이 되어 한쪽만 개정 반영되는 상태가 생긴다.
   * 🔑 **표시 문구도 같은 술어를 쓴다**(`transfer-tax-mixed-use-steps.ts`) — 게이트만 고치면
   *    「공제율은 표2인데 문구는 표1」 드리프트가 난다
   *    (`feedback_enumerate_all_write_sites_before_fixing`).
   */
  const useTable2 =
    isOneHouseExempt &&
    meetsTable2ResidenceRequirement({ winWinRentalHouse, transferDate, acquisitionDate }, table2ResidenceYears);
  const longTermDeductionTable: 1 | 2 = useTable2 ? 2 : 1;

  // 토지분 — 기본통칙 95-0…1: 1세대1주택(표2 대상) 부수토지가 **주택(건물)보다 보유기간이 오래된** 경우의 장특은
  //   표1(토지 전체 보유기간)과 표2(주택 부수토지로서의 보유기간 = 건물 보유연수) 중 **큰 공제율**이다.
  //   종전에는 토지 자신의 보유연수로 표2를 매겼다(토지 34년·건물 7년·거주 7년이면 68% — 통칙으로는 56%).
  //   게이트·leaf는 일반 분리취득 경로(`transfer-tax-lthd.ts` split 분기)와 같다. 배제(미등기·§104⑦)는 leaf가 모르므로 먼저 거른다.
  const landResidenceYears = landResidence?.years ?? residenceYears;
  const landOwnYearsRate = calcLongTermRate(
    gainSplit.landHoldingYears,
    landResidenceYears,
    useTable2,
    housingLthdExcluded,
    transferDate,
    "house",
  );
  const appurtenant =
    !housingLthdExcluded && useTable2 && gainSplit.landHoldingYears > gainSplit.buildingHoldingYears
      ? resolveAppurtenantLandLthdRate({
          landHoldingYears: gainSplit.landHoldingYears,
          houseHoldingYears: gainSplit.buildingHoldingYears,
          residenceYears: landResidenceYears,
          useTable2,
          transferDate,
        })
      : undefined;
  const landDedRate = appurtenant ? appurtenant.rate : landOwnYearsRate;
  const buildingDedRate = calcLongTermRate(
    gainSplit.buildingHoldingYears,
    residenceYears,
    useTable2,
    housingLthdExcluded,
    transferDate,
    "house",
  );

  // SR1225-136 — 바꾼 부분은 1세대1주택 비과세 대상이 아니라 표1(취득일부터 · Q-54 (4)) · 바꾼 부분에만 중과가 걸리면 배제(사용자 결정 14)
  const changedLthdExcluded = housingLthdExcluded || usageChangeCarve?.surchargeLthdExcluded === true;
  const changedLandRate = calcLongTermRate(gainSplit.landHoldingYears, residenceYears, false, changedLthdExcluded, transferDate, "house");
  const changedBuildingRate = calcLongTermRate(gainSplit.buildingHoldingYears, residenceYears, false, changedLthdExcluded, transferDate, "house");
  const changedLandDeduction = changedLandGain > 0 ? applyFairMarketRatio(changedLandGain, changedLandRate) : 0;
  const changedBuildingDeduction = changedBuildingGain > 0 ? applyFairMarketRatio(changedBuildingGain, changedBuildingRate) : 0;
  const originalLandDeduction = applyFairMarketRatio(Math.max(originalLandTaxable, 0), landDedRate);
  const originalBuildingDeduction = applyFairMarketRatio(Math.max(originalBuildingTaxable, 0), buildingDedRate);
  const landDeductionAmount = originalLandDeduction + changedLandDeduction;
  const buildingDeductionAmount = originalBuildingDeduction + changedBuildingDeduction;
  const longTermDeductionAmount = landDeductionAmount + buildingDeductionAmount;

  // 단일 공제율은 "혼합" — 대표값을 건물 기준으로 표시 (UI용)
  const longTermDeductionRate = buildingDedRate;

  // echo — 파트별(토지·건물) 과세 양도차익·공제율·공제액·보유/거주 기간분(표시 전용·세액 불변). 합계 보유/거주분 = 파트 합.
  //   계산은 inheritance leaf에 위임(800줄 정책). 신고서 토지·건물 열이 `partLthd`를 그대로 읽는다.
  const lthdEcho = buildHousingLthdEcho({
    proratedLandGain,
    proratedBuildingGain,
    landDedRate,
    buildingDedRate,
    // 통칙 95-0…1 — 표1이 이기면 전부 보유분(거주분 없음), 표2가 이기면 보유분은 **건물 보유연수** 기준이다(일반 경로와 같은 규칙).
    landHoldingRate: appurtenant
      ? appurtenant.table1Applied
        ? appurtenant.rate
        : appurtenant.holdingRate
      : calcLongTermHoldingPart(gainSplit.landHoldingYears, landResidenceYears, useTable2, housingLthdExcluded, transferDate, "house"),
    buildingHoldingRate: calcLongTermHoldingPart(gainSplit.buildingHoldingYears, residenceYears, useTable2, housingLthdExcluded, transferDate, "house"),
    // 보유 · 거주 기간분은 당초 주택분 공제로만 나누고, 바꾼 부분(표1 — 전부 보유분)은 보유분에 더한다(D2-V9)
    landDeductionAmount: originalLandDeduction,
    buildingDeductionAmount: originalBuildingDeduction,
    landChangedDeduction: changedLandDeduction,
    buildingChangedDeduction: changedBuildingDeduction,
    landHoldingYears: gainSplit.landHoldingYears,
    buildingHoldingYears: gainSplit.buildingHoldingYears,
    residenceYears,
    landResidenceYears,
  });

  // ── ④ 양도소득금액 — 음수(차손)도 그대로 둔다. 합산 단계(`buildTotalTax`)가 §167의2①로 다른 파트에서 공제한다. ──
  const incomeAmount = proratedTaxableGain - longTermDeductionAmount;

  return {
    estimatedAcquisitionPrice: housingAcq,
    acqHousingStandardPrice: housingAcqResult.acqHousingStandardPrice,
    phdEstimatedAcqHousingPrice: housingAcqResult.phdAcqHousingPrice,
    phdResult: housingAcqResult.phdResult,
    inheritedAcquisitionDetail: housingAcqResult.inheritedAcquisitionDetail,
    transferGain: gainSplit.totalGain,
    landTransferGain: gainSplit.landGain,
    buildingTransferGain: gainSplit.buildingGain,
    landTransferPrice: gainSplit.landTransferPrice,
    landAcqPrice: gainSplit.landAcqPrice,
    landAppraisalDed: gainSplit.landAppraisalDed,
    landStdPriceAtAcq: gainSplit.landStdPriceAtAcq,
    buildingTransferPrice: gainSplit.buildingTransferPrice,
    buildingAcqPrice: gainSplit.buildingAcqPrice,
    buildingAppraisalDed: gainSplit.buildingAppraisalDed,
    buildingStdPriceAtAcq: gainSplit.buildingStdPriceAtAcq,
    ...(gainSplit.housingStdSplit ? { housingStdSplit: gainSplit.housingStdSplit } : {}),
    isExempt,
    ...(laterLandExemptExcluded ? { laterLandExemptExcluded: true as const } : {}),
    ...(extensionLand ? { extensionLandPart: { addedArea: extensionLand.addedArea, withinLimitArea: extensionLand.withinLimitArea, gain: extGain } } : {}),
    ...(usageChangeCarve
      ? {
          usageChangePart: {
            changedArea: usageChangeCarve.changedArea,
            residentialFloorArea: usageChangeCarve.residentialFloorArea,
            landGain: changedLandGain,
            buildingGain: changedBuildingGain,
            landRate: changedLandRate,
            buildingRate: changedBuildingRate,
            landDeduction: changedLandDeduction,
            buildingDeduction: changedBuildingDeduction,
            ...(usageChangeCarve.surchargeLthdExcluded ? { surchargeLthdExcluded: true as const } : {}),
          },
        }
      : {}),
    // 재산세제과-915 회신 방식 echo — 결과 화면·신고서가 산식을 다시 만들지 않고 이 값을 읽는다(세액 불변).
    ...(rulingApplies
      ? {
          highValueExcessRuling: {
            wholeLandGain,
            wholeLandProrated: proratePart(wholeLandGain),
            landTaxableGain: proratedLandGain,
            buildingTaxableGain: proratedBuildingGain,
            landLongTermDeduction: landDeductionAmount,
            buildingLongTermDeduction: buildingDeductionAmount,
          },
        }
      : {}),
    proratedTaxableGain,
    highValueBase,
    ...(highValueJudgmentBase !== undefined ? { highValueJudgmentBase } : {}),
    longTermDeductionTable,
    longTermDeductionRate,
    longTermDeductionAmount,
    ...lthdEcho,
    // 토지 나중 취득 — 직접 입력 상한이 토지 공제율을 실제로 바꿨을 때만(연수가 같으면 알리지 않는다).
    ...(landResidence?.cap && landOwnYearsRate !== calcLongTermRate(gainSplit.landHoldingYears, residenceYears, useTable2, housingLthdExcluded, transferDate, "house")
      ? { landHoldingResidenceCap: landResidence.cap }
      : {}),
    // 역방향 표시 게이트 — 토지 거주 연수가 공제율에 쓰였는가(분리취득 `holdingResidenceRateUsed`와 같은 leaf)
    ...(landResidence?.applies
      ? { landHoldingResidenceRateUsed: landResidenceCountsInRate({ useTable2, transferDate, appurtenantTable1Applied: appurtenant?.table1Applied }) }
      : {}),
    // 통칙 95-0…1 적용 echo(표시 전용) — 일반 경로 `SplitPartResult.appurtenantLthd`와 같은 형태다.
    ...(appurtenant
      ? {
          appurtenantLthd: {
            houseHoldingYears: gainSplit.buildingHoldingYears,
            table1Rate: appurtenant.table1Rate,
            table2Rate: appurtenant.table2Rate,
            table1Applied: appurtenant.table1Applied,
            changedFromOwnYears: appurtenant.rate !== landOwnYearsRate,
            basis: resolveAppurtenantLthdNoticeBasis(transferDate),
          },
        }
      : {}),
    incomeAmount,
    nonBusinessTransferRatio: nonBizRatio,
    nonBusinessTransferredGain,
  };
}

/** 상가부분 조립 */
export function buildCommercialPart(
  gainSplit: CommercialGainSplit,
  transferDate: Date,
  /** §95② 미등기양도자산 장기보유특별공제 배제. */
  isUnregistered = false,
): MixedUseCommercialPart {
  const holdingYears = Math.max(gainSplit.landHoldingYears, gainSplit.buildingHoldingYears);
  const landDedRate = calcLongTermRate(gainSplit.landHoldingYears, 0, false, isUnregistered, transferDate, "non_house");
  const buildingDedRate = calcLongTermRate(gainSplit.buildingHoldingYears, 0, false, isUnregistered, transferDate, "non_house");

  const landDeductionAmount = applyFairMarketRatio(Math.max(gainSplit.landGain, 0), landDedRate);
  const buildingDeductionAmount = applyFairMarketRatio(Math.max(gainSplit.buildingGain, 0), buildingDedRate);
  const longTermDeductionAmount = landDeductionAmount + buildingDeductionAmount;

  const longTermDeductionRate = calcLongTermRate(holdingYears, 0, false, isUnregistered, transferDate, "non_house");

  return {
    estimatedAcquisitionPrice: gainSplit.estimatedAcqPrice,
    inheritedAcquisitionDetail: gainSplit.inheritedAcquisitionDetail,
    transferGain: gainSplit.totalGain,
    // 파트별 양도소득금액 — §104①2·3호 단기세율은 토지·건물 각각의 보유기간으로 갈린다.
    // 장특이 이미 파트별(landDedRate·buildingDedRate)이므로 같은 축으로 노출한다(재도출 금지).
    // 차손 파트는 음수 그대로 — 합산 단계가 §167의2①로 통산한다(계획서 p3 §1). 종전 0 절사는 상가 합계 차손을 버리고,
    //   파트 합 ≠ 자산 소득금액이 되어 §104⑤ 2호 비교를 통째로 건너뛰게 했다(a5 과소과세).
    landIncomeAmount: gainSplit.landGain - landDeductionAmount,
    buildingIncomeAmount: gainSplit.buildingGain - buildingDeductionAmount,
    // 파트별 장특 echo(표시 전용) — 표1이라 거주분 0. 신고서 상가 토지·건물 열이 그대로 읽는다.
    partLthd: {
      land: mixedPartLthdEcho(gainSplit.landGain, landDedRate, landDedRate, landDeductionAmount, gainSplit.landHoldingYears),
      building: mixedPartLthdEcho(
        gainSplit.buildingGain,
        buildingDedRate,
        buildingDedRate,
        buildingDeductionAmount,
        gainSplit.buildingHoldingYears,
      ),
    },
    landTransferGain: gainSplit.landGain,
    buildingTransferGain: gainSplit.buildingGain,
    landTransferPrice: gainSplit.landTransferPrice,
    landAcqPrice: gainSplit.landAcqPrice,
    landAppraisalDed: gainSplit.landAppraisalDed,
    landStdPriceAtAcq: gainSplit.landStdPriceAtAcq,
    buildingTransferPrice: gainSplit.buildingTransferPrice,
    buildingAcqPrice: gainSplit.buildingAcqPrice,
    buildingAppraisalDed: gainSplit.buildingAppraisalDed,
    buildingStdPriceAtAcq: gainSplit.buildingStdPriceAtAcq,
    longTermDeductionRate,
    longTermDeductionAmount,
    holdingYears,
    incomeAmount: gainSplit.totalGain - longTermDeductionAmount,
    acqStandardSource: gainSplit.acqStandardSource,
    acqStandardTotal: gainSplit.acqStandardLand + gainSplit.acqStandardBuilding,
    acqStandardLand: gainSplit.acqStandardLand,
    acqStandardBuilding: gainSplit.acqStandardBuilding,
  };
}

/**
 * OH-17 — 「소득세법 시행령」 §154③ **본문**: 주택 연면적이 주택 외 연면적보다 크면 건물 전부를 주택으로
 * 본다. 부수토지 면적 비례 안분(§154④)은 **단서** 전용이므로 본문이면 토지 전부가 주택 부수토지이고,
 * 배율 한도(§154⑦)는 **건물 전체 정착면적** × 배율이다. 배율은 단서 경로와 같은 값을 받는다.
 */
export function calcWholeBuildingExcessLand(
  asset: MixedUseAssetInput,
  multiplier: ExcessLandResult["multiplier"],
): ExcessLandResult {
  const { excess: excessArea, ratio: nonBizRatio } = judgeAreaLimit(
    asset.totalLandArea,
    areaTimes(asset.buildingFootprintArea, multiplier),
  );
  return { multiplier, excessArea, nonBizRatio };
}

/**
 * OH-17 — §154③ 본문으로 주택이 된 「상가」 부분: 1세대1주택 비과세(전체 12억 이하)가 미치므로
 * 양도소득금액은 0이다. 토지분 중 배율 초과 비율만큼은 비과세 대상이 아니라 비사업용 토지로 옮긴다
 * (`nonBusinessTransferredGain` — 주택 부분 ①과 같은 절사 규약). 양도차익·가액 echo는 그대로 둔다(산식 표시).
 */
export function exemptCommercialPartAsHouse(
  part: MixedUseCommercialPart,
  nonBizRatio: number,
  /**
   * 나중에 취득한 부수토지가 보유·거주요건 미만(`laterLandExemptExcluded`) — 주택으로 본 상가 부분의 **토지분**도 비과세 대상이 아니다.
   * 배율 초과 몫을 뺀 토지 양도차익을 과세하고, 장특은 상가 토지 파트의 종전 공제율이다(보유요건 미달이면 3년 미만이라 0). 세율은 상가 토지 파트 그대로다 —
   * §154③은 「법 제89조제1항제3호를 적용할 때」 주택으로 보는 규정이다.
   */
  laterLandExemptExcluded = false,
  /**
   * 주택 부분 증축으로 늘어난 한도 내 주택부수토지(Q-11 a) — 상가 부분 토지 중 그 몫(배율 초과 몫을 뺀 토지분 × 늘어난 면적 ÷ 한도 내 면적)은
   * 비과세 대상이 아니라 과세하고, 장기보유특별공제는 그 상가 토지분의 종전 공제율이다(Q-7 a — 기산 해석례 미확인).
   */
  extensionLand?: HouseExtensionLandArea,
  /**
   * OH-17 · 1동(「지방세법」 §106②1호) — 한도 초과 몫을 비사업용 토지로 보내지 않고 **상가 토지분으로 과세**한다(비과세 한도 밖 · 비사업용 아님 · 장특은 상가 토지 종전 공제율).
   * `nonBusinessTransferredGain`은 0을 돌려주고 몫은 `part.limitExcessTaxableLandGain`에 싣는다. 증축 몫·나중 취득 토지분의 «배율 초과 몫을 뺀 토지분» 기준은 그대로다.
   */
  excessAsOrdinary = false,
  /**
   * OH-17 · 1동에서 상가 부수토지 기준면적(「지방세법 시행령」 §101①2호·②) 초과 비율 — 한도 초과 몫 중 이 비율과 겹치는 몫(작은 쪽 비율)만 비사업용 토지로 보내고
   * 나머지만 일반 과세한다(계획서 Q-C ⓐ — 비과세 몫을 기준면적 안쪽에 먼저 둔다). 미판정이면 생략(종전: 한도 초과 몫 전부 일반 과세).
   */
  siteNblRatio?: number,
): { part: MixedUseCommercialPart; nonBusinessTransferredGain: number } {
  // 토지 차손이면 배율 초과 몫도 차손이다 — 주택 부분 ①(`buildHousingPart`)과 같이 부호 그대로 옮긴다(비사업용 토지는 비과세 대상이 아니라
  //   과세분 차손 — 계획서 p3 §1). 비과세인 나머지 토지분 차손은 통산하지 않는다(0 — 상속증여세과-209). G-3이면 나머지 토지분도 비과세 대상이
  //   아니라 차손 그대로 둔다.
  const excessGain = Math.floor(part.landTransferGain * nonBizRatio);
  // OH-17 · 1동 — 한도 초과 몫 중 기준면적도 넘는 몫(두 비율 중 작은 쪽 · 같은 절사 규약)만 비사업용. 한도 초과 몫 전체(`excessGain`)는 그대로라 비과세 몫·증축 몫 기준이 바뀌지 않는다.
  const siteNblGain = excessAsOrdinary && siteNblRatio !== undefined ? Math.floor(part.landTransferGain * Math.min(nonBizRatio, siteNblRatio)) : 0;
  const nonBusinessTransferredGain = excessAsOrdinary ? siteNblGain : excessGain;
  const extGain = !laterLandExemptExcluded && extensionLand ? houseExtensionLandGain(part.landTransferGain - excessGain, extensionLand) : 0;
  // 1동 — 한도 초과 몫은 상가 토지분으로 과세(장특 = 상가 토지 종전 공제율). 비사업용으로 옮기는 경로는 0.
  const ordinaryExcess = excessAsOrdinary ? excessGain - siteNblGain : 0;
  const landRate = part.partLthd?.land.longTermRate ?? 0;
  // 나중 취득 토지 제외분 — 한도 내 토지분 전액 과세 · 장특은 상가 토지 종전 공제율.
  const excludedLandGain = laterLandExemptExcluded ? part.landTransferGain - excessGain : 0;
  const extRate = extGain > 0 || ordinaryExcess > 0 || excludedLandGain > 0 ? landRate : 0;
  const excludedDeduction = applyFairMarketRatio(Math.max(excludedLandGain, 0), extRate);
  const extDeduction = applyFairMarketRatio(Math.max(extGain, 0), extRate);
  const ordinaryDeduction = applyFairMarketRatio(Math.max(ordinaryExcess, 0), extRate);
  const landIncomeAmount =
    (laterLandExemptExcluded ? excludedLandGain - excludedDeduction : extGain - extDeduction) + (ordinaryExcess - ordinaryDeduction);
  return {
    part: {
      ...part,
      landIncomeAmount,
      buildingIncomeAmount: 0,
      longTermDeductionRate: extRate,
      longTermDeductionAmount: extDeduction + ordinaryDeduction + excludedDeduction,
      ...(extensionLand && !laterLandExemptExcluded ? { extensionLandGain: extGain } : {}),
      ...(excessAsOrdinary && ordinaryExcess !== 0 ? { limitExcessTaxableLandGain: ordinaryExcess } : {}),
      // 과세분이 토지분뿐이면 보유 3년 미만(0%)이어도 토지 보유연수를 싣는다 — 명세서가 비과세인 건물 보유연수를 말하지 않게.
      ...((laterLandExemptExcluded || extGain > 0 || ordinaryExcess > 0) && part.partLthd ? { taxedLandHoldingYears: part.partLthd.land.holdingYears } : {}),
      // 위 스프레드가 실어 온 상가 파트 장특 echo(파트 안분 전 값)는 더 이상 사실이 아니다 — 남기지 않는다. 신고서는 이 경우 자체 분기를 쓴다.
      partLthd: undefined,
      incomeAmount: landIncomeAmount,
      deemedHouseBy154_3Main: true,
    },
    nonBusinessTransferredGain,
  };
}

// buildNonBusinessPart / buildTotalTax 는 transfer-tax-mixed-use-totals.ts 로 분리.
export { buildNonBusinessPart, buildTotalTax } from "./transfer-tax-mixed-use-totals";
