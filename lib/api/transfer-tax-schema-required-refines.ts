/**
 * 양도세 ⑫ — **엔진이 필요로 하는데 Zod가 비워 두게 두던 값**을 ⑧과 같은 조건으로 요구한다
 * (2026-09-30 Zod↔엔진 필수 점검 · 계획서 `docs/00-pm/zod-engine-required-mismatch.plan.md`).
 *
 * 여기 있는 항목은 모두 비워 보내면 400이 아니라 **200 + 다른 세액**이었다(엔진·라우터가 빈 값을 0·기본값·
 * 다른 분기로 조용히 채운다). 조건은 각 항목에 적은 ⑧ 위치의 거울이다 — 어긋나면 「⑧ 통과 ↔ ⑫ 400」
 * 모순이 된다(14지점 ⑧·⑩).
 */
import { refineParcels } from "./transfer-tax-schema-parcel-refines";
import { householdBuildingResidenceOverflow, redevCompletionDateRequiredForHolding } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { redevCompletionAfterTransfer } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { redevGiftPriorResidenceBeforeGift } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { successorGiftHouseholdConsolidates } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { successorGiftHouseholdStartIssue } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { z } from "zod";
import { bgRoundMarriageBirthApiIssue } from "@/lib/calc/transfer-bg-round-marriage-birth";
import { bgR6PriorGiftIssue } from "@/lib/calc/transfer-bg-r6-gate";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { PRE_DESIGNATION_CONTRACT_EXCLUSION } from "@/lib/tax-engine/legal-codes/transfer-house";
import { successorAptMaxResidenceMonths } from "@/lib/tax-engine/redevelopment-lthd";
import { toDate } from "./date-coerce";
import { refineBgDonorBuilt } from "./transfer-tax-schema-donor-built";
import { refineGbBgCarryoverBundled } from "./transfer-tax-schema-donor-built";
import { refineGbBgCarryoverParts } from "./transfer-tax-schema-donor-built";
import { refineBgMarketValueByPart } from "./transfer-tax-schema-donor-built";
import { collateralForcesStdAcquisition } from "./transfer-tax-schema-collateral-win";
import { bgActualAcquisitionMissing } from "./transfer-tax-schema-collateral-win";
import { refineCarryoverTaxation } from "./transfer-tax-schema-companion-refines";
import { refineRedevOriginalMemberOrder } from "./transfer-tax-schema-redev-order-refine";
import { refineRedevApprovalBeforeTransfer } from "./transfer-tax-schema-redev-order-refine";
import { redevCompletionRequiredMessage } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { carryoverDebtPiecesUnsupportedReason } from "@/lib/tax-engine/carryover-debt-pieces-scope";
import {
  refineMixedUsePresence,
  refineMixedUseNoCarryover,
} from "./transfer-tax-schema-mixed-use";
import { refineGbPropertyRequired } from "./transfer-tax-schema-required-refines-gb";
import { refinePreDeemedPurchaseGbPlacement } from "./transfer-tax-schema-pre-deemed-purchase";
import { refineGbSharesPropertyRequired } from "./transfer-tax-schema-required-refines-gb";
import { refineGbValuationPresent } from "./transfer-tax-schema-required-refines-gb";
import { refineHouseholdRequiredInputs, type HouseholdRefineInput } from "./transfer-tax-schema-household-refines";
import { refineRequiredInputs2a, type Required2aLike } from "./transfer-tax-schema-required-refines-2a";
import { twoHouseExclusionStatusConflict } from "@/lib/calc/two-house-exclusion-status";
import { twoHouseExclusionStatusIssue } from "@/lib/calc/two-house-exclusion-status";
import { dayCareUsageStatusConflict } from "@/lib/calc/daycare-usage-status";
import { dayCareUsageStatusIssue } from "@/lib/calc/daycare-usage-status";
import { employeeHousingEndAfterTransferIssue } from "@/lib/calc/employee-housing-usage-status";
import { employeeHousingUsageStatusConflict } from "@/lib/calc/employee-housing-usage-status";
import { employeeHousingUsageStatusIssue } from "@/lib/calc/employee-housing-usage-status";
import { duplicateUnavoidableOutsideCapitalRows } from "@/lib/calc/house-row-required-issues";
import { duplicateUnavoidableOutsideCapitalMessage } from "@/lib/calc/house-row-required-issues";
import { priorGiftDateAfterIssue } from "@/lib/calc/prior-gift-date-rule";
import { carryoverResidenceBasisText } from "@/lib/calc/residence-interval-validate";

type Issue = (path: (string | number)[], message: string) => void;
const issuer = (ctx: z.RefinementCtx): Issue => (path, message) =>
  ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
const positive = (v: number | undefined) => typeof v === "number" && v > 0;

type HouseRow = {
  id?: string;
  employeeHousingInUse?: boolean;
  employeeHousingEndDate?: string;
  isUnavoidableReason?: boolean;
  unavoidableResidenceYears?: number;
  unavoidableReasonResolvedDate?: string;
  unavoidableReasonUnresolved?: boolean;
  isLitigationHousing?: boolean;
  litigationAcquisitionDate?: string;
  litigationPending?: boolean;
  acquisitionOfficialPrice?: number;
  isEmployeeHousing?: boolean;
  freeProvisionYears?: number;
  isDayCareCenter?: boolean;
  dayCareOperationYears?: number;
  dayCareEndDate?: string;
  dayCareInUse?: boolean;
  isTaxIncentiveRental?: boolean;
  rentalPeriodYears?: number;
  rentalStartDate?: string;
  isUnavoidableOutsideCapital?: boolean;
  isRedevelopmentZone?: boolean;
  redevelopmentZoneUnknown?: boolean;
  saleDepositReceived?: boolean;
};

/**
 * 보유 주택 명부 — 중과 배제 특례의 기간·기준시가 (⑧ `transfer-tax-validate.ts` 명부·양도 주택 배제 검증).
 * 비우면 엔진이 0으로 읽어(`multi-house-surcharge-exclusion.ts`) 배제가 조용히 빠지고 중과된다.
 */
export function refineHouseExclusionInputs(
  houses: ReadonlyArray<HouseRow> | undefined,
  ctx: z.RefinementCtx,
  /** MHS2612-MS-23 — 사원용 제공 상태 검사용(종료일 > 양도일 · 양도 행 건너뛰기) */
  transferDate?: string,
  sellingHouseId?: string,
) {
  const issue = issuer(ctx);
  (houses ?? []).forEach((h, i) => {
    if (h.isUnavoidableReason) {
      if (!positive(h.unavoidableResidenceYears))
        issue(["houses", i, "unavoidableResidenceYears"], "부득이한 사유 주택은 거주기간(년)이 필요합니다 (소득세법 시행령 §167의10①3호)");
      if (!positive(h.acquisitionOfficialPrice))
        issue(["houses", i, "acquisitionOfficialPrice"], "부득이한 사유 주택은 취득 당시 기준시가가 필요합니다 (소득세법 시행령 §167의10①3호)");
    }
    // §167의10①3호·7호 — 기산일(해소일·확정판결일)과 「양도일 현재 미해소·진행 중」은 택일이다. ⑧
    // `twoHouseExclusionStatusIssue`의 거울 + 택일 모순(빈 값 = 「모름」이 엔진에서 불성립으로 조용히 바뀌지 않게 막는다).
    const statusIssue = twoHouseExclusionStatusIssue(h) ?? twoHouseExclusionStatusConflict(h);
    if (statusIssue) issue(["houses", i, statusIssue.field], statusIssue.message);
    // MHS2612-MS-05 9호 단서 3상태 — 「모름」과 「예·아니오」(`isRedevelopmentZone`)는 택일이다. 같이 오면 어느 쪽이 답인지 알 수 없다.
    if (h.redevelopmentZoneUnknown === true && h.isRedevelopmentZone !== undefined)
      issue(["houses", i, "redevelopmentZoneUnknown"], "정비구역·사업시행구역 소재 여부는 「예·아니오」와 「모름」 중 하나만 보낼 수 있습니다");
    if (h.isEmployeeHousing && !positive(h.freeProvisionYears))
      issue(["houses", i, "freeProvisionYears"], "사원용 주택은 무상 제공 기간(년)이 필요합니다");
    // MHS2612-MS-23 §167의3④ — 10년 미만 사원용 주택의 제공 상태(미입력 · 택일 모순 · 종료일 > 양도일). ⑧ `houseSpecialUseIssue`의 거울.
    //   양도 행(`sellingHouseId`)은 건너뛴다 — 양도 주택 자신의 4호는 10년 이상만 보고, 제공 상태 칸은 다주택 중과 메뉴에만 있다(계산기엔 고칠 칸이 없다).
    if (!(sellingHouseId !== undefined && h.id === sellingHouseId)) {
      const employeeIssue =
        employeeHousingUsageStatusIssue(h) ?? employeeHousingUsageStatusConflict(h) ?? employeeHousingEndAfterTransferIssue(h, transferDate);
      if (employeeIssue) issue(["houses", i, employeeIssue.field], employeeIssue.message);
    }
    if (h.isDayCareCenter && !positive(h.dayCareOperationYears))
      issue(["houses", i, "dayCareOperationYears"], "어린이집은 운영 기간(년)이 필요합니다");
    // §167의3①8호의2 「사용하지 않게 된 날부터 6개월」 — 사용 종료일과 「사용 중」은 택일(⑧ `dayCareUsageStatusIssue`의 거울 + 모순).
    const dayCareIssue = dayCareUsageStatusIssue(h) ?? dayCareUsageStatusConflict(h);
    if (dayCareIssue) issue(["houses", i, dayCareIssue.field], dayCareIssue.message);
    // 3호 「5년 이상 임대」 — 임대개시일·연수가 모두 없으면 `calcTaxIncentiveRentalPeriodYears`가 0년으로 읽어 3호가 조용히 빠진다.
    // ⑧ `taxIncentiveRentalPeriodMissing`의 거울: 양도 주택은 ④가 유효 사실(2호 선언 시 2호 칸)을 이 칸에 싣는다.
    // 화면은 임대개시일만 보내고, 직접 API는 연수도 받는다(둘 중 하나).
    if (h.isTaxIncentiveRental === true && !h.rentalStartDate && !positive(h.rentalPeriodYears))
      issue(["houses", i, "rentalStartDate"], "조특법 감면 임대주택(소득세법 시행령 §167의3①3호)은 임대개시일이 필요합니다");
  });
  // §155⑧ 「각각 1개씩」 — ⑧ 표시 행은 한 채(⑧ `duplicateUnavoidableOutsideCapitalRows`의 거울). 둘째 행이 있으면 세대 판정과
  //   중과 4호가 서로 다른 행을 볼 수 있었다. ⑧은 양도일 현재 보유 행만 세는데(`duplicateOwnedUnavoidableOutsideCapitalRows`)
  //   ④가 그 행만 실으므로(`housesOwnedAtTransfer`) 여기서는 받은 명부를 그대로 센다 — 엔진 4호의 「첫 ⑧ 행」도 같은 명부에서 찾는다.
  for (const d of duplicateUnavoidableOutsideCapitalRows((houses ?? []).map((h) => h.isUnavoidableOutsideCapital))) {
    issue(["houses", d.index, "isUnavoidableOutsideCapital"], duplicateUnavoidableOutsideCapitalMessage(`houses[${d.firstIndex}]`));
  }
}

type BurdenedGiftLike = {
  valuationMode: string;
  marketValueAtTransfer?: number;
  lendingDepositTotal?: number;
  mortgageDebtAmount?: number;
  mortgageSetAmount?: number;
  /** 조합원입주권 평가 3항 — 있으면 §159①1호 괄호가 발동하지 않는다(엔진 `resolveBgAcquisitionBasis`). */
  rightValuation?: unknown;
  acquisitionMethod?: string;
  actualAcquisitionTotal?: number;
  actualLandAcquisitionPrice?: number;
  actualBuildingAcquisitionPrice?: number;
  presumedAcquisitionTotal?: number;
  presumedLandAcquisitionPrice?: number;
  presumedBuildingAcquisitionPrice?: number;
  /** 이월과세 — 당초 증여자 값 한 벌. K-6/K-7이면 `presumed*`가 여기로 온다(양도인 쪽은 `actual*`). */
  carryoverDonorBasis?: {
    presumedAcquisitionTotal?: number;
    presumedLandAcquisitionPrice?: number;
    presumedBuildingAcquisitionPrice?: number;
    /** 증여받은 파트(일반건물 분리) — 한 파트만이면 K-5 B의 그 파트 평가액은 일반건물 refine(`requireBgAcquisitionParts`)이 요구한다. */
    parts?: { land?: boolean; building?: boolean };
  };
  donorRelation?: string;
  giftTaxCalculatedByCaller?: boolean;
};

/**
 * 단건 STEP 0.45가 의제취득일 전 3자 max를 §159에 넘기는 자산 종류(`inheritance-acquisition-helpers.ts` `bgBasis`) — 아래 면제 범위.
 * 재개발 완공 아파트는 ③이 §166③이고 §159가 채택 결과로 실지·환산 분기를 고른다(PR-7b-4). 입주권(Q-30 — §159가 K-4 고정)·일반건물·겸용·분양권은 빠진다.
 */
const BG_PRE_DEEMED_ENGINE_PROPERTY_TYPES: ReadonlySet<string> = new Set(["land", "housing", "building", "commercial_building", "redevelopment_apt"]);

/**
 * 부담부증여 (⑧ `transfer-tax-validate-bg.ts`). 비우면:
 *   정보 없음 → 일반 양도로 계산 · 양도시 시가 → 양도가액 0 · 산정방식 → legacy 분기 · 실지취득가 → 0 ·
 *   관계 → 직계비속으로 증여세 계산.
 */
export function refineBurdenedGiftInputs(
  data: {
    transferType?: string;
    burdenedGiftInfo?: BurdenedGiftLike;
    inheritedAcquisition?: { mode?: string } | null;
    propertyType?: string;
    redevelopment?: { isSuccessorMember?: boolean } | null;
    generalBuildingValuation?: unknown;
    acquisitionCause?: string;
    mixedUse?: unknown;
    /** 지분율 — 담보 승 판정이 엔진처럼 시가를 지분분으로 줄여 비교한다(`collateralForcesStdAcquisition`). */
    ownershipRatio?: number;
    /** 양도일(ISO) — 승계 입주권 담보 승의 괄호 열거 시기 판정(`successorRtmiMarketCollateralForcesStd`). */
    transferDate?: string;
  },
  ctx: z.RefinementCtx,
) {
  if (data.transferType !== "burdened_gift") return;
  // 의제취득일 전 상속·증여 자산 — 시가 평가의 §159①1호 A는 엔진이 3자 max로 정해 산정방식·방식별 금액을 읽지 않는다
  // (계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §18 · ⑧ `transfer-tax-validate-bg.ts`도 요구하지 않는다).
  // 단 엔진이 그 3자 max를 쓰는 자산만이다 — 일반건물·겸용은 전용 경로가 상속 의제 입력을 읽지 않고, 입주권은 §159가 K-4 고정이다.
  // 그 자산까지 면제하면 엔진이 산정방식 없이 취득가액 0으로 계산했다(계획서 inheritance-pre-deemed-bg-pr7b.plan.md B-1). 재개발 완공 아파트는 PR-7b-4부터 받는다.
  const preDeemed =
    data.inheritedAcquisition?.mode === "pre-deemed" &&
    BG_PRE_DEEMED_ENGINE_PROPERTY_TYPES.has(data.propertyType ?? "") &&
    // 재개발 승계조합원은 §166 밖이라 3자 max 범위가 아니다(④ `isBgPreDeemedAsset`와 같은 축)
    data.redevelopment?.isSuccessorMember !== true;
  // 일반건물 — 토지·건물 두 파트가 모두 의제취득일 전이면 §159가 파트마다 3자 max를 써서 산정방식을 읽지 않는다(사용자 결정 Q-28 · PR-7b-6).
  // 한 파트만이면 다른 파트가 고른 산정방식을 쓰므로 종전대로 요구한다(엔진도 `BG_PART_METHOD_REQUIRED_MESSAGE`로 막는다).
  const gbv = data.generalBuildingValuation as { landPreDeemedClauseA?: unknown; buildingPreDeemedClauseA?: unknown } | null | undefined;
  const gbAllPartsPreDeemed =
    data.propertyType === "general_building" && !!gbv?.landPreDeemedClauseA && !!gbv?.buildingPreDeemedClauseA;
  // 겸용주택 — 증여자가 상속·증여로 취득했으면 상속개시일·증여일 현재 주택분·상가분 평가액이 취득가액이다(소령 §163⑨ · PR-7b-7a).
  // 산정방식을 읽지 않고, 평가액 두 칸은 엔진 leaf(`collectMixedBurdenedGiftIssues` MB-11 — `refineMixedUseBurdenedGift`)가 요구한다.
  // 트리거는 collector(`refineMixedUseBurdenedGift` — `propertyType === "mixed-use-house"`)와 같아야 한다 — 다르면 면제만 되고 요구는 안 돈다.
  const mixedDeemed =
    data.propertyType === "mixed-use-house" &&
    (data.mixedUse as { isMixedUseHouse?: boolean } | null | undefined)?.isMixedUseHouse === true &&
    (data.acquisitionCause === "inheritance" || data.acquisitionCause === "gift");
  const issue = issuer(ctx);
  const bg = data.burdenedGiftInfo;
  if (!bg) {
    issue(["burdenedGiftInfo"], "부담부증여(transferType=burdened_gift)는 burdenedGiftInfo가 필요합니다");
    return;
  }
  if (bg.valuationMode === "sangjeungbeop_market") {
    if (!positive(bg.marketValueAtTransfer))
      issue(["burdenedGiftInfo", "marketValueAtTransfer"], "부담부증여 시가 모드는 양도시 시가 평가액이 필요합니다");
    if (preDeemed || gbAllPartsPreDeemed || mixedDeemed) {
      // 위 주석 — 3자 max(①②③) · 겸용 상속·증여 평가액
    } else if (!bg.acquisitionMethod) {
      issue(["burdenedGiftInfo", "acquisitionMethod"], "부담부증여 시가 모드는 취득가액 산정방식(actual·salesCase·appraisal·converted)이 필요합니다 (소득세법 §100①)");
    } else if (bgActualAcquisitionMissing(bg, data.ownershipRatio, data.transferDate)) {
      // 담보 승은 엔진이 방식별 금액을 읽지 않아 요구하지 않는다. ⑤가 그 칸을 숨기고 ⑧도 요구하지 않는다(O-5). 승계 입주권(괄호 열거 시기)도 같다(I-1).
      issue(["burdenedGiftInfo", "actualAcquisitionTotal"], "부담부증여 실지취득가액 안분은 실지취득가액이 필요합니다");
    }
    // 이월과세 × K-5(두 파트 모두 증여받음) — 시나리오 B는 양도인 증여일 평가액 `actual*`(소령 §163⑨ · 엔진 `isConvertedCarryoverReadingGiftValuation`).
    // 한 파트만(일반건물)은 `transfer-tax-schema-gb-bg-refines.ts` `requireBgAcquisitionParts`가 그 파트 칸을 요구한다.
    const donorParts = bg.carryoverDonorBasis?.parts;
    if (
      !(preDeemed || gbAllPartsPreDeemed || mixedDeemed) && bg.acquisitionMethod === "converted" && bg.carryoverDonorBasis &&
      (!donorParts || donorParts.land === donorParts.building) && !collateralForcesStdAcquisition(bg, data.ownershipRatio) &&
      !positive(bg.actualAcquisitionTotal) && !positive(bg.actualLandAcquisitionPrice) && !positive(bg.actualBuildingAcquisitionPrice)
    )
      issue(["burdenedGiftInfo", "actualAcquisitionTotal"], "이월과세 부담부증여는 양도인이 증여받은 때의 상증법 평가액이 필요합니다 (소득세법 시행령 §163⑨ — 시나리오 B)");
    if (!(preDeemed || gbAllPartsPreDeemed || mixedDeemed) && (bg.acquisitionMethod === "appraisal" || bg.acquisitionMethod === "salesCase") && !collateralForcesStdAcquisition(bg, data.ownershipRatio)) {
      const label = bg.acquisitionMethod === "appraisal" ? "감정가액" : "매매사례가액";
      const donor = bg.carryoverDonorBasis;
      if (donor) {
        // 이월과세 × K-6/K-7 — 방식은 당초 증여자 쪽이고 그 금액은 `carryoverDonorBasis`에 온다(소법 §97의2①1호).
        // 양도인 쪽(시나리오 B)은 증여일 평가액 = `actual*`(소령 §163⑨) — 둘 다 요구한다(어느 쪽도 다른 쪽으로 대신하지 않는다).
        if (!positive(donor.presumedAcquisitionTotal) && !positive(donor.presumedLandAcquisitionPrice) && !positive(donor.presumedBuildingAcquisitionPrice))
          issue(["burdenedGiftInfo", "carryoverDonorBasis", "presumedAcquisitionTotal"], `이월과세 부담부증여 ${label} 방식은 당초 증여자의 취득 당시 ${label}이 필요합니다 (소득세법 §97의2①1호)`);
        if (!positive(bg.actualAcquisitionTotal) && !positive(bg.actualLandAcquisitionPrice) && !positive(bg.actualBuildingAcquisitionPrice))
          issue(["burdenedGiftInfo", "actualAcquisitionTotal"], "이월과세 부담부증여는 양도인이 증여받은 때의 상증법 평가액이 필요합니다 (소득세법 시행령 §163⑨ — 시나리오 B)");
      } else if (
        !positive(bg.presumedAcquisitionTotal) &&
        !positive(bg.presumedLandAcquisitionPrice) &&
        !positive(bg.presumedBuildingAcquisitionPrice)
      ) {
        issue(
          ["burdenedGiftInfo", "presumedAcquisitionTotal"],
          `부담부증여 ${label} 방식은 취득 당시 금액이 필요합니다 (소득세법 §97①1호나목)`,
        );
      }
    }
  }
  // 증여세를 부르는 화면이 계산하면(증여세 마법사) §53 관계를 쓰지 않는다 — 타인 증여는 공제 구분이 없어 관계 없이 온다
  if (!bg.donorRelation && !bg.giftTaxCalculatedByCaller)
    issue(["burdenedGiftInfo", "donorRelation"], "부담부증여는 증여자-수증자 관계가 필요합니다 (상증법 §53)");
}

/** 주 자산 — 자체 서브객체로 취득가액을 잡는 자산(일반건물·재개발·겸용)은 ⑧도 이 분기를 타지 않는다. */
type PrimaryLike = {
  acquisitionCause?: string;
  transferType?: string;
  acquisitionDate: string;
  transferDate: string;
  acquisitionPrice?: number;
  inheritedAcquisition?: unknown;
  useEstimatedAcquisition: boolean;
  acquisitionMethod?: string;
  standardPriceAtAcquisition?: number;
  standardPriceAtTransfer?: number;
  preHousingDisclosure?: unknown;
  /** PHD 이월과세 자본적지출 규칙(F1) — 분리 계산 여부와 자산 단위 자본적지출 */
  capitalExpenditure?: number;
  selfOwns?: string;
  isSeparateAcquisition?: boolean;
  generalBuildingValuation?: unknown;
  redevelopment?: {
    subject?: string;
    isSuccessorMember?: boolean;
    successorGiftSameHousehold?: boolean;
    successorGiftDonorHouseMember?: boolean;
    completionDate?: string;
    approvalDate?: string;
    householdBuilding?: { acquisitionDate: string; residenceMonths?: number };
    newHouseResidenceMonths?: number;
    priorResidenceStartDate?: string;
    originalAssetType?: string;
    receiveOnlyMode?: boolean;
  } | null;
  isOneHousehold?: boolean;
  residencePeriodMonths?: number;
  donorAcquisitionDate?: string;
  giftSameHouseholdContinuous?: boolean;
  giftHouseholdHoldingStartDate?: string;
  giftPriorHouseholdResidenceMonths?: number;
  giftRejoinedAfterDivorce?: boolean;
  giftDonorRelation?: "spouse" | "lineal" | "other";
  mixedUse?: unknown;
  commercialBuildingValuation?: unknown;
  carryoverTaxation?: Parameters<typeof refineCarryoverTaxation>[0];
  /** 부담부증여 — 있으면(엔진 `isBurdenedGiftCarryover`와 같은 조건) 이월과세 증여자 취득가액은 `carryoverDonorBasis`가 받는다 */
  burdenedGiftInfo?: unknown;
  // 주택 split 파트 이월과세 — 있으면 B·C 호스트(`acquisitionCause: carryover_gift`)가 자산 단위 `carryoverTaxation` 없이 통과한다
  landCarryoverPart?: unknown;
  buildingCarryoverPart?: unknown;
  /** 승계 입주권 — §166 밖(전용 블록) */
  isSuccessorRightToMoveIn?: boolean;
};

/**
 * 주 자산 취득원인·재개발 (⑧ `transfer-tax-validate-acquisition.ts`·`-gift-163-9.ts`·`-redev.ts`).
 */
export function refinePrimaryAcquisitionInputs(data: PrimaryLike, ctx: z.RefinementCtx) {
  const issue = issuer(ctx);
  // MHS2612-MS-02 — 이혼 후 재결합은 배우자 증여의 사실이다. 관계가 **실려 있으면서** 배우자가 아니면 막는다(⑧ `giftHouseholdFactErrors`의 rejoined 규칙과
  //   같은 술어). 관계가 없는 옛 본문·직접 호출은 통과시킨다(통산하지 않는 보수 방향 — `giftRejoinedAfterDivorce` 주석).
  if (data.giftRejoinedAfterDivorce === true && data.giftDonorRelation !== undefined && data.giftDonorRelation !== "spouse") {
    issue(["giftRejoinedAfterDivorce"], `이혼 후 재결합은 배우자에게서 증여받은 경우에만 보낼 수 있습니다 (${TRANSFER.ONE_HOUSEHOLD_STATUTE_88_6})`);
  }
  const ownValuation =
    !!data.generalBuildingValuation || !!data.redevelopment || !!data.mixedUse || !!data.commercialBuildingValuation;

  // 이월과세(§97의2) — 컴패니언 arm과 같은 규칙. 비우면 일반 증여로 계산됐다.
  // 파트 이월과세(B·C 호스트)는 자산 단위 `carryoverTaxation` 대신 파트 서브객체를 받는다 — 둘의 상호배제와 서브객체 필수는 leaf(S1·S3)가 본다.
  // (이 면제가 없으면 B·C가 「carryoverTaxation이 필요합니다」로 400이다.)
  const hasSplitPartCarryover = !!(data.landCarryoverPart || data.buildingCarryoverPart);
  if (data.acquisitionCause === "carryover_gift" && !ownValuation && !hasSplitPartCarryover) {
    const ct = data.carryoverTaxation;
    if (!ct) {
      issue(["carryoverTaxation"], "이월과세(증여) 자산은 증여 정보(carryoverTaxation)가 필요합니다 (소득세법 §97의2)");
    } else {
      refineCarryoverTaxation(ct, data.transferDate, ctx, ["carryoverTaxation"], false, data.transferType === "burdened_gift" && data.burdenedGiftInfo !== undefined);
      // 채무 부분 조각 규칙을 적용할 수 없는 입력 — 본문 전체가 필요해 호출부에서 본다(컴패니언 호출부와 같은 규칙 · 같은 leaf).
      const debtUnsupported = (ct.giftAssumedDebt ?? 0) > 0 ? carryoverDebtPiecesUnsupportedReason(data as unknown as Record<string, unknown>) : null;
      if (debtUnsupported) issue(["carryoverTaxation", "giftAssumedDebt"], `당초 증여 때 인수한 채무 부분을 시나리오 A에서 나누어 계산하지 못하는 입력입니다(${debtUnsupported})`);
      // 환산 사용 — 엔진은 최상위 기준시가로 환산한다(`transfer-tax-carryover.ts`). 비우면 0으로 읽혔다.
      if (ct.useEstimatedAcquisition && !data.preHousingDisclosure) {
        if (!positive(data.standardPriceAtAcquisition))
          issue(["standardPriceAtAcquisition"], "이월과세 환산취득가액은 취득시 기준시가가 필요합니다");
        if (!positive(data.standardPriceAtTransfer))
          issue(["standardPriceAtTransfer"], "이월과세 환산취득가액은 양도시 기준시가가 필요합니다");
      }
      // §164⑦ PHD·APD 환산 donor × 자본적지출 — 엔진의 3시점 분리 경로는 파트 칸만 읽는다(⑧ `validateCarryoverAsset` (f-2)와 같은 조건 · 계획서
      //   `carryover-phd-owner-split-residuals.plan.md` F1). 증여자 자본적지출은 2024-01-01 이후 양도만 산입된다(엔진 `DONOR_CAPEX_EFFECTIVE_DATE`).
      if (ct.useEstimatedAcquisition && data.preHousingDisclosure && data.transferType !== "burdened_gift") {
        if (data.transferDate >= "2024-01-01" && positive(ct.donorCapitalExpenditure))
          issue(["carryoverTaxation", "donorCapitalExpenditure"], "PHD·APD 환산 이월과세는 증여자 자본적지출을 반영하지 못합니다 — 토지분·건물분 귀속을 받는 칸이 없습니다 (소득세법 §100② 후문 · §97②2호)");
        const splitActive = (!!data.selfOwns && data.selfOwns !== "both") || data.isSeparateAcquisition === true;
        if (!splitActive && positive(data.capitalExpenditure))
          issue(["capitalExpenditure"], "PHD·APD 환산 이월과세는 자산 전체 자본적지출을 반영하지 못합니다 — 3시점 환산은 토지분·건물분 칸(landDirectExpenses·buildingDirectExpenses)만 읽습니다 (소득세법 §100② 후문 · §97②2호)");
      }
    }
  }

  // 재개발 원조합원 × 이월과세(부담부증여 아님) — 위 블록은 자체 평가(`ownValuation`)라 재개발을 건너뛴다. 같은 증여 사건 규칙을 여기서 건다(비재개발 주 자산과 같은
  //   `rejectOtherRelation=false` — 관계 「그 외」는 엔진이 미적용으로 판정한다). 비우면 이월과세 없이 · 증여 당시 평가액 0이면 B 취득가액 0으로 계산됐다
  //   (계획서 `redev-carryover-validation-scope.plan.md` Q-3). 증여자 취득가액 규칙(「환산취득가 사용」 OFF)도 `refineCarryoverTaxation` (d)가 본다(#2747 A-2).
  //   승계조합원·승계 입주권·부담부증여는 이 블록 밖이다(종전 그대로).
  if (data.acquisitionCause === "carryover_gift" && data.redevelopment && !hasSplitPartCarryover) {
    const ct = data.carryoverTaxation;
    const burdenedGift = data.transferType === "burdened_gift" || data.burdenedGiftInfo != null;
    const successor = data.redevelopment.isSuccessorMember === true || data.isSuccessorRightToMoveIn === true;
    if (!burdenedGift && !successor) {
      if (!ct) issue(["carryoverTaxation"], "이월과세(증여) 자산은 증여 정보(carryoverTaxation)가 필요합니다 (소득세법 §97의2)");
      else refineCarryoverTaxation(ct, data.transferDate, ctx, ["carryoverTaxation"], false, false);
    }
  }

  // §163⑨ — 증여 취득(1985.1.1. 이후) 자산은 증여일 평가액이 취득가액이다. 추계 모드를 받으면 계산이 됐다.
  if (
    data.acquisitionCause === "gift" &&
    data.transferType !== "burdened_gift" &&
    data.acquisitionDate >= "1985-01-01" &&
    !ownValuation &&
    (data.useEstimatedAcquisition || data.acquisitionMethod === "appraisal" || data.acquisitionMethod === "salesCase")
  ) {
    issue(
      ["useEstimatedAcquisition"],
      "증여 취득 자산은 환산취득가·감정가액·매매사례가액을 쓸 수 없습니다 — 증여일 평가액을 취득가액으로 보내세요 (소득세법 시행령 §163⑨)",
    );
  }

  // 승계조합원 — 준공일(사용검사필증 교부일)이 취득시기다(소령 §162①4호). 비우면 취득일로 읽었다.
  if (data.redevelopment?.isSuccessorMember === true && !data.redevelopment.completionDate) {
    issue(["redevelopment", "completionDate"], "승계조합원은 준공일(사용검사필증 교부일)이 필요합니다 (소득세법 시행령 §162①4호)");
  }

  // 원조합원 — 종전 부동산(주택·토지)을 인가일 뒤에 취득했으면 조합원으로부터 취득한 승계조합원이다(소득세법 §88 9호). 승계조합원 모드를 켜지 않고 보내면 원조합원 산식
  //   (출자 자산 기준 §166 · 조특법 §99·§99의3 조합원 갈래)으로 계산됐다. ⑧ `validateRedevelopmentAsset`(주택 출자·토지만 출자 모두)과 같은 술어 —
  //   함께 양도 컴패니언도 같은 leaf를 부른다(`transfer-tax-schema.ts` 컴패니언 루프).
  refineRedevOriginalMemberOrder(data, ctx, []);
  // 인가일 > 양도일 — 계산기 `redevelopment` · 판정 메뉴 `oneRightExemptionFacts` 두 상자
  refineRedevApprovalBeforeTransfer(data, ctx, [], data.transferDate);

  // 승계조합원 — 취득가액은 승계취득가액(매매 실지거래가액 · 증여 신고가액)이고, 없으면 엔진이 계산을 중단한다(`redevelopment-successor.ts` —
  //   §166④1호 평가액 `rightsValue`로 대신하지 않는다 · 계획서 redev-successor-bg-acq-method Q-2 a) — 컴패니언 arm은 `fixedAcquisitionPrice`로 이미 막는데 주 자산은
  //   검사가 없어 500이었다. ⑧ `validateRedevelopmentAsset` 승계 취득가액 분기와 같은 축(매매·증여 · 부담부증여 제외 — §159가 취득가액을 정한다).
  //   `inheritedAcquisition`이 있으면 STEP 0.45가 취득가액을 만든다 — 상속은 물론 매매·증여 본문도 엔진은 그 값으로 계산한다
  //   (리뷰 게이트 실측 · anchor S-1d). 원천 검사는 그 채널의 refine이 맡는다.
  //   매매 승계 완공 APT의 추계 3종(감정가액·매매사례가액·환산)은 그 값이 취득가액이다 — 엔진 승계 분기가 산정 방식별로 읽는다
  //   (계획서 redev-successor-apt-estimate Q-1 a). 그 값 자체는 일반 추계 refine(`appraisalValue`·`similarSalesValue`·환산 기준시가)이 본다.
  const successorPurchaseEstimate =
    data.acquisitionCause === "purchase" &&
    (data.useEstimatedAcquisition === true || data.acquisitionMethod === "appraisal" || data.acquisitionMethod === "salesCase");
  if (
    data.redevelopment?.isSuccessorMember === true &&
    (data.acquisitionCause === "purchase" || data.acquisitionCause === "gift") &&
    data.transferType !== "burdened_gift" &&
    !data.inheritedAcquisition &&
    !successorPurchaseEstimate &&
    !positive(data.acquisitionPrice)
  ) {
    issue(
      ["acquisitionPrice"],
      data.acquisitionCause === "gift"
        ? "승계조합원 입주권을 증여로 취득했다면 증여 신고가액(취득가액)이 필요합니다 (소득세법 §97①1호 · 시행령 §163⑨)"
        : "승계조합원 입주권을 매매로 취득했다면 취득가액(실지거래가액)이 필요합니다 (소득세법 §97①1호 가목)",
    );
  }

  // 증여 승계의 「증여자와 계속 같은 세대」 선언(사전-2020-법령해석재산-0691) — 승계조합원이 증여로 취득한 경우에만 의미가 있다.
  //   ④(`buildRedevelopmentPayload`)는 그 밖에는 보내지 않는다. 다른 취득원인(매매·상속)에 실어 오면 통산이 조용히 적용되지 않으므로 막는다.
  if (
    data.redevelopment?.successorGiftSameHousehold !== undefined &&
    !(data.redevelopment.isSuccessorMember === true && data.acquisitionCause === "gift")
  ) {
    issue(
      ["redevelopment", "successorGiftSameHousehold"],
      "「증여자와 계속 같은 세대」 선언은 증여로 승계취득한 승계조합원 입주권에만 보낼 수 있습니다 (사전-2020-법령해석재산-0691)",
    );
  }

  // 증여 승계 — 증여자가 주택을 출자한 원조합원인가(계획서 redev-successor-gift-holding Q-3 a). 같은 세대 선언과 같은 축에서만 의미가 있다.
  if (
    data.redevelopment?.successorGiftDonorHouseMember !== undefined &&
    !(data.redevelopment.isSuccessorMember === true && data.acquisitionCause === "gift" && data.redevelopment.successorGiftSameHousehold === true)
  ) {
    issue(
      ["redevelopment", "successorGiftDonorHouseMember"],
      "증여자의 종전주택 보유 선언은 증여자와 계속 같은 세대로 증여 승계한 승계조합원 입주권에만 보낼 수 있습니다 (부동산거래관리과-1503)",
    );
  }
  // 승계조합원 완공APT의 세대 사실 — 증여자가 주택을 출자한 원조합원이고 같은 세대일 때만 통산한다(엔진 `successorGiftHouseholdConsolidates`와 같은 술어).
  //   그 밖에 세대 통산 사실을 받으면 증여자의 입주권 보유를 주택 보유로 통산했다(계획서 §2.1 S3n). 증여 전 거주는 종전주택 거주 칸이 받는다(Q-2 a).
  if (data.redevelopment?.subject === "apt" && data.redevelopment.isSuccessorMember === true && data.acquisitionCause === "gift") {
    const rdg = data.redevelopment;
    if (data.giftPriorHouseholdResidenceMonths !== undefined) {
      issue(
        ["giftPriorHouseholdResidenceMonths"],
        "승계조합원의 증여 전 동일세대 거주는 redevelopment.priorHouseResidenceMonths(종전주택 거주)로 보내세요 — 두 곳에 보내면 같은 기간을 두 번 셉니다 (사전-2020-법령해석재산-0691)",
      );
    }
    if (data.giftSameHouseholdContinuous === true) {
      if (!successorGiftHouseholdConsolidates(rdg)) {
        issue(
          ["giftSameHouseholdContinuous"],
          "승계조합원의 세대 보유 통산은 증여자가 관리처분계획 인가 전부터 종전주택을 보유한 원조합원이고(redevelopment.successorGiftDonorHouseMember: true) 계속 같은 세대(redevelopment.successorGiftSameHousehold: true)일 때만 보낼 수 있습니다 (부동산거래관리과-1503)",
        );
      } else {
        const startIssue = successorGiftHouseholdStartIssue({
          householdStartDate: data.giftHouseholdHoldingStartDate,
          donorAcquisitionDate: data.donorAcquisitionDate,
          approvalDate: rdg.approvalDate,
          giftDate: data.acquisitionDate,
        });
        if (startIssue === "after_approval") {
          issue(
            ["giftHouseholdHoldingStartDate"],
            "세대가 종전주택 보유를 시작한 날은 관리처분계획 인가일 이전이어야 합니다 — 인가 뒤에는 종전주택이 입주권으로 바뀌어 통산할 주택 보유가 없습니다",
          );
        }
      }
    } else if (data.giftSameHouseholdContinuous === false && rdg.successorGiftSameHousehold === true) {
      issue(["giftSameHouseholdContinuous"], "redevelopment.successorGiftSameHousehold(true)와 giftSameHouseholdContinuous(false)가 다릅니다");
    }
  }

  // G3-4 — 토지만 출자한 원조합원의 완공APT: §154① 비과세 보유기간은 사용승인서 교부일부터 센다(영 §162①4호 ·
  //   서면-2022-부동산-1616). 비우면 엔진이 토지 취득일 기산으로 판정해 준공 후 2년 안 양도도 전액 비과세가 났다.
  //   ⑧ `validateRedevelopmentAsset`의 `landContributedOriginalApt`와 같은 조건(승계 아님 · 토지 출자 · 단독신고 아님).
  //   MHS2612-MS-20 (O-37·O-38) — 1세대 여부·양도일과 무관하게 필수다: 다주택 중과 12의2·구 12호 보유 기산(Q-2)과 위기 취득 특례 판정일이
  //   같은 날짜를 읽는다. 비우면 엔진이 토지 취득일로 세는 침묵 fallback이다. ⑧·엔진과 같은 술어(`redevCompletionDateRequiredForHolding`).
  //   1세대 여부는 메시지 갈래에만 쓴다. 컴패니언 자산은 아래 `refineCompanionRedevCompletion`이 같은 술어로 막는다.
  if (
    redevCompletionDateRequiredForHolding({
      subject: data.redevelopment?.subject,
      isSuccessorMember: data.redevelopment?.isSuccessorMember,
      originalAssetType: data.redevelopment?.originalAssetType,
      receiveOnlyMode: data.redevelopment?.receiveOnlyMode,
    }) &&
    !data.redevelopment?.completionDate
  ) {
    issue(["redevelopment", "completionDate"], redevCompletionRequiredMessage(data.isOneHousehold === true));
  }
  // MHS2612-MS-20 (P-03-h) — 준공일 > 양도일: 준공 전 양도는 조합원입주권 양도다. ⑧ `redevCompletionAfterTransferInScope`와 같은 술어·같은 문구(컴패니언은 `refineCompanionRedevCompletion`).
  //   청산금 수령 단독신고는 신축주택을 양도하지 않아 제외한다.
  if (
    data.redevelopment?.subject === "apt" &&
    data.redevelopment.receiveOnlyMode !== true &&
    redevCompletionAfterTransfer(data.redevelopment.completionDate, data.transferDate)
  ) {
    issue(["redevelopment", "completionDate"], REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);
  }

  // I-8 — 승계조합원 완공APT 거주 개월 수 ≤ 준공일~양도일 개월 수(⑧ `successorAptResidenceOverflow` 같은 leaf).
  //   엔진이 읽는 값(`resolveAptResidenceMonths` 승계 분기)만 본다: 신축 거주 칸이 있으면 그것, 없으면 Step4 값 —
  //   Step4 값은 ⑤가 1세대일 때만 입력받으므로 그때만 본다.
  const rd = data.redevelopment;
  // #12 — 승계조합원과 같은 축: 토지만 출자한 원조합원도 보유기간이 사용승인일부터라 준공 전 거주는 세지 않는다(⑧ 같은 leaf).
  const landContributedApt =
    rd?.subject === "apt" && rd.isSuccessorMember !== true && rd.originalAssetType === "land" && rd.receiveOnlyMode !== true;
  // #12 — 세대원 건물 출자 통산(⑧ `validateRedevelopmentAsset` 미러): 건물 취득일 ≤ 인가일, 거주 개월 ≤ 취득일~인가일 개월 수.
  //   토지 출자 원조합원 완공APT가 아니면 엔진이 읽지 않으므로 검사하지 않는다.
  if (rd?.householdBuilding && landContributedApt && rd.approvalDate) {
    const acq = toDate(rd.householdBuilding.acquisitionDate, "householdBuilding.acquisitionDate");
    const approval = toDate(rd.approvalDate, "approvalDate");
    if (acq > approval) {
      issue(["redevelopment", "householdBuilding", "acquisitionDate"], "세대원 건물 취득일은 관리처분계획 인가일 이전이어야 합니다");
    } else if (rd.householdBuilding.residenceMonths !== undefined) {
      const max = householdBuildingResidenceOverflow(acq, approval, rd.householdBuilding.residenceMonths);
      if (max !== null) {
        issue(["redevelopment", "householdBuilding", "residenceMonths"], `세대원 건물 거주 ${rd.householdBuilding.residenceMonths}개월이 건물 취득일부터 인가일까지의 ${max}개월을 넘습니다`);
      }
    }
  }
  // 증여받은 종전주택으로 원조합원이 된 완공APT — 종전주택 입주일 ≥ 증여일(⑧ `validateRedevelopmentAsset` 같은 leaf · 계획서 Q-3 a).
  if (
    redevGiftPriorResidenceBeforeGift({
      acquisitionCause: data.acquisitionCause,
      acquisitionDate: data.acquisitionDate,
      subject: rd?.subject,
      isSuccessorMember: rd?.isSuccessorMember,
      originalAssetType: rd?.originalAssetType,
      receiveOnlyMode: rd?.receiveOnlyMode,
      priorResidenceStartDate: rd?.priorResidenceStartDate,
    })
  ) {
    const gift = data.carryoverTaxation;
    issue(
      ["redevelopment", "priorResidenceStartDate"],
      data.acquisitionCause === "carryover_gift"
        ? `이월과세로 증여받은 종전주택의 거주는 증여 등기접수일 이후만 종전주택 거주로 보냅니다 — 증여 전 동일세대 거주는 carryoverTaxation.donorPriorHouseholdResidenceMonths로 보내세요. ${carryoverResidenceBasisText({ donorRelation: gift?.donorRelation, sameHousehold: gift?.donorSameHouseholdContinuous === true })}`
        : "증여받은 종전주택의 거주는 증여일 이후만 종전주택 거주로 셉니다 — 증여 전 동일세대 거주는 giftPriorHouseholdResidenceMonths로 보내세요 (소득세법 시행령 §154① · §162①5호)",
    );
  }
  if (rd && rd.subject === "apt" && (rd.isSuccessorMember === true || landContributedApt) && rd.completionDate) {
    const max = successorAptMaxResidenceMonths(toDate(rd.completionDate, "completionDate"), toDate(data.transferDate, "transferDate"));
    if (rd.newHouseResidenceMonths !== undefined) {
      if (rd.newHouseResidenceMonths > max)
        issue(["redevelopment", "newHouseResidenceMonths"], successorResidenceZodMessage(rd.newHouseResidenceMonths, max, landContributedApt ? "토지 출자 신축주택" : undefined));
    } else if (data.isOneHousehold === true && (data.residencePeriodMonths ?? 0) > max) {
      issue(["residencePeriodMonths"], successorResidenceZodMessage(data.residencePeriodMonths ?? 0, max, landContributedApt ? "토지 출자 신축주택" : undefined));
    }
  }
}

function successorResidenceZodMessage(months: number, max: number, subjectLabel = "승계조합원 신축주택"): string {
  return (
    `${subjectLabel} 거주기간 ${months}개월이 준공일부터 양도일까지의 ${max}개월을 넘습니다 — ` +
    `준공 전 거주는 보유기간 중 거주기간이 아닙니다 (소득세법 시행령 §162①4호 · 서면-2019-부동산-4508)`
  );
}

type BgPriorRows =
  | {
      donorRelation?: DonorRelation;
      priorGiftsWithin10Years?: ReadonlyArray<{ giftDate: string; giftAmount?: number; roundMarriageBirthDeduction?: number; fromOtherDonor?: boolean }>;
    }
  | null
  | undefined;

/**
 * 부담부증여 사전증여 행 증여일 > 증여일(= 양도일 — 엔진 `transfer-tax-burdened-gift-step.ts`·합산 info route 모두 transferDate) 차단.
 * ⑧ `validateBurdenedGiftAsset`은 자산(주·컴패니언·지분 카드)마다 돌므로 ⑫도 사전증여를 싣는 진입점을 전부 본다 —
 * 주 info · 합산 info(`burdenedGiftWholeInfo` — 주 자산 사전증여를 물려받음) · 컴패니언 · 일반건물 지분 카드. 같은 날은 허용(상증법 §47②).
 */
export function refineBgPriorGiftDates(
  data: {
    transferDate?: string;
    burdenedGiftInfo?: BgPriorRows;
    burdenedGiftWholeInfo?: BgPriorRows;
    companionAssets?: ReadonlyArray<{ burdenedGiftInfo?: BgPriorRows }>;
    generalBuildingShares?: ReadonlyArray<{ burdenedGiftInfo?: BgPriorRows }> | null;
  },
  ctx: z.RefinementCtx,
) {
  const issue = issuer(ctx);
  const check = (info: BgPriorRows, base: (string | number)[]) => {
    (info?.priorGiftsWithin10Years ?? []).forEach((p, i) => {
      const m = priorGiftDateAfterIssue(p.giftDate, data.transferDate, "gift");
      if (m) issue([...base, "priorGiftsWithin10Years", i, "giftDate"], m);
      // 배우자에게는 「같은 공제 구분의 다른 증여자」가 없다 — 엔진이 이번 배우자의 증여로 합산하므로 막는다
      if (p.fromOtherDonor && info?.donorRelation === "spouse")
        issue([...base, "priorGiftsWithin10Years", i, "fromOtherDonor"], "배우자에게서 받은 증여에는 「이번 증여자와 다른 사람의 증여」를 쓸 수 없습니다.");
    });
    // 부표 3 ⑨ 그 회차 혼인·출산 공제액 — 쓰이지 않는 행의 값·합계 1억 초과(⑧ `bgRoundMarriageBirthIssue`와 같은 술어·문구)
    const mb = bgRoundMarriageBirthApiIssue(info?.priorGiftsWithin10Years ?? [], data.transferDate, info?.donorRelation);
    if (mb) issue([...base, "priorGiftsWithin10Years", mb.index, "roundMarriageBirthDeduction"], mb.message);
    // §58 R-6 — ⑧ `validateBurdenedGiftAsset` (6-c)와 같은 함수(엔진과 같은 행 매핑 `burdenedGiftPriorGifts`). 합산 info는 주 자산 행을 물려받는다
    const r6 = bgR6PriorGiftIssue(data.transferDate, info as Parameters<typeof bgR6PriorGiftIssue>[1]);
    if (r6) issue([...base, "priorGiftsWithin10Years"], r6);
  };
  check(data.burdenedGiftInfo, ["burdenedGiftInfo"]);
  check(data.burdenedGiftWholeInfo, ["burdenedGiftWholeInfo"]);
  (data.companionAssets ?? []).forEach((c, i) => check(c.burdenedGiftInfo, ["companionAssets", i, "burdenedGiftInfo"]));
  (data.generalBuildingShares ?? []).forEach((s, i) => check(s.burdenedGiftInfo, ["generalBuildingShares", i, "burdenedGiftInfo"]));
}

/**
 * SR1225-93 — 부담부증여의 채무액 부분은 공고 전 매매계약(영 §167의10①11호 등)에 해당하지 않는다(국세청 회신).
 * ⑤ · ⑧ · ④는 같은 범위 술어(`pre-designation-contract-scope.ts`)로 칸을 닫는다 — API로 직접 보낸 사실은 여기서 막는다.
 */
function refineBurdenedGiftPreDesignationContract(
  data: { transferType?: string; acquisitionCause?: string; houses?: ReadonlyArray<HouseRow> },
  ctx: z.RefinementCtx,
) {
  if (data.transferType !== "burdened_gift" && data.acquisitionCause !== "burdened_gift") return;
  const i = (data.houses ?? []).findIndex((h) => h.saleDepositReceived === true);
  if (i < 0) return;
  const w = PRE_DESIGNATION_CONTRACT_EXCLUSION;
  issuer(ctx)(
    ["houses", i, "saleDepositReceived"],
    `부담부증여의 채무액 부분은 공고 전 매매계약 중과 배제(${w.TWO_HOUSE_BASIS} 등)에 해당하지 않습니다(${w.BURDENED_GIFT_RULING}) — 계약금 수령 사실을 보내지 마세요.`,
  );
}

/**
 * SR1225-36 — 개수만 받은 권리(`undatedRightCount`). 명부 · 권리 목록이 있으면 정밀 판정이 이 값을 읽지 않고(조용히 버려진다),
 * 권리 목록과 함께면 같은 권리를 두 번 센다. 엔진은 주택 양도의 fallback에서만 읽는다(겸용 · 재개발 · 비주택은 닿지 않는다).
 */
function refineUndatedRightCount(
  data: { propertyType?: string; undatedRightCount?: number; houses?: ReadonlyArray<unknown>; presaleRights?: ReadonlyArray<unknown> },
  ctx: z.RefinementCtx,
) {
  if (!data.undatedRightCount) return;
  const issue = issuer(ctx);
  if ((data.houses?.length ?? 0) > 0 || (data.presaleRights?.length ?? 0) > 0)
    issue(["undatedRightCount"], "조합원입주권·분양권 수는 보유 주택 목록·분양권·입주권 목록과 함께 보낼 수 없습니다 — 목록에 입력하세요.");
  else if (data.propertyType !== "housing")
    issue(["undatedRightCount"], "조합원입주권·분양권 수는 주택 양도에서만 받습니다.");
}

/** 단건·다건 자산 공용 진입점 — `propertySchema`·`propertyItemSchema` superRefine에서 부른다. */
export function refinePropertyRequiredInputs(
  data: PrimaryLike &
    HouseholdRefineInput & { houses?: ReadonlyArray<HouseRow>; burdenedGiftInfo?: BurdenedGiftLike; propertyType?: string } &
    Required2aLike,
  ctx: z.RefinementCtx,
) {
  refineHouseExclusionInputs(data.houses, ctx, data.transferDate, data.sellingHouseId);
  refineBurdenedGiftPreDesignationContract(data, ctx); // SR1225-93
  refineUndatedRightCount(data, ctx); // SR1225-36
  refineBurdenedGiftInputs(data, ctx);
  refineBgPriorGiftDates(data as Parameters<typeof refineBgPriorGiftDates>[0], ctx); // 사전증여 증여일 > 증여일(= 양도일) — 모든 진입점
  refineBgDonorBuilt(data as Parameters<typeof refineBgDonorBuilt>[0], ctx); // 부담부증여 × 증여자 신축·증축 (PR-4)
  refineGbBgCarryoverBundled(data as Parameters<typeof refineGbBgCarryoverBundled>[0], ctx); // 일반건물 부담부증여 × 이월과세 × 묶음 (F27 B PR-3)
  refineGbBgCarryoverParts(data as Parameters<typeof refineGbBgCarryoverParts>[0], ctx); // 일반건물 부담부증여 × 이월과세 파트 정합 (gb-bg-part-carryover-calc)
  refineBgMarketValueByPart(data as Parameters<typeof refineBgMarketValueByPart>[0], ctx); // 주택·건물 부담부증여 토지·건물 취득일 다름 — 시가 파트 평가액 (bg-house-building-split Q-3 a)
  refinePrimaryAcquisitionInputs(data, ctx);
  refineMixedUsePresence(data, ctx); // MU-7 (2차 점검)
  refineMixedUseNoCarryover(data, ctx); // 겸용 × 이월과세 거부 (⑧ `isMixedCarryoverUnsupported`와 같은 술어·문구)
  refineParcels(data as Parameters<typeof refineParcels>[0], ctx); // 다필지 — 토지만 · 이월과세·부담부증여 거부 (⑧과 같은 문구 · 컴패니언 공용)
  refineHouseholdRequiredInputs(data, ctx); // O3·O4·H-3·유예 나목·M2 (2차 점검)
  refineGbValuationPresent(data as Parameters<typeof refineGbValuationPresent>[0], ctx); // 일반건물 서브객체 필수 (gb-without-valuation-subobject)
  refineGbPropertyRequired(data, ctx); // 일반건물 I1·I3·X1·Z4·Z5·C1~C4 (2차 점검)
  refineGbSharesPropertyRequired(data as Parameters<typeof refineGbSharesPropertyRequired>[0], ctx); // 축 B 지분마다 같은 규칙 (V-1)
  refinePreDeemedPurchaseGbPlacement(data as Parameters<typeof refinePreDeemedPurchaseGbPlacement>[0], ctx); // 일반건물 의제취득일 전 매수는 서브객체로만
  refineRequiredInputs2a(data, ctx); // §164⑨ EX · 분리취득 SP · 의제 전 상속 PD (2차 점검)
}

type AmendmentLike = {
  applyUnderReportingPenalty: boolean;
  underReductionMode: string;
  applyLatePaymentPenalty: boolean;
  statutoryFilingDeadline?: string;
  amendedFilingDate?: string;
  amendedPaymentDate?: string;
  correctionKind?: string;
  claimReasonType?: string;
  posteriorEventDate?: string;
};

/**
 * 수정신고·경정청구 (⑧ `transfer-tax-validate.ts` step 3). 비우면 §48② 감면율 0·납부지연가산세 0·
 * 납부일 = 오늘·청구기한 판정 생략이 됐다.
 */
export function refineAmendmentInputs(amendment: AmendmentLike | undefined, ctx: z.RefinementCtx) {
  if (!amendment) return;
  const issue = issuer(ctx);
  const a = amendment;
  if (a.correctionKind === "refund_claim" && a.claimReasonType === "posterior" && !a.posteriorEventDate)
    issue(["amendment", "posteriorEventDate"], "후발적 사유 경정청구는 사유를 안 날이 필요합니다 (국세기본법 §45의2②)");
  const autoReduction = a.applyUnderReportingPenalty && a.underReductionMode === "auto_48_2";
  if ((autoReduction || a.applyLatePaymentPenalty) && !a.statutoryFilingDeadline)
    issue(["amendment", "statutoryFilingDeadline"], "§48② 자동감면·납부지연가산세 산정에는 법정신고기한이 필요합니다");
  if (autoReduction && !a.amendedFilingDate)
    issue(["amendment", "amendedFilingDate"], "§48② 자동감면 산정에는 수정신고일이 필요합니다");
  if (a.applyLatePaymentPenalty && !a.amendedPaymentDate)
    issue(["amendment", "amendedPaymentDate"], "납부지연가산세 산정에는 수정신고 납부(예정)일이 필요합니다");
}
