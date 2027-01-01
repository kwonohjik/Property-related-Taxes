/**
 * ⑫ NBL 정밀판정 raw 페이로드 교차 검증 (NBL2611-B1 · R05) — ⑧ `validateNblDetailedJudgment`의 거울.
 *
 * 여기 있는 규칙은 모두 «200 + 다른 세액»이던 것이다(엔진이 빈·역순 행을 버리고, 직전 쌍의 한쪽 없이 비율②를 빼고,
 * 지목이 비면 「지목 분류 불가 — 비사업용 간주」로 접는다). 조건은 ⑧과 **같은 술어·같은 helper·같은 문구**를 쓴다 —
 * 어긋나면 「⑧ 통과 ↔ ⑫ 400」 모순이다(14지점 ⑧·⑫).
 *
 * 게이트(⑧과 동일):
 *  · `nblUseDetailedJudgment`가 꺼져 있으면 아무것도 보지 않는다 — ④는 켜짐일 때만 raw를 싣지만 직접 호출자는 stale 값을 실을 수 있다.
 *  · 무조건 사업용 의제가 성립하면 지목·기간 행 검증을 건너뛴다(⑧이 같은 이유로 건너뛴다 — 그 칸은 화면에서 비활성이다).
 *    성립 여부는 엔진 판정을 raw에서 다시 돌려 얻는다(`isNblRawUnconditionallyExempt`).
 *  · 행 검증은 그 행을 **실제로 쓰는 지목**에만 건다(`nbl-period-rows-scope` — 지목을 바꿔 남은 stale 행 거부 방지).
 */
import { z } from "zod";
import { isNblRawUnconditionallyExempt } from "@/lib/calc/non-business-land-request";
import { nblBusinessUsePeriodsApply, nblResidenceHistoryApplies } from "@/lib/calc/nbl-period-rows-scope";
import { parseAmount, parseDecimal } from "@/lib/calc/number-parse";
import { nblPastureLivestockIssueOf } from "@/lib/calc/nbl-pasture-livestock";
import { getZoneAreaMultiplier } from "@/lib/tax-engine/local-tax-zone-multiplier";
import { resortAreaIssue } from "@/lib/tax-engine/non-business-land/resort-area-issue";
import { demolishedInputIssue } from "@/lib/tax-engine/non-business-land/demolished-input-issue";
import { demolishedRowFactIssue } from "@/lib/tax-engine/non-business-land/demolished-row-facts";
import { nblStateHistoryIsRead } from "@/lib/calc/nbl-other-state-history-read";
import { consumesHousingStateHistory } from "@/lib/tax-engine/non-business-land/land-category";
import type { PropertyTaxBasis } from "@/lib/tax-engine/non-business-land/property-tax-basis";
import { graceRowIssue, type GraceRowLike } from "@/lib/tax-engine/non-business-land/grace-row-issue";
import { deemedTransferDateIssue, deemedTransferDateIssueMessage } from "@/lib/tax-engine/non-business-land/deemed-transfer-date-range";
import { consumesPeriodJudgmentDate } from "@/lib/tax-engine/non-business-land/land-category";
import { consumesStateHistory } from "@/lib/tax-engine/non-business-land/land-category";
import { stateEventSequenceIssue } from "@/lib/tax-engine/non-business-land/other-land-state-history";
import type { StateEventRowLike } from "@/lib/tax-engine/non-business-land/other-land-state-history";
import { stateEventSubjectOf } from "@/lib/tax-engine/non-business-land/other-land-state-history";
import {
  LAND_TYPE_REQUIRED_MESSAGE,
  PRIOR_REVENUE_LAND_VALUE_REQUIRED_MESSAGE,
  VILLA_NO_USE_REQUIRED_MESSAGE,
} from "@/lib/tax-engine/non-business-land/nbl-validation-messages";
import { periodRowIssue, periodRowIssueField, periodRowIssueMessage } from "@/lib/tax-engine/non-business-land/period-row-issue";
import { priorRevenueWithoutLandValue } from "@/lib/tax-engine/non-business-land/revenue-test";
import { revenueStartDateAfterTransfer } from "@/lib/tax-engine/non-business-land/revenue-test";
import { REVENUE_START_DATE_AFTER_TRANSFER_MESSAGE } from "@/lib/tax-engine/non-business-land/nbl-validation-messages";
import { hoRequiredInputIssue } from "@/lib/tax-engine/non-business-land/other-land-ho-meta";
import { wholesaleItemIssue } from "@/lib/tax-engine/non-business-land/revenue-wholesale-item";
import { revenueHistoryInputIssue } from "@/lib/tax-engine/non-business-land/revenue-history";
import { revenueParcelsInputIssue, REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE, type RevenueParcelRowRaw } from "@/lib/tax-engine/non-business-land/revenue-parcels-issue";
import { householdHousePeriodIssue, type HouseholdHousePeriodRowLike } from "@/lib/tax-engine/non-business-land/household-house-period-issue";

interface DatedRow {
  startDate?: string;
  endDate?: string;
}

/** raw 페이로드 중 이 refine이 읽는 키만 — `nonBusinessLandRawSchema`의 부분집합. */
export interface NblRawRefineInput {
  nblUseDetailedJudgment: boolean;
  nblLandType: string;
  acquisitionDate?: string;
  transferDate?: string;
  nblDeemedTransferReason?: string;
  nblDeemedTransferDate?: string;
  nblBusinessUsePeriods?: DatedRow[];
  nblFarmlandIsSickElderlyRental?: boolean;
  nblFarmlandSickRentalPeriods?: DatedRow[];
  nblPastureLivestockPeriods?: DatedRow[];
  nblPastureLivestockType?: string;
  nblPastureLivestockCount?: string;
  nblPastureExtraLivestock?: { livestockType: string; livestockCount: string }[];
  nblPastureCountUnavailable?: boolean;
  nblVillaUsePeriods?: DatedRow[];
  nblResidenceHistories?: DatedRow[];
  nblVillaNoUseConfirmed?: boolean;
  nblGracePeriods?: GraceRowLike[];
  nblRevenueBusinessType?: string;
  nblRevenueCurrentBusinessStartDate?: string;
  nblRevenuePriorRevenue?: string;
  nblRevenuePriorDeposit?: string;
  nblRevenuePriorRentDays?: string;
  nblRevenueCommonApportion?: boolean;
  nblRevenuePriorCommonRevenue?: string;
  nblRevenuePriorLandValue?: string;
  nblZoneType?: string;
  nblOtherPropertyTaxType?: string;
  nblOtherPropertyTaxBasis?: string;
  nblOtherDemolishedFloorArea?: string;
  nblOtherDemolishedOn?: string;
  nblOtherHasBuilding?: boolean;
  nblOtherStateHistoryMode?: string;
  /** ⑫ 사건 행 — 공용 issue leaf(`stateEventSequenceIssue`)가 읽는 칸 전부(`StateEventRowLike` — `buildingKindBefore` 포함 · 단일 소스). 칸이 늘면 leaf 타입을 따른다(E3-③ 후속 L3: 종전에는 `kind`·`date`만 선언돼 읽는 칸이 타입에 없었다 — 런타임 무변경). */
  nblOtherStateEvents?: StateEventRowLike[];
  /** E3-④ ⑫′ 행 — 공용 leaf `householdHousePeriodIssue`가 읽는 칸(`HouseholdHousePeriodRowLike` · 단일 소스). */
  nblOtherHouseholdHousePeriods?: HouseholdHousePeriodRowLike[];
  nblOtherRelatedBusinessType?: string;
  nblOtherResortParkingStdArea?: string;
  nblOtherResortParkingActualArea?: string;
  nblOtherResortBuildingFloorArea?: string;
  nblOtherResortBuildingArea?: string;
  nblOtherStandardAreaLimit?: string;
  nblOtherMaxAnnualArea?: string;
  nblOtherYouthCapacity?: string;
  nblOtherMinGarageArea?: string;
  nblOtherPrivateInvestCompletionDate?: string;
  nblRevenueWholesaleItem?: string;
  nblRevenueWholesaleInMarket?: boolean;
  nblRevenuePeriodOn?: boolean;
  nblRevenueBusinessEndDate?: string;
  nblRevenueYearRows?: { year: string; revenue?: string; landValue?: string }[];
  /** 수입금액비율 필지별 계산 — 공용 leaf `revenueParcelsInputIssue`가 읽는 칸(`RevenueParcelRowRaw` · 단일 소스) */
  nblRevenuePerParcel?: boolean;
  nblRevenueParcels?: RevenueParcelRowRaw[];
  acquisitionArea?: string;
}

export function refineNonBusinessLandRaw(raw: NblRawRefineInput, ctx: z.RefinementCtx): void {
  if (!raw.nblUseDetailedJudgment) return;
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });

  const exempt = isNblRawUnconditionallyExempt(raw as unknown as Record<string, unknown>);
  if (exempt) return;

  // NBL2611-V6-PU11 — 지목이 비었고 의제도 성립하지 않으면 엔진이 「지목 분류 불가 — 비사업용 간주」로 접는다(⑧ 지목 필수와 같다).
  if (!raw.nblLandType) {
    issue(["nblLandType"], LAND_TYPE_REQUIRED_MESSAGE);
    return;
  }
  const landType = raw.nblLandType as Parameters<typeof nblBusinessUsePeriodsApply>[0];

  // NBL-STATE-HISTORY-E2 — 소유기간 중 건축물 사건: `changed`일 때만 행·순서·0건을 검사한다(⑧ 거울 — 같은 leaf · 같은 문구). **하한(소유 시작 전 사건) 규칙은 ⑫에 없다** —
  // 컴패니언 스키마가 지분 raw마다 이 refine을 돌려 늦게 취득한 지분이 400이 되기 때문이다(엔진은 지분 소유기간으로 클립). `""`·`unchanged`·`unknown`은 막지 않는다(현행).
  let stateRowIssued = false;
  if (consumesStateHistory(landType) && raw.nblOtherStateHistoryMode === "changed") {
    // E3-1b — 「건축물 없는 구간 위 구분 변경」 차단 규칙이 삭제돼 초기 건축물 상태(`tailHasBuilding`)를 넘기지 않는다(순서 검증은 `kind`·`date`만 본다).
    // E3-③ — 주택부수토지 카드는 `subject: "house"`(문구 «주택 사건» + 구조 규칙 D-1·D-2)로 같은 leaf를 부른다. 정착면적 규칙(Q-10 (가))은 ⑧만 가진다 — 직접 API는 400 없이 엔진이 접는다(UI 통과 ↔ API 400 모순 방지).
    const stateIssue = stateEventSequenceIssue(raw.nblOtherStateEvents ?? [], { transferDate: raw.transferDate ?? "", subject: stateEventSubjectOf(landType) });
    if (stateIssue) issue(stateIssue.index === null ? ["nblOtherStateEvents"] : ["nblOtherStateEvents", stateIssue.index, stateIssue.field], stateIssue.message);
    stateRowIssued = !!stateIssue;
    // E3-⑤ E3f-2 — 나대지 구간 근거 «철거ㆍ멸실»의 사실 칸 4개(⑧ `demolishedRowFactError`의 거울 — 같은 leaf `demolishedRowFactIssue` · 같은 `nblStateHistoryIsRead` · 같은 문구).
    // 요구 칸 = 엔진 `demolishedRequiredFacts` ∧ 엔진이 이력을 읽을 때만(UQ-8 (가)). 사건 행 결함이 있으면 날짜를 못 읽어 요구 집합이 비므로 중복 안내하지 않는다. ④가 요구 칸만 싣는다(직접 호출자의 stale 값은 읽지 않는다).
    if (!stateIssue) {
      const house = consumesHousingStateHistory(landType);
      const events = raw.nblOtherStateEvents ?? [];
      const factIssue = demolishedRowFactIssue({
        events,
        fallbackHasBuilding: house || !!raw.nblOtherHasBuilding,
        tailKind: house ? "house" : undefined,
        historyRead: () => nblStateHistoryIsRead(raw as unknown as Record<string, unknown>),
        zoneType: raw.nblZoneType ?? "",
      });
      if (factIssue) issue(["nblOtherStateEvents", factIssue.index, factIssue.field], factIssue.message);
    }
  }

  // NBL-STATE-HISTORY-E3-④ — 13호 세대 주택 소유 기간 행: 13호일 때만 **구조**(빈·해석 불가·역순·같은 날·양도일 이후 시작)를 검사한다(⑧ HH-3 거울 — 같은 leaf `householdHousePeriodIssue` · 같은 문구).
  // ⑧만 가진 규칙(질문 «세대 주택 소유 여부» 미선택 · «있음»인데 행 0건)은 ⑫에 없다 — 직접 API·엔진은 행 없음 = 현행(Q-4 (가)). R-1 술어(읽는 조건)는 ⑫가 재현하지 않는다(토지 면적이 지분 환산·꼬리 건물 파생이라 raw로 닫히지 않는다) —
  // ④가 술어 거짓이면 `[]`를 보내므로 화면 경로는 400이 없고, 13호이면서 읽지 않는 상태의 직접 API stale 행은 구조 결함만 400이다(엔진은 그 행을 읽지 않는다).
  if (raw.nblLandType === "other_land" && raw.nblOtherRelatedBusinessType === "vacant_lot_1household" && (raw.nblOtherHouseholdHousePeriods?.length ?? 0) > 0) {
    const hh = householdHousePeriodIssue(raw.nblOtherHouseholdHousePeriods!, { transferDate: raw.transferDate });
    if (hh) issue(["nblOtherHouseholdHousePeriods", hh.index, hh.field], hh.message);
  }

  // NBL2611-V8-VL02 — 기간 행: 빈·해석 불가·역순·같은 날 (⑧ rowArrays와 같은 4종·같은 적용 지목)
  const rowArrays: ReadonlyArray<{ key: string; rows: DatedRow[] | undefined; what: string; applies: boolean }> = [
    { key: "nblBusinessUsePeriods", rows: raw.nblBusinessUsePeriods, what: "사업용 사용기간(자경 등)", applies: nblBusinessUsePeriodsApply(landType) },
    // §168의8③7호 — ⑧ rowArrays와 같은 게이트(농지 ∧ 토글). 「토글 ON·0행」은 ⑧만 막는다(직접 API·엔진은 행 없음 = 7호 미적용 + 경고).
    { key: "nblFarmlandSickRentalPeriods", rows: raw.nblFarmlandSickRentalPeriods, what: "부득이한 사유 임대 기간(시작일은 사유 발생일)", applies: raw.nblLandType === "farmland" && !!raw.nblFarmlandIsSickElderlyRental },
    { key: "nblPastureLivestockPeriods", rows: raw.nblPastureLivestockPeriods, what: "목장 축산기간", applies: raw.nblLandType === "pasture" },
    { key: "nblVillaUsePeriods", rows: raw.nblVillaUsePeriods, what: "별장 사용기간", applies: raw.nblLandType === "villa_land" },
    { key: "nblResidenceHistories", rows: raw.nblResidenceHistories, what: "거주 이력", applies: nblResidenceHistoryApplies(landType) },
  ];
  for (const { key, rows, what, applies } of rowArrays) {
    if (!applies) continue;
    (rows ?? []).forEach((r, i) => {
      const kind = periodRowIssue(r.startDate, r.endDate, { inclusiveEnd: true });
      if (kind) issue([key, i, periodRowIssueField(kind)], periodRowIssueMessage(what, i, kind, r.startDate, r.endDate));
    });
  }

  // NBL2611-V8-VL02 — 유예 행(⑧ `nblGracePeriods` 검증과 같은 helper) — 칸은 지목과 무관하게 화면에 있다
  // 「취득 전 개시일」(집행기준 104의3-168의14-3)은 여기서 막지 않는다(취득일을 넘기지 않는다) — 축 B 둘째 이후 지분은 첫 카드의 유예 행을
  // 자기 취득일로 싣는데(`buildFractionalShareNblRecord`) 그 지분에는 고칠 칸이 없다. 그 지분 취득 전부터 이어진 제한은 그 지분에 인정되지 않으므로
  // 엔진(`resolveGraceIntervals`)이 그 행을 그 지분에서만 뺀다. 첫 카드의 행은 ⑧이 막는다.
  (raw.nblGracePeriods ?? []).forEach((g, gi) => {
    const gIssue = graceRowIssue(g, gi, { transferDate: raw.transferDate });
    if (gIssue) issue(["nblGracePeriods", gi, gIssue.part], gIssue.message);
  });

  // 영 §168의10③ — 목장 기준면적의 축종·두수: 엔진이 읽을 때만(⑧과 같은 함수 · 같은 문구). 비우면 면적기준이 조용히 생략돼 전량 사업용이 된다.
  const livestock = nblPastureLivestockIssueOf(raw);
  if (livestock)
    issue(
      livestock.index > 0 ? ["nblPastureExtraLivestock", livestock.index - 1, livestock.part] : [livestock.part === "livestockType" ? "nblPastureLivestockType" : "nblPastureLivestockCount"],
      livestock.message,
    );

  // NBL2611-Q-12 (a) — 별장 사용기간 0행은 «사용 없음» 명시 확인이 있어야 한다
  if (raw.nblLandType === "villa_land" && (raw.nblVillaUsePeriods ?? []).length === 0 && !raw.nblVillaNoUseConfirmed)
    issue(["nblVillaNoUseConfirmed"], VILLA_NO_USE_REQUIRED_MESSAGE);

  // NBL2611-V2-PR04 — 양도일 의제일은 취득 이후·양도 이전 (의제 적용 지목 + 사유 선택 + 의제일 입력 시)
  const reason = raw.nblDeemedTransferReason;
  if (consumesPeriodJudgmentDate(landType) && reason && reason !== "none" && raw.nblDeemedTransferDate) {
    const kind = deemedTransferDateIssue(raw.nblDeemedTransferDate, raw.acquisitionDate, raw.transferDate);
    if (kind)
      issue(
        ["nblDeemedTransferDate"],
        deemedTransferDateIssueMessage(kind, raw.nblDeemedTransferDate, raw.acquisitionDate ?? "", raw.transferDate ?? ""),
      );
  }

  // NBL2611-V9-DM06 — 직전 수입 쪽만 있고 직전 토지가액이 없으면 비율②가 조용히 빠진다 (업종 선택 시)
  const bt = raw.nblRevenueBusinessType;
  // 필지별 계산이 켜지면 엔진이 자산 단위 금액 칸을 읽지 않는다 — 읽지 않는 칸을 막지 않는다(⑧도 같은 술어로 건너뛴다).
  const perParcel = !!raw.nblRevenuePerParcel && (raw.nblRevenueParcels?.length ?? 0) >= 2;
  if (
    raw.nblLandType === "other_land" &&
    bt &&
    bt !== "none" &&
    !perParcel &&
    priorRevenueWithoutLandValue({
      priorRevenue: parseAmount(raw.nblRevenuePriorRevenue || "0"),
      priorDeposit: parseAmount(raw.nblRevenuePriorDeposit || "0"),
      priorRentDays: parseAmount(raw.nblRevenuePriorRentDays || "0"),
      commonApportion: !!raw.nblRevenueCommonApportion,
      priorCommonRevenue: parseAmount(raw.nblRevenuePriorCommonRevenue || "0"),
      priorLandValue: parseAmount(raw.nblRevenuePriorLandValue || "0"),
    })
  )
    issue(["nblRevenuePriorLandValue"], PRIOR_REVENUE_LAND_VALUE_REQUIRED_MESSAGE);

  // NBL2611-D1 (DM-01) — 당해 사업개시일은 양도일 이전 (⑧ 수입금액비율 블록과 같은 술어·같은 문구)
  if (
    raw.nblLandType === "other_land" &&
    bt &&
    bt !== "none" &&
    revenueStartDateAfterTransfer(raw.nblRevenueCurrentBusinessStartDate, raw.transferDate)
  )
    issue(["nblRevenueCurrentBusinessStartDate"], REVENUE_START_DATE_AFTER_TRANSFER_MESSAGE);

  // NBL-STATE-HISTORY-E3-② — 업종 영위 기간(폐업일·연도 행): 「영위 기간」 토글이 켜졌을 때만(⑧ 거울 — 같은 leaf · 같은 문구). 개시일 규칙은 위 DM-01 블록이 맡는다.
  // **하한(개시일·폐업일이 소유 시작 전) 규칙은 ⑫에 없다** — 컴패니언 스키마가 지분 raw마다 이 refine을 돌려 늦게 취득한 지분이 400이 되기 때문이다(엔진은 소유기간으로 자른다). 비어 있는 금액·누락 연도는 «모름»이라 막지 않는다.
  if (raw.nblLandType === "other_land" && bt && bt !== "none" && raw.nblRevenuePeriodOn) {
    const rh = revenueHistoryInputIssue({ startDate: raw.nblRevenueCurrentBusinessStartDate, endDate: raw.nblRevenueBusinessEndDate, transferDate: raw.transferDate, rows: raw.nblRevenueYearRows });
    if (rh) issue(rh.index === undefined ? [rh.field] : [rh.field, rh.index, rh.part!], rh.message);
  }

  // 수입금액비율 필지별 계산(영 §168의11② 후단) — 토글이 켜지고 필지가 2건 이상일 때만(⑧ 거울 — 같은 leaf · 같은 문구). 영위 기간과는 함께 쓸 수 없다(⑧ 같은 문구).
  if (raw.nblLandType === "other_land" && bt && bt !== "none" && perParcel) {
    if (raw.nblRevenuePeriodOn) issue(["nblRevenuePerParcel"], REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE);
    const rp = revenueParcelsInputIssue({ rows: raw.nblRevenueParcels, landArea: raw.acquisitionArea });
    if (rp) issue(rp.index === undefined ? ["nblRevenueParcels"] : ["nblRevenueParcels", rp.index, rp.part], rp.message);
  }

  // NBL2611-V9-DM09 — 6호 휴양시설 2·3호는 «상한 이내 실제 면적» — 상한만 있고 실제 면적이 없으면 400 (⑧ 휴양시설 블록과 같은 술어·같은 문구)
  if (raw.nblLandType === "other_land" && raw.nblOtherRelatedBusinessType === "resort") {
    const resort = resortAreaIssue({
      parkingStd: parseDecimal(raw.nblOtherResortParkingStdArea),
      parkingActual: parseDecimal(raw.nblOtherResortParkingActualArea),
      buildingFloor: parseDecimal(raw.nblOtherResortBuildingFloorArea),
      buildingActual: parseDecimal(raw.nblOtherResortBuildingArea),
      zoneMapped: !!getZoneAreaMultiplier(raw.nblZoneType ?? ""),
    });
    if (resort) {
      const key = { parkingActual: "nblOtherResortParkingActualArea", parkingStd: "nblOtherResortParkingStdArea", buildingActual: "nblOtherResortBuildingArea" } as const;
      issue([key[resort.part]], resort.message);
    }
  }

  // NBL2611-V7-S — 선택한 호의 단순 필수 입력(호 메타 표 `requiredInput`: 기준면적·최대면적·수용정원·최저차고기준면적·3호 조성 완료일). ⑧ `validateNblOtherLand`와 같은 표·같은 문구.
  if (raw.nblLandType === "other_land") {
    const ho = hoRequiredInputIssue(raw.nblOtherRelatedBusinessType, (f) => (raw as unknown as Record<string, string | undefined>)[f], parseDecimal);
    if (ho) issue([ho.field], ho.message);
  }

  // NBL2611-V7-S · Q-6 (다) — 12호 도소매업은 품목 필수(규칙 §83조의4⑭). 시장 요건 불충족은 400이 아니라 12호 불인정이다(엔진).
  if (raw.nblLandType === "other_land") {
    const wh = wholesaleItemIssue({ businessType: raw.nblRevenueBusinessType, wholesaleItem: raw.nblRevenueWholesaleItem, wholesaleInMarket: raw.nblRevenueWholesaleInMarket });
    if (wh?.kind === "missing") issue(["nblRevenueWholesaleItem"], wh.message);
  }

  // NBL2611-V1-A (Q-1) — 철거ㆍ멸실 근거는 면적 범위를 계산할 사실(철거 전 바닥면적 · 배율표에 있는 용도지역)이 있어야 한다 (⑧ `validateNblOtherLand`와 같은 술어·같은 문구).
  // E3-⑤ E3f-1b (Q-5 (가)) — 철거ㆍ멸실일도 필수다: 이력의 철거 행이 날짜를 대지 않을 때만(⑤가 새 칸을 그리는 조건과 같다 — `demolishedOnRequired`) 새 칸이 필요하고, 비었거나 양도일 이후면 400.
  // 근거 미선택은 막지 않는다 — 엔진이 종합합산 + 확인 필요로 접는다. 철거 행 자체의 결함은 위 사건 행 검증이 먼저 말하므로 철거ㆍ멸실일 안내를 중복하지 않는다(K-16d).
  if (raw.nblLandType === "other_land") {
    const demolished = demolishedInputIssue({
      declared: (raw.nblOtherPropertyTaxType || "comprehensive") as Parameters<typeof demolishedInputIssue>[0]["declared"],
      // NBL-STATE-HISTORY-E2 — `changed`이면 사건에서 파생한 양도일 현재 유무(⑭ 매퍼와 같은 함수 — 3중 패턴). 모드·사건은 와이어 값 그대로(④가 `changed`가 아니면 `""`·`[]`를 보낸다).
      mode: raw.nblOtherStateHistoryMode,
      events: raw.nblOtherStateEvents ?? [],
      rawHasBuilding: !!raw.nblOtherHasBuilding,
      basis: (raw.nblOtherPropertyTaxBasis || undefined) as PropertyTaxBasis | undefined,
      demolishedOn: raw.nblOtherDemolishedOn,
      transferDate: raw.transferDate,
      floorArea: parseDecimal(raw.nblOtherDemolishedFloorArea),
      zoneType: raw.nblZoneType ?? "",
      zoneMapped: !!getZoneAreaMultiplier(raw.nblZoneType ?? ""),
    });
    if (demolished && !(demolished.part === "demolishedOn" && stateRowIssued))
      issue([demolished.part === "demolishedOn" ? "nblOtherDemolishedOn" : demolished.part === "floorArea" ? "nblOtherDemolishedFloorArea" : "nblZoneType"], demolished.message);
  }
}
