/**
 * ⑧ **자산 취득가액 축 검증** — `validateAssetAcquisition` 단일 함수(+ 지목분할 보조).
 *
 * `transfer-tax-validate-asset.ts`에서 분리했다(800줄 정책). 그 파일은 **자산 진입 검증의
 * 오케스트레이션**(`validateAssetEntry`)과 날짜 순서를 맡고, 이 파일은 그중 가장 큰 축인
 * **취득가액·환산·추계 요건**을 맡는다.
 *
 * ⚠️ 방향은 한쪽뿐이다 — `validate-asset`이 이 파일을 부르고, 이 파일은 그쪽을 참조하지 않는다.
 *    (순환을 만들지 말 것 — `transfer-tax-api-asset-basics.ts`를 만든 것과 같은 규율.)
 *
 * 종전 import 경로 호환을 위해 `transfer-tax-validate-asset.ts`가 재export한다.
 */
import { buildingStdTwoPartsError } from "./building-std-two-parts";
import { isGbFirstDisclosureApplicable } from "./gb-first-disclosure";
import { cohabitationResidenceMonthsError } from "./same-household-inheritance-order";
import { isGbFirstDisclosureApplicableForProperty } from "./gb-first-disclosure";
import { parseAmount } from "@/lib/calc/number-parse";
import { validateCarryoverAsset } from "./transfer-tax-validate-carryover-asset";
import { validateCarryoverEventHead } from "./transfer-tax-validate-carryover-asset";
import { validateCarryoverEventTail } from "./transfer-tax-validate-carryover-asset";
import { isCarryoverSuccessorRight } from "./transfer-successor-right";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { successorAptResidenceOverflow } from "./redev-field-scope";
import { redevCompletionAfterTransferInScope } from "./redev-field-scope";
import { REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { successorAptResidenceOverflowMessage } from "./redev-field-scope";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { giftEstimatedModeError } from "./transfer-tax-validate-gift-163-9";
import { sec164PartialInputError, sameAdjustmentPeriodError } from "./transfer-tax-validate-sec164";
import { clauseADeclarationError } from "./transfer-tax-validate-clause-a";
import { postDeemedClauseARequiredError } from "./transfer-tax-validate-clause-a";
import { multiParcelIgnoresAssetSec163_9 } from "./multi-parcel-sec163-9";
import { originalMemberClauseARequiredError } from "./transfer-tax-validate-clause-a";
import { preDeemedConversionInputError } from "./transfer-tax-validate-clause-a";
import { preDeemedPurchaseInputError } from "./transfer-pre-deemed-purchase-form";
import { redevPreDeemedEstimatedRequiredError } from "./transfer-tax-validate-clause-a";
import { validateCommercialInheritanceAsset } from "./transfer-tax-validate-commercial-asset";
import { validateCommercialAppurtenantLand } from "./transfer-tax-validate-commercial-asset";
import { validateCommercialEstimatedAsset } from "./transfer-tax-validate-commercial-asset";
import { lumpSumBaseRequired, usesPhdGate } from "./transfer-lump-sum-base-gate";
import { validateSelfBuiltHousing } from "./transfer-tax-validate-self-built-housing";
import { isSeparateAcquisition } from "./transfer-tax-split-acq-mode";
import { selfBuiltActive } from "./self-built-scope";
import { generalExtensionAppraisalApplies } from "./extension-appraisal-penalty";
import { splitBuildingAcqPriceInput } from "./transfer-land-part-cause";
import { validateExprValuationParcel } from "./transfer-tax-validate-expropriation";
import { validateGeneralBuildingAsset } from "./transfer-tax-validate-gb";
import { validateBurdenedGiftAsset } from "./transfer-tax-validate-bg";
import { validateMixedUseAsset } from "./transfer-tax-validate-mixed-use-asset";
import { validateMixedUseBurdenedGift } from "./transfer-tax-validate-mixed-use-bg";
import { isMixedBurdenedGift } from "./burdened-gift-mixed-use-scope";
import { hasPre1990LandEstimation } from "./transfer-pre1990-land-gate";
import { isSuccessorRightTransfer, successorTypeToggleSectionLabel } from "./transfer-successor-right";
import { validateUsageConversion } from "./transfer-tax-validate-usage-conversion";
import { validateSuccessorRightAsset } from "./transfer-tax-validate-successor-right";
import { validateRedevelopmentAsset } from "./transfer-tax-validate-redev";
import { redevPreApprovalAcqMode } from "./redev-pre-approval-acq-mode";
import { redevLegacyExpenseUnused } from "./redev-legacy-expense-unused";
import { redevLegacyExpenseUnusedMessage } from "./redev-legacy-expense-unused";
import { validateGeneralPhdEstimated } from "./transfer-tax-validate-phd-general";
import { validateNblDetailedJudgment } from "./transfer-tax-validate-nbl";
import { stateHistoryFloorDate } from "./transfer-tax-validate-nbl-state-history";
import { validateSplitDirectInputs } from "./transfer-tax-validate-split";
import { appurtenantZoneRequiredError } from "./transfer-tax-validate-housing-excess";
import { validateLandPartCause } from "./transfer-tax-validate-split";
import { validateBuildingCauseSplit } from "./transfer-tax-validate-building-cause";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
import { neutralizeCarryoverDonorSplitForCompanion } from "./transfer-land-part-cause";
import { fieldError } from "./transfer-tax-validate-field";
import { buildingOwnerHouseholdError } from "./self-owns-scope";
import { buildingOwnerMergeError } from "./self-owns-scope";
import { HOUSE_FIRST_DISCLOSURE_KIND_REQUIRED_MESSAGE, houseFirstDisclosureIssue } from "./house-first-disclosure";
import { commercialInheritanceFirstDisclosureIssue } from "./commercial-first-disclosure";
import { commercialFirstDisclosureMessage } from "./commercial-first-disclosure";
import { isSec163_9Cause } from "./transfer-163-9-base-date";
import { apartNtsPriceIssue, isApartSec163_9Asset } from "./apart-nts-price";
import { HOUSE_FIRST_DISCLOSURE_RANGE_MESSAGE } from "@/lib/tax-engine/transfer-split-part-cause";
import { bgIgnoresAssetAppraisalSalesCase } from "./bg-asset-acq-mode-scope";
import { bgIgnoresCommercialEstimated } from "./bg-asset-acq-mode-scope";
import {
  MIXED_USE_CARRYOVER_UNSUPPORTED_MESSAGE,
  isMixedCarryoverUnsupported,
} from "./mixed-use-carryover-scope";

import { parcelSec163_9Proviso1Applies } from "./multi-parcel-sec163-9";
import { parcelBeforeDeemedDate } from "./transfer-tax-api-parcels";
import { LAND_PRE_DEEMED_STD_AT_TRANSFER_REQUIRED_MESSAGE } from "@/lib/tax-engine/transfer-split-part-cause";

/** 다필지 자산 검증 — 다필지 모드일 때(A12: 컴패니언은 호출부에서 먼저 차단된다). */
function validateParcelMode(primary: AssetForm, formTransferDate?: string): string | null {
  const parcels = primary.parcels ?? [];
  if (parcels.length === 0) return fieldError("parcels", "필지를 최소 1개 추가하세요.");
  for (let i = 0; i < parcels.length; i++) {
    const p = parcels[i];
    const label = `필지 ${i + 1}`;
    const scenario = p.areaScenario ?? "partial";

    if (!p.useDayAfterReplotting && !p.acquisitionDate)
      return fieldError(`parcels.${i}.acquisitionDate`, `${label}: 취득일을 선택하세요.`);
    if (p.useDayAfterReplotting && !p.replottingConfirmDate)
      return fieldError(`parcels.${i}.replottingConfirmDate`, `${label}: 환지처분확정일을 선택하세요.`);

    if (scenario === "reduction") {
      if (!p.entitlementArea || parseFloat(p.entitlementArea) <= 0)
        return fieldError(`parcels.${i}.entitlementArea`, `${label}: 권리면적을 입력하세요.`);
      if (!p.allocatedArea || parseFloat(p.allocatedArea) <= 0)
        return fieldError(`parcels.${i}.allocatedArea`, `${label}: 교부면적을 입력하세요.`);
      if (!p.priorLandArea || parseFloat(p.priorLandArea) <= 0)
        return fieldError(`parcels.${i}.priorLandArea`, `${label}: 종전토지면적을 입력하세요.`);
      if (parseFloat(p.entitlementArea) <= parseFloat(p.allocatedArea))
        return fieldError(`parcels.${i}.entitlementArea`, `${label}: 감환지는 권리면적이 교부면적보다 커야 합니다.`);
    } else {
      if (!p.transferArea || parseFloat(p.transferArea) <= 0)
        return fieldError(`parcels.${i}.transferArea`, `${label}: 양도면적을 입력하세요.`);
      if (scenario === "partial") {
        if (!p.acquisitionArea || parseFloat(p.acquisitionArea) <= 0)
          return fieldError(`parcels.${i}.acquisitionArea`, `${label}: 총 취득면적을 입력하세요.`);
        if (parseFloat(p.acquisitionArea) < parseFloat(p.transferArea))
          return fieldError(`parcels.${i}.acquisitionArea`, `${label}: 취득면적은 양도면적 이상이어야 합니다.`);
      }
    }

    if (p.acquisitionMethod === "estimated") {
      if (!p.standardPricePerSqmAtAcq || parseFloat(p.standardPricePerSqmAtAcq) <= 0)
        return fieldError(`parcels.${i}.standardPricePerSqmAtAcq`, `${label}: 취득시 ㎡당 기준시가를 입력하세요.`);
      if (!p.standardPricePerSqmAtTransfer || parseFloat(p.standardPricePerSqmAtTransfer) <= 0)
        return fieldError(`parcels.${i}.standardPricePerSqmAtTransfer`, `${label}: 양도시 ㎡당 기준시가를 입력하세요.`);
      // 공익수용 §164⑨ 1호 필지별 min[] 특례 — 보상 2필드 필수 (별도 모듈)
      const parcelExprError = validateExprValuationParcel(primary, p, label, formTransferDate);
      if (parcelExprError) return parcelExprError;
    } else {
      if (!p.acquisitionPrice || parseAmount(p.acquisitionPrice) <= 0)
        return fieldError(`parcels.${i}.acquisitionPrice`, `${label}: 취득가액을 입력하세요.`);
      // §163⑨ 단서 1호 · 의제취득일 전 필지 — §164④ 가액을 넣었으면 ③ 환산 분모가 있어야 3자 max가 된다(단건·분리 파트와 같은 요구).
      if (parcelSec163_9Proviso1Applies(primary, p) && parcelBeforeDeemedDate(p) && parseAmount(p.inheritedSec164Value ?? "") > 0
        && !(parseFloat(p.standardPricePerSqmAtTransfer) > 0))
        return fieldError(`parcels.${i}.standardPricePerSqmAtTransfer`, `${label}: ${LAND_PRE_DEEMED_STD_AT_TRANSFER_REQUIRED_MESSAGE}`);
    }
  }
  return null;
}


/**
 * 상속 — 피상속인 취득일. ⑫는 상속 자산이면 조건 없이 요구한다(`transfer-tax-schema-refines.ts` · 컴패니언 arm).
 * ④는 화면의 취득원인을 그대로 싣는다(`transfer-tax-api.ts` · 컴패니언 · 겸용 payload).
 *
 * 🔴 분기마다 붙이지 않고 `validateAssetAcquisition`의 **마지막 관문**으로 둔다. 일반 상속 분기(아래 5번)보다 먼저
 *    끝나는 분기가 많아(재개발·승계 입주권·겸용·다필지·매매사례·1990 전 토지·부담부증여·남은 추계 플래그) 각각 ⑧을
 *    통과하고 서버가 400을 냈다 — 계획서 redev-successor-inherit-valuation-required.plan.md · inherit-decedent-date-early-return.plan.md.
 *    각 분기의 고유 검사(전용 문구 포함 — 일반건물 토지 상속 §95④ 등)가 먼저다.
 */
export function inheritedDecedentDateError(asset: AssetForm, label: string): string | null {
  if (asset.acquisitionCause !== "inheritance" || asset.decedentAcquisitionDate) return null;
  return fieldError("decedentAcquisitionDate", `${label}: 피상속인 취득일을 입력하세요.`);
}

/** 자산 카드 1건의 취득 정보 검증 (취득가·환산·1990·신축) — 분기별 검사 후 상속 피상속인 취득일 관문. */
export function validateAssetAcquisition(...args: Parameters<typeof validateAssetAcquisitionBranches>): string | null {
  const [asset, label] = args;
  return validateAssetAcquisitionBranches(...args) ?? inheritedDecedentDateError(asset, label);
}

function validateAssetAcquisitionBranches(
  asset: AssetForm,
  label: string,
  formTransferDate?: string,
  /**
   * 첫 자산이 아닌 자산(함께양도 컴패니언·지분 2번째 이후) 여부.
   *
   * 🔴 **§164⑦ 3-시점 환산(PHD) 11필드 요구를 끄는 데만 쓴다.** ④가 PHD를 싣는 지점은
   *    `buildPreHousingDisclosurePayload(primary, …)` **한 곳뿐**이라 첫 자산이 아니면
   *    그 값이 엔진에 도달하지 않는다(⑫·⑭를 배관해도 `calcSplitGain`이
   *    `landAcquisitionDate` 부재로 `null` — 실측 응답 바이트 동일).
   *    종전에는 채우지 않으면 진행이 막히고 채우면 통째로 버려졌다.
   *    ⑤도 같은 축에서 토글을 숨긴다(`CompanionAcqPurchaseBlock.isNonPrimaryAsset`) —
   *    두 층이 **같은 사실**(첫 자산 여부)을 보게 해서 UI 통과↔validate 차단 모순을 막는다.
   */
  isNonPrimaryAsset = false,
  /** 컴패니언 함께 부담부증여 — 증여계약 전체 인수 채무 합계. 근거는 `validateBurdenedGiftAsset`. */
  contractAssumedDebtTotal?: number,
  /** 폼-전역 1세대 여부 — 재개발 토지 출자 완공APT 준공일 필수 조건(G3-4). */
  isOneHousehold?: boolean,
  /** 지분 분할 취득(축 B) 묶음 여부 — 부담부증여 B/C>1 검사의 스케일 규칙(축 B는 물건 전체 채무를 입력한다). */
  isFractionalSplitAxis?: boolean,
  /** 폼 전체 — 겸용 × 부담부증여 검증이 ④와 같은 `buildMixedUsePayload`로 엔진 입력을 만든다(없으면 최소 폼). */
  form?: TransferFormData,
  /**
   * 비사업용 토지 정밀판정 검사를 토지 면적(자산 카드 ①)만 남기고 건너뛴다 — 자산 1의 나머지 정밀판정 입력은 보유 상황(Step4)에 있어
   * 그 단계(`primaryNblStepIssues`)가 검사한다(2026-12-18). 자산 목록 단계에서 막으면 그 단계에 없는 칸을 가리킨다.
   */
  skipNblDetailed = false,
): string | null {
  // ── 비주택 → 주택 용도변경 (§95⑤·⑥ · 시행령 §154⑤ 단서) ──
  // ⚠️ **모든 조기 return보다 앞**이다 — 부담부증여(C-24)·겸용주택(C-14)·이월과세(C-21)는
  //    각자 전용 검증으로 빠져나가므로, 뒤에 두면 차단이 필요한 바로 그 조합에서 dead code가 된다.
  // P3 A(토지 이월과세) — 함께 양도 자산이 있으면 leaf S2′(④ `companionAssets` 생성 조건과 같다).
  const hasCompanions = (form?.assets?.length ?? 0) > 1;
  const conversionError = validateUsageConversion(asset, label, formTransferDate);
  if (conversionError) return conversionError;

  // ── 부담부증여 (소령 §159 + 증여세 통합 §53·§47②) — 별도 모듈로 분리 (800줄 정책, 2026-05-12) ──
  // 함께 양도 자산은 토글 C(주택·건물 토지·건물 취득일 다름)를 꺼진 것으로 읽는다 — ④·⑤와 같은 함수(2026-10-27 실측: 켜진 것으로 읽어 통과 → 서버 400).
  const bgError = validateBurdenedGiftAsset(neutralizeCarryoverDonorSplitForCompanion(asset, isNonPrimaryAsset), label, contractAssumedDebtTotal, formTransferDate, isFractionalSplitAxis, isNonPrimaryAsset);
  if (bgError) return bgError;

  // ── 주택별 개별주택가격 최초공시일(영 §163⑨ 단서 2호 구간의 끝) — 세 경로(자산 단위·D2-4·D1-H) 공용이라 경로 분기보다 앞 ──
  // 범위 밖이면 ⑫도 막는다(같은 leaf 판정). 주택 구분 요구는 ⑧ 전용(④가 명시 단독·다가구일 때만 싣는다 — ⑧이 더 엄격한 방향).
  // 자산 단위 공동주택은 그 날짜를 쓰지 않는다(첫 가격 날짜는 `inhApartFirstPriceDate` — 아래 공동주택 질문) ⇒ 남은 값으로 막지 않는다.
  const hfdIssue = isApartSec163_9Asset(asset) ? null : houseFirstDisclosureIssue(asset, formTransferDate);
  if (hfdIssue === "range") return fieldError("inhHouseValFirstDisclosureDate", `${label}: ${HOUSE_FIRST_DISCLOSURE_RANGE_MESSAGE}`);
  if (hfdIssue === "kind") return fieldError("inheritanceAssetKind", `${label}: ${HOUSE_FIRST_DISCLOSURE_KIND_REQUIRED_MESSAGE}`);

  // ── 상가·오피스텔 상속·증여 §163⑨2호 — 이 자산의 최초고시일(G-12 (b))을 **입력했다면** 형식·범위(2005-01-01~양도일)를 본다 ──
  // 비면 통과(구간의 끝 2005-01-01 — 종전과 같다). ⑫ `refineCommercialInheritanceFirstDisclosureDate`와 같은 leaf 판정.
  if (asset.assetKind === "commercial_building" && isSec163_9Cause(asset.acquisitionCause)) {
    const cfdIssue = commercialInheritanceFirstDisclosureIssue(asset, formTransferDate);
    if (cfdIssue) return fieldError("cbFirstDisclosureDate", `${label}: ${commercialFirstDisclosureMessage(cfdIssue)}`);
  }

  // ── 건물 상속·증여 + 토지 매매(D2) — 자산 단위 상속 요구(아래 §164·E-1·PD-1·post-deemed)보다 **앞**에서 갈라 분리 검증으로 ──
  if (effectiveBuildingCauseMix(asset)) return validateBuildingCauseSplit(asset, label, formTransferDate, { isNonPrimary: isNonPrimaryAsset });

  // ── 다필지 상속·증여 토지 — 엔진이 필지 칸만 읽어 아래 자산 단위 §163⑨ 요구(§164 부분 입력 · E-1 · PD-1 · post-deemed)가 읽히지 않는 칸을 막았다.
  //    ④·⑤와 같은 술어로 건너뛴다(3차 V-6 · C-4). 필지 칸 검증은 아래 「1) 다필지 모드」가 그대로 한다.
  const parcelSkipsSec163_9 = multiParcelIgnoresAssetSec163_9(asset);

  // ── 공동주택 — 상속·증여 당시 국세청 고시 가액 유무(영 §163⑨ 단서 2호) · 「모름」 없음 ──
  // 답이 ② 카드(§164⑥·⑦)를 여닫으므로 그 카드의 부분 입력 차단(아래)보다 앞. ⑫ `refineApartNtsPrice`와 같은 leaf.
  const apartIssue = apartNtsPriceIssue(asset, formTransferDate);
  if (apartIssue) return fieldError(apartIssue.field, `${label}: ${apartIssue.message}`);

  // ── §164④·⑥·⑤~⑦ 부분 입력 차단 (소령 §163⑨1호·2호) ──
  // ②는 all-or-nothing opt-in이라 일부만 입력하면 payload가 생성되지 않고 ① 단독으로 조용히
  // 계산된다. 자산종류·취득원인·기간 분기는 `sec164*Status`가 내부에서 처리하므로 여기서
  // 분기하지 않는다. **상속 상가 블록(:아래)보다 앞**이어야 증여 경로가 도달한다.
  const sec164Error = parcelSkipsSec163_9 ? null : sec164PartialInputError(asset, label);
  if (sec164Error) return sec164Error;

  // ⑧ §164⑧ 동일조정기간 환산 — 토글 ON인데 상대 기준시가가 비면 침묵 no-op이 된다.
  const sapError = sameAdjustmentPeriodError(asset, label, formTransferDate);
  if (sapError) return sapError;

  // ── E-1: 「가목 확인 불가」 명시 선언 (U2-E · 2026-10-22 Q-6 a 유지) ──
  // pre-deemed에서 ①·② 모두 미충족이면 그 값이 3자 max 후보에서 **조용히** 빠지고 ③만 남는다.
  // 비워둔 것을 「확인 불가」로 취급하지 않도록 선언하게 한다.
  // ⚠️ **§164 부분입력 차단 뒤**여야 한다 — 앞에 두면 「②를 절반 채운」 사용자가 선언 요구를
  //    먼저 받아 정작 채우다 만 칸을 못 찾는다. 술어는 ⑤ UI와 공유(`needsClauseADeclaration`).
  const clauseAError = parcelSkipsSec163_9 ? null : clauseADeclarationError(asset, label);
  if (clauseAError) return clauseAError;
  // PD-1 — ③(환산)으로 가는 의제 전 자산은 분자·분모 필수(비우면 취득가액 0). ⑫와 같은 ④ payload로 판정.
  const preDeemedConvError = parcelSkipsSec163_9 ? null : preDeemedConversionInputError(asset, label, formTransferDate, isNonPrimaryAsset);
  if (preDeemedConvError) return preDeemedConvError;
  // 재개발 종전자산은 ③이 §166③ — ①② 없이 선언했으면 ⑤ 「환산」이어야 한다(실가면 취득가액 0).
  const redevPreDeemedError = redevPreDeemedEstimatedRequiredError(asset, label);
  if (redevPreDeemedError) return redevPreDeemedError;
  // 의제취득일 전 매수 영 §176조의2④ — 실제 취득일·1965.01. 전 배율(⑤ 카드 칸 · ⑫와 같은 규칙)
  const preDeemedPurchaseError = preDeemedPurchaseInputError(asset, label);
  if (preDeemedPurchaseError) return preDeemedPurchaseError;

  // ── post-deemed 상속: ①(상증법 평가액) 또는 ②(§164⑤~⑦) 필수 (근거·예외는 함수 JSDoc) ──
  // ⚠️ E-1과 **같은 자리**여야 한다 — 위 조기 return(용도변경·부담부증여)보다 뒤면 dead code다.
  const postDeemedError = parcelSkipsSec163_9 ? null : postDeemedClauseARequiredError(asset, label);
  if (postDeemedError) return postDeemedError;
  // 원조합원 종전자산 상속·증여 — 같은 규칙(재개발은 위 함수가 뺀다 · 「종전 부동산 실거래가」 fallback 차단)
  const originalMemberError = originalMemberClauseARequiredError(asset, label);
  if (originalMemberError) return originalMemberError;

  // ── 상업용건물·오피스텔 전용 검증 — transfer-tax-validate-commercial-asset.ts 위임 ──
  // ⚠️ **순서와 「종료 vs 계속」이 규칙의 일부다**(위임 모듈 헤더 참조):
  //   · 상속 인터셉트는 stale `useEstimatedAcquisition=true`에서도 상속을 잡아야 하므로
  //     환산 블록·generic 검증(`if(!isEstimated)`)보다 **먼저**·**isEstimated 무관**하게 둔다.
  //   · 상속·환산 두 블록은 진입하면 **항상 종료**한다(`return`). 조건을 함수 안으로 옮겨
  //     null을 반환하게 만들면 상속 상가가 generic 취득 검증으로 흘러가 다른 규칙을 탄다.
  /**
   * 부수토지 초과분 판정 — 미해당이면 null로 **계속 진행**(취득 모드·취득원인과 직교).
   *
   * 🔴 **상속 인터셉트보다 앞이어야 한다** (2026-09-07 UI 리뷰 보통).
   *    ⑤는 이 섹션을 `assetKind === "commercial_building"`만 보고 마운트한다 —
   *    「취득방법 무관(상속 포함)」이 그 자리의 명시 규약이다
   *    (`AssetSectionAcquisition.tsx:292~296`). 그런데 이 호출이 상속 인터셉트
   *    **아래**에 있어, 상속 취득 상가에서는 한 줄도 실행되지 않았다 —
   *    면적을 한쪽만 채우면 침묵하고, 용도지역을 안 고르면 ④가 payload를 만든 채
   *    서버에서 400으로 죽었다.
   *
   * ⚠️ 위 두 블록(용도변경·부담부증여 조기 return)보다는 **뒤**여야 한다 — 그 경로들은
   *    상가 부수토지 판정 자체를 타지 않는다.
   */
  const cbAppurtenantErr = validateCommercialAppurtenantLand(asset, label);
  if (cbAppurtenantErr) return cbAppurtenantErr;

  if (asset.assetKind === "commercial_building" && asset.acquisitionCause === "inheritance") {
    return validateCommercialInheritanceAsset(asset, label);
  }

  // §163⑨ 상가 증여 추계모드 차단 — 상가 환산 검증보다 먼저(실거래가는 generic으로 fall-through).
  const cbGiftEstErr =
    asset.assetKind === "commercial_building" ? giftEstimatedModeError(asset, label) : null;
  if (cbGiftEstErr) return cbGiftEstErr;

  if (asset.assetKind === "commercial_building" && asset.useEstimatedAcquisition && !bgIgnoresCommercialEstimated(asset)) {
    return validateCommercialEstimatedAsset(asset, label, formTransferDate);
  }

  // ── 일반건물(토지+건물 일괄) 전용 검증 — transfer-tax-validate-gb.ts 위임 ──
  if (asset.assetKind === "general_building") {
    /*
     * 최초공시는 물건 사건이라 지분 분할에서는 주 자산 카드에서 한 번 받고 ④가 전 지분에 복사한다 —
     * 주 자산은 「환산 지분이 하나라도 있으면」 검증하고(⑤ 토글과 같은 축), 둘째 이후 지분은 그 칸이 화면에 없어 검증하지 않는다.
     */
    const fdApplicable =
      isFractionalSplitAxis && form
        ? !isNonPrimaryAsset && isGbFirstDisclosureApplicableForProperty(asset, form.assets)
        : isGbFirstDisclosureApplicable(asset);
    return validateGeneralBuildingAsset(asset, label, formTransferDate, fdApplicable, contractAssumedDebtTotal);
  }

  // 입주권 「조합원 유형」 질문의 위치 — 축 B 둘째 이후 지분 카드는 ① 기본정보를 숨겨 ③ 취득정보에 있다(UI와 같은 leaf).
  const typeToggleSection = successorTypeToggleSectionLabel(isNonPrimaryAsset && isFractionalSplitAxis === true);

  /**
   * ── 승계조합원 입주권 (§97①1호 가목) — §166 검증 **이전**에 가른다 (2026-08-23) ──
   *
   * §166①은 「조합에 기존건물과 그 부수토지를 **제공하고 취득한**」 조합원으로 요건을 한정하므로
   * 승계자는 대상이 아니다. 그대로 `validateRedevelopmentAsset`을 태우면 권리가액·청산금 방향 등
   * **입력할 수 없는 값**을 요구하게 된다 — 실제로 종전에는 「승계조합원 모드를 ON 하세요」 안내가
   * 화면에 없는 토글(②-a, #1245에서 완공APT 전용으로 분리)을 가리켜 영구 차단이었다.
   * 술어는 `transfer-successor-right.ts` 단일 소스(UI·API·사이드바 공용).
   */
  if (isSuccessorRightTransfer(asset)) {
    const succErr = validateSuccessorRightAsset(asset, label, typeToggleSection, formTransferDate, isFractionalSplitAxis);
    if (succErr || !isCarryoverSuccessorRight(asset)) return succErr;
    // 이월과세(비부담부증여) — 비재개발 이월과세와 같은 검증(⑫ `refineCarryoverTaxation`·환산 기준시가 규칙과 같다 · 계획서 `successor-right-carryover-validation.plan.md` Q-2 a).
    //   종전엔 이월과세 칸을 보지 않아 주 자산은 ⑫ 400, 함께 양도는 환산 기준시가 빈칸이 A 취득가액 0으로 계산됐다(G-3·G-4).
    //   취득 후 납입 추가분담금은 이월과세 계산(A·B)에 들어가지 않는다 — 법령 확인 전이라 계산을 거절한다(Q-4 a).
    if (parseAmount(asset.successorRightAddedContribution) > 0)
      return fieldError(
        "successorRightAddedContribution",
        `${label}: 이월과세로 증여받은 조합원입주권은 취득 후 납입한 추가분담금을 현재 버전에서 계산에 반영하지 못합니다. 칸을 비우거나 세무사에게 수동 계산을 의뢰하세요.`,
      );
    return validateCarryoverAsset(asset, label, formTransferDate, { isNonPrimaryAsset, form });
  }

  // ── 재개발/재건축 (시행령 §166) — assetKind="redevelopment_apt" 또는 "right_to_move_in" 시 ──
  // redevSubject="" 미입력 시에도 redev 검증 진입 (3중 패턴 — API/validate 동기화):
  // buildRedevelopmentPayload와 동일 fallback (right_to_move_in → "right", 그 외 → "apt")
  if (asset.assetKind === "redevelopment_apt" || asset.assetKind === "right_to_move_in") {
    // MHS2612-MS-20 (P-03-h) — 준공일 > 양도일: 준공 전 양도는 조합원입주권 양도다(⑫ 같은 술어·같은 문구 · 승계 분기의 조기 반환보다 앞).
    if (redevCompletionAfterTransferInScope(asset, formTransferDate))
      return fieldError("redevCompletionDate", `${label}: ${REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE}`);
    const redevError = validateRedevelopmentAsset(asset, label, isOneHousehold, typeToggleSection, isFractionalSplitAxis === true);
    if (redevError) return redevError;
    // 재개발 × 이월과세(비부담부증여) — 이 분기는 `validateCarryoverAsset`를 타지 않으므로 증여 사건 칸(가업상속·날짜·관계·평가액 / 음수·채무·세대)을
    //   같은 leaf로 본다(⑫ `refineCarryoverTaxation`과 같은 규칙 · 계획서 `redev-carryover-validation-scope.plan.md` Q-2 a). 환산 방식·PHD·증여자 신축 칸은 재개발에 없다.
    const redevCarryover = asset.acquisitionCause === "carryover_gift" && asset.transferType !== "burdened_gift";
    if (redevCarryover) {
      const headErr = validateCarryoverEventHead(asset.carryover, label, formTransferDate);
      if (headErr) return headErr;
    }
    // 재개발 × 이월과세(비부담부증여) · 이월과세 ② 「환산취득가 사용」 OFF — 인가 전 분 취득가액은 증여자 취득가액이다(⑤ 실거래가 칸은 쓰지 않는다).
    //   이 분기는 이월과세 검증(`validateCarryoverAsset`)을 타지 않으므로 그 칸을 여기서 요구한다(계획서 `redev-carryover-estimation-toggle-sync.plan.md`).
    if (redevPreApprovalAcqMode(asset) === "carryover_donor" && parseAmount(asset.carryover?.donorAcquisitionPrice) <= 0)
      return fieldError(
        "carryover.donorAcquisitionPrice",
        `${label}: 증여자 취득가액을 입력하세요. 확인할 수 없으면 「환산취득가 사용」을 켜고 ⑤의 §166③ 칸을 입력하세요 (「소득세법」 제97조의2 제1항 제1호 · 「소득세법 시행령」 제166조 제3항).`,
      );
    if (redevCarryover && asset.carryover) {
      const tailErr = validateCarryoverEventTail(asset, asset.carryover, label, formTransferDate, { isNonPrimary: isNonPrimaryAsset });
      if (tailErr) return tailErr;
    }
    // I-8 — 승계조합원 신축주택 거주 개월 수는 준공일~양도일 개월 수를 넘을 수 없다(⑫ 같은 leaf).
    const newMonthsRaw = (asset.redevNewHouseResidenceMonths || "").trim();
    if (newMonthsRaw) {
      const newMonths = parseInt(newMonthsRaw.replace(/,/g, ""), 10);
      const max = successorAptResidenceOverflow(asset, formTransferDate, newMonths);
      if (max !== null)
        return successorAptResidenceOverflowMessage(
          label, newMonths, max, asset.redevCompletionDate,
          asset.redevIsSuccessorMember === "yes" ? undefined : "토지 출자 신축주택",
        );
    }
    // redevelopment 검증 통과 후 일반 취득 검증 스킵 (별도 분기 — 양도가액·취득가액은 redev 분기에서 처리)
    // 이월과세는 취득일 칸이 화면에 없다 — ④와 같은 leaf(원값 → 증여 등기일)로 읽는다(계획서 Q-1 a · 종전 원값이라 새 입력은 칸 없는 막다른 길).
    if (!primaryAcquisitionDateOf(asset)) return fieldError("acquisitionDate", `${label}: 취득일을 입력하세요.`);
    // 이전 입력 형식 필요경비 — §166 산식이 읽지 않아 침묵 누락된다(계획서 redev-transfer-expense-residual Q-1 a). ⑤가 같은 술어로 칸을 보인다.
    if (redevLegacyExpenseUnused(asset)) return fieldError("directExpenses", `${label}: ${redevLegacyExpenseUnusedMessage(asset, isFractionalSplitAxis === true)}`);
    return null;
  }

  /**
   * ⑧ 비사업용 토지 정밀판정 토글 ON — 필수 입력 차단 (UI 통과↔판정 누락 침묵 모순 방지).
   *
   * 🔴 **취득원인 분기보다 앞이어야 한다** (A3-01·V9-a·V9-c, 2026-09-02 코드리뷰).
   *    종전에는 `:352`(일반 취득 검증 직전)에 있었는데, 그 위치는 `carryover_gift`(아래)와
   *    `newConstruction`(:317)의 `return null`보다 **뒤**라 두 취득원인에서는 통째로
   *    도달하지 않았다. 그러면 지목·용도지역 미입력이 조용히 통과하고, ④
   *    `buildNonBusinessLandRaw`가 raw를 버려 정밀판정이 사라진 채 사용자 플래그로
   *    §104①8호 +10%p만 붙는다(「조용한 모드 강등」 — 실측 과표 6.555억에서 +65,550,000원).
   *    NBL 판정은 취득원인·취득모드와 **직교**하므로 여기서 한 번만 검사한다.
   *    (본체는 800줄 정책으로 transfer-tax-validate-nbl.ts에 분리)
   */
  // NBL-STATE-HISTORY-U1 — 건축물 이력 ⑧ #6 하한일(축 B 번들은 전 지분 중 가장 이른 취득일) · 축 B 둘째 이후 지분 카드는 질문이 없어 요구하지 않는다(첫 카드에만).
  const nblErr = validateNblDetailedJudgment(asset, label, formTransferDate, {
    floorDate: form ? stateHistoryFloorDate(form, asset) : undefined,
    skip: isFractionalSplitAxis === true && isNonPrimaryAsset,
  }, skipNblDetailed ? "area" : "all");
  if (nblErr) return nblErr;

  // 겸용주택 분리계산 × 이월과세는 지원하지 않는다 — 아래 이월과세 분기가 겸용 분기보다 먼저라 통과한 뒤 서버가 이월과세를 조용히 무시했다
  // (계획서 `docs/00-pm/mixed-use-4col-separate-acq-bg-carryover.plan.md` Q-1 a · ⑫ `refineMixedUseNoCarryover`와 같은 술어·문구).
  if (isMixedCarryoverUnsupported(asset)) return fieldError("acquisitionCause", `${label}: ${MIXED_USE_CARRYOVER_UNSUPPORTED_MESSAGE}`);

  // ── 이월과세(증여) 전용 검증 — carryover_gift 시 일반 취득 검증 스킵 (본체는 transfer-tax-validate-carryover-asset.ts, 800줄 정책) ──
  if (asset.acquisitionCause === "carryover_gift") {
    return validateCarryoverAsset(asset, label, formTransferDate, { isNonPrimaryAsset, form });
  }

  // 겸용주택 분리계산은 calcMixedUseTransferTax 엔진이 별도 처리 — 전용 검증 후 return.
  // 본체는 transfer-tax-validate-mixed-use-asset.ts 로 분리 (800줄 정책).
  if (asset.isMixedUseHouse === true) {
    // 부담부증여는 취득가액을 BG 블록이 받는다 — 겸용 일반 검증이 요구하는 칸(`fixedAcquisitionPrice` 등)이 화면에 없다(막다른 길).
    if (isMixedBurdenedGift(asset)) {
      return validateMixedUseBurdenedGift(
        asset, label, form, formTransferDate,
        contractAssumedDebtTotal !== undefined || isFractionalSplitAxis === true,
        isFractionalSplitAxis === true,
      );
    }
    return validateMixedUseAsset(asset, label, formTransferDate);
  }

  // ── 신축(자가건축) 케이스 전용 검증 (사례 28, 영 §162①4호) ──
  if (asset.acquisitionCause === "newConstruction") {
    // 4시점 중 최소 1개 필수 (영 §162①4호 취득일 기준)
    // G-5: 사용검사필증 교부일(approvalCertificateDate) 추가로 4시점 중 하나면 충족
    const hasAnyDate =
      !!asset.occupancyApprovalDate ||
      !!asset.approvalCertificateDate ||
      !!asset.temporaryApprovalDate ||
      !!asset.actualUseDate;
    if (!hasAnyDate) {
      return fieldError("occupancyApprovalDate", `${label}: 신축 주택의 사용승인일을 입력하세요. (소득세법 시행령 §162①4호 — 사용승인일·사용검사필증 교부일·임시사용승인일·사실상 사용일 중 하나 이상 필수)`);
    }
    // 취득가액(신축비용) 필수
    if (!asset.fixedAcquisitionPrice || parseAmount(asset.fixedAcquisitionPrice) <= 0) {
      return fieldError("fixedAcquisitionPrice", `${label}: 신축 비용(취득가액)을 입력하세요.`);
    }
    // acquisitionDate는 4시점 중 가장 이른 날이 자동으로 폼에 동기화되므로 별도 검증 불필요.
    // (CompanionAssetCard 신축 분기에서 4시점 onChange 시점에 acquisitionDate를 자동 patch)
    // manualHoldingPeriodOverride 유효값 검증 (undefined이면 자동 분기 — 허용)
    const validOverrides = ["shortTermHousing70", "shortTerm60", "progressive"];
    if (
      asset.manualHoldingPeriodOverride !== undefined &&
      !validOverrides.includes(asset.manualHoldingPeriodOverride)
    ) {
      return `${label}: 토지 세율 수동 지정 값이 유효하지 않습니다.`;
    }
    // 신축 + companion 토지가 있고 1년 미만 보유 예상 시 건물 정착면적 필수 (부수토지 한도 산정)
    // 여기서는 보유기간 계산이 어렵고 면적은 있으면 더 좋으므로 강제 차단 대신 경고 수준만 유지.
    // 실제 엔진 분기에서 buildingFootprintArea가 없으면 자동 분기가 비활성됨.
    // 토지·건물 분리(「토지는 다른 원인으로 취득」·소유자 분리) — 매매와 같은 분리 검증 전체(D1 G-11). 종전엔
    // 원인 규칙만 불러 양도시 기준시가·구분양도 합계·토지 평가액·파트 자본적지출이 ⑧을 통과하고 ⑫에서 400이
    // 되거나(막다른 길) 200 오답이 났다. 첫 줄이 `validateLandPartCause`(엔진·⑫와 같은 leaf)다.
    return validateSplitDirectInputs(asset, label, formTransferDate, { isNonPrimary: isNonPrimaryAsset, hasCompanions });
  }

  if (!asset.acquisitionDate) return fieldError("acquisitionDate", `${label}: 취득일을 입력하세요.`);
  // D1-2 「토지는 다른 원인으로 취득」(매매 호스트) — 총액·산정 방식 규칙보다 먼저. 늦으면 같은 날·토지일 비움이
  //   「취득가액 합 초과」 같은 엉뚱한 메시지로 뜬다(UI 설계 §4). 원인이 없으면 null(회귀 0).
  const landCauseErr = validateLandPartCause(asset, label, { isNonPrimary: isNonPrimaryAsset, formTransferDate, hasCompanions });
  if (landCauseErr) return landCauseErr;

  // 부담부증여는 자산 단위 감정·매매사례 플래그를 읽지 않는다 — ④와 같은 술어(3중 패턴 · 그 라디오·칸은 부담부증여 화면에 없다)
  const bgHidesAcqMode = bgIgnoresAssetAppraisalSalesCase(asset);
  const isSalesCase = !bgHidesAcqMode && asset.isSalesCaseAcquisition === true;
  const isAppraisal = !bgHidesAcqMode && !isSalesCase && asset.isAppraisalAcquisition === true;
  const isEstimated = !isSalesCase && !isAppraisal && asset.useEstimatedAcquisition === true;
  // hasPre1990: ④ `transfer-tax-api.ts`와 **같은 술어**(3중 패턴) — `transfer-pre1990-land-gate.ts` 단일 소스.
  const hasPre1990 = hasPre1990LandEstimation(asset);
  const isParcelMode = asset.parcelMode === true && asset.assetKind === "land";

  // §163⑨ 표준(generic) 증여 추계모드 차단 — salesCase(:아래)·isAppraisal generic보다 먼저 배치.
  const genericGiftEstErr = giftEstimatedModeError(asset, label);
  if (genericGiftEstErr) return genericGiftEstErr;

  // 0) 매매사례가액 추계(§176의2③1호) — salesCase 모드 시 similarSalesValue 필수
  if (isSalesCase) {
    if (!asset.similarSalesValue || parseAmount(asset.similarSalesValue) <= 0)
      return fieldError("similarSalesValue", `${label}: 매매사례가액을 입력하세요.`);
    // 개산공제 base(§163⑥) 필수 — 근거·경계는 `lumpSumBaseRequired` JSDoc.
    if (lumpSumBaseRequired(asset, isNonPrimaryAsset) && !(parseAmount(asset.standardPriceAtAcq ?? "") > 0))
      return fieldError("standardPriceAtAcq", `${label}: 취득 당시 기준시가를 입력하세요.`);
    // V-3′ — 이 분기는 분리 검증(아래 `validateSplitDirectInputs`) 전에 반환한다. ⑫는 막으므로 여기서도 건다.
    //   배율 판정 소재지 구분(V9)도 같다 — 토지만 본인은 #17 검사(소유자 같음 전용)가 받지 않는다.
    return buildingOwnerHouseholdError(asset, label) ?? buildingOwnerMergeError(asset, label, formTransferDate) ?? appurtenantZoneRequiredError(asset, label);
  }

  // 1) 다필지 모드는 별도 검증
  if (isParcelMode) {
    /**
     * A12(2026-09-02): **컴패니언(함께양도 2번째 이후) 자산의 다필지는 미지원**이다.
     *
     * ⑤는 토글을 렌더하고 ⑧은 필지별 입력을 **필수로 요구**하는데, ④ `buildAssetPayload`는
     * `parcels`를 만들지 않고 ⑫ `companionAssetSchema`에도 그 키가 없어 **입력이 통째로
     * 사라진다**(실측 2,173,600 ~ 15,488,000원, 필지 간 취득시기 격차에 비례).
     *
     * 사용자 결정(2026-09-02)에 따라 **명시 차단**으로 확정한다. 정식 지원은 ⑫⑬⑭ 3계층
     * 신설이 필요한 신규 기능 규모이고, 채택 시 컴패니언에도 `firstParcelAcqDate` 규약(A15)을
     * 맞춰야 같은 입력이 primary/companion 위치에 따라 다른 세액을 내지 않는다.
     *
     * ⚠️ **⑤ 토글을 숨기는 것만으로는 부족하다** — 이미 `parcelMode: true`가 저장된 stale
     *    세션 폼은 토글이 사라진 채 `validateParcelMode`만 계속 돌아 「화면에 없는 칸을
     *    입력하라」가 된다(`feedback_new_asset_field_stale_sessionstorage_guard`).
     *    그래서 ⑤ 게이트와 ⑧ 차단을 **함께** 넣는다.
     */
    if (isNonPrimaryAsset)
      return `${label}: 함께양도 자산은 다필지(환지·합병) 입력을 지원하지 않습니다. 다필지 토지는 첫 번째 자산으로 옮기거나 「여러 필지를 각각 다른 시기에 취득」을 해제하세요.`;
    return validateParcelMode(asset, formTransferDate);
  }

  // 2) 면적 시나리오
  // partial 불변식은 면적 섹션이 노출되는 전 자산유형 공통(land·housing) —
  //   AREA_SCENARIOS_BY_ASSET_KIND(AssetSectionBasic)와 대응. 환지는 토지 제도(소득령 §162①9호 단서)라 land 한정.
  // 미입력 자체는 요구하지 않는다 — 면적을 소비하지 않는 경로(실지거래가·NBL 미사용)에서
  //   필수화하면 과도 차단이 된다. 소비 경로별 요구는 아래 3)·4-2)·NBL·분리 검증이 담당.
  {
    const scenario = asset.areaScenario ?? "same";
    if (scenario === "partial") {
      const acq = parseFloat((asset.acquisitionArea || "").replace(/,/g, ""));
      const tr = parseFloat((asset.transferArea || "").replace(/,/g, ""));
      if (acq > 0 && tr > 0 && acq < tr)
        return fieldError("acquisitionArea", `${label}: 취득 당시 면적은 양도 당시 면적 이상이어야 합니다. (① 기본정보)`);

      /**
       * B4-2b — 실거래가 모드에서 「양도분 취득가액이 구분되는가」 선택 강제.
       *
       * 실거래가 모드는 엔진이 취득가액을 안분하지 않으므로 사용자가 **양도분 대응**
       * 금액을 넣어야 정답이 된다. 전체 취득가액을 그대로 넣으면 양도차익이 과소
       * 계상되고(취득 300㎡·양도 100㎡에서 **2억 차이**), 시스템이 그것을 감지할 수 없다.
       *
       * 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」 정책에 따라 차단한다.
       * 자동 안분을 하지 않는 이유: 계약서에 구분 기재돼 있으면 그 값이 우선하고
       * (조심 2018부0572 "불분명한 경우"), 무조건 안분은 그 우선순위를 뭉갠다.
       *
       * 게이트를 좁게 둔다:
       *   1. **일부양도가 확정된 상태**만 — 양쪽 면적이 입력되고 `acq > tr`일 때.
       *      한쪽만 입력된 중간 상태나 `acq === tr`(사실상 same)에서 요구하면 입력을 방해한다.
       *   2. **취득가액이 입력된 실거래가 경로**만 — 환산·감정·매매사례는 B4-1이 기준시가
       *      면적을 정정했고, 겸용 일괄은 엔진이 §100② 비율로 안분한다.
       *
       * ⚠️ **일반건물은 여기 오지 않는다** — `:165`가 `validateGeneralBuildingAsset`으로
       *    early return하기 때문이다. 그쪽은 축 A 2칸이 없어 `acq > tr`가 항상 false라
       *    같은 규칙을 여기에 써 봐야 dead code다. 대응 검증은 `transfer-tax-validate-gb.ts`
       *    (「일부 양도」 토글 ON 자체가 확정 상태)에 둔다 — O-4 · 2026-08-12.
       */
      const partialConfirmed = acq > 0 && tr > 0 && acq > tr;
      const isActualPriceMode =
        !asset.useEstimatedAcquisition &&
        !asset.isAppraisalAcquisition &&
        !asset.isSalesCaseAcquisition &&
        !asset.isMixedUseHouse;
      const hasAcqPrice = parseFloat((asset.fixedAcquisitionPrice || "").replace(/,/g, "")) > 0;
      if (partialConfirmed && isActualPriceMode && hasAcqPrice && !asset.partialAcqDistinct) {
        return fieldError("partialAcqDistinct", `${label}: 일부 양도 — 「양도분 취득가액이 구분되는가」를 선택하세요. 전체 취득가액을 그대로 입력하면 양도차익이 과소 계상됩니다. (③ 취득정보)`);
      }
    }
  }

  if (asset.assetKind === "land") {
    const scenario = asset.areaScenario ?? "same";
    if (scenario === "reduction") {
      if (!asset.replottingConfirmDate) return fieldError("replottingConfirmDate", `${label}: 환지처분확정일을 입력하세요.`);
      if (!asset.entitlementArea || parseFloat(asset.entitlementArea) <= 0)
        return fieldError("entitlementArea", `${label}: 환지 권리면적을 입력하세요.`);
      if (!asset.allocatedArea || parseFloat(asset.allocatedArea) <= 0)
        return fieldError("allocatedArea", `${label}: 환지 교부면적을 입력하세요.`);
      if (!asset.priorLandArea || parseFloat(asset.priorLandArea) <= 0)
        return fieldError("priorLandArea", `${label}: 환지 이전 종전면적을 입력하세요.`);
      if (parseFloat(asset.entitlementArea) <= parseFloat(asset.allocatedArea))
        return fieldError("entitlementArea", `${label}: 감환지는 권리면적이 교부면적보다 커야 합니다.`);
    }
    if (scenario === "increase") {
      if (!asset.replottingConfirmDate) return fieldError("replottingConfirmDate", `${label}: 환지처분확정일을 입력하세요.`);
      if (!asset.acquisitionArea || parseFloat(asset.acquisitionArea) <= 0)
        return fieldError("acquisitionArea", `${label}: 종전토지 면적(① 기본정보의 취득 당시 면적)을 입력하세요.`);
      if (!asset.transferArea || parseFloat(asset.transferArea) <= 0)
        return fieldError("transferArea", `${label}: 권리면적(양도 당시 면적)을 입력하세요.`);
    }
  }

  // 3) 1990.8.30. 이전 토지 환산 (자산-수준)
  if (hasPre1990) {
    const areaSqm = parseFloat((asset.acquisitionArea || "").replace(/,/g, ""));
    if (!areaSqm || areaSqm <= 0) return fieldError("acquisitionArea", `${label}: 취득 당시 면적(㎡)을 입력하세요.`);
    if (!asset.pre1990PricePerSqm_1990 || parseAmount(asset.pre1990PricePerSqm_1990) <= 0)
      return fieldError("pre1990PricePerSqm_1990", `${label}: 1990.1.1. 기준 개별공시지가(1990.8.30. 고시)를 입력하세요.`);
    // 양도시 기준시가는 상위 standardPriceAtTransfer 필드로 입력 (㎡당 단가 × 면적 총액).
    // pre1990PricePerSqm_atTransfer(입력 UI 없는 필드)는 더 이상 검사하지 않음.
    if (!asset.standardPriceAtTransfer || parseAmount(asset.standardPriceAtTransfer) <= 0)
      return fieldError("standardPriceAtTransfer", `${label}: 양도 당시 기준시가를 입력하세요.`);
    const gradeValid = (raw: string) => {
      const n = Number((raw || "").replace(/,/g, ""));
      return Number.isFinite(n) && n > 0;
    };
    if (!gradeValid(asset.pre1990Grade_current)) return fieldError("pre1990Grade_current", `${label}: 1990.8.30. 현재 토지등급을 입력하세요.`);
    if (!gradeValid(asset.pre1990Grade_prev)) return fieldError("pre1990Grade_prev", `${label}: 1990.8.30. 직전 토지등급을 입력하세요.`);
    if (!gradeValid(asset.pre1990Grade_atAcq)) return fieldError("pre1990Grade_atAcq", `${label}: 취득시 유효 토지등급을 입력하세요.`);
  }

  // 4) 환산취득가 — 기준시가
  // 주의: usePreHousingDisclosure === true 경로에서는 §164⑦ 3-시점 입력으로 자동 도출되므로
  //   standardPriceAtAcq / standardPriceAtTransfer 직접 입력 불요.
  // 겸용주택 PHD는 위 isMixedUseHouse 분기에서 이미 return되어 이 줄에 도달하지 않음.
  // hasSeperateLandAcquisitionDate 무관 — 취득일 동일(사례 23 공동주택 등)해도 PHD 경로는 표준시가 직접 입력 불요.
  // 🔴 첫 자산이 아니면 PHD는 ④가 싣지 않아 엔진에 도달하지 않는다 ⇒ 11필드를 요구하지 않는다.
  //    (stale `usePreHousingDisclosure`가 남아 있어도 dead-end를 만들지 않는다.)
  // 🔴 **자산 종류 축도 본다**(2026-09-07). 취득일 < 2005-04-29 주택이면 ⑤가 이 플래그를
  //    **자동으로 켜는데**, 종류를 토지·상가로 바꾸면 토글이 사라진 채 플래그만 남아
  //    화면에 없는 11칸을 요구했다. 술어는 ⑤ 렌더 조건과 같은 것(`phdToggleReachable`).
  const usesPhd = usesPhdGate(asset, isNonPrimaryAsset);

  if (isEstimated && !hasPre1990 && !usesPhd) {
    // 건물(토지 제외) · 매매 · 양쪽 소유 · 같은 날 취득 — 총액 = 토지분 + 건물분. 빠진 부분 칸을 지목한다(⑤ 노출·패치 기록과 같은 술어).
    const twoPartsErr = buildingStdTwoPartsError(asset, label);
    if (twoPartsErr) return twoPartsErr;
    if (!asset.standardPriceAtAcq || parseAmount(asset.standardPriceAtAcq) <= 0)
      return fieldError("standardPriceAtAcq", `${label}: 취득 당시 기준시가를 입력하세요.`);
    if (!asset.standardPriceAtTransfer || parseAmount(asset.standardPriceAtTransfer) <= 0)
      return fieldError("standardPriceAtTransfer", `${label}: 양도 당시 기준시가를 입력하세요.`);
  }

  // 4-2) 개별주택가격 미공시 취득 환산 (§164⑦) — 일반 자산: 11개 필수 필드
  // PHD §164⑦ 는 환산취득가 산식의 일부이므로 환산 모드(isEstimated)에서만 검증.
  // 실거래가/감정가액 모드에서 usePreHousingDisclosure 플래그가 잔존해도 무시.
  if (usesPhd && isEstimated) {
    const phdErr = validateGeneralPhdEstimated(asset, label, formTransferDate);
    if (phdErr) return phdErr;
  }

  // 5) 취득가액 — 실거래가·감정가액 모두 fixedAcquisitionPrice 입력 루틴.
  //    ※ 재개발/재건축(assetKind === "redevelopment_apt")은 위 §166 분기에서 이미 return 처리됨.
  //
  // 🔴 **부담부증여 제외** (2026-08-12 · O-2).
  //
  // 부담부증여는 취득가액을 「소득세법 시행령」 제159조 제1항 제1호가 **자동 산정**한다
  // (기준시가 모드 = 취득시 기준시가 × 채무비율 / 시가 모드 = K-4 실지·K-5 환산). 그래서 UI도
  // 자산 전체 취득가액 칸을 숨긴다(`CompanionAcqPurchaseBlock.tsx:366` 게이트).
  //
  // 그런데 이 검사에는 그 게이트가 없어, **입력할 칸이 화면에 없는데 그 칸을 채우라고 막는**
  // 상태였다 — 바로 아래 별개 취득 주석이 경고하는 그 함정에 부담부증여만 빠져 있었다.
  // 실측(2026-08-12): `housing`·`building`·`land`·`commercial_building` 4종 모두
  // 「자산: 취득가액을 입력하세요」로 **계산이 영구 차단**됐다(취득원인 무관).
  //
  // 시가 모드 K-4의 실지취득가액은 `bgActual*` 필드이고 `validateBurdenedGiftAsset`(4)가 따로
  // 검사한다 — 여기서 `fixedAcquisitionPrice`를 요구할 이유가 없다.
  //
  // 설계: docs/02-design/features/burdened-gift-acq-std-price-input-path.plan.md §9 O-2
  if (!isEstimated && !hasPre1990 && asset.transferType !== "burdened_gift") {
    if (asset.acquisitionCause === "purchase") {
      // ⚠️ **별개 취득(토지·건물 취득시점 상이)은 총액을 요구하지 않는다**.
      // UI가 자산 전체 취득가액 칸을 숨기고(`CompanionAcqPurchaseBlock` isSeparateAcq 게이트 —
      // "별개 취득이면 파트 블록이 대신한다") 파트별 칸으로 대체하므로, 총액을 여기서 요구하면
      // **입력할 칸이 화면에 없는데 그 칸을 채우라고 막는** 상태가 된다(⑧ 규칙 위반 — 계산 영구 차단).
      // 파트별 필수는 `validateSplitDirectInputs`(:524) → `validateSeparateAcqParts`(V1·V2)가
      // 담당하며, 그쪽이 "토지/건물 취득가액을 입력하세요"로 **채울 칸을 지목**한다.
      // 판정은 엔진·API·UI와 **같은 헬퍼**(isSeparateAcquisition) — 재구현하면 dual-truth가 된다.
      if (!isSeparateAcquisition(asset)) {
        if (!asset.fixedAcquisitionPrice || parseAmount(asset.fixedAcquisitionPrice) <= 0)
          return fieldError("fixedAcquisitionPrice", `${label}: ${isAppraisal ? "감정가액" : "취득가액"}을 입력하세요.`);
      }
      // 감정가액도 §97②2호 본문의 「나목 + 개산공제」다 — 매매사례(위 0번 분기)와 같은 규칙.
      if (isAppraisal && lumpSumBaseRequired(asset, isNonPrimaryAsset) && !(parseAmount(asset.standardPriceAtAcq ?? "") > 0))
        return fieldError("standardPriceAtAcq", `${label}: 취득 당시 기준시가를 입력하세요.`);
    } else if (asset.acquisitionCause === "gift") {
      if (!asset.fixedAcquisitionPrice || parseAmount(asset.fixedAcquisitionPrice) <= 0)
        return fieldError("fixedAcquisitionPrice", `${label}: 증여 신고가액을 입력하세요.`);
      // 증여자 취득일은 **필수가 아니다** — 단순 증여의 세율 보유기간은 「증여받은 날」부터이고
      // (§104② 본문 + 영 §162①5호), §104②2호는 「§97의2①에 해당하는 자산」 = 이월과세
      // (`carryover_gift`)에만 적용된다. 종전에는 「단기보유 통산」을 명목으로 필수였다.
      // 값이 입력되면 순서 검증(`donorAcquisitionDate < acquisitionDate`)은 그대로 걸린다.
    } else if (asset.acquisitionCause === "burdened_gift") {
      // ⑧ 부담부증여 (소령 §159) — Phase 2 (2026-05-12): 메뉴 재설계로 acquisitionCause==="burdened_gift" 폐지.
      // 레거시 데이터는 normalize에서 transferType="burdened_gift" + acquisitionCause="gift" 로 자동 이전.
      // 본 분기에 도달했다면 normalize 미실행 또는 직접 입력된 비정상 상태 — gift 분기로 fallback.
      if (!asset.fixedAcquisitionPrice || parseAmount(asset.fixedAcquisitionPrice) <= 0)
        return fieldError("fixedAcquisitionPrice", `${label}: 증여 신고가액을 입력하세요.`);
      if (!asset.donorAcquisitionDate)
        return fieldError("donorAcquisitionDate", `${label}: 증여자 취득일을 입력하세요.`);
    } else if (asset.acquisitionCause === "inheritance") {
      if (!asset.decedentAcquisitionDate)
        return fieldError("decedentAcquisitionDate", `${label}: 피상속인 취득일을 입력하세요.`);
      if (
        asset.assetKind === "housing" &&
        asset.decedentSameHouseholdBeforeInheritance &&
        !asset.decedentCohabitationHoldingStartDate
      )
        return fieldError("decedentCohabitationHoldingStartDate", `${label}: 동일세대 상속이면 동일세대 거주·보유 개시일을 입력하세요. (§154⑧3호 통산)`);
      // D-12 — 상속개시 전 동일세대 거주 개월 상한(판정 메뉴·증여 ⑧·⑫·엔진 클램프와 같은 기준)
      const cohabCap = asset.assetKind === "housing" ? cohabitationResidenceMonthsError(asset) : null;
      if (cohabCap) return fieldError("decedentCohabitationResidenceMonths", `${label}: ${cohabCap}`);
      // ~~P2c: 별도 취득가액 필수 검증 불요(엔진이 미입력 시 0 처리)~~
      // 🔴 **2026-08-07 정정** — 「엔진이 0 처리」로 두면 ①·② 미입력이 **「확인 불가」를 선언한 것과
      //   같은 효과**를 낸다(2026-10-22 3자 max로 돌아온 뒤에도 그 값이 max 후보에서 조용히 빠진다).
      //   ⇒ 진입부 **E-1**(`clauseADeclarationError`)이 담당한다(Q-6 a). 「UI/API 통과 ↔ validate 차단 모순」 우려는 E-1이 **선언 토글이라는 통과 경로를
      //   함께** 주므로 발생하지 않는다(dead-end 회피 — memory `feedback_ui_gate_removes_sole_input_path`).
    }
  }

  // 6) 신축·증축 (매매 + housing/building 전용)
  // 🔴 종전에는 자산 종류를 보지 않아, 주택→토지로 바꾼 뒤 남은 `isSelfBuilt`가
  //    **화면에 없는 칸**(SelfBuiltSection은 housing·building 전용)을 요구했다.
  //    술어는 ⑤·④와 같은 leaf 하나를 쓴다.
  if (selfBuiltActive(asset)) {
    if (!asset.buildingType) return fieldError("buildingType", `${label}: 신축·증축 구분을 선택하세요.`);
    if (!asset.constructionDate) return fieldError("constructionDate", `${label}: 신축·증축 완공일을 입력하세요.`);
    // 보유 중 공사 완료가 전제 — 양도일 이후 완공은 모순 (완공 당일 양도는 허용)
    if (formTransferDate && asset.constructionDate > formTransferDate)
      return fieldError("constructionDate", `${label}: 신축·증축 완공일이 양도일(${formTransferDate}) 이후입니다. 날짜를 확인하세요.`);
    if (asset.buildingType === "extension" && (!asset.extensionFloorArea || parseFloat(asset.extensionFloorArea) <= 0))
      return fieldError("extensionFloorArea", `${label}: 증축 부분 바닥면적을 입력하세요.`);
    // §114조의2① Phase2: 증축부분 취득시 기준시가 필수 (환산 취득가 산출 기준)
    if (asset.buildingType === "extension" && (!asset.extensionStdPriceAtAcquisition || parseAmount(asset.extensionStdPriceAtAcquisition) <= 0))
      return fieldError("extensionStdPriceAtAcquisition", `${label}: 증축부분 취득(완공)당시 기준시가 총액을 입력해 주세요.`);
    // §114조의2① 감정가액 × 증축 — base는 「증축한 부분에 한정한 감정가액」이라 건물 전체로 대신할 수 없다(⑤ 칸·④ 전송과 같은 술어).
    if (generalExtensionAppraisalApplies(asset, formTransferDate)) {
      const extensionAppraisal = parseAmount(asset.extensionAppraisalValue);
      if (extensionAppraisal <= 0)
        return fieldError("extensionAppraisalValue", `${label}: 증축한 건물을 5년 이내에 양도하면서 취득가액을 감정가액으로 산정하면 「소득세법」 제114조의2에 따라 증축한 부분의 감정가액에 5% 가산세가 붙습니다 — 증축한 부분의 감정가액을 입력하세요(건물 전체로 대신할 수 없습니다).`);
      // 상한 = 그 건물의 감정가액 — 토지·건물 분리 자산은 건물 파트 감정가액(자산 단위 감정가액 칸이 아니다)
      const appraisal = parseAmount(asset.isAppraisalAcquisition ? asset.fixedAcquisitionPrice : splitBuildingAcqPriceInput(asset));
      if (appraisal > 0 && extensionAppraisal > appraisal)
        return fieldError("extensionAppraisalValue", `${label}: 증축한 부분의 감정가액이 감정가액(${appraisal.toLocaleString("ko-KR")}원)보다 클 수 없습니다.`);
    }
  }

  // 일체 주택 본인 신축 × §114조의2 가산세 base 건물분(Q-12) — 요구 범위는 ⑤ 카드·④ 전송과 같은 술어(`selfBuiltHousingScope`). 숨은 입력은 요구하지 않는다.
  const selfBuiltHousingErr = validateSelfBuiltHousing(asset, label, formTransferDate, { isNonPrimaryAsset });
  if (selfBuiltHousingErr) return selfBuiltHousingErr;

  // 토지/건물 분리 직접 입력(§166⑥) — 입력 합이 총액을 초과하면 잔액이 음수가 된다.
  // 판정식은 엔진 splitPair와 단일 소스(isSplitPairOverflow) — ⑧ 규칙(UI 통과 ↔ validate 차단 모순) 방지.
  const splitErr = validateSplitDirectInputs(asset, label, formTransferDate, { isNonPrimary: isNonPrimaryAsset, hasCompanions });
  if (splitErr) return splitErr;

  return null;
}
