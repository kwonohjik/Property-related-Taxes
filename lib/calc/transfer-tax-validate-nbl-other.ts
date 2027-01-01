/**
 * 비사업용 토지 — 기타토지(§168의11) 정밀판정 입력 검증 (⑧)
 *
 * transfer-tax-validate-asset.ts에서 분리(800줄 정책). 자동 안분 fallback 금지·엔진 클램프 금지 원칙 준수.
 * - §168의11① 호별 면적기준 인자 필수
 * - §168의11⑤ 연접 다필지 (nblOtherUseParcels ON 시 필지·면적·취득일 필수, 건축물 필지는 바닥면적 필수)
 * - §168의11⑥ 복합용도 건축물 안분 (mode 선택 시 분자·분모 필수·분자≤분모)
 */
import { parseDecimal } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { getZoneAreaMultiplier } from "@/lib/tax-engine/local-tax-zone-multiplier";
import { resortAreaIssue } from "@/lib/tax-engine/non-business-land/resort-area-issue";
import { hoRequiredInputIssue } from "@/lib/tax-engine/non-business-land/other-land-ho-meta";
import { effectiveOtherHasBuildingOf } from "./nbl-other-state-history-scope";
import { nblOtherUnapprovedBuildingOn } from "./nbl-other-state-history-scope";
import { demolishedTailInputIssueOf } from "./nbl-demolished-tail-scope";
import { validateNblStateHistory } from "./transfer-tax-validate-nbl-state-history";
import { validateNblVacantLotHousehold } from "./transfer-tax-validate-nbl-vacant-lot";
import type { StateHistoryValidateCtx } from "./transfer-tax-validate-nbl-state-history";
import { fieldError, type IssueField } from "./transfer-tax-validate-field";

/** 기타토지(other_land) 정밀판정 입력 검증. 첫 오류 메시지 또는 null. */
export function validateNblOtherLand(asset: AssetForm, label: string, stateHistory?: StateHistoryValidateCtx): string | null {
  if (asset.nblLandType !== "other_land") return null;

  /**
   * NBL-STATE-HISTORY-U1 — 소유기간 중 건축물 이력(질문 · 사건 행). **지목 게이트 직후 = 재산세 과세 분류 검사보다 앞**에 둔다 — 질문이 섹션 맨 위라 첫 오류도 화면 순서와 같아야 한다.
   * 게이트·규칙은 ⑤ 렌더·④ 전송과 같은 술어, ⑫와 같은 leaf(`stateEventSequenceIssue`)다.
   */
  const stateHistoryErr = validateNblStateHistory(asset, label, stateHistory);
  if (stateHistoryErr) return stateHistoryErr;

  /**
   * §168의11 재산세 과세 분류 — 미선택 차단 (A1-01, 2026-09-02 코드리뷰).
   *
   * 서버 매퍼(`form-mapper-helpers.ts`의 `buildOtherLand`)는 미선택을 `|| "comprehensive"`로
   * 접는다. 그 폴백 자체는 필요하지만(제거하면 `""`가 `!== "comprehensive"`로 흘러 반대 방향
   * 오류가 난다), ⑧에 검증이 없어 **「미선택」이 「종합합산 선언」과 동일하게 취급**됐다.
   * 종합합산은 §104의3①4호 비사업용 판정을 그대로 트리거하므로 조용히 +10%p가 붙는다
   * (실측 총부담세액 282,711,000 → 359,436,000, 76,725,000원 과다).
   * 자동 fallback 금지 원칙에 따라 계산 전에 명시 선택을 요구한다.
   */
  if (!asset.nblOtherPropertyTaxType)
    return fieldError("nblOtherPropertyTaxType", `${label}: 기타토지 — 재산세 과세 분류(종합합산·별도합산·분리과세·비과세)를 선택하세요. 미선택 시 종합합산으로 간주되어 비사업용 중과가 적용됩니다.`);

  /**
   * NBL2611-V1-A (Q-1) — 재산세 분류 «근거»는 **미선택을 막지 않는다**(엔진이 종합합산 + 확인 필요로 접는다 — 리뷰 Q-1 (나) 기각).
   * 다만 «철거ㆍ멸실» 근거를 골랐다면 한시 지위·면적 범위를 계산할 사실이 필요하다 — 자동 안분 fallback 금지. 순서(= 화면 순서): 철거ㆍ멸실일 → 종전 바닥면적 → 배율표에 있는 용도지역.
   * E3-⑤ E3f-1b — 철거ㆍ멸실일은 **이력 철거 행이 날짜를 대지 않을 때만** 요구하고, 종전 바닥면적·용도지역은 **엔진이 읽는 시행본**(양도일 직전 과세기준일 ≥ 2024.6.1.)에서만 요구한다
   * (종전에는 모든 양도일에 바닥면적을 요구해 «엔진이 읽지 않는 칸을 요구하는» 막다른 길이었다). 같은 함수(`demolishedInputIssue`)를 ⑫(`refineNonBusinessLandRaw`)가 쓴다 — 호출 순서: `validateNblStateHistory`(위) → 이 검사.
   */
  const demolished = demolishedTailInputIssueOf(asset, stateHistory?.transferDate);
  if (demolished) {
    const msg = `${label}: 기타토지 — ${demolished.message}`;
    if (demolished.part === "demolishedOn") return fieldError("nblOtherDemolishedOn", msg);
    return fieldError(demolished.part === "floorArea" ? "nblOtherDemolishedFloorArea" : "nblZoneType", msg);
  }

  /**
   * §101①2호 건물 부수토지 — **건축물이 있으면 바닥면적 필수** (R06).
   *
   * 🔴 종전에는 어느 층에도 요구가 없었고, ⑤ hint가 「건물 시가표준액이 토지의 2% 미만이면…」
   *    이라며 **2% 케이스만** 설명해 정상 건물(2% 이상) 보유자는 칸을 비워 뒀다. 그런데 엔진
   *    Step 0.6(`other-land.ts:165-172`)은 `buildingFloorArea > 0`일 때만 §101①2호 **배율
   *    한도**를 판정하므로, 미입력이면 한도 초과 부속토지가 **사업용으로 남는다**(세액 과소).
   *    「미입력은 검증 오류로 차단」 원칙(루트 CLAUDE.md)대로 여기서 막는다.
   */
  if (
    effectiveOtherHasBuildingOf(asset) &&
    !nblOtherUnapprovedBuildingOn(asset) && // §101① 단서 — 배율·2%를 읽지 않는다(⑤가 칸을 숨긴다)
    (!asset.nblOtherBuildingFloorArea || parseDecimal(asset.nblOtherBuildingFloorArea) <= 0)
  )
    return fieldError("nblOtherBuildingFloorArea", `${label}: 기타토지 — 건축물 바닥면적(㎡)을 입력하세요. 부속토지 배율 한도(지방세법 시행령 제101조 제1항 제2호) 판정에 쓰이며, 미입력 시 한도 초과분이 사업용으로 남습니다.`);

  // §168의11① 호별 면적기준 — 면적인자 요구 호 선택 시 해당 면적인자 필수 (자동 안분 fallback 금지)
  const bt = asset.nblOtherRelatedBusinessType;
  // NBL2611-V7-S — 단순 필수 입력(2호 가·나목 면적 · 3호 조성 완료일 · 4호 수용정원 · 7호 최대면적)은 호 메타 표 하나에서 읽는다(⑫ refine과 같은 표·같은 문구).
  const hoIssue = hoRequiredInputIssue(bt, (f) => (asset as unknown as Record<string, string | undefined>)[f], parseDecimal);
  if (hoIssue) return fieldError(hoIssue.field as IssueField, `${label}: ${hoIssue.message}`);
  // NBL-STATE-HISTORY-E3-④ — 13호 «세대 주택 소유 기간» 질문·행(HH-1~3). 게이트는 ⑤·④와 같은 술어(엔진 `vacantLotHousePeriodsRead` — 엔진이 행을 읽을 때만 요구한다). 화면 순서: 이력 → 호 → 행.
  const vacantLotErr = validateNblVacantLotHousehold(asset, label, { transferDate: stateHistory?.transferDate, skip: stateHistory?.skip });
  if (vacantLotErr) return vacantLotErr;
  // F2 Phase B(B-3) — resort: 6호 휴양 3요소 중 하나 또는 기준면적 직접입력
  if (bt === "resort") {
    const has3Element =
      (!!asset.nblOtherResortOutdoorArea && parseDecimal(asset.nblOtherResortOutdoorArea) > 0) ||
      (!!asset.nblOtherResortParkingStdArea && parseDecimal(asset.nblOtherResortParkingStdArea) > 0) ||
      (!!asset.nblOtherResortParkingActualArea && parseDecimal(asset.nblOtherResortParkingActualArea) > 0) ||
      (!!asset.nblOtherResortBuildingArea && parseDecimal(asset.nblOtherResortBuildingArea) > 0) ||
      (!!asset.nblOtherResortBuildingFloorArea && parseDecimal(asset.nblOtherResortBuildingFloorArea) > 0);
    const hasDirect = !!asset.nblOtherStandardAreaLimit && parseDecimal(asset.nblOtherStandardAreaLimit) > 0;
    if (!has3Element && !hasDirect)
      // 3요소 칸이 먼저 보이고, 직접입력 칸은 3요소 중 하나라도 채워야 열린다(OtherLandDetailSection) — 첫 요소 칸으로
      return fieldError("nblOtherResortOutdoorArea", `${label}: 휴양시설 — 옥외방목장·부설주차장·건축물 부속토지 중 하나 또는 기준면적(㎡)을 입력하세요. (§83의4⑫)`);
    // NBL2611-V9-DM09 — 2·3호는 «상한 이내 실제 면적»이다. 상한만 있고 실제 면적이 없으면 상한이 면적으로 읽히므로 막는다(엔진·⑫와 같은 술어).
    const issue = resortAreaIssue({
      parkingStd: parseDecimal(asset.nblOtherResortParkingStdArea),
      parkingActual: parseDecimal(asset.nblOtherResortParkingActualArea),
      buildingFloor: parseDecimal(asset.nblOtherResortBuildingFloorArea),
      buildingActual: parseDecimal(asset.nblOtherResortBuildingArea),
      zoneMapped: !!getZoneAreaMultiplier(asset.nblZoneType),
    });
    if (issue) {
      const field = { parkingActual: "nblOtherResortParkingActualArea", parkingStd: "nblOtherResortParkingStdArea", buildingActual: "nblOtherResortBuildingArea" } as const;
      return fieldError(field[issue.part], `${label}: ${issue.message}`);
    }
  }
  // F2 Phase B — sports 유형별: employee→종업원수·보유시설 / workplace·business→종목 OR 직접입력
  if (bt === "sports") {
    const cat = asset.nblOtherSportsCategory || "workplace";
    const hasDirect = !!asset.nblOtherStandardAreaLimit && parseDecimal(asset.nblOtherStandardAreaLimit) > 0;
    if (cat === "employee") {
      const hasEmployee =
        !!asset.nblOtherEmployeeCount &&
        parseDecimal(asset.nblOtherEmployeeCount) > 0 &&
        (asset.nblOtherEmployeeFacilityKinds?.length ?? 0) > 0;
      if (!hasEmployee && !hasDirect)
        // 종업원 수가 비었으면 그 칸, 시설 선택만 비었으면(시설 토글엔 앵커가 없다) 열려 있는 직접입력 칸으로
        return fieldError(asset.nblOtherEmployeeCount ? "nblOtherStandardAreaLimit" : "nblOtherEmployeeCount", `${label}: 종업원 체육시설 — 종업원 수와 보유 시설을 선택하거나 기준면적(㎡)을 직접 입력하세요. (별표5)`);
    } else if (!asset.nblOtherSportsFacilityType && !hasDirect) {
      return fieldError("nblOtherSportsFacilityType", `${label}: 체육시설 — 종목을 선택하거나 기준면적(㎡)을 직접 입력하세요. (별표3·4)`);
    }
  }
  // F2 Phase A — reserve_forces: 부대편성인원+시설 선택(별표6 자동) 또는 기준면적 직접입력 중 하나 필수
  if (bt === "reserve_forces" && !(asset.nblOtherReserveUnitSize && (asset.nblOtherReserveFacilities?.length ?? 0) > 0) && (!asset.nblOtherStandardAreaLimit || parseDecimal(asset.nblOtherStandardAreaLimit) <= 0))
    return fieldError("nblOtherReserveUnitSize", `${label}: 예비군훈련장 — 부대편성인원·시설을 선택하거나 기준면적(㎡)을 직접 입력하세요. (별표6)`);

  // §168의11⑤ 연접 다필지 — ON 시 필지 1건↑·각 필지 면적·취득일 필수, 건축물 필지는 바닥면적 필수 (자동 fallback 금지)
  if (asset.nblOtherUseParcels) {
    const parcels = asset.nblOtherParcels ?? [];
    if (parcels.length === 0)
      return fieldError("nblOtherParcels", `${label}: 연접 다필지 입력을 켰습니다. 필지를 1개 이상 추가하세요. (§168의11⑤)`);
    for (let i = 0; i < parcels.length; i++) {
      const p = parcels[i];
      if (!p.landArea || parseDecimal(p.landArea) <= 0)
        return fieldError(`nblOtherParcels.${i}.landArea`, `${label}: 연접 다필지 — 필지 ${i + 1}의 면적(㎡)을 입력하세요. (§168의11⑤)`);
      if (!p.acquisitionDate)
        return fieldError(`nblOtherParcels.${i}.acquisitionDate`, `${label}: 연접 다필지 — 필지 ${i + 1}의 취득일을 입력하세요. (§168의11⑤ 취득시기순 안분)`);
      if (p.hasBuilding && (!p.buildingFootprintArea || parseDecimal(p.buildingFootprintArea) <= 0))
        return fieldError(`nblOtherParcels.${i}.buildingFootprintArea`, `${label}: 연접 다필지 — 필지 ${i + 1}은 건축물이 있어 바닥면적(㎡)이 필요합니다. (§168의11⑤2호)`);
    }
  }

  // §168의11⑥ 복합용도 건축물 안분 — mode 선택 시 분자·분모 필수·분자≤분모 (자동 fallback 금지·엔진 클램프 금지)
  const mu = asset.nblOtherMixedUseMode;
  if (mu === "single_building" || mu === "multiple_buildings") {
    const numS = mu === "single_building" ? asset.nblOtherMixedUseSpecificFloorArea : asset.nblOtherMixedUseSpecificFootprint;
    const denS = mu === "single_building" ? asset.nblOtherMixedUseTotalFloorArea : asset.nblOtherMixedUseTotalFootprint;
    // 한 메시지가 두 칸을 물으면 비어 있는 칸(분자 먼저)으로 간다
    const numField: IssueField = mu === "single_building" ? "nblOtherMixedUseSpecificFloorArea" : "nblOtherMixedUseSpecificFootprint";
    const denField: IssueField = mu === "single_building" ? "nblOtherMixedUseTotalFloorArea" : "nblOtherMixedUseTotalFootprint";
    if (!numS || parseDecimal(numS) <= 0 || !denS || parseDecimal(denS) <= 0)
      return fieldError(!numS || parseDecimal(numS) <= 0 ? numField : denField, `${label}: 복합용도 건축물 안분 — 특정용도분 면적과 전체 면적(㎡)을 모두 입력하세요. (§168의11⑥)`);
    if (parseDecimal(numS) > parseDecimal(denS))
      return fieldError(numField, `${label}: 복합용도 건축물 안분 — 특정용도분 면적은 전체 면적을 초과할 수 없습니다. (§168의11⑥)`);
  }

  const factoryErr = validateNblFactory(asset, label);
  if (factoryErr) return factoryErr;

  return null;
}

/**
 * 공장용 건축물 부속토지 기준면적 입력 검증 (§102①1호 별표6 / §101①1호).
 *
 * ## 왜 전수 차단이 필요한가
 *
 * 엔진(`judgeFactoryLandExcess`)은 미입력을 `TaxCalculationError`로 던지고, 그 예외는
 * `app/api/calc/transfer/route.ts:432`에서 **HTTP 500**이 된다 — 인라인 필드 오류가 아니다.
 * 토글만 켜고 값을 비워두면 사용자는 원인 모를 500을 본다.
 * ⇒ 엔진이 던지는 **다섯 조건 전부**를 여기서 먼저 막는다(UI 통과 ↔ validate 차단 모순 방지).
 *
 * 값을 임의로 채우지 않는다 — 자동 fallback은 한도를 조용히 바꿔 세액을 틀리게 한다.
 */
export function validateNblFactory(asset: AssetForm, label: string): string | null {
  if (!asset.nblFactoryEnabled) return null;

  // (2) 소재 지역 — 한도 산식 자체가 갈린다. 빈 값이 한쪽 경로로 흐르지 않도록 먼저 막는다.
  const loc = asset.nblFactoryLocationCategory;
  if (loc !== "eup_myeon_or_complex" && loc !== "urban_other")
    return fieldError("nblFactoryLocationCategory", `${label}: 공장 부수토지 — 소재 지역을 선택하세요. 읍·면지역(군 지역 포함)·산업단지·공업지역인지에 따라 기준면적 산식이 달라집니다. (「지방세법 시행령」 §102①1호 / §101①1호)`);

  // (1) 공장 전체 부속토지 면적 — 양도 대상 필지 면적이 아니다(조심 2023지0373)
  if (!asset.nblFactoryTotalLandArea || parseDecimal(asset.nblFactoryTotalLandArea) <= 0)
    return fieldError("nblFactoryTotalLandArea", `${label}: 공장 부수토지 — 공장 전체(하나의 울타리 기준) 부속토지 면적(㎡)을 입력하세요. 양도하는 토지 면적이 아니라 공장 전체 면적입니다.`);

  if (loc === "eup_myeon_or_complex") {
    // (3) 별표6 — 업종별 연면적·기준공장면적률
    const segs = asset.nblFactorySegments ?? [];
    if (segs.length === 0)
      return fieldError("nblFactorySegments", `${label}: 공장 부수토지 — 공장건축물 연면적(㎡)과 업종별 기준공장면적률(%)을 입력하세요. (「지방세법 시행규칙」 별표 6 — 연면적 × 100 ÷ 기준공장면적률)`);
    for (const [i, s] of segs.entries()) {
      const no = segs.length > 1 ? ` ${i + 1}` : "";
      if (!s.floorArea || parseDecimal(s.floorArea) <= 0)
        return fieldError(`nblFactorySegments.${i}.floorArea`, `${label}: 공장 부수토지 — 업종${no}의 공장건축물 연면적(㎡)을 입력하세요. (별표6 2호가 — 무허가·위법시공 건축물 연면적은 제외)`);
      if (!s.ratePercent || parseDecimal(s.ratePercent) <= 0)
        return fieldError(`nblFactorySegments.${i}.ratePercent`, `${label}: 공장 부수토지 — 업종${no}의 기준공장면적률(%)을 입력하세요. (「공장입지 기준고시」 별표1 · 지식산업센터는 같은 고시 §4로 40%)`);
    }

    /**
     * 별표6 3호바 종업원용 체육시설 — 표를 적용하려면 종업원수가 필수다 (비고 2-가).
     *
     * 없으면 엔진이 표 기준면적을 산출할 수 없어 **인정면적이 통째로 0**이 된다
     * (기준면적 과소 → 비사업용 면적 과대 = 납세자 불리). 자동 fallback 금지 원칙상
     * 계산 전에 차단한다.
     */
    const sportsAreas =
      (parseDecimal(asset.nblFactorySportsPlaygroundArea) ?? 0) +
      (parseDecimal(asset.nblFactorySportsCourtArea) ?? 0) +
      (parseDecimal(asset.nblFactorySportsIndoorFloorArea) ?? 0);
    if (sportsAreas > 0) {
      const emp = parseDecimal(asset.nblFactorySportsEmployeeCount) ?? 0;
      if (emp <= 0)
        return fieldError("nblFactorySportsEmployeeCount", `${label}: 공장 부수토지 — 종업원용 체육시설용지를 입력했습니다. 종업원수를 입력하세요. (「지방세법 시행규칙」 [별표 6] 3호바 비고 2-가)`);
      // 비고 2-나는 「50명 이하인 **법인**」에만 적용된다 — 「소득세법 시행규칙」 별표5 비고2의
      // 「50인 이하인 **자**」와 다르다. 개인사업자에 적용하면 코트면적만 인정돼 기준면적이 줄어
      // 법 근거 없이 불리해지므로 명시 선택을 요구한다.
      if (emp <= 50 && !asset.nblFactorySportsEntityType)
        return fieldError("nblFactorySportsEntityType", `${label}: 공장 부수토지 — 종업원 ${emp}명(50명 이하)입니다. 사업주체(법인/개인)를 선택하세요. 법인이면 코트면적만 기준면적으로 인정됩니다. ([별표 6] 3호바 비고 2-나)`);
    }
  } else {
    // (4) §101①1호 — 바닥면적(연면적과 다른 값)
    if (!asset.nblFactoryFootprintArea || parseDecimal(asset.nblFactoryFootprintArea) <= 0)
      return fieldError("nblFactoryFootprintArea", `${label}: 공장 부수토지 — 공장용 건축물 바닥면적(㎡)을 입력하세요. 연면적이 아니라 바닥면적입니다. (「지방세법 시행령」 §101①1호 — 바닥면적 × 같은 조 ② 적용배율)`);
    // (5) 용도지역 — 배율을 못 정하면 초과분이 조용히 틀어진다. 세분 전 `residential` 등 차단.
    if (!getZoneAreaMultiplier(asset.nblZoneType))
      return fieldError("nblZoneType", `${label}: 공장 부수토지 — 용도지역 "${asset.nblZoneType}"은 「지방세법 시행령」 제101조 제2항 적용배율표에 대응 항목이 없습니다. 세분된 용도지역(전용주거·일반주거·준주거 등)을 선택하세요.`);
  }

  return null;
}
