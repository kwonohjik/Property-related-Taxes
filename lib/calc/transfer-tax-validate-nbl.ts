/**
 * 비사업용 토지 정밀판정 필수 입력 검증 (⑧)
 *
 * transfer-tax-validate-asset.ts에서 분리(800줄 정책).
 *
 * 무조건 사업용 의제(§168의14③) 성립 시 지목·용도지역·기간기준 상세 입력은 UI(NblSectionContainer)에서
 * 비활성 + 엔진이 Step 2에서 무시 → 검증도 동일 스킵(UI 통과↔validate 차단 모순 방지,
 * memory feedback_validation_sync_8th_point). 판정 기준은 UI와 동일 어댑터(단일 진실).
 * 면적은 UI 비활성 대상이 아니고 평가에 필요할 수 있으므로 의제 시에도 유지.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { graceRowIssue } from "@/lib/tax-engine/non-business-land/grace-row-issue";
import { evaluateUnconditionalExemption, nblAcquisitionDateOf } from "@/lib/calc/nbl-unconditional-exemption-status";
import { nblHeirDecedentAcquisitionDateOf } from "@/lib/calc/nbl-unconditional-exemption-status";
import { isUrbanResidentialCommercialIndustrial } from "@/lib/tax-engine/non-business-land/urban-area";
import { isUrbanForFarmland } from "@/lib/tax-engine/non-business-land/urban-area";
import { nblDevelopmentRestrictionZoneOf } from "./nbl-development-restriction-zone";
import { isUrbanForPasture } from "@/lib/tax-engine/non-business-land/urban-area";
import { isUrbanForForest } from "@/lib/tax-engine/non-business-land/urban-area";
import { isUrbanCriteriaRegion } from "@/lib/tax-engine/non-business-land/urban-region-scope";
import type { LandDivision } from "@/lib/tax-engine/non-business-land/types";
import { requiresDeemedTransferDate } from "@/lib/calc/nbl-deemed-transfer-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { ZoneType } from "@/lib/tax-engine/non-business-land/types";
import { resolveNblUrbanIncorporationDate } from "./non-business-land-request";
import { buildNonBusinessLandRaw } from "./non-business-land-request";
import { nblPastureLivestockIssueOf } from "./nbl-pasture-livestock";
import { validateNblOtherLand } from "./transfer-tax-validate-nbl-other";
import { validateNblStateHistory } from "./transfer-tax-validate-nbl-state-history";
import { nblHousingStateHistoryApplies } from "./nbl-other-state-history-scope";
import { validateNblRevenuePeriod } from "./transfer-tax-validate-nbl-revenue-period";
import { validateNblRevenueParcels } from "./transfer-tax-validate-nbl-revenue-parcel";
import { nblRevenuePerParcelOn } from "./nbl-revenue-parcel-scope";
import { revenuePeriodReadsYear } from "./nbl-revenue-period-scope";
import { parseTaxPeriodYears } from "@/lib/tax-engine/non-business-land/disqualified-tax-periods";
import { nblLandSigunguCodeOf } from "./nbl-land-sigungu";
import { nblBusinessUsePeriodsApply, nblResidenceHistoryApplies } from "./nbl-period-rows-scope";
import { fieldError, type IssueField } from "./transfer-tax-validate-field";
import { consumesMetropolitanArea } from "@/lib/tax-engine/non-business-land/land-category";
import { deemedTransferDateIssue } from "@/lib/tax-engine/non-business-land/deemed-transfer-date-range";
import { deemedTransferDateIssueMessage } from "@/lib/tax-engine/non-business-land/deemed-transfer-date-range";
import { periodRowIssue } from "@/lib/tax-engine/non-business-land/period-row-issue";
import { periodRowIssueField } from "@/lib/tax-engine/non-business-land/period-row-issue";
import { periodRowIssueMessage } from "@/lib/tax-engine/non-business-land/period-row-issue";
import { wholesaleItemIssue } from "@/lib/tax-engine/non-business-land/revenue-wholesale-item";
import { priorRevenueWithoutLandValue } from "@/lib/tax-engine/non-business-land/revenue-test";
import { revenueStartDateAfterTransfer } from "@/lib/tax-engine/non-business-land/revenue-test";
import { PRIOR_REVENUE_LAND_VALUE_REQUIRED_MESSAGE } from "@/lib/tax-engine/non-business-land/nbl-validation-messages";
import { VILLA_NO_USE_REQUIRED_MESSAGE } from "@/lib/tax-engine/non-business-land/nbl-validation-messages";
import { REVENUE_START_DATE_AFTER_TRANSFER_MESSAGE } from "@/lib/tax-engine/non-business-land/nbl-validation-messages";

/** 폼의 3-state 값을 엔진 `LandDivision`으로 — ④ form-mapper와 **같은 접기 규칙**(3중 패턴). */
function nblLandDivisionOf(asset: AssetForm): LandDivision | undefined {
  const v = asset.nblLandDivision;
  return v === "dong" || v === "eup_myeon" ? v : undefined;
}

/** 편입일을 요구하는 지목의 표시명 (오류 메시지용) */
const LAND_TYPE_LABEL: Record<string, string> = {
  farmland: "농지",
  pasture: "목장용지",
  forest: "임야",
};

/**
 * 도시지역 편입 유예 판정이 **실제로 수행되는** 조합인지 — 엔진 술어를 그대로 재사용한다.
 *
 * 임야는 원칙적으로 지역기준을 적용하지 않고 시업중 임야(§168의9①2호가목)·
 * 특수산림사업지구(같은 호 나목)일 때만 적용하므로, 그 플래그가 없으면 편입일도 요구하지 않는다
 * (`forest.ts`의 게이트와 동일 — 과차단 방지).
 *
 * 목장은 2008.2.21. 이전 양도분에서 녹지까지 도시지역에 포함하는 연혁 축이 있다. 양도일을 모르면
 * **날짜를 지어내지 않고** 좁은 쪽(현행 = 주·상·공)만 본다 — 추정으로 차단을 넓히지 않는다.
 */
function isUrbanForIncorporationGrace(
  landType: string,
  zoneType: ZoneType,
  transferDate: Date | undefined,
  asset: AssetForm,
): boolean {
  // 법 §104의3①1호나목·3호가목의 지역 열거 밖(광역시의 군·도의 군·읍·면지역)이면 농지·목장에
  // 지역기준 자체가 적용되지 않으므로 편입일도 요구하지 않는다 — 과차단 방지 (E2-01).
  if (
    (landType === "farmland" || landType === "pasture") &&
    isUrbanCriteriaRegion(nblLandSigunguCodeOf(asset), nblLandDivisionOf(asset)) === false
  ) {
    return false;
  }
  // 개발제한구역 안이면 도시지역 판정을 하지 않으므로 편입일도 요구하지 않는다 — 엔진 leaf와 같은 인자(영 §168의8④·§168의10④).
  const developmentRestriction = nblDevelopmentRestrictionZoneOf(asset);
  if (landType === "farmland") return isUrbanForFarmland(zoneType, developmentRestriction);
  if (landType === "pasture")
    return transferDate
      ? isUrbanForPasture(zoneType, transferDate, developmentRestriction)
      : isUrbanResidentialCommercialIndustrial(zoneType) && !developmentRestriction;
  if (landType === "forest")
    return (
      (asset.nblForestHasPlan === true || asset.nblForestIsProtected === true) &&
      isUrbanForForest(zoneType)
    );
  return false;
}

/** 비사업용 토지 정밀판정(nblUseDetailedJudgment) 필수 입력 검증. 첫 오류 메시지 또는 null. */
/** "YYYY-MM-DD" → 연도. 비었거나 형식이 다르면 undefined. */
function yearOf(iso: string | undefined): number | undefined {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(iso ?? "");
  return m ? Number(m[1]) : undefined;
}

export function validateNblDetailedJudgment(
  asset: AssetForm,
  label: string,
  formTransferDate?: string,
  /** 건축물 이력 검증(⑧ #6 하한일 · 축 B 둘째 이후 지분 카드 건너뜀) — `validateAssetAcquisition`이 폼 맥락으로 계산해 넘긴다. 없으면 하한 규칙은 건너뛴다. */
  stateHistory?: { floorDate?: string; skip?: boolean },
  /**
   * 검사 범위 — 자산 1은 칸이 두 단계에 나뉜다(2026-12-18): 토지 면적은 자산 카드 ①(자산 목록 · `"area"`),
   * 나머지 정밀판정 칸은 보유 상황(`"rest"`). 컴패니언은 둘 다 자산 카드라 `"all"`.
   */
  part: "all" | "area" | "rest" = "all",
): string | null {
  if (asset.assetKind !== "land" || !asset.nblUseDetailedJudgment) return null;

  const areaMissing = !asset.acquisitionArea || parseFloat(asset.acquisitionArea) <= 0;
  const areaError = () => fieldError("acquisitionArea", `${label}: 비사업용 토지 판정을 위해 토지 면적(㎡)을 입력하세요.`);
  if (part === "area") return areaMissing ? areaError() : null;

  const nblExempt = evaluateUnconditionalExemption(asset, formTransferDate ?? "").isExempt;
  if (!nblExempt && !asset.nblLandType)
    return fieldError("nblLandType", `${label}: 비사업용 토지 정밀판정을 선택했습니다. 지목을 선택하세요.`);
  if (!nblExempt && !asset.nblZoneType)
    return fieldError("nblZoneType", `${label}: 비사업용 토지 정밀판정 — 용도지역을 선택하세요.`);
  if (areaMissing) return part === "rest" ? null : areaError(); // "rest": 면적이 비면 자산 목록 단계가 먼저 막는다 — 면적에 기대는 아래 검사는 건너뛴다

  /*
   * 공동소유 지분 범위 게이트(E5-03, 2026-09-02)는 2026-09-04에 **폐지**됐다.
   *
   * 그 게이트는 NBL 전용 「공동소유 지분」 입력칸(0~1 비율)이 자산-수준 「공유 지분율」(%)과
   * 한 화면에 공존해 사용자가 백분율 `50`을 비율 칸에 넣을 수 있었기 때문에 필요했다. 입력칸
   * 자체를 없애고 자산-수준 지분율에서 파생하도록 바꿨으므로(`buildNonBusinessLandRaw`)
   * **범위를 벗어난 값이 들어올 입력 경로가 없다** — 게이트는 도달 불가능한 코드가 됐다.
   *
   * 파생 산식(`deriveOwnershipRatio` = `getOwnershipRatio`)이 `Math.min(n/d, 1)`로 상한을,
   * `n <= 0 || d <= 0 || 비유한 → 1`로 하한을 **구조적으로** 막는다. 즉 백분율 감각의 `50`을
   * 넣어도 그것은 이제 50%(=0.5)로 읽히지, 배율 50으로 읽히지 않는다 — 종전 게이트가 막던
   * 「토지가액 50배 → §168의11② 수입금액비율 붕괴」 경로 자체가 사라졌다.
   */

  /**
   * 이농 농지 — 「소득세법 시행령」 §168의14③5호(2006.12.31. 이전 이농)와 §168의8③3호(이농일부터 3년)가 같은 이농일을 쓴다.
   * 종전에는 토글을 켜고 이농일을 비워도 막지 않아 두 특례 모두 조용히 빠졌다. 「이농당시 소유하고 있던 농지」이므로
   * 이농일은 취득일 이후, 양도일 이전이어야 한다(계획서 `docs/00-pm/nbl-farmland-inherit-inong-3y.plan.md` Q-3).
   * 입력칸(무조건 의제 섹션)은 의제가 성립해도 비활성되지 않으므로 아래 `nblExempt` 스킵보다 앞에 둔다.
   */
  if (asset.nblExemptInong) {
    const inong = asset.nblExemptInongDate;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(inong ?? ""))
      return fieldError("nblExemptInongDate", `${label}: 이농 농지를 선택했습니다. 이농일을 입력하세요.`);
    if (formTransferDate && inong > formTransferDate)
      return fieldError("nblExemptInongDate", `${label}: 이농일(${inong})이 양도일(${formTransferDate})보다 늦습니다.`);
    const nblAcq = nblAcquisitionDateOf(asset);
    if (nblAcq && inong < nblAcq)
      return fieldError("nblExemptInongDate", `${label}: 이농일(${inong})이 ${asset.acquisitionCause === "carryover_gift" ? "증여자 취득일" : "취득일"}(${nblAcq})보다 빠릅니다 — 이농 당시 소유하고 있던 농지여야 합니다.`);
  }

  // 무조건 의제 성립 시 아래 기간기준 상세 입력은 엔진이 무시 + UI 비활성 → 검증 스킵
  if (nblExempt) return null;

  /**
   * 조특령 §66⑭ 결격 과세기간 — 형식·범위 차단 (E2-09, 2026-09-03).
   *
   * 파서(`parseTaxPeriodYears`)는 4자리 정수가 아닌 토큰을 **버리지 않고 `invalid`로 돌려준다**.
   * 조용히 버리면 「입력했는데 반영이 안 된 것」이 사용자에게 보이지 않는다(자동 fallback 금지).
   * 범위는 취득연도~양도연도 — 그 밖의 연도는 자경 기간과 겹칠 수 없어 아무것도 차감하지 못한다.
   *
   * 🔴 **위치·게이트는 입력칸의 렌더 게이트와 같아야 한다** (2026-09-07 UI 리뷰 L2).
   *    유일한 입력칸 `FarmlandDetailSection`은 ① 지목이 「농지」일 때만 마운트되고
   *    ② `NblSectionContainer`의 `isExempt ? "pointer-events-none"` 래퍼 안에 있다.
   *    종전에는 이 블록이 `if (nblExempt) return null;` **앞**에 있고 지목 조건도 없어,
   *    형식 오류를 남긴 채 지목을 임야로 바꾸거나 무조건 사업용 의제가 성립하면
   *    「인식할 수 없는 값…」으로 1단계가 막히는데 그 칸을 **클릭조차 할 수 없었다**.
   *    ④(`form-mapper.ts`)는 파싱된 연도만 싣고 invalid는 버리므로 계산 결과는 불변이다.
   */
  if (asset.nblLandType === "farmland" && asset.nblDisqualifiedTaxPeriods) {
    const { years, invalid } = parseTaxPeriodYears(asset.nblDisqualifiedTaxPeriods);
    if (invalid.length > 0)
      return fieldError("nblDisqualifiedTaxPeriods", `${label}: 결격 과세기간(조특령 §66⑭)은 4자리 연도를 쉼표로 구분해 입력하세요 (예: 2019, 2020). 인식할 수 없는 값: ${invalid.join(", ")}`);
    const acqYear = yearOf(nblAcquisitionDateOf(asset));
    const trfYear = yearOf(formTransferDate);
    if (acqYear !== undefined && trfYear !== undefined) {
      const outOfRange = years.filter((y) => y < acqYear || y > trfYear);
      if (outOfRange.length > 0)
        return fieldError("nblDisqualifiedTaxPeriods", `${label}: 결격 과세기간(조특령 §66⑭)은 취득연도(${acqYear})부터 양도연도(${trfYear}) 사이여야 합니다. 범위 밖: ${outOfRange.join(", ")}`);
    }
  }

  // 주택부수토지(§168-12) 도시지역 주·상·공 배율은 수도권 여부에 따라 3배/5배로 갈린다.
  // 미선택 시 엔진(housing-land.ts)이 수도권(불리)로 default 적용 → 유리-default 정책상 계산 전 차단.
  // 배율이 실제로 달라지는 urban 주·상·공 zoneType에서만 요구(녹지·도시 外는 수도권 무관 → 차단 금지).
  //
  // 🔴 "unknown"(「미확인」 선택지)도 차단한다 (E3-01·A2-02, 2026-09-02 코드리뷰).
  //    종전 조건 `!asset.nblIsMetropolitanArea`는 문자열 "unknown"이 truthy라 그대로 통과했고,
  //    서버 매퍼(`form-mapper.ts`)는 "yes"/"no" 외를 전부 `undefined`로 접으며,
  //    엔진(`housing-land.ts`)은 `undefined`를 **명시적으로 수도권(true)** 으로 대체한다
  //    (「보수적 기본값」 주석). 그 결과 비수도권 도시 주·상·공이 5배 대신 3배를 받아
  //    부수토지의 40%가 비사업용으로 넘어갔다 — 법 근거 없는 불리 적용이다.
  //
  // 🔴 **별장도 포함한다** (2026-09-06 UI 리뷰). 별장 요건 미해당 시 엔진이 주택부수토지로
  //    자동 재분류하므로(`engine.ts:118`) 같은 배율을 쓴다 — 바로 아래 정착면적 게이트가
  //    이미 `villa_land`까지 넓혀져 있는(E1-02) 것과 **같은 경로의 나머지 한 축**이다.
  //    종전에는 이 게이트만 `housing_site`에 머물러, 별장은 값을 넣을 화면도 없고
  //    차단도 되지 않은 채 3배(불리)로 계산됐다.
  // NBL2611-B1 — 수도권 칸을 보는 지목은 엔진 소비 술어가 정한다(⑤ 렌더·④ 전송과 같은 표).
  if (
    consumesMetropolitanArea(asset.nblLandType) &&
    isUrbanResidentialCommercialIndustrial(asset.nblZoneType as ZoneType) &&
    (!asset.nblIsMetropolitanArea || asset.nblIsMetropolitanArea === "unknown")
  ) {
    return fieldError("nblIsMetropolitanArea", `${label}: 주택부수토지 도시지역 주·상·공은 수도권 여부에 따라 배율이 달라집니다(수도권 3배 / 수도권 밖 5배). 수도권 여부를 선택하세요.`);
  }

  // §168의12 주택 정착면적 — 미입력 시 엔진(housing-land.ts:39)이 「정착면적 미입력」으로
  // 인정면적 0을 산정해 **전량 비사업용**으로 확정한다. 자동 fallback 금지 (E1-03).
  // 별장도 포함한다 — 별장 요건 미해당 시 엔진이 주택부수토지로 자동 재분류하므로 같은 값을 쓴다(E1-02).
  if (
    (asset.nblLandType === "housing_site" || asset.nblLandType === "villa_land") &&
    (!asset.nblHousingFootprint || parseFloat(asset.nblHousingFootprint) <= 0)
  ) {
    return fieldError("nblHousingFootprint", asset.nblLandType === "villa_land"
      ? `${label}: 별장 부속토지 — 주택 정착면적(㎡)을 입력하세요. 별장 요건에 해당하지 않으면 주택부수토지로 재분류되며, 정착면적이 없으면 인정면적이 0이 되어 전량 비사업용으로 판정됩니다.`
      : `${label}: 주택부수토지 — 주택 정착면적(㎡)을 입력하세요. 미입력 시 인정면적이 0이 되어 전량 비사업용으로 판정됩니다.`);
  }

  // NBL-STATE-HISTORY-E3-③ A — 주택부수토지 소유기간 중 주택 신축·멸실 이력(질문 · 사건 행 · 철거 행 정착면적). 화면 순서 = 정착면적·배율 안내 뒤 · 유예 앞이라 **정착면적 필수 규칙 바로 뒤**에 둔다(V-10 — 정착면적 0 + `changed`는
  // 위 규칙이 먼저 막는다). 게이트·규칙은 ⑤ 렌더·④ 전송과 같은 술어(`nblStateHistoryApplies`)·⑫와 같은 leaf다. 기타토지는 아래 `validateNblOtherLand`가 같은 함수를 부른다.
  if (nblHousingStateHistoryApplies(asset)) {
    const houseHistoryErr = validateNblStateHistory(asset, label, { transferDate: formTransferDate, floorDate: stateHistory?.floorDate, skip: stateHistory?.skip });
    if (houseHistoryErr) return houseHistoryErr;
  }

  // 법 §104의3①1호나목·3호가목 지역 열거 — 시(市)·특별자치시는 읍·면 여부가 판정을 가른다.
  // 미입력 시 엔진이 판정 불가로 두고 **도시지역 판정을 그대로 적용**하므로(불리) 계산 전 차단한다.
  // 자치구·일반구·군은 읍·면이 없거나 이미 대상 밖이라 요구하지 않는다(과차단 방지).
  if (
    (asset.nblLandType === "farmland" || asset.nblLandType === "pasture") &&
    isUrbanResidentialCommercialIndustrial(asset.nblZoneType as ZoneType) &&
    // 개발제한구역 안이면 도시지역 판정을 하지 않아 읍·면 구분이 결과에 닿지 않는다 — 요구하지 않는다(엔진이 같은 조건에서 경고를 내지 않는다).
    !nblDevelopmentRestrictionZoneOf(asset) &&
    isUrbanCriteriaRegion(nblLandSigunguCodeOf(asset), nblLandDivisionOf(asset)) === undefined &&
    // 🔴 ④·⑤와 **같은 fallback**을 본다(2026-09-07). 종전 `asset.nblLandSigunguCode`는
    //    자동 연동 상태에서 falsy라 이 차단이 통째로 건너뛰어졌다.
    nblLandSigunguCodeOf(asset)
  ) {
    return fieldError("nblLandDivision", `${label}: 도시지역 ${LAND_TYPE_LABEL[asset.nblLandType] ?? "토지"} — 소재지 행정구역 단위(동 / 읍·면)를 선택하세요. 법 §104조의3①1호나목·3호가목은 읍·면지역을 도시지역 판정에서 제외합니다.`);
  }

  // §168의8⑤⑥(농지)·§168의10⑤(목장)·§168의9①2호 단서(임야) 도시지역 편입 유예 —
  // 편입일이 없으면 엔진이 「미제공」과 「유예 경과」를 같게 취급해 불리한 쪽으로 확정한다(V5-b).
  // ④ raw 빌더와 **같은 해소 규칙**을 쓴다(§66 자경 편입일 fallback 포함 — 3중 패턴).
  if (
    isUrbanForIncorporationGrace(
      asset.nblLandType,
      asset.nblZoneType as ZoneType,
      toOptionalDate(formTransferDate ?? ""),
      asset,
    ) &&
    !resolveNblUrbanIncorporationDate(asset)
  ) {
    return fieldError("nblUrbanIncorporationDate", `${label}: 도시지역 ${LAND_TYPE_LABEL[asset.nblLandType] ?? "토지"} — 도시지역 편입일을 입력하세요. 미입력 시 편입 유예가 적용되지 않아 비사업용으로 판정됩니다.`);
  }

  // §168의14② 양도일 의제 — 사유 선택 시 의제일 필수 (자동 fallback 금지).
  // 🔴 **지목 게이트를 ⑤와 공유한다**(R11). 종전에는 지목을 보지 않아, 사유를 고른 뒤
  //    지목을 주택부수토지로 바꾸면 섹션은 사라지고 사유만 남아 **화면에 없는 칸을
  //    요구하며 영구 차단**됐다(리셋 패치 없음).
  if (requiresDeemedTransferDate(asset) && !asset.nblDeemedTransferDate)
    return fieldError("nblDeemedTransferDate", `${label}: 양도일 의제 사유를 선택했습니다. 의제일(최초 경매기일·공매일·공고일 등)을 입력하세요.`);
  // NBL2611-V2-PR04 — 의제일은 취득 이후·양도 이전의 날이다. 범위 밖이면 소유일수 0 → 비사업용으로 조용히 뒤집힌다(2026-09 E1-05).
  if (requiresDeemedTransferDate(asset) && asset.nblDeemedTransferDate) {
    const acq = nblAcquisitionDateOf(asset) ?? "";
    const issue = deemedTransferDateIssue(asset.nblDeemedTransferDate, acq, formTransferDate);
    if (issue)
      return fieldError("nblDeemedTransferDate", `${label}: ${deemedTransferDateIssueMessage(issue, asset.nblDeemedTransferDate, acq, formTransferDate ?? "")}`);
  }
  // §168의11①·⑤·⑥ 기타토지 정밀판정 입력 검증 (별도 파일 분리 — 800줄 정책)
  if (asset.nblLandType === "other_land") {
    const nblOtherErr = validateNblOtherLand(asset, label, { transferDate: formTransferDate, floorDate: stateHistory?.floorDate, skip: stateHistory?.skip });
    if (nblOtherErr) return nblOtherErr;
  }
  // §168의11② 수입금액비율 — 업종 선택 시 당해 수입금액·토지가액 필수
  if (asset.nblLandType === "other_land" && asset.nblRevenueBusinessType) {
    // NBL2611-V7-S · Q-6 (다) — 12호 도소매업은 취급 품목 필수(규칙 §83조의4⑭). ⑫ refine과 같은 술어·같은 문구. 시장 요건 불충족은 차단이 아니라 12호 불인정이다.
    const wholesale = wholesaleItemIssue({ businessType: asset.nblRevenueBusinessType, wholesaleItem: asset.nblRevenueWholesaleItem, wholesaleInMarket: asset.nblRevenueWholesaleInMarket });
    if (wholesale?.kind === "missing") return fieldError("nblRevenueWholesaleItem", `${label}: ${wholesale.message}`);
    // NBL-STATE-HISTORY-E3-② — 「영위 기간」 토글 ON이면 개시일·폐업일·연도 행을 ⑫와 같은 leaf로 검증한다(OFF·술어 거짓은 null — 현행). 칸 순서 = 화면 순서(영위 기간 → 표 → 기존 당해·직전 칸).
    const periodErr = validateNblRevenuePeriod(asset, label, { transferDate: formTransferDate, floorDate: stateHistory?.floorDate });
    if (periodErr) return periodErr;
    // 영 §168의11② 후단 — 필지별 계산이면 필지 행을 ⑫와 같은 leaf로 검증하고, 읽히지 않는 자산 단위 금액·간주임대료·공통수입 칸의 «필수» 규칙은 건너뛴다(화면에 없는 칸 — 막다른 길 방지).
    const parcelErr = validateNblRevenueParcels(asset, label);
    if (parcelErr) return parcelErr;
    const perParcel = nblRevenuePerParcelOn(asset);
    // ON에서 양도연도에 영위일이 없는 경우(폐업이 직전연도 이전)는 엔진이 당해 칸을 읽지 않는다 — 읽지 않는 칸의 «필수» 입력을 요구하면 막다른 길이다. OFF는 항상 true.
    // 직전 칸은 «필수» 규칙이 없고 아래 «직전 수입만 있고 토지가액 없음»(DM06)은 ⑫가 같은 술어로 거울이라(ON·OFF 무관) 건너뛰지 않는다 — 그래야 ⑧ 통과 ↔ ⑫ 400 모순이 없다.
    const readsCurrent = !perParcel && revenuePeriodReadsYear(asset, formTransferDate, "current");
    if (readsCurrent && (!asset.nblRevenueCurrentRevenue || parseAmount(asset.nblRevenueCurrentRevenue) <= 0))
      return fieldError("nblRevenueCurrentRevenue", `${label}: 수입금액비율 업종 선택 시 당해 과세기간 수입금액을 입력하세요.`);
    if (readsCurrent && (!asset.nblRevenueCurrentLandValue || parseAmount(asset.nblRevenueCurrentLandValue) <= 0))
      return fieldError("nblRevenueCurrentLandValue", `${label}: 수입금액비율 업종 선택 시 당해 토지가액을 입력하세요.`);
    // §168의11③2호 공통수입 안분 토글 ON → 당해 공통수입·그 밖의 토지가액 필수쌍
    if (asset.nblRevenueCommonApportion && !perParcel) {
      if (readsCurrent && (!asset.nblRevenueCommonRevenue || parseAmount(asset.nblRevenueCommonRevenue) <= 0))
        return fieldError("nblRevenueCommonRevenue", `${label}: 공통수입 안분 시 당해 공통수입금액을 입력하세요.`);
      if (readsCurrent && (!asset.nblRevenueOtherLandValue || parseAmount(asset.nblRevenueOtherLandValue) <= 0))
        return fieldError("nblRevenueOtherLandValue", `${label}: 공통수입 안분 시 당해 '그 밖의 토지가액'을 입력하세요.`);
      // 직전 공통쌍은 선택이나 한쪽만 입력 시 나머지도 필수
      const pc = parseAmount(asset.nblRevenuePriorCommonRevenue || "0");
      const po = parseAmount(asset.nblRevenuePriorOtherLandValue || "0");
      if ((pc > 0) !== (po > 0))
        // 한 메시지가 두 칸을 물으면 비어 있는 칸으로 간다
        return fieldError(pc > 0 ? "nblRevenuePriorOtherLandValue" : "nblRevenuePriorCommonRevenue", `${label}: 직전 공통수입 안분은 공통수입금액과 '그 밖의 토지가액'을 함께 입력하세요.`);
    }
    // NBL2611-D1 (DM-01) — 당해 사업개시일은 양도일 이전이어야 한다(⑫와 같은 술어·같은 문구). 개시일이 판정의 사업 구간 시작일이 된다.
    if (revenueStartDateAfterTransfer(asset.nblRevenueCurrentBusinessStartDate, formTransferDate))
      return fieldError("nblRevenueCurrentBusinessStartDate", `${label}: ${REVENUE_START_DATE_AFTER_TRANSFER_MESSAGE}`);
    // NBL2611-V9-DM06 — (더 구체적인 위 공통쌍 오류가 먼저 나오도록 그 뒤에 둔다) 직전 수입 쪽만 넣고 직전 토지가액을 비우면 비율②(당해+직전)가 조용히 빠진다. 직전 토지가액만 있는 쪽은 ②≤①이라 막지 않는다.
    if (
      !perParcel &&
      priorRevenueWithoutLandValue({
        priorRevenue: parseAmount(asset.nblRevenuePriorRevenue || "0"),
        priorDeposit: parseAmount(asset.nblRevenuePriorDeposit || "0"),
        priorRentDays: parseAmount(asset.nblRevenuePriorRentDays || "0"),
        commonApportion: !!asset.nblRevenueCommonApportion,
        priorCommonRevenue: parseAmount(asset.nblRevenuePriorCommonRevenue || "0"),
        priorLandValue: parseAmount(asset.nblRevenuePriorLandValue || "0"),
      })
    )
      return fieldError("nblRevenuePriorLandValue", `${label}: ${PRIOR_REVENUE_LAND_VALUE_REQUIRED_MESSAGE}`);
  }
  /**
   * 기간·이력 배열의 **행 단위** 필수 입력 (V2-b·A1-02, 2026-09-02 코드리뷰).
   *
   * 서버 매퍼 `mapBusinessUsePeriods`(form-mapper-helpers.ts)는 `.filter(p => p.startDate && p.endDate)`로,
   * `mapAssetToNblInput`의 거주이력은 `if (!s || !e) return []`로 **불완전 행을 조용히 버린다**.
   * 그런데 공용 UI `BusinessUsePeriodsInput`의 「+ 기간 추가」가 만드는 행은 전 필드가 비어 있고,
   * ⑫ Zod도 `z.string()`이라 빈 문자열을 통과시킨다 — 상류에 막는 층이 하나도 없었다.
   *
   * 결과는 지목마다 방향이 다르다(실측 ±57,150,000원):
   *  · 목장 축산기간 drop → 축산업 미영위로 판정되어 **과대**
   *  · 별장 사용기간 drop → 비사용기간이 늘어 주택부수토지로 재분류되어 **과소**
   *  · 농지 자경기간·거주이력 drop → 사용기준·재촌 미충족으로 **과대**
   *
   * 아래 `nblGracePeriods` 검증(§168의14①)이 이미 같은 형태를 구현하고 있다 — 그 sibling 패턴을 따른다.
   */
  // 행 단위 키 — 동적이라 정적 게이트(`transfer-validation-field-anchor-coverage`)가 읽지 못한다.
  // 안전망은 메시지별 E2E 케이스다(Phase 3 재개발 거주기간과 같은 사정).
  const rowArrays: ReadonlyArray<{
    rows: ReadonlyArray<{ startDate?: string; endDate?: string }> | undefined;
    what: string;
    applies: boolean;
    fieldOf: (i: number, part: "startDate" | "endDate") => IssueField;
  }> = [
    { rows: asset.nblBusinessUsePeriods, what: "사업용 사용기간(자경 등)", applies: nblBusinessUsePeriodsApply(asset.nblLandType), fieldOf: (i, p) => `nblBusinessUsePeriods.${i}.${p}` },
    {
      // §168의8③7호 「해당기간」 — ⑤ 렌더(농지 ∧ 토글)·⑫ refine·④ 전송과 같은 게이트
      rows: asset.nblFarmlandSickRentalPeriods,
      what: "부득이한 사유 임대 기간(시작일은 사유 발생일)",
      applies: asset.nblLandType === "farmland" && asset.nblFarmlandIsSickElderlyRental,
      fieldOf: (i, p) => `nblFarmlandSickRentalPeriods.${i}.${p}`,
    },
    {
      rows: asset.nblPastureLivestockPeriods,
      what: "목장 축산기간",
      applies: asset.nblLandType === "pasture",
      fieldOf: (i, p) => `nblPastureLivestockPeriods.${i}.${p}`,
    },
    {
      rows: asset.nblVillaUsePeriods,
      what: "별장 사용기간",
      applies: asset.nblLandType === "villa_land",
      fieldOf: (i, p) => `nblVillaUsePeriods.${i}.${p}`,
    },
    { rows: asset.nblResidenceHistories, what: "거주 이력", applies: nblResidenceHistoryApplies(asset.nblLandType), fieldOf: (i, p) => `nblResidenceHistories.${i}.${p}` },
  ];
  for (const { rows, what, applies, fieldOf } of rowArrays) {
    if (!applies) continue;
    // NBL2611-V8-VL02 — 빈·해석 불가·역순·같은 날 행은 엔진이 조용히 버린다. ⑫ `refineNonBusinessLandRaw`와 같은 helper·같은 문구.
    for (const [i, r] of (rows ?? []).entries()) {
      const kind = periodRowIssue(r.startDate, r.endDate, { inclusiveEnd: true });
      if (kind)
        return fieldError(fieldOf(i, periodRowIssueField(kind)), `${label}: ${periodRowIssueMessage(what, i, kind, r.startDate, r.endDate)}`);
    }
  }

  // 영 §168의10③ — 목장 기준면적의 축종·두수. 엔진이 기준면적을 읽는 경로에서만 요구한다(⑫와 같은 함수 · 같은 문구).
  const livestock = asset.nblLandType === "pasture" ? nblPastureLivestockIssueOf(buildNonBusinessLandRaw(asset, formTransferDate ?? "")) : null;
  if (livestock) {
    const message = `${label}: ${livestock.message}`;
    const row = livestock.index - 1;
    if (livestock.index > 0) return livestock.part === "livestockType" ? fieldError(`nblPastureExtraLivestock.${row}.livestockType`, message) : fieldError(`nblPastureExtraLivestock.${row}.livestockCount`, message);
    return livestock.part === "livestockType" ? fieldError("nblPastureLivestockType", message) : fieldError("nblPastureLivestockCount", message);
  }

  // §168의8③7호 — 토글을 켰는데 임대 기간이 0행이면 의제할 기간이 없다. 보유 전 기간으로 대신 채우지 않는다(자동 fallback 금지).
  if (asset.nblLandType === "farmland" && asset.nblFarmlandIsSickElderlyRental && (asset.nblFarmlandSickRentalPeriods ?? []).length === 0)
    return fieldError("nblFarmlandSickRentalPeriods", `${label}: 부득이한 사유로 자경할 수 없어 임대(의제자경)를 선택했습니다. 자경하지 못하고 임대한 기간을 입력하세요. 시작일은 사유 발생일, 종료일은 임대가 끝난 날(양도일까지 이어졌으면 양도일)입니다. 입력한 기간만 사업용으로 봅니다.`);

  // NBL2611-Q-12 (a) — 별장 사용기간이 0행이면 «사용 안 함»을 명시 확인해야 한다. 0행은 비별장 100%로 읽혀 주택부수토지로
  // 재분류되고(사업용 가능, −55,750,000) 형제 지목(농지 자경·목장 축산)은 0행이 불리 방향이라 같은 기준으로 맞춘다.
  if (asset.nblLandType === "villa_land" && (asset.nblVillaUsePeriods ?? []).length === 0 && !asset.nblVillaNoUseConfirmed)
    return fieldError("nblVillaNoUseConfirmed", `${label}: ${VILLA_NO_USE_REQUIRED_MESSAGE}`);

  // §168의14①·§83의5① 유예기간 — 사유별 필수 기산일/종료일 + 역순·같은 날 (자동 안분 fallback 금지) — ⑫와 같은 helper(`graceRowIssue`)
  const heirDecedent = nblHeirDecedentAcquisitionDateOf(asset);
  const graceCtx = {
    acquisitionDate: nblAcquisitionDateOf(asset),
    transferDate: formTransferDate,
    inherited: asset.acquisitionCause === "inheritance" && asset.nonHeirBequest !== true,
    decedentAcquisitionDate: heirDecedent,
  };
  for (const [gi, g] of (asset.nblGracePeriods ?? []).entries()) {
    const gIssue = graceRowIssue(g, gi, graceCtx);
    // 칸 키는 정적 앵커 게이트가 읽도록 리터럴 접미로 분기한다
    if (gIssue?.part === "secondaryDate") return fieldError(`nblGracePeriods.${gi}.secondaryDate`, `${label}: ${gIssue.message}`);
    if (gIssue?.part === "anchorDate") return fieldError(`nblGracePeriods.${gi}.anchorDate`, `${label}: ${gIssue.message}`);
    if (gIssue?.part === "endDate") return fieldError(`nblGracePeriods.${gi}.endDate`, `${label}: ${gIssue.message}`);
  }
  return null;
}
