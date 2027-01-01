/**
 * 폼 데이터(AssetForm 평면 구조) → NonBusinessLandInput(중첩 구조) 변환
 *
 * AssetForm을 직접 import하면 store↔엔진 순환 의존이 발생하므로
 * `Record<string, unknown>` 으로 수신 후 내부에서 캐스팅한다.
 * 지목별 서브 빌더는 form-mapper-helpers.ts 에 위임한다.
 */

import { buildPasture } from "./form-mapper-pasture";
import type {
  NonBusinessLandInput,
  DeemedTransferReason,
  GracePeriod,
  GraceReasonCode,
  OwnerResidenceHistory,
  LandType,
  LocationInfo,
  ZoneType,
  LandDivision,
} from "./types";
import { resolveGraceIntervals } from "./grace-reason-period";
import { isFarmlandType } from "./types";
import { inclusiveEndToExclusive } from "./utils/period-math";
import { consumesMetropolitanArea } from "./land-category";
import { consumesPeriodJudgmentDate } from "./land-category";
import { consumesUrbanIncorporationDate } from "./land-category";
import { consumesDevelopmentRestrictionZone } from "./land-category";
import { housePriorNeedsMetropolitan } from "./house-prior-scope";
import { parseTaxPeriodYears } from "./disqualified-tax-periods";
import { lookupSigungu } from "@/lib/korean-law/sigungu-codes";
import { isAdjacentByReorgBjdong, resolveAdjacentUnitCodesAsOf } from "@/lib/geo/admin-reorg-adjacency";
import { resolveAdjacentUnitCodes } from "@/lib/geo/sigungu-unit";
import {
  asString, asBool, asArray,
  mapBusinessUsePeriods,
  earliestStart,
  buildUnconditionalExemption,
  hasDeclaredUnconditionalExemption,
  buildFarmlandDeeming,
  buildForestDetail,
  resolveInheritanceStartDate,
  isNonHeirBequest,
  buildVilla,
  buildLandStateHistory,
  buildOtherLand,
  buildRevenueTest,
  type NblBusinessUsePeriod,
  type ResidenceHistoryInput,
  type GracePeriodInput,
} from "./form-mapper-helpers";
import { buildRevenueHistory } from "./form-mapper-helpers";

// ============================================================
// 컨텍스트 타입
// ============================================================

export interface MapAssetContext {
  acquisitionDate: Date;
  transferDate: Date;
  parseDate: (s: string) => Date | undefined;
  parseNumber: (s: string) => number | undefined;
}

// ============================================================
// 메인 변환 함수
// ============================================================

/**
 * 폼 자산 데이터를 비사업용 토지 엔진 입력 구조로 변환한다.
 *
 * @param asset   - AssetForm 레코드 (Record 캐스팅으로 순환 의존 방지)
 * @param context - 날짜·숫자 파서 및 취득·양도일
 * @returns NonBusinessLandInput, 또는 상세판정 불필요 시 null
 */
export function mapAssetToNblInput(
  asset: Record<string, unknown>,
  context: MapAssetContext,
): NonBusinessLandInput | null {
  if (!asset.nblUseDetailedJudgment) return null;
  // 지목 미선택이라도 무조건 사업용 의제(§168의14③) 토글이 있으면 의제 판정(engine Step 2)을 위해 진행.
  // 빈 landType → classifyLandCategory "unknown" → 의제 성립 시 지목별 judge 이전 즉시 사업용 반환.
  if (!asset.nblLandType && !hasDeclaredUnconditionalExemption(asset)) return null;

  const { acquisitionDate, transferDate, parseDate, parseNumber } = context;
  const landType = asString(asset.nblLandType) as LandType;
  const zoneType = (asString(asset.nblZoneType) || "undesignated") as ZoneType;
  const landArea  = parseNumber(asString(asset.acquisitionArea)) ?? 0;

  // 토지 소재지 시·군·구 → 재촌 매칭(§168의8②·§168의9②). 빈값=undefined(자동 fallback 금지).
  // 연접 시·군·구는 SIGUNGU_CODES(5자리 충전)에서 해석 — 동일/연접 시군구 재촌 인정.
  // 매트릭스는 구 단위라 일반구가 있는 시는 형제 구 인접을 union해야 한다(§153③2호는
  // 「제1호의 지역과 연접한」이고 1호의 단위가 자치구뿐이므로 일반구는 상위 시가 단위다).
  const landSigunguCode = asString(asset.nblLandSigunguCode);
  const landLat = parseNumber(asString(asset.nblLandLat));
  const landLng = parseNumber(asString(asset.nblLandLng));
  const hasLandCoord = landLat !== undefined && landLng !== undefined;
  const landLocation: LocationInfo | undefined =
    landSigunguCode || hasLandCoord
      ? {
          ...(landSigunguCode ? { sigunguCode: landSigunguCode } : {}),
          ...(hasLandCoord ? { lat: landLat, lng: landLng } : {}),
        }
      : undefined;
  // 사업용 사용기간 — 농지는 이 중 가장 이른 시작일이 「경작개시 당시」(소령 §153③ 괄호)다.
  const businessUsePeriods = mapBusinessUsePeriods(
    asArray<NblBusinessUsePeriod>(asset.nblBusinessUsePeriods),
    parseDate,
  );
  // 행정구역 개편 전 연접 인정(소령 §153③ 괄호 · 집행기준 104의3-168의8-4) — **농지만**. 임야(§168의9②)는 법문에 같은 괄호가 없어 적용하지 않는다.
  // 자경을 하지 않는다고 한 농지는 엔진이 자경 기간을 0으로 본다(`farmland.ts` `farmingSelf === false`) — 같은 기준으로 확장하지 않는다.
  const cultivationStart = isFarmlandType(landType) && asBool(asset.nblFarmingSelf) ? earliestStart(businessUsePeriods) : undefined;
  const rawAdjacent = (code: string) => lookupSigungu(code)?.adjacentCodes ?? [];
  const adjacentSigunguCodes: string[] | undefined = landSigunguCode
    ? resolveAdjacentUnitCodesAsOf(landSigunguCode, cultivationStart, rawAdjacent)
    : undefined;
  // 현행 연접에는 없고 경작개시 당시에만 연접이던 지역 — 결과 echo 전용
  const currentAdjacent = landSigunguCode ? resolveAdjacentUnitCodes(landSigunguCode, rawAdjacent) : [];
  const reorgAdjacentSigunguCodes = (adjacentSigunguCodes ?? []).filter((c) => !currentAdjacent.includes(c));

  // §168의8③2호·§168의9③7호·§168의10②1호 상속개시일 — 취득원인·취득일 단일 소스
  const inheritanceStartDate = resolveInheritanceStartDate(asset, acquisitionDate);

  // 유예기간 — 사유별 법정기간 자동산정 (§168의14①·§83의5①)
  const isRealEstateDealerMatter = asBool(asset.nblBusinessIsRealEstateDealer);
  const rawGrace = asArray<GracePeriodInput>(asset.nblGracePeriods);
  const gracePeriods: GracePeriod[] = rawGrace.flatMap((p): GracePeriod[] => {
    const reasonCode = asString(p.reasonCode) as GraceReasonCode;
    if (!reasonCode) return [];
    const intervals = resolveGraceIntervals(
      reasonCode,
      parseDate(asString(p.anchorDate)),
      parseDate(asString(p.endDate)),
      parseDate(asString(p.secondaryDate ?? "")),
      {
        transferDate,
        acquisitionDate,
        isRealEstateDealerMatter,
        // ①3호 — 상속인이 상속받은 토지만(상속 특례와 같은 선: `resolveInheritanceStartDate`)
        heirDecedentAcquisitionDate: inheritanceStartDate ? parseDate(asString(asset.decedentAcquisitionDate)) : undefined,
      },
    );
    return intervals.map((iv) => ({ reasonCode, startDate: iv.start, endDate: iv.end }));
  });

  // 소유자 주거 이력
  const rawRes = asArray<ResidenceHistoryInput>(asset.nblResidenceHistories);
  const residenceHistories: OwnerResidenceHistory[] = rawRes.flatMap((r): OwnerResidenceHistory[] => {
    const s = parseDate(r.startDate);
    const e = parseDate(r.endDate);
    if (!s || !e) return [];
    const rLat = parseNumber(asString(r.lat ?? ""));
    const rLng = parseNumber(asString(r.lng ?? ""));
    // 법정동으로 옛 구를 가른 연접(제물포구 ↔ 검단구) — 법정동을 모르면 확장하지 않는다.
    const reorgAdjacent = isAdjacentByReorgBjdong({
      landUnit: landSigunguCode,
      landBjdong: asString(asset.nblLandBjdongCode),
      residenceUnit: r.sigunguCode,
      residenceBjdong: asString(r.bjdongCode ?? ""),
      cultivationStart,
    });
    return [{
      sigunguCode: r.sigunguCode,
      sigunguName: r.sigunguName,
      sidoName: "",
      startDate: s,
      endDate: inclusiveEndToExclusive(e), // 종료일 당일까지 거주 — 자경 기간 행과 같은 규칙
      hasResidentRegistration: r.hasResidentRegistration,
      ...(rLat !== undefined && rLng !== undefined ? { lat: rLat, lng: rLng } : {}),
      ...(reorgAdjacent ? { reorgAdjacent: true } : {}),
    }];
  });

  // 도시편입일 / 수도권 여부 — NBL2611-B1: 그 값을 **판정에 쓰는 지목**에만 싣는다(엔진 소비 술어 — ⑤ 렌더·⑧·④와 같은 표).
  // 별장·주택부수·기타토지의 도시편입일은 어느 judge도 읽지 않는데 `urbanIncorporationGrace` echo만 만들어 적용된 것처럼 보였다.
  const urbanIncorporationDate = consumesUrbanIncorporationDate(landType)
    ? parseDate(asString(asset.nblUrbanIncorporationDate))
    : undefined;
  // E3-③ B — 기타토지는 소비표 열(`metropolitanArea`)을 열지 않고(D-13), 「철거된 건축물 = 주택」 행이 있고 수도권이 배율을 가르는 용도지역일 때만 수도권 값을 싣는다(T-7 — 술어 단일 소스).
  // 사건은 `changed`일 때만 판정에 쓰인다(`buildLandStateHistory`와 같은 규약 — `unchanged`·`unknown` 뒤의 stale 행은 읽지 않는다).
  const priorEvents = asString(asset.nblOtherStateHistoryMode) === "changed" ? asArray<{ kind?: string; buildingKindBefore?: string }>(asset.nblOtherStateEvents).map((e) => ({ kind: asString(e.kind), buildingKindBefore: asString(e.buildingKindBefore) })) : [];
  const metroRaw = consumesMetropolitanArea(landType) || housePriorNeedsMetropolitan(landType, zoneType, priorEvents, transferDate) ? asString(asset.nblIsMetropolitanArea) : "";
  const isMetropolitanArea: boolean | undefined =
    metroRaw === "yes" ? true : metroRaw === "no" ? false : undefined;

  // 소재지 행정구역 단위 — 법 §104의3①1호나목·3호가목 지역 열거(읍·면 제외) 판정용.
  // 빈값·미지원 값은 undefined로 접는다(자동 추정 금지 — 엔진이 판정 불가로 경고).
  const divisionRaw = asString(asset.nblLandDivision);
  const landDivision: LandDivision | undefined =
    divisionRaw === "dong" || divisionRaw === "eup_myeon" ? divisionRaw : undefined;

  // 개발제한구역 — 그 값을 **판정에 쓰는 조합**(농지·목장 + 주·상·공 / 임야 + ③1의2호 선언 + 주·상·공)에만 싣는다.
  // ⑤ 렌더·④·⑧과 같은 엔진 술어(`consumesDevelopmentRestrictionZone`) — 숨은 stale 값이 판정에 닿지 않게 한다.
  const isDevelopmentRestrictionZone: boolean | undefined = consumesDevelopmentRestrictionZone(
    landType,
    zoneType,
    asBool(asset.nblExemptAncestor8YearFarming),
  )
    ? asBool(asset.nblIsDevelopmentRestrictionZone)
    : undefined;

  // 공동소유 지분 — engine.ts applyCoOwnershipRatio가 소비.
  // residenceHistories만 있어도, ratio≠1만 있어도 ownerProfile 생성.
  const ownershipRatio = parseOwnershipRatio(asset, parseNumber);
  const ownerProfile =
    residenceHistories.length > 0 || ownershipRatio !== 1
      ? { residenceHistories, ...(ownershipRatio !== 1 ? { ownershipRatio } : {}) }
      : undefined;

  // NBL-STATE-HISTORY-E2 — 기타토지 소유기간 중 건축물 신축·멸실 이력. `buildOtherLand`가 `changed`일 때 건축물 유무를 사건에서 파생한다.
  const landStateHistory = buildLandStateHistory(asset, landType, parseDate, parseNumber);
  // NBL-STATE-HISTORY-E3-② — 업종 영위 기간(개시·폐업) · 과세기간별 수입금액. 토글 OFF·업종 없음이면 `undefined`(키 없음).
  const revenueHistory = buildRevenueHistory(asset, landType, parseNumber, parseDate);

  return {
    landType, landArea, zoneType, acquisitionDate, transferDate,
    isDevelopmentRestrictionZone,
    // §168조의14② 양도일 의제 (기간기준 전용)
    // 의제를 소비하지 않는 지목(주택·건물 부수토지)에는 싣지 않는다 — 적용되지 않은 의제를 적용했다고 말하지 않게(NBL2611-B1).
    deemedTransferReason: (consumesPeriodJudgmentDate(landType) ? (asString(asset.nblDeemedTransferReason) || "none") : "none") as DeemedTransferReason,
    deemedTransferDate:   consumesPeriodJudgmentDate(landType) ? parseDate(asString(asset.nblDeemedTransferDate)) : undefined,
    nonHeirBequest:       isNonHeirBequest(asset) || undefined,
    carryoverOwnership:   asString(asset.acquisitionCause) === "carryover_gift" || undefined,
    farmingSelf:             asBool(asset.nblFarmingSelf),
    // 조특령 §66⑭ 결격 과세기간 — 「소득세법 시행령」 §168의8② 후단 준용 (E2-09).
    // 형식 오류 토큰은 ⑧ validate가 이미 차단했으므로 여기서는 유효 연도만 실어 보낸다.
    disqualifiedTaxPeriods:  parseTaxPeriodYears(asString(asset.nblDisqualifiedTaxPeriods)).years,
    farmerResidenceDistance: parseNumber(asString(asset.nblFarmerResidenceDistance)),
    // ③2호 상속 3년은 농지에만 싣는다(임야·목장 상속 3년은 각 빌더가 지목으로 거른다)
    farmlandDeeming:         buildFarmlandDeeming(asset, isFarmlandType(landType) ? inheritanceStartDate : undefined, parseDate),
    forestDetail:            buildForestDetail(asset, landType, inheritanceStartDate),
    pasture:                 buildPasture(asset, landType, parseDate, parseNumber, inheritanceStartDate),
    villa:                   buildVilla(asset, landType, parseDate, parseNumber),
    otherLand:               buildOtherLand(asset, landType, parseNumber, parseDate, zoneType, landStateHistory, transferDate),
    ...(landStateHistory ? { landStateHistory } : {}),
    revenueTest:             buildRevenueTest(asset, landType, parseNumber, parseDate, transferDate, acquisitionDate),
    ...(revenueHistory ? { revenueHistory } : {}),
    unconditionalExemption:  buildUnconditionalExemption(asset, parseDate),
    urbanIncorporationDate,
    landDivision,
    isMetropolitanArea,
    ...(landLocation ? { landLocation } : {}),
    ...(adjacentSigunguCodes && adjacentSigunguCodes.length > 0 ? { adjacentSigunguCodes } : {}),
    ...(reorgAdjacentSigunguCodes.length > 0 ? { reorgAdjacentSigunguCodes } : {}),
    ...(ownerProfile ? { ownerProfile } : {}),
    businessUsePeriods,
    gracePeriods,
    isRealEstateDealerMatter,
    // 🔴 지목 gate — 주택부수토지·별장(REDIRECT 시 주택부수토지로 재분류)에서만 소비한다 (V1-a).
    //    종전에는 `nblLandType`과 무관하게 무조건 매핑했고 지목 전환 시 이 값을 리셋하는 코드도
    //    없어, 「주택부수토지로 정착면적 입력 → 지목을 별장으로 변경」한 사용자가 **화면 어디에도
    //    보이지 않는 stale 값**으로 §168의12 배율 판정을 받았다.
    housingFootprint:
      landType === "housing_site" || landType === "villa_land"
        ? parseNumber(asString(asset.nblHousingFootprint))
        : undefined,
  };
}

/**
 * nblOwnershipRatio 파싱 헬퍼.
 * Orchestrator 에서 applyCoOwnershipRatio() 호출 시 사용.
 *
 * 값의 출처는 자산-수준 「공유 지분율」(%)이다 — ④ `buildNonBusinessLandRaw`가 [0..1]로
 * 파생해 싣는다(2026-09-04, NBL 전용 지분 입력칸 폐지). 여기서는 그 규약을 신뢰하지 않고
 * 범위를 다시 접는다 — 레거시 페이로드가 그대로 도달할 수 있기 때문이다.
 *
 * @returns 0 < ratio < 1 이면 해당 값, 그 외 1 반환.
 */
export function parseOwnershipRatio(
  asset: Record<string, unknown>,
  parseNumber: (s: string) => number | undefined,
): number {
  const raw = parseNumber(asString(asset.nblOwnershipRatio));
  if (raw === undefined || raw <= 0 || raw >= 1) return 1;
  return raw;
}
