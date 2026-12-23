/**
 * 겸용주택 PHD §164⑦ + 1990.8.30. 이전 취득 토지 환산 브리지 (단일 진실 헬퍼)
 *
 * 겸용주택은 assetKind="housing"이라 API의 hasPre1990(assetKind="land" 게이트) 경로를
 * 타지 않는다. 따라서 pre1990 환산 "취득시 토지 ㎡당 가액"을 PHD 입력(phdLandPricePerSqmAtAcq)
 * 으로 잇는 유일한 경로다.
 *
 * 과거에는 MixedUsePreHousingDisclosureSection의 useEffect → store(onChange) 미러링으로
 * 이 값을 주입했으나, 이는 "파생 계산 결과를 store에 저장"하는 정책 위반(무한 루프 위험)이다.
 * 본 헬퍼로 추출하여 컴포넌트 표시·API 변환·validate가 동일 함수로 파생값을 얻고
 * store에는 저장하지 않는다 (3-layer fallback).
 */

import {
  calculatePre1990LandValuation,
  type LandGradeInput,
} from "@/lib/tax-engine/pre-1990-land-valuation";
import { parseAmount } from "@/lib/calc/number-parse";
import { computeDerivedAreas } from "@/lib/tax-engine/mixed-use-derived-areas";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

const parseArea = (raw: string | undefined): number =>
  parseFloat((raw ?? "").replace(/,/g, "")) || 0;

/**
 * 겸용주택 주택부수토지 면적 — **① 면적 카드 단일 소스**(2026-07-15).
 *
 * `computeDerivedAreas` 정본에 위임한다: override 있으면 그 값, 없으면 자동 안분.
 * 종전에는 자체 안분 재구현 + `phdResidentialLandArea`(PHD 패널 전용 입력) 분기였으나,
 * 그 필드는 ⑫ Zod가 strip해 **엔진 부수토지에 도달한 적이 없다** → PHD 패널에만 반영되는
 * 이중 입력이었다. ①카드 override가 PHD 무관하게 엔진에 관철되므로(배타 해제) 여기도
 * 같은 소스를 써야 pre-1990 환산 면적이 엔진과 일치한다.
 *
 * ⚠️ 자체 재구현 금지 — override를 놓쳐 dual-truth가 된다(D1/D2와 동일 계열).
 */
export function derivePhdResidentialLandArea(asset: AssetForm): number {
  return deriveMixedAreasOfForm(asset).residentialLandArea;
}

/** 겸용 부수토지 면적 파생(엔진 `computeDerivedAreas`에 폼 값을 넣은 것) — 주택·상가 부수토지를 함께 돌려준다. */
export function deriveMixedAreasOfForm(asset: AssetForm): ReturnType<typeof computeDerivedAreas> {
  const landOv = (asset.mixedResidentialLandAreaOverride ?? "").trim();
  const commLandOv = (asset.mixedCommercialLandAreaOverride ?? "").trim();
  return computeDerivedAreas({
    residentialFloorArea: parseArea(asset.residentialFloorArea),
    nonResidentialFloorArea: parseArea(asset.nonResidentialFloorArea),
    buildingFootprintArea: parseArea(asset.buildingFootprintArea),
    totalLandArea: parseArea(asset.mixedUseTotalLandArea),
    // three-state — 문자열 수준 분기(빈값 = 자동 / "0" = 적법한 0).
    // ⚠️ `||`·`??` 금지: parseArea는 항상 number를 반환해 `||`는 적법한 0을 덮어쓰고 `??`는 미발동.
    ...(landOv !== "" ? { residentialLandAreaOverride: parseArea(landOv) } : {}),
    ...(commLandOv !== "" ? { commercialLandAreaOverride: parseArea(commLandOv) } : {}),
  });
}

/**
 * 1990.8.30. 이전 취득 토지 환산 — 취득시 토지 ㎡당 가액(원, 정수) 단일 진실.
 *
 * @returns 환산 ㎡당 가액 | null (pre1990 미활성·취득일 1990.8.30. 이후·입력 부족·면적 0 시)
 */
export function derivePre1990PhdLandPricePerSqmAtAcq(
  asset: AssetForm,
  transferDate: string,
  /**
   * 면적(㎡) 주입 — **일반 주택 PHD 경로용**(2026-09-05).
   *
   * 미지정 시 겸용주택 주택부수토지 안분면적(`derivePhdResidentialLandArea`)을 쓴다.
   * 일반 주택은 그 안분 축이 없으므로 `asset.acquisitionArea`를 넘긴다.
   *
   * ℹ️ **면적은 반환값에 영향이 없다.** `pricePerSqmAtAcquisition = floor(pricePerSqm_1990 ×
   *    appliedRatio)`로 면적과 무관하고(`pre-1990-land-valuation.ts:287`), 면적은
   *    `standardPriceAtAcquisition`(미반환)과 `areaSqm > 0` guard에만 쓰인다.
   *    그래도 주입구를 여는 이유는 겸용 안분면적이 **0이면 guard에 걸려 null**이 되기 때문이다 —
   *    일반 주택에서 겸용 면적을 쓰면 항상 0이라 환산이 통째로 죽는다.
   */
  areaSqmOverride?: number,
): number | null {
  const acqDate = asset.landAcquisitionDate || asset.acquisitionDate;
  const isPre1990 = !!acqDate && acqDate < "1990-08-30";
  if (!isPre1990 || !asset.pre1990Enabled || !transferDate) return null;

  const area = areaSqmOverride ?? derivePhdResidentialLandArea(asset);
  if (area <= 0) return null;

  const buildGrade = (raw: string | undefined): LandGradeInput | undefined => {
    if (!raw) return undefined;
    const n = parseFloat(raw.replace(/,/g, ""));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    return asset.pre1990GradeMode === "number" ? Math.trunc(n) : { gradeValue: n };
  };
  const gCur = buildGrade(asset.pre1990Grade_current);
  const gPrev = buildGrade(asset.pre1990Grade_prev);
  const gAcq = buildGrade(asset.pre1990Grade_atAcq);
  const p1990 = parseAmount(asset.pre1990PricePerSqm_1990 || "");
  if (!gCur || !gPrev || !gAcq || p1990 <= 0) return null;

  try {
    const r = calculatePre1990LandValuation({
      acquisitionDate: new Date(acqDate),
      transferDate: new Date(transferDate),
      areaSqm: area,
      pricePerSqm_1990: p1990,
      // 환산엔 미사용 — validateInput 통과용 동일값 주입 (컴포넌트 useMemo와 동일)
      pricePerSqm_atTransfer: p1990,
      grade_1990_0830: gCur,
      gradePrev_1990_0830: gPrev,
      gradeAtAcquisition: gAcq,
    });
    return r.pricePerSqmAtAcquisition;
  } catch {
    return null;
  }
}

/**
 * 위 파생값을 폼 문자열로 — display fallback prop(`value={... || asString}`)용.
 * @returns ㎡당 가액 문자열 | "" (파생 불가 시 — fallback 체인이 다음 항으로 진행)
 */
export function derivePre1990PhdLandPricePerSqmAtAcqString(
  asset: AssetForm,
  transferDate: string,
  areaSqmOverride?: number,
): string {
  const v = derivePre1990PhdLandPricePerSqmAtAcq(asset, transferDate, areaSqmOverride);
  return v !== null && v > 0 ? String(v) : "";
}

/**
 * 일반 주택(비-겸용) PHD 경로 전용 래퍼 — 면적 소스가 `acquisitionArea`다.
 *
 * ## 왜 필요한가 (2026-09-05 · 코드리뷰 Q01)
 *
 * 1990.8.30. 이전에 취득한 주택의 §164⑦ 3-시점 환산은 분자에 「취득당시의 법 §99①1호
 * **가목**의 가액」(=개별공시지가)을 요구하는데, 그날 이전에는 개별공시지가가 **고시되지
 * 않았다**. 영 §164④가 바로 그 자리를 채우는 규정이고, 법 §99③2호는 「…공시되기 전에 취득한
 * **토지 및 주택**의 취득 당시의 기준시가」를 한 호에서 위임한다.
 *
 * ⚠️ 「토지등급 환산은 `assetKind="land"` 전용」이라는 종전 규약 서술은 **오독**이다 —
 *    §164④는 「가목 가액」의 정의이지 자산 종류 제한이 아니다. 이 저장소도 이미 겸용주택
 *    (`assetKind="housing"`)에서 같은 브리지를 쓰고 있었다.
 *
 * 종전에는 이 경로가 없어 일반 주택 PHD가 **존재하지 않는 「취득시 개별공시지가」를 필수로
 * 요구**했다(⑧ `transfer-tax-validate-acquisition.ts`) — 1990.8.30. 이전 취득 주택은 계산 불가.
 */
export function derivePre1990PlainHousePhdLandPricePerSqmAtAcq(
  asset: AssetForm,
  transferDate: string,
): number | null {
  const area = parseArea(asset.acquisitionArea);
  return derivePre1990PhdLandPricePerSqmAtAcq(asset, transferDate, area);
}

/** 위 파생값을 폼 문자열로 — display fallback prop용. */
export function derivePre1990PlainHousePhdLandPricePerSqmAtAcqString(
  asset: AssetForm,
  transferDate: string,
): string {
  const v = derivePre1990PlainHousePhdLandPricePerSqmAtAcq(asset, transferDate);
  return v !== null && v > 0 ? String(v) : "";
}
